import geopandas as g,requests,zipfile,rasterio,concurrent.futures
from pathlib import Path
from rasterio.io import MemoryFile
import json,time,hashlib
folder=Path("source")
def townidx():
 town=g.read_file('zip://source/townssurvey_shp.zip!TOWNSSURVEY_POLYM.shp',where="TOWN='SANDWICH'")
 assert len(town)==1 and town.TOWN_ID.iloc[0]==261
 idx=g.read_file('zip://source/LIDARINDEX_POLY_CURRENT_BEST.zip',bbox=tuple(town.total_bounds))
 idx=idx[idx.intersects(town.geometry.iloc[0])]
 return town,idx
def get(u):
 p=folder/u.split('/')[-1]
 for a in range(4):
  try:
   if not p.exists():
    r=requests.get(u,timeout=90);r.raise_for_status()
    assert r.content.startswith(b'PK')
    p.write_bytes(r.content)
   with zipfile.ZipFile(p) as z:
    tif=next(s for s in z.namelist() if s.lower().endswith('.tif'))
    info=z.getinfo(tif)
    return dict(url=u,file=p.name,bytes=p.stat().st_size,tif=tif,crc=info.CRC,sha256=hashlib.sha256(p.read_bytes()).hexdigest())
  except Exception as err:
   if a==3:raise
   time.sleep(2)
if __name__=='__main__':
 t,idx=townidx()
 print(t.to_crs(26919).total_bounds,[(len(q.exterior.coords),q.area) for q in t.geometry.iloc[0].geoms])
 urls=idx.DEM_URL.tolist();print(get(urls[0]))
 with zipfile.ZipFile(folder/urls[0].split('/')[-1]) as z:
  print(z.namelist()[:10])
  with MemoryFile(z.read(next(a for a in z.namelist() if a.lower().endswith('.tif')))) as f:
   with f.open() as ds:print(ds.shape,ds.crs,ds.bounds,ds.nodata,ds.res)
 with concurrent.futures.ThreadPoolExecutor(6) as pool:
  data=[]
  for k,m in enumerate(pool.map(get,urls)):
   data.append(m)
   if k%10==0:print(k+1,'of',len(urls),flush=True)
 Path('tiles.json').write_text(json.dumps(data,indent=2))
