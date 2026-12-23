"""Build a local searchable index of official Massachusetts municipal boundaries."""
from pathlib import Path
import geopandas as gpd
import json, gzip, urllib.request, hashlib
src="https://s3.us-east-1.amazonaws.com/download.massgis.digital.mass.gov/shapefiles/state/townssurvey_shp.zip"
archive=Path("../source/townssurvey_shp.zip")
if not archive.exists():
    archive.parent.mkdir(parents=True, exist_ok=True)
    urllib.request.urlretrieve(src, archive)
df=gpd.read_file('zip://'+archive.as_posix()+'!TOWNSSURVEY_POLYM.shp').to_crs(3857)
assert df.TOWN_ID.nunique()==len(df)==351
data=[]
for t in df.sort_values('TOWN').itertuples():
    shape=t.geometry.simplify(1.0,preserve_topology=True)
    rings=[]
    for p in getattr(shape,'geoms',[shape]):
        for r in [p.exterior,*p.interiors]:
            ring=[[round(x*10),round(y*10)] for x,y in list(r.coords)[:-1]]
            if len(set(map(tuple,ring)))<3: continue
            for i in reversed(range(1,len(ring))):
                ring[i]=[a-b for a,b in zip(ring[i],ring[i-1])]
            rings.append(ring)
    assert rings
    data.append(dict(name=t.TOWN.title(),county=t.COUNTY.title(),id=t.TOWN_ID,rings=rings))
obj=dict(towns=data,source=src,sha256=hashlib.sha256(archive.read_bytes()).hexdigest())
Path('towns.gz').write_bytes(gzip.compress(json.dumps(obj,separators=(',',':')).encode(),mtime=0))
print(len(data),Path('towns.gz').stat().st_size)
