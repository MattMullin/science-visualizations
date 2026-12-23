from crop import *
from rasterio.warp import reproject,Resampling
from PIL import Image
import os
path=folder/'naip.json'
if not path.exists():
 r=requests.get('https://planetarycomputer.microsoft.com/api/stac/v1/search',params={'collections':'naip','bbox':','.join(map(str,t.to_crs(4326).total_bounds)), 'limit':200,'datetime':'2023-08-22T00:00:00Z/2023-08-22T23:59:59Z'});r.raise_for_status();path.write_bytes(r.content)
items=[f for f in json.loads(path.read_bytes())['features'] if f['id'].startswith('ma_') and f['properties']['datetime'][:10]=='2023-08-22' and box(*f['properties']['proj:bbox']).intersects(town.buffer(40))]
def download(item):
 u=item['assets']['image']['href']; name=item['id']
 out=folder/(name+'.prefix')
 for attempt in range(4):
  try:
   start=out.stat().st_size if out.exists() else 0
   limit=44*1024**2
   if start<limit:
    r=requests.get('https://planetarycomputer.microsoft.com/api/sas/v1/sign',params={'href':u},timeout=25)
    r.raise_for_status()
    signed=r.json()['href']
    r=requests.get(signed,headers={'Range':f'bytes={start}-{limit-1}'},timeout=80)
    assert r.status_code==206 and len(r.content)==limit-start,(r.status_code,len(r.content))
    with out.open('ab') as stream:stream.write(r.content)
   with rasterio.open(out) as ds:
    assert ds.crs.to_epsg()==26919 and ds.shape==tuple(item['properties']['proj:shape'])
    k=8;hh,ww=[int(np.ceil(d/k)) for d in ds.shape]
    print(name,ds.overviews(1),ds.shape,ds.crs,flush=True)
    pic=ds.read([1,2,3],out_shape=(3,hh,ww),resampling=Resampling.bilinear)
    assert np.mean(pic)>5
    trans=ds.transform*Affine.scale(ds.width/ww,ds.height/hh)
    return pic,trans,ds.crs,dict(id=name,source=u,stac=next(l['href'] for l in item['links'] if l['rel']=='self'),prefix_bytes=out.stat().st_size,sha256_prefix=hashlib.sha256(out.read_bytes()).hexdigest())
  except Exception as e:
   print(name,type(e),str(e)[:100],flush=True)
   if attempt==3 or (out.exists() and out.stat().st_size>=limit):raise
   time.sleep(2)
if __name__=='__main__':
 print(len(items),flush=True)
 rgb=np.zeros((3,H,W),'uint8');sources=[]
 with ThreadPoolExecutor(4) as pool:
  for image,transform,crs,meta in pool.map(download,items):
   sources.append(meta)
   reproject(image,rgb,src_transform=transform,src_crs=crs,dst_transform=tr,dst_crs='EPSG:6348',resampling=Resampling.bilinear,init_dest_nodata=False)
 mask=rf.rasterize([town],out_shape=(H,W),transform=tr,dtype='uint8').astype(bool)
 gaps=mask & (rgb.max(axis=0)==0)
 print('missing',gaps.sum(),np.percentile(rgb[:,mask],[.1,1,10,50,90,99,99.9],axis=1))
 assert not gaps.any()
 rgb[:,~mask]=0
 from scipy.ndimage import binary_dilation, distance_transform_edt
 # Nearest interior colors at mip-filter edge. No adjacent towns stored.
 border=binary_dilation(mask,iterations=14)&~mask
 iy,ix=distance_transform_edt(~mask,return_distances=False,return_indices=True)
 rgb[:,border]=rgb[:,iy[border],ix[border]]
 img=Image.fromarray(rgb.transpose(1,2,0))
 img.save('aerial.jpg',quality=94,subsampling=0,optimize=True)
 img.resize((951,1050),Image.Resampling.LANCZOS).save('source/aerial-small.jpg',quality=95)
 doc=json.loads(Path('manifest.json').read_text())
 doc['aerial']=dict(source='USDA Farm Service Agency, National Agriculture Imagery Program (NAIP) via Microsoft Planetary Computer',date='2023-08-22',catalog='https://planetarycomputer.microsoft.com/dataset/naip',processing='Natural-color RGB, 30 cm source. Read 8x COG overview, bilinear warp from EPSG:26919 to terrain grid (2.5 m EPSG:6348). Masked to town, edge samples replicated for filtering. Contrast, saturation and terrain illumination adjusted at render time. The photo shows surface features on the 2021 bare-earth terrain. No building or canopy heights.',tiles=sources)
 Path('manifest-v2.json').write_text(json.dumps(doc,indent=2))
