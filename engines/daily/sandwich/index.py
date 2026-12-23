import requests,zipfile,concurrent.futures
from pathlib import Path
BASE='https://s3.us-east-1.amazonaws.com/download.massgis.digital.mass.gov/shapefiles/state/'
sources=['townssurvey_shp.zip','LIDARINDEX_POLY_CURRENT_BEST.zip','hydro25k.zip']
def download(name):
 p=Path('source')/name
 if not p.exists():
  p.parent.mkdir(exist_ok=True)
  r=requests.get(BASE+name,timeout=100);r.raise_for_status();p.write_bytes(r.content)
 print(p,[s for s in zipfile.ZipFile(p).namelist() if s.lower().endswith('.shp')])
if __name__=='__main__':
 with concurrent.futures.ThreadPoolExecutor(2) as pool:list(pool.map(download,sources))
