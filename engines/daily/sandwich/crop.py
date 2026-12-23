from fetch import *
import numpy as np, rasterio.features as rf, shapely
from affine import Affine
from rasterio.transform import from_origin
from shapely.geometry import mapping, box
from concurrent.futures import ThreadPoolExecutor
import pyproj
t=townidx()[0];town=t.to_crs(6348).geometry.iloc[0]
rootx,rooty=369250,4628000
W,H=6340,7000
tr=from_origin(rootx,rooty,2.5,2.5)
files=json.loads(Path('tiles.json').read_text())
def read(tile):
 p=folder/tile['file']
 assert hashlib.sha256(p.read_bytes()).hexdigest()==tile['sha256']
 with zipfile.ZipFile(p) as z:
  with MemoryFile(z.read(tile['tif'])) as stream:
   with stream.open() as f:
    assert f.crs.to_epsg()==6348 and f.res==(.5,.5) and f.shape==(3000,3000)
    x,y=(~tr)*(f.bounds.left,f.bounds.top);x=round(x);y=round(y)
    data=f.read(1);inside=rf.rasterize([town],out_shape=f.shape,transform=f.transform,dtype='uint8').astype(bool)
    support=inside & (data!=f.nodata) & np.isfinite(data)
    missing=int(inside.sum()-support.sum())
    a=data[support]
    stats=[int(len(a)),missing,float(a.min()),float(a.max())] if len(a) else [0,missing,0,0]
    data[~support]=0
    def pool(v):
     return v.reshape(600,5,600,5).sum((1,3),dtype=np.float32)
    n=pool(support)
    out=pool(data)/np.maximum(n,1)
    out[n==0]=np.nan
    return x,y,out,stats
if __name__=='__main__':
 arr=np.full((H,W),np.nan,dtype='f4')
 stats=[]
 with ThreadPoolExecutor(4) as exe:
  for i,(x,y,image,s) in enumerate(exe.map(read,files)):
   X,Y=max(0,x),max(0,y);R,B=min(W,x+600),min(H,y+600)
   arr[Y:B,X:R]=image[Y-y:B-y,X-x:R-x]
   stats.append(s)
   if i%15==0:print(i,s,flush=True)
 mask=rf.rasterize([town],out_shape=arr.shape,transform=tr,dtype='uint8').astype(bool)
 print('stats',np.sum(stats,0),np.min(stats,0),np.max(stats,0))
 print('quantiles m',np.nanpercentile(arr,[0,.1,1,10,25,50,75,90,99,100]))
 print('census',int(mask.sum()),'gaps',np.sum(mask&np.isnan(arr)))
 print('max',np.unravel_index(np.nanargmax(arr),arr.shape))
 np.save('source/crop.npy',arr)
 Path('source/coverage.json').write_text(json.dumps(stats))
 Path('boundary.geojson').write_text(t.to_crs(4326)[['TOWN','TOWN_ID','geometry']].to_json())
