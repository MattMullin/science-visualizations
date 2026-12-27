#!/usr/bin/env python3
"""Fetch historical, official NASA GIBS IMERG 30-minute precipitation map images.
No credentials. Images are color-bin representations, not native numerical HDF5 arrays.
"""
import concurrent.futures, datetime as dt, hashlib, io, json, pathlib, time, urllib.request, urllib.parse
from PIL import Image
HERE = pathlib.Path(__file__).resolve().parent
CACHE = HERE/'output'/'source'
CACHE.mkdir(parents=True, exist_ok=True)
BBOX=(-105,8,-94,23.25)
SIZE=(660,915)
START=dt.datetime(2023,10,23,18,tzinfo=dt.timezone.utc)
END=dt.datetime(2023,10,25,12,tzinfo=dt.timezone.utc)
TIMES=[START+dt.timedelta(minutes=30*i) for i in range(int((END-START).total_seconds()/1800)+1)]
BASE='https://gibs.earthdata.nasa.gov/wms/epsg4326/best/wms.cgi'
PALETTE='https://gibs.earthdata.nasa.gov/colormaps/v1.3/GPM_Precipitation_Rate.xml'
def get(url,path, image_size=None):
    for n in range(4):
        try:
            if path.exists():
                b=path.read_bytes()
            else:
                with urllib.request.urlopen(url,timeout=35) as r:
                    if r.status!=200: raise RuntimeError(r.status)
                    b=r.read()
            if image_size:
                with Image.open(io.BytesIO(b)) as im:
                    im.load()
                    if im.size != image_size: raise ValueError(im.size)
                    if im.format not in ('PNG','JPEG'): raise ValueError(im.format)
            if not path.exists(): path.write_bytes(b)
            return {'file':str(path.relative_to(HERE)), 'url':url, 'bytes':len(b),'sha256':hashlib.sha256(b).hexdigest()}
        except Exception as e:
            if path.exists(): path.unlink()
            if n==3: raise
            time.sleep(1.0*2**n)
def wms(layer, size, when=None):
    p={'SERVICE':'WMS','REQUEST':'GetMap','VERSION':'1.1.1','LAYERS':layer,'STYLES':'default','SRS':'EPSG:4326','BBOX':','.join(map(str,BBOX)),'WIDTH':size[0],'HEIGHT':size[1],'FORMAT':'image/png','TRANSPARENT':'TRUE'}
    if when:p['TIME']=when
    return BASE+'?'+urllib.parse.urlencode(p)
def fetch_one(t):
    ts=t.strftime('%Y-%m-%dT%H:%M:%SZ')
    rec=get(wms('IMERG_Precipitation_Rate_30min',SIZE,ts),CACHE/(t.strftime('%Y%m%dT%H%M')+'.png'),SIZE)
    rec['utc']=ts
    return rec
def main():
    palette=get(PALETTE,CACHE/'palette.xml')
    base=get(wms('BlueMarble_ShadedRelief_Bathymetry',(1080,1498)),CACHE/'basemap.png',(1080,1498))
    rows=[]
    with concurrent.futures.ThreadPoolExecutor(max_workers=5) as pool:
        for r in pool.map(fetch_one,TIMES):
            rows.append(r)
            print(f"{len(rows)}/{len(TIMES)} {r['utc']} {r['bytes']}",flush=True)
    manifest={'source':'NASA Earthdata GIBS; GPM IMERG 30-minute precipitation rate, NASA/JAXA','product_layer':'IMERG_Precipitation_Rate_30min','bbox_lonlat':BBOX,'wms_output_shape':SIZE,'native_nominal_grid_deg':0.1,'time_step_minutes':30,'rendering_note':'The WMS images encode color bins, not the original numeric HDF files. Below 0.1 mm/h and no data are both transparent. No gap filling.','palette':palette,'basemap':base,'frames':rows}
    (HERE/'manifest.json').write_text(json.dumps(manifest,indent=2)+'\n')
if __name__=='__main__': main()
