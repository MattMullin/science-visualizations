"""Rebuild the CALIOP subset and NASA context textures. Run from this directory."""
from pathlib import Path
from datetime import datetime, timedelta
import hashlib, json
import numpy as np
import requests
from pyhdf.SD import SD
from PIL import Image, ImageFilter

raw=Path('../raw') if Path('../raw/APro.hdf').exists() else Path('raw')
raw.mkdir(exist_ok=True)
out=Path('assets')
out.mkdir(exist_ok=True)
cmr='https://cmr.earthdata.nasa.gov/search/granules.json?short_name={}&temporal=2020-06-23T00:00:00Z,2020-06-23T23:59:59Z&bounding_box=-73,16,-67,21'
base='https://assets.science.nasa.gov/content/dam/science/esd/eo/images/'
images={'map':base+'bmng/bmng-topography-bathymetry/june/world.topo.bathy.200406.3x21600x10800.jpg',
        'lights':base+'imagerecords/144000/144897/BlackMarble_2016_B1_gray.jpg',
        'night':base+'imagerecords/144000/144897/BlackMarble_2016_3km_gray.jpg'}
sources={}
def get(path,url):
    if not path.exists():
        # Requests uses the local Earthdata netrc for the URS redirect only.
        with requests.get(url,stream=True,timeout=180) as r:
            if r.status_code!=200 or 'html' in r.headers.get('content-type',''):
                raise RuntimeError(f'Could not retrieve {path.name} ({r.status_code}). Check Earthdata access.')
            tmp=path.with_suffix('.part')
            with tmp.open('wb') as f:
                for block in r.iter_content(1<<20): f.write(block)
            tmp.replace(path)
    with path.open('rb') as f:
        digest=hashlib.file_digest(f,'sha256').hexdigest()
    return dict(url=url,bytes=path.stat().st_size,sha256=digest)
def granule(p):
    name='CAL_LID_'+('L1' if p=='L1' else 'L2_05km'+p)+'-Standard-V5-00'
    query=cmr.format(name)
    meta=raw/(p+'.json')
    get(meta,query)
    e,=[e for e in json.loads(meta.read_text())['feed']['entry']
        if e['title']==name+'.2020-06-23T06-39-03ZN.hdf']
    url=next(v['href'] for v in e['links'] if v['href'].startswith('https://data.asdc.earthdata.nasa.gov/') and v['href'].endswith(e['title']))
    path=raw/(p+'.hdf')
    sources[p]=dict(query=query,**{k:e[k] for k in ['id','title','collection_concept_id','time_start','time_end']},**get(path,url))
    assert abs(sources[p]['bytes']-float(e['granule_size'])*2**20)<16384  # CMR total also counts the .met sidecar
    return SD(str(path))

a,c,l=map(granule,('APro','CPro','L1'))
for k in ['Profile_ID','Latitude','Longitude','Profile_UTC_Time','Profile_Time','Lidar_Data_Altitudes','Atmospheric_Volume_Description']:
    assert np.array_equal(a.select(k)[:],c.select(k)[:]),k
lat,lon=[a.select(k)[:,1] for k in ['Latitude','Longitude']]
indices=np.flatnonzero((lat>=16)&(lat<=21)&(lon>=-73)&(lon<=-67))
assert indices.tolist()==list(range(739,850))
# Include the northern background along the SAME matched granules.
indices=np.arange(510,925)
sl=slice(510,925)
# A slightly longer measured path provides geographic context on the globe.
path=slice(300,1300)
shots=np.searchsorted(l.select('Profile_ID')[:].ravel(),a.select('Profile_ID')[path,0]+7)
for k in ['Latitude','Longitude','Profile_UTC_Time']:
    assert np.array_equal(l.select(k)[:].ravel()[shots],a.select(k)[path,1]),k
pos=l.select('Spacecraft_Position')[:][shots]
h=l.select('Spacecraft_Altitude')[:].ravel()[shots]
assert np.all((h>650)&(h<740)) and np.isfinite(pos).all()
assert np.allclose(np.degrees(np.arctan2(pos[:,1],pos[:,0])),l.select('Subsatellite_Longitude')[:].ravel()[shots],atol=.001)
utc=a.select('Profile_UTC_Time')[sl,1]
seconds=(utc-200623)*86400
assert np.all((np.diff(seconds)>.74)&(np.diff(seconds)<.75))
def iso(t):
    return (datetime(2020,6,23)+timedelta(seconds=t)).isoformat(timespec='milliseconds')+'Z'
