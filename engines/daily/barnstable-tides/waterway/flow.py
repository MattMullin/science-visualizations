"""Run a GPU depth-averaged ebb/flood experiment on Barnstable terrain. No OpenFOAM dependency."""
import numpy as np,moderngl as gl,time,json,gzip,argparse
from scipy.ndimage import label
from pathlib import Path
ap=argparse.ArgumentParser()
ap.add_argument('--dx',type=int,default=32,choices=[8,16,32,64])
ap.add_argument('--summary-only',action='store_true')
ap.add_argument('--cycles',type=int,default=3)
ap.add_argument('--mode',choices=['mean','dec24','rest'],default='mean')
args=ap.parse_args()
dx=args.dx; mode=args.mode
directory=Path('run-'+mode+str(dx));directory.mkdir(exist_ok=True)
meta=json.load(open('survey.json',encoding='utf8'))
W,H=meta['width']//dx,meta['height']//dx
z=np.full((H,W),np.nan,'f')
for key in meta['tiles']:
 s,i,j=map(int,key.split('-'))
 if s!=4:continue
 h,w=min(513,meta['height']//s-j*512),min(513,meta['width']//s-i*512)
 a=np.frombuffer(gzip.decompress(Path('tiles',key+'.gz').read_bytes()),'u1',2*w*h).reshape(2,h,w)
 q=(a[0].astype('i2')+(a[1].astype('i2')<<8)).cumsum(axis=1,dtype='i2')[:512,:512]
 b=np.where(q==-32768,np.nan,q*.01)
 f=dx//s;k=512//f
 z[j*k:(j+1)*k,i*k:(i+1)*k]=b.reshape(-1,f,k,f).mean(axis=(1,3))
Y,X=(np.indices(z.shape)+.5)*dx
z[[0,-1],:]=np.nan;z[:,[0,-1]]=np.nan
# At surveyed northern marine edge, prescribe only submerged Cape Cod Bay cells.
isSea=(Y<1500)&(z<-2.5)
edge=isSea&((~np.isfinite(np.roll(z,1,axis=0)))|(X<2*dx)|(X>20480-2*dx))
channels=(X<8850)|((X>16150)&(Y>2950))
marsh=(z>.75)&((Y>3650)|((X<8500)&(Y>2430)))
rough=np.where(marsh,np.where(X<8850,.05,.07),np.where(channels,.03,.02))
rough[edge]=-1
dt=dx/40
period=44700.
if mode=='dec24':
 data=json.load(open('forcing.json'))
 duration=data['seconds'];times=np.arange(0,duration+dt*.4,dt)
 tide=np.interp(times,data['times'],data['levels'])
else:
 duration=period*args.cycles if mode=='mean' else 3600
 times=np.arange(0,duration+dt*.4,dt)
 tide=.03048+1.524*np.cos(times*2*np.pi/period) if mode=='mean' else np.full(len(times),1.0)
groups,_=label(z<tide[0])
connected=np.isin(groups,np.unique(groups[edge]))&(groups!=0)
z=np.nan_to_num(z,nan=99.)
u=np.zeros((H,W,4),'f')
u[:,:,0]=np.where(connected,tide[0],z)
initial=np.sum(u[:,:,0]-z,dtype='d')
np.savez_compressed(directory/'mesh.npz',z=z,edge=edge,rough=rough)
ctx=gl.create_standalone_context(require=430)
shader=ctx.compute_shader(Path('flow.comp').read_text())
print(ctx.info['GL_RENDERER'],W,H,len(times),edge.sum(),'stage cells',flush=True)
def buf(a,k):
 b=ctx.buffer(np.ascontiguousarray(a).tobytes());b.bind_to_storage_buffer(k);return b
terrain=buf(np.stack([z,rough],axis=2).astype('f'),0)
inflow=buf(tide.astype('f'),3)
diag=buf(np.zeros(3,'u4'),4)
state=[buf(u,1),buf(u,2)]
for k,val in dict(width=W,height=H,dt=dt,ratio=dt/dx).items():shader[k].value=val
start=time.perf_counter()
# Local comparisons in surveyed channels, not exact gauge reconstructions.
samples={}
for name,x,y,r in [('bay',14450,2100,220),('harbor',11100,4850,350),('bass',17500,3580,175),('flat',15400,3500,40),('west',16500,3800,120)]:
 d=np.hypot(X-x,Y-y)
 a=np.where(d<=r,z,999)
 j,i=np.unravel_index(a.argmin(),z.shape)
 samples[name]=(int(j),int(i));print(name,samples[name],X[j,i],Y[j,i],z[j,i],flush=True)
rows=[]
stride=int(round(300/dt));save=0;maxResidual=0
for step in range(len(times)):
 if step:
  state[(step-1)%2].bind_to_storage_buffer(1);state[step%2].bind_to_storage_buffer(2)
  shader['t'].value=step;shader.run((W+15)//16,(H+7)//8,1);ctx.memory_barrier(gl.SHADER_STORAGE_BARRIER_BIT)
 if step==save or step==len(times)-1:
  save=round((len(rows)+1)*300/dt)
  a=np.frombuffer(state[step%2].read(),'f').reshape(u.shape)
  cfl,neg,bad=np.frombuffer(diag.read(),'u4')
  assert not(neg or bad or cfl),(step,neg,bad,np.array(cfl).view('f'))
  depth=a[:,:,0]-z
  balance=(depth.sum(dtype='d')-initial-a[:,:,3].sum(dtype='d'))/initial
  maxResidual=max(abs(balance),maxResidual)
  row=[float(times[step]),float(tide[step])]+[float(a[j,i,0]) if depth[j,i]>.001 else None for j,i in samples.values()]
  rows.append(row)
  if step==0 or len(rows)%24==0 or step==len(times)-1:
   print(round(time.perf_counter()-start,1),'sec',np.round(np.array(row,dtype=float),3),'budget',round(balance,7),flush=True)
  if mode=='rest':
   assert np.abs(a[:,:,0]-u[:,:,0]).max()<.0001
  if not args.summary_only and (mode=='dec24' and times[step]>=duration-24*3600 or mode=='mean' and times[step]>=duration-period):
   if mode=='dec24':
    # 0 is dry or outside coverage. Decode codes 1..255 as (code-126)*.02 m.
    code=np.where(depth>.001,np.rint(a[:,:,0]*50)+126,0)
    assert code.min()>=0 and code.max()<=255
    (directory/f'{step:07d}.gz').write_bytes(gzip.compress(code.astype('u1').tobytes(),compresslevel=3,mtime=0))
   else:np.save(directory/f'{step:07d}.npy',a[:,:,:3])
  if len(rows)%24==0 or step==len(times)-1:
   Path(directory/'report.json').write_text(json.dumps(dict(mode=mode,dx=dx,dt=dt,samples=samples,columns=['seconds','boundary',*samples],data=rows,maxBudgetError=maxResidual),indent=1))
print('done',maxResidual,flush=True)
