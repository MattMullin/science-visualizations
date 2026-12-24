"""Generate a continuous Barnstable Harbor terrain pyramid. Run from waterway/."""
from pathlib import Path
import numpy as np, rasterio as rio, pyproj, json, hashlib, gzip, subprocess, concurrent.futures as cf
from scipy.ndimage import gaussian_filter
import xml.etree.ElementTree as ET
from rasterio.windows import Window,intersect
from PIL import Image
from rasterio import Affine
cache=Path('../cache/barnstable')
cache.mkdir(exist_ok=True,parents=True)
out=Path('tiles')
out.mkdir(exist_ok=True)
url='https://noaa-nos-coastal-lidar-pds.s3.us-east-1.amazonaws.com/dem/USACE_EastCoast_DEM_2018_8691/'
def fetch(f):
    p=cache/f
    p.parent.mkdir(exist_ok=True,parents=True)
    if not p.exists():subprocess.run(['curl','-fsSL','--retry','3',url+f,'-o',str(p)],check=True)
    return p
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
vrt=fetch('USACE_EastCoast_DEM_2018_m8691_EPSG-6348.vrt')
X,Y,W,H=58400,293300,20480,7168
win=Window(X,Y,W,H)
inputs=[]
for s in ET.parse(vrt).iter():
    rect=s.find('DstRect')
    if rect is None:continue
    box=Window(*(float(rect.get(k)) for k in ('xOff','yOff','xSize','ySize')))
    if intersect(box,win):inputs.append(s.findtext('SourceFilename').lstrip('./'))
def verify(f):
    p=fetch(f)
    with rio.open(p) as r:
        assert r.res==(1.,1.)
        r.read(1)
        return dict(url=url+f,bytes=p.stat().st_size,sha256=sha(p),bounds=list(r.bounds),nodata=r.nodata,crs=r.crs.to_string())
with cf.ThreadPoolExecutor(5) as pool:files=list(pool.map(verify,inputs))
print(len(files),'tiles verified',flush=True)
with rio.open(vrt) as r:
    transform=r.window_transform(win)
    tr=pyproj.Transformer.from_crs(r.crs,4326,always_xy=True)
    corners=[tr.transform(*(transform*p)) for p in [(0,0),(W,0),(W,H),(0,H)]]
    z=r.read(1,window=win,masked=True).filled(np.nan)
    z[z < -200]=np.nan
    assert np.nanmin(z)>-80 and np.nanmax(z)<120
    print('bounds',corners,flush=True)
    print('elevations',np.nanmin(z),np.nanmax(z),np.isfinite(z).sum(),flush=True)
metadata=dict(source='USACE NCMP 2018 East Coast topobathymetric DEM, Massachusetts, via NOAA Digital Coast. Federal public data. Unsuitable for navigation.',dates='2018-05-09 to 2018-08-27 (statewide collection window)',nativeSpacing=1,units='m',vertical='NAVD88 GEOID12B',horizontal='NAD83(2011) UTM zone 19N, EPSG:6348',vrt=url+vrt.name,vrtSHA256=sha(vrt),width=W,height=H,transform=list(transform)[:6],corners=corners,window=[X,Y,W,H],inputs=files,samples=int(np.isfinite(z).sum()),min=float(np.nanmin(z)),max=float(np.nanmax(z)),reference='Illustrative +0.03048 m NAVD88. Mean tide level of 0.1 ft (Harbor station, summer 2015) from the Massachusetts Estuaries Project Barnstable Harbor draft, Table V-1. Not instantaneous or spatially varying.',report='https://barnstable.gov/WaterResources/Barnstable%20MEP%20DRAFT.pdf',method='Each overview block is the arithmetic mean of all its 1 m source cells. A single invalid cell excludes the whole block. Surface vertices at block centers. Heights rounded to centimeters. A one-sample overlap avoids seams. Shading emphasizes slopes. No infill.',tiles={})
def shade(a,step):
    mask=np.isfinite(a).astype('f')
    h=np.nan_to_num(a)
    val=0
    for sig,weight in [(0.8,.52),(2.6,.29),(7,.19)]:
        smooth=gaussian_filter(h,sig)/np.maximum(gaussian_filter(mask,sig),1e-7)
        gy,gx=np.gradient(smooth)
        gain=(4.7+step*.6)/step
        gx*=gain;gy*=gain
        light=(.60*gx+.55*gy+.58)/np.sqrt(1+gx*gx+gy*gy)
        val=val+weight*(light-.58+np.clip((h-smooth)*gain/(sig*step),-.7,.5)*.55)
    return np.where(mask,np.clip(np.rint(142+val*136),0,255),0).astype('u1')
def write(job):
    step,x,y,a,shadebuf=job
    q=a[y:y+513,x:x+513]
    if not np.isfinite(q).any():return None
    name=f'{step}-{x//512}-{y//512}'
    v=np.where(np.isfinite(q),np.rint(q*100),-32768).astype('<i2')
    v[:,1:]=np.diff(v,axis=1)
    raw=v.view('u1').reshape(-1,2).T.tobytes()+shadebuf[y:y+513,x:x+513].tobytes()
    p=out/(name+'.gz')
    data=gzip.compress(raw,compresslevel=4,mtime=0)
    p.write_bytes(data)
    return name,dict(bytes=len(data),sha256=sha(p))
for step in (8,4,2,1):
    a=z if step==1 else z.reshape(H//step,step,W//step,step).mean(axis=(1,3),dtype='f')
    rows,cols=a.shape
    shadebuf=np.empty_like(a,dtype='u1')
    for y in range(0,rows,512):
        for x in range(0,cols,3072):
            sy,sx=max(y-32,0),max(x-32,0)
            shadebuf[y:y+512,x:x+3072]=shade(a[sy:y+544,sx:x+3104],step)[y-sy:y-sy+512,x-sx:x-sx+3072]
    if step==8:
        rgb=np.stack([np.interp(a,[-11,-7,-3,-.6,.03,1.4,6,13],c) for c in [[10,14,38,195,246,227,140,55],[36,106,194,232,226,197,153,96],[82,155,185,190,163,128,83,55]]],-1)
        Image.fromarray(np.nan_to_num(np.clip(rgb*(shadebuf[:,:,None]/142),0,255)).astype('u1')).save('coast.jpg',quality=94)
    jobs=[(step,x,y,a,shadebuf) for y in range(0,rows-1,512) for x in range(0,cols-1,512)]
    with cf.ThreadPoolExecutor(5) as pool:
        for result in pool.map(write,jobs):
            if result:metadata['tiles'][result[0]]=result[1]
    print(step,len(metadata['tiles']),sum(i['bytes'] for i in metadata['tiles'].values()),flush=True)
    Path('survey.json').write_text(json.dumps(metadata,ensure_ascii=False,indent=1),'utf8')