alt=a.select('Lidar_Data_Altitudes')[:].ravel()
bins=np.flatnonzero((alt>=0)&(alt<6))[::-1]
z=alt[bins]
assert np.allclose(np.diff(z),.05987632,atol=.00001)
dem=a.select('DEM_Surface_Elevation')[sl,1]
assert np.all((dem>=0)&(dem<5))
report={}
def clear_air():
    av=a.select('Atmospheric_Volume_Description')[sl]
    q=a.select('Extinction_QC_Flag_532')[sl]
    opaque=np.logical_or.accumulate((((av&7)==7)|((q&16)!=0)).any(2),axis=1)
    ok=(av==1).all(2)&~opaque&(alt>=dem[:,None]) # exact 1 excludes limited-search flags
    for k in ['Low_Energy_Mitigation_Column_QC_Flag','Aerosol_Layer_Fraction','Cloud_Layer_Fraction']:
        ok &= a.select(k)[sl]==0
    keep=ok[:,bins]
    report['clear_air']=dict(bins=int(keep.sum()),profiles=int(keep.any(1).sum()))
    return np.argwhere(keep).tolist()
def layer(d,kind,key,limit):
    def read(k):return d.select(k)[sl]
    avd=read('Atmospheric_Volume_Description')
    ft=avd&7
    qc=read('Extinction_QC_Flag_532')
    cad=read('CAD_Score').astype(int)*(1 if kind==2 else -1)
    x=read('Extinction_Coefficient_532')
    err=read('Extinction_Coefficient_Uncertainty_532')
    # Source altitude decreases. Stop at any opacity or total attenuation flag.
    blocked=np.logical_or.accumulate(((ft==7)|((qc&16)!=0)).any(2),axis=1)
    valid=(x>0)&(x<=limit)&(err>=0)&(err<99)&np.isfinite(x)&~blocked
    valid &= (read('Low_Energy_Mitigation_Column_QC_Flag')==0)&(alt>=dem[:,None])
    valid &= ((ft==kind)&(cad>20)&(cad<=100)&(qc<=2)).all(2)
    b=valid[:,bins]
    v=x[:,bins][b]
    assert v.size and np.isfinite(v).all()
    sub=((avd[:,bins]>>9)&7)
    if kind==3:
        b &= (sub==2).all(2)
        v=x[:,bins][b]
    top=(b*z).max(1)[b.any(1)]
    report[key]=dict(bins=int(v.size),profiles=int(b.any(1).sum()),qc2=int((b&(qc[:,bins]==2).any(2)).sum()),
        min=float(v.min()),max=float(v.max()),median=float(np.median(v)),median_highest_retained_center_km=float(np.median(top)),
        max_retained_center_km=float(top.max()),dust_both_halves=int((b&(sub==2).all(2)).sum()) if kind==3 else None,
        profiles_with_opacity_or_no_signal_above_or_in_window=int(blocked[:,bins].any(1).sum()))
    # Sparse record: along-track index, bottom-up height index, extinction, uncertainty, worst QC,
    # lower absolute CAD, both dust subtype flags set. No spatial resampling.
    return [[int(i),int(j),float(vv),float(err[i,bins[j]]),int(qc[i,bins[j]].max()),int(cad[i,bins[j]].min()),
             int(kind==3 and (sub[i,j]==2).all())] for (i,j),vv in zip(np.argwhere(b),v)]
data=dict(path=np.column_stack((lat[path],lon[path],pos,h)).round(7).tolist(),offset=210,
          z=z.astype(float).tolist(),time=seconds.round(6).tolist(),demMax=dem.astype(float).tolist(),
          aerosol=layer(a,3,'APro',1.25),cloud=layer(c,2,'CPro',12),clear=clear_air())
assert not ({tuple(v[:2]) for v in data['aerosol']+data['cloud']}&set(map(tuple,data['clear'])))
# Check all 15 L1 shots in each 5 km group, including the three reported geolocations.
groups=shots[210:625,None]+np.arange(-7,8)
assert np.array_equal(l.select('Profile_ID')[:].ravel()[groups[:,[0,14]]],a.select('Profile_ID')[sl])
assert (np.diff(groups.ravel())==1).all()
for k in ['Latitude','Longitude','Profile_UTC_Time']:
    assert np.array_equal(l.select(k)[:].ravel()[groups[:,[0,7,14]]],a.select(k)[sl])
