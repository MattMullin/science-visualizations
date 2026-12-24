"""Build a surface-water mask from two registered USDA NAIP acquisitions, independent of bed elevations."""
import json,numpy as np,gzip,hashlib
from rasterio.warp import reproject,Resampling
from rasterio import Affine
from pathlib import Path
from scipy import ndimage as ndi
from PIL import Image
cache=Path('../cache/creeks')
meta=json.loads(Path('aerial.json').read_text())
H,W=3584,10240
def mosaic(year):
 result=np.zeros((4,H,W),'uint8')
 for m in meta['tiles']:
  if str(year) not in m['id']:continue
  with np.load(cache/(m['id']+'.npz')) as data:
   assert hashlib.sha256(data['rgbn'].tobytes()).hexdigest()==m['sha256']
   reproject(data['rgbn'],result,src_transform=Affine(*m['windowTransform']),src_crs='EPSG:26919',dst_transform=Affine(2,0,380398.5,0,-2,4623764.5),dst_crs='EPSG:6348',src_nodata=0,dst_nodata=0,init_dest_nodata=False,resampling=Resampling.bilinear)
 return result
def dem():
 z=np.full((H//2,W//2),-32768,'i2')
 for p in Path('tiles').glob('4-*.gz'):
  s,i,j=map(int,p.stem.split('-'))
  h,w=min(513,H//2-j*512),min(513,W//2-i*512)
  a=np.frombuffer(gzip.decompress(p.read_bytes()),'u1',2*w*h).reshape(2,h,w)
  z[j*512:j*512+h,i*512:i*512+w]=(a[0].astype('i2')+(a[1].astype('i2')<<8)).cumsum(axis=1,dtype='i2')
 return z.repeat(2,axis=0).repeat(2,axis=1)
def classify():
 z=dem()
 def yearWater(year):
  p=cache/f'{year}.npy'
  if not p.exists():np.save(p,mosaic(year))
  a=np.load(p,mmap_mode='r')
  # Green/NIR contrast, i.e. scaled normalized difference water index.
  g=a[1].astype('i2');n=a[3].astype('i2')
  return np.where((g>35)&(n>0),((g-n)*100)//(g+n+1),-100).astype('i1')
 m=yearWater(2023);n=yearWater(2025)
 # Isolated interior NoData holes are distinct from the outer edge of survey coverage.
 holes,count=ndi.label(z==-32768)
 sizes=np.bincount(holes.ravel())
 area=(sizes<480000)&(sizes>=4);area[0]=False
 enclosed=area[holes];del holes
 y,x=np.ogrid[:H,:W]
 wet=(m>=13)&(n>=11)&(z<125)
 marginal=(m>=3)&(n>=3)&((m>=18)|(n>=16))&(z<130)
 candidate=(wet|marginal)&((z!=-32768)|enclosed)
 # Keep segments observed on both dates that connect through the harbor.
 landward=((x*2<8750)&(y*2>2120))|((x*2>16250)&(y*2>3080))|((y*2>4900)&(x*2<16000))
 cross=np.ones((3,3),bool)
 a,k=ndi.label(ndi.binary_closing(candidate,cross,iterations=1),cross)
 anchor=a[2070:2160,6100:6210]
 pick=np.bincount(anchor.ravel());pick[0]=0
 main=a==np.argmax(pick)
 print('main',main.sum(),np.argmax(pick),k,flush=True)
 del a
 # Tidal creek corridors bounded by marsh, excluding the wide flats. 
 distance=ndi.distance_transform_edt(~((z[::2,::2]>95)&(z[::2,::2]<225))).astype('f')*4
 distance=ndi.gaussian_filter(distance,4).repeat(2,axis=0).repeat(2,axis=1)
 banks=distance<185
 corridor=landward&banks&main
 channel=corridor&(candidate|((z<85)&ndi.maximum_filter(wet,size=3)))
 # Strong repeated photo evidence inside enclosed LiDAR gaps (including severed tributaries).
 channel|=enclosed&ndi.maximum_filter(wet,size=5)&landward
 # Recurrent low-tide water evidence on the flats needs agreement in both aerial images
 # and the inner part of the low-tide Sentinel consensus, independent of terrain gaps.
 scl=np.asarray(Image.open('flats-mask.png'))
 low=np.zeros_like(channel)
 low[2:3582,1:10240]=np.repeat(np.repeat(scl>=247,10,0),10,1)[:,:10239]
 flats=wet&main&low&(z<=0)&(z>-260)&(y>950)
 # Extra margin used strictly on missing triangles in downsampled terrain.
 margin=ndi.maximum_filter(channel,size=13)&ndi.maximum_filter(enclosed,size=13)
 out=np.zeros_like(z,'u1')
 out[margin]=62;out[flats]=155;out[channel]=255
 both=channel&flats
 out[both]=np.rint(np.interp(distance[both],[45,180],[255,155])).astype('u1')
 # Plan-view distance from the mouth, used only for illustrative ripple motion in the Great Marshes.
 from scipy.sparse import csr_matrix
 from scipy.sparse.csgraph import dijkstra
 side=np.s_[1180:3060,1850:4290]
 cells=ndi.binary_closing(((out[side]>=155)|((out[side]>0)&enclosed[side])),cross,iterations=2)
 idx=np.full(cells.shape,-1,'i4');idx[cells]=np.arange(cells.sum())
 links=[]
 for dy,dx in [(1,0),(0,1),(1,1),(1,-1)]:
  nei=np.roll(idx,(dy,dx),axis=(0,1));m=cells&(nei>=0)
  links.append((idx[m],nei[m],np.full(m.sum(),2*np.hypot(dx,dy),'f')))
 aa,bb,cc=[np.concatenate(col) for col in zip(*links)]
 adj=csr_matrix((cc,(aa,bb)),shape=(cells.sum(),cells.sum()))
 starts=idx[:, -12:];starts=starts[starts>=0]
 assert len(starts)>0
 dist=dijkstra(adj,directed=False,indices=starts,min_only=True)
 field=np.zeros(cells.shape,'f')
 field[cells]=np.where(np.isfinite(dist),dist+1,0)
 ok=field>0
 field=ndi.gaussian_filter(field,2)/np.maximum(ndi.gaussian_filter(ok.astype('f'),2),.01)
 phase=np.zeros_like(out)
 phase[side]=np.where(ok,1+np.floor(np.mod(field,108)*254/108),0).astype('u1')
 print('path pixels',ok.sum(),'max m',field.max(),flush=True)
 from scorton import scorton
 inlet=scorton(z,candidate,out,phase)
 path=Path('creeks.gz')
 raw=np.stack([out,phase],axis=2).reshape(H,2,W//2,2).transpose(1,0,2,3).tobytes()
 path.write_bytes(gzip.compress(raw,compresslevel=6,mtime=0))
 roi=np.s_[1400:2550,2000:4000]
 report=dict(sources=meta,spacing=2,grid='NAD83(2011) / UTM 19N, shared terrain bounds',values={'62':'shore margin only on missing triangles','155':'repeated water signal on low flats','255':'channel water from registered imagery'},westBox=[4000,2800,8000,5100],missing=int(enclosed[roi].sum()),matched=int((enclosed&wet)[roi].sum()),channelCells=int(channel.sum()),flatsCells=int(flats.sum()),sha256=hashlib.sha256(path.read_bytes()).hexdigest())
 report['values']['156–254']='transition between channel and flat where both apply'
 report['scorton']=inlet
 report['values']['129–255 with phase in Scorton Creek']='feathered water symbol in the inlet'
 print({k:v for k,v in report.items() if type(v)==int})
 Path('creeks.json').write_text(json.dumps(report,indent=1))
 b=np.zeros((H//2,W//2,3),'u1')
 b[z[::2,::2]!=-32768]=[139,118,91]
 b[margin[::2,::2]]=[160,50,80];b[flats[::2,::2]]=[36,147,174];b[channel[::2,::2]]=[72,213,240]
 Image.fromarray(b[550:1475,450:2300]).save(cache/'mask.png')
if __name__=='__main__':classify()
