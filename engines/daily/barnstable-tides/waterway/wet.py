"""Estimate tidal access from connected DEM cells, not overland flood routing."""
import numpy as np,json,gzip,hashlib
from scipy.ndimage import label
from pathlib import Path
meta=json.loads(Path('survey.json').read_text('utf8'))
H,W=meta['height'],meta['width']
def shape(key):
    s,i,j=map(int,key.split('-')); x,y=i*512,j*512
    return s,x,y,min(513,H//s-y),min(513,W//s-x)
def get(key):
    s,x,y,h,w=shape(key)
    b=gzip.decompress(Path('tiles',key+'.gz').read_bytes())
    a=np.frombuffer(b,'u1',2*w*h).reshape(2,h,w)
    return (a[0].astype('i2')+(a[1].astype('i2')<<8)).cumsum(axis=1,dtype='i2')
z=np.full((H,W),32767,'i2')
for key in meta['tiles']:
    s,x,y,h,w=shape(key)
    if s==1:z[y:y+h,x:x+w]=get(key)
z[z==-32768]=32767
assert (z!=32767).sum()==meta['samples']
seed=(1300,13700)
print('Channel seed',seed,z[seed],flush=True)
assert z[seed]<-300
wet=np.full((H,W),255,'u1')
marks=np.empty((H,W),'i4')
for i,height in enumerate(range(-250,251,10)):
    label(z<=height,output=marks)
    assert marks[seed]
    reached=(marks==marks[seed])&(wet==255)
    wet[reached]=i
    if i%5==0:print(height,(wet!=255).sum(),flush=True)
del marks
path=Path('wet');path.mkdir(exist_ok=True)
meta['connection']={'method':'Four-neighbor connected components at 0.10 m intervals on 1 m DEM, -2.5 through +2.5 m NAVD88. Excludes missing cells. First level with a path to the entrance seed, stored as an additional sill only if higher than the cell’s own 10 cm band. Coarse grids take the minimum connection level in each source block. This simplified screen may exclude culverts and real channels interrupted by missing measurements.','seedNativeRowColumn':seed,'tiles':{}}
for step in [8,4,2,1]:
    a=wet if step==1 else wet.reshape(H//step,step,W//step,step).min(axis=(1,3))
    for key in meta['tiles']:
        s,x,y,h,w=shape(key)
        if s!=step:continue
        low=a[y:y+h,x:x+w]
        v=get(key)
        extra=np.where((v!=-32768)&(v<=250)&(low>np.ceil((v.astype('f')+250)/10).clip(0,50)),low,0).astype('u1')
        if not np.any(extra):continue
        blob=gzip.compress(extra.tobytes(),compresslevel=6,mtime=0)
        (path/(key+'.gz')).write_bytes(blob)
        meta['connection']['tiles'][key]=hashlib.sha256(blob).hexdigest()
Path('tidal-survey.json').write_text(json.dumps(meta,ensure_ascii=False,indent=1),'utf8')
print(len(meta['connection']['tiles']),'connections encoded')