span=slice(int(groups.min()),int(groups.max())+1)
def single(k):return l.select(k)[span].ravel()
z1=l.select('Lidar_Data_Altitudes')[:].ravel()
bin1=np.flatnonzero((z1>=0)&(z1<6))[::-1]
z1=z1[bin1]
assert np.allclose(np.diff(z1),.029938,atol=.00001)
beta=l.select('Total_Attenuated_Backscatter_532')[span][:,bin1]
# Bits numbered from 1 in the L1 SDS. Exclude 532 nm issues, ignore 1064-only
# warnings and averaging flags for other altitude regions.
mask=lambda nums:sum(1<<(n-1) for n in nums)
good=(single('QC_Flag')&mask([1,2,4,5,7,8,9,11,12,13]))==0
good&=(single('QC_Flag_2')&mask([8,9,11,12,14,15,17,18,20,21,23,24]))==0
good&=single('Laser_Energy_532')>=.05
elev=single('Surface_Elevation')
valid=good[:,None]&np.isfinite(beta)&(beta!=-9999)&(elev[:,None]>-1)&(z1>elev[:,None]+.09)
# Conservative 5 km attenuation stop shared by the fifteen shots.
av=a.select('Atmospheric_Volume_Description')[sl]
q=a.select('Extinction_QC_Flag_532')[sl]
stop=np.logical_or.accumulate((((av&7)==7)|((q&16)!=0)).any(2),axis=1)
valid &= ~np.repeat(stop[:,np.abs(alt[:,None]-z1).argmin(0)],15,axis=0)
import base64
values=np.where(valid,beta,np.nan).astype('<f4')
data['l1']=dict(z=z1.tolist(),lat=single('Latitude').tolist(),lon=single('Longitude').tolist(),
               utc=((single('Profile_UTC_Time')-200623)*86400).round(6).tolist(),
               values=base64.b64encode(values.tobytes()).decode('ascii'))
report['L1B']=dict(shots=len(beta),levels=len(z1),valid_bins=int(valid.sum()),rejected_shots=int((~good).sum()))
# Distance along the WGS84 surface between the two end profile centers.
p=np.radians(lat[sl].astype(float)); b=np.radians(lon[sl].astype(float))
mean=(p[1:]+p[:-1])/2; k=1-.00669437999014*np.sin(mean)**2
report['track_km']=float(np.hypot(np.diff(p)*6335.439/k**1.5,np.diff(b)*6378.137*np.cos(mean)/np.sqrt(k)).sum())
for lo,hi in [(27.3,28.1),(18,19)]:
    band=(lat[sl]>=lo)&(lat[sl]<=hi)
    def count(key):return sum(1 for i,j,*_ in data[key] if band[i] and 1.5<=z[j]<4)
    report[str(lo)+'-'+str(hi)+'N_1.5_to_4km']=dict(profiles=int(band.sum()),bins=int(band.sum()*((z>=1.5)&(z<4)).sum()),clear=count('clear'),dust=count('aerosol'))
(out/'track.json').write_text(json.dumps(data,separators=(',',':')))
section=dict(profile_count=len(indices),first=iso(seconds[0]),last=iso(seconds[-1]),
             first_lat_lon=data['path'][210][:2],last_lat_lon=data['path'][624][:2],
             spacecraft_altitude_km=[float(h[210:625].min()),float(h[210:625].max())],**report)
print(json.dumps(section,indent=2),flush=True)

# Compose a cartographic night view using NASA BMNG and Black Marble, not contemporaneous imagery.
Image.MAX_IMAGE_PIXELS=500000000
for name,url in images.items():sources[name]=get(raw/(name+'.jpg'),url)
m=Image.open(raw/'map.jpg')
m.draft('RGB',(5400,2700))
globalMap=m.resize((3600,1800),Image.Resampling.LANCZOS)
night=Image.open(raw/'night.jpg')
night.draft('L',(3600,1800))
globalLight=night.resize(globalMap.size,Image.Resampling.LANCZOS)
def colorize(terrain,light,dest):
    haze=light.filter(ImageFilter.GaussianBlur(3.4))
    result=Image.new('RGB',terrain.size)
    for start in range(0,terrain.height,128):
        box=(0,start,terrain.width,min(start+128,terrain.height))
        def strip(im):return np.asarray(im.crop(box),dtype=np.float32)
        rgb=strip(terrain)
        r,g,b=rgb.transpose(2,0,1)
        land=np.clip((g-b+9)/17,0,1)[...,None]
        sea=np.stack((4+.075*g,13+.35*g,25+.52*b),axis=2)
        earth=np.stack((10+.52*r,24+.62*g,35+.55*g),axis=2)
        col=land*earth+(1-land)*sea
        col+=strip(light)[...,None]*np.array([1.45,1.02,.52])+strip(haze)[...,None]*np.array([.55,.29,.09])
        result.paste(Image.fromarray(np.uint8(np.clip(col,0,255))),box)
    result.save(out/dest,quality=94,method=5)
colorize(globalMap,globalLight,'earth.webp')
# -84 to -54 E, 6 to 32 N. B1 covers -90..0 E and 0..90 N.
local=Image.open(raw/'map.jpg').crop((5760,3480,7560,5040))
lights=Image.open(raw/'lights.jpg').crop((1440,13920,8640,20160))
colorize(local.resize((3600,3120),Image.Resampling.LANCZOS),lights.resize((3600,3120),Image.Resampling.LANCZOS),'island.webp')
Path('manifest.json').write_text(json.dumps(dict(sources=sources,section=section,
    processing='See README.md and extract.py. All row indices are zero-based.',
    assets={p.name:hashlib.sha256(p.read_bytes()).hexdigest() for p in sorted(out.iterdir())}),indent=2)+'\n')
