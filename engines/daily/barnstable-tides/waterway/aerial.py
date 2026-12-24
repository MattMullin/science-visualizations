"""NAIP COG tiles, public download via Planetary Computer. Save only unsigned URLs to manifest."""
import concurrent.futures as cf
import json,hashlib,requests,rasterio as r,numpy as np
from pathlib import Path
from rasterio.windows import from_bounds
from rasterio.warp import reproject
from rasterio import Affine
cache=Path('../cache/creeks')
cache.mkdir(parents=True,exist_ok=True)
def main():
 url='https://planetarycomputer.microsoft.com/api/stac/v1/search?collections=naip&bbox=-70.438,41.697,-70.194,41.74&limit=90'
 rows=requests.get(url,timeout=30).json()['features']
 selected=[f for f in rows if f['id'].startswith('ma_m_') and ('060_20250704' in f['id'] or '030_20230822' in f['id']) and '4107021_nw' not in f['id']]
 if len(selected)!=8:
  pinned=json.loads(Path('aerial.json').read_text())['tiles']
  selected=[dict(id=t['id'],assets={'image':{'href':t['source']}},properties={'datetime':t['acquisition']}) for t in pinned]
 def read(f):
  name=f['id']
  path=cache/(name+'.npz')
  source=f['assets']['image']['href'].split('?')[0]
  if not path.exists():
   for attempt in range(3):
    try:
     u=requests.get('https://planetarycomputer.microsoft.com/api/sas/v1/sign',params={'href':source},timeout=25).json()['href']
     with r.Env(GDAL_DISABLE_READDIR_ON_OPEN='EMPTY_DIR',GDAL_HTTP_TIMEOUT='35',GDAL_HTTP_MAX_RETRY='1',CPL_VSIL_CURL_CHUNK_SIZE='524288',CPL_VSIL_CURL_CACHE_SIZE='64000000'):
      with r.open(u) as img:
       assert img.count==4 and img.crs.to_epsg()==26919
       d=round(2.4/img.res[0])
       assert d in img.overviews(1)
       h,w=img.height//d,img.width//d
       a=img.read(out_shape=(4,h,w))
       trans=img.transform*Affine.scale(img.width/w,img.height/h)
       np.savez(path,rgbn=a,transform=list(trans)[:6])
       print('read',name,a.shape,flush=True)
       break
    except Exception as ex:print(name,type(ex).__name__,attempt,flush=True)
  with np.load(path) as data:
   return dict(id=name,source=source,acquisition=f['properties']['datetime'],crs='EPSG:26919',windowTransform=data['transform'].tolist(),sha256=hashlib.sha256(data['rgbn'].tobytes()).hexdigest())
 with cf.ThreadPoolExecutor(4) as pool:data=list(pool.map(read,selected))
 Path('aerial.json').write_text(json.dumps(dict(stac=url,tiles=data),indent=1))
if __name__=='__main__':main()
