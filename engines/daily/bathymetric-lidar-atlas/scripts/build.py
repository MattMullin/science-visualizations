"""Run from project root after fetch.py. All windows use zero-based column, row."""
from subset import *
import zipfile,hashlib,gzip,json,struct
from scipy.ndimage import gaussian_filter as blur
from rasterio.windows import Window
out=Path('data')
out.mkdir(exist_ok=True)
records={}
def record(url,name=None):
    p=get(url,name)
    if p.name not in records:
        records[p.name]=dict(url=url,bytes=p.stat().st_size,sha256=hashlib.file_digest(p.open('rb'),'sha256').hexdigest())
    return p
def gauge(id):
    url=f'https://api.tidesandcurrents.noaa.gov/mdapi/prod/webapi/stations/{id}/datums.json?units=metric'
    j=json.loads(record(url,str(id)+'.json').read_bytes())
    d={i['name']:i['value'] for i in j['datums']}
    return round(d['MSL']-d['NAVD88'],3),url
lake='https://api.tidesandcurrents.noaa.gov/api/prod/datagetter?product=hourly_height&application=atlas&begin_date=20210831&end_date=20210903&datum=IGLD&station=9087023&time_zone=gmt&units=metric&format=json'
levels=[float(v['v']) for v in json.loads(record(lake,'lake.json').read_bytes())['data'] if v['t'][:10] in ['2021-08-31','2021-09-03']]
assert len(levels)==48 and round(np.mean(levels),3)==177.024
keys=gauge(8724580)
cape=gauge(8447930)
noaaIDs=[48371,64845,66544,51268]
def geo(r):
    return dict(shape=r.shape,transform=list(r.transform)[:6],nodata=r.nodata,crs=r.crs.to_string(),bounds=list(r.bounds))
def grid(i,x,y,n):
    base=noaa+dirs[i]+'/'
    vrt=next(cache.glob(dirs[i][:-5]+'*m*EPSG*vrt'))
    record(base+vrt.name)
    with rio.open(vrt) as r:
        win=Window(x,y,n,n)
        tr=r.window_transform(win)
        files=[]
        for src in ET.parse(vrt).iter():
            dst=src.find('DstRect')
            if dst is None:continue
            box=Window(*(float(dst.get(k)) for k in ('xOff','yOff','xSize','ySize')))
            if rio.windows.intersect(box,win):files.append(src.findtext('SourceFilename').lstrip('./'))
        many([base+f for f in files])
        for f in files:
            with rio.open(record(base+f)) as tile:
                records[f].update(geo(tile))
                for row in range(0,tile.height,1024):
                    tile.read(1,window=Window(0,row,tile.width,min(1024,tile.height-row)))
        a=r.read(1,window=win,masked=True).filled(np.nan)
        assert a.shape==(n,n)
        a[a < -1000]=np.nan
        return [a],dict(vrt=vrt.name,inputs=files,offset=[x,y],transform=list(tr)[:6],crs=r.crs.to_string(),source=base+'index.html',metadata='https://www.fisheries.noaa.gov/inport/item/'+str(noaaIDs[i]))
def looe(x,y,n):
    files=[]
    for stem in ('LooeKey_IntersectPoints','2004_LooeKey_Lidar_Clip','2016_LooeKey_Lidar_Clip'):
        p=record(usgs+'data/'+stem+'.zip')
        files.append(p.name)
        with zipfile.ZipFile(p) as z:
            for name in z.namelist():
                if name.endswith(('.dbf','.tif','.prj','.txt')):z.extract(name,cache)
    db=cache/'LooeKey_IntersectPoints.dbf'
    with db.open('rb') as f:
        count,offset,size=struct.unpack('<IHH',f.read(12)[4:])
    assert size==96 and count==4086712
    rows=np.memmap(db,offset=offset,dtype=[('flag','S1'),('data','S19',(5,))],shape=count,mode='r')
    a=np.full((3,n,n),np.nan,np.float32)
    x0=455441.616799+x*2
    y0=2717837.9535-y*2
    for start in range(0,count,100000):
        block=rows[start:start+100000]
        assert (block['flag']==b' ').all()
        X,Y=block['data'][:,:2].astype(float).T
        u,v=np.rint([(X-x0)/2,(y0-Y)/2]).astype(int)
        ok=(u>=0)&(v>=0)&(u<n)&(v<n)
        a[:,v[ok],u[ok]]=block['data'][ok,2:].astype(float).T
    new,diff,old=a
    assert np.nanmax(abs(new-old-diff))<.0001
    for year,arr in [(2004,old),(2016,new)]:
        with rio.open(cache/f'{year}_LooeKey_Lidar_Clip.tif') as r:
            records[f'{year}_LooeKey_Lidar_Clip.zip'].update(geo(r))
            z=r.read(1,masked=True).filled(np.nan)
            u=np.floor((x0+2*np.arange(n)-r.transform.c)/r.res[0]).astype(int)
            v=np.floor((r.transform.f-y0+2*np.arange(n))/r.res[1]).astype(int)
            test=z[v[:,None],u]
            ok=np.isfinite(arr)
            agree=np.mean(abs(test[ok]-arr[ok])<.001)
            print(year,'agreement',agree)
            assert agree>.999
    return [new,old,diff],dict(inputs=files,offset=[x,y],transform=[2,0,x0-1,0,-2,y0+1],crs='EPSG:3724',source=usgs,metadata='https://doi.org/10.5066/P9JTOOMB')
def relief(z,step,gain):
    valid=np.isfinite(z).astype('f')
    h=np.nan_to_num(z)
    shade=0
    for sigma,weight in [(0.85,.48),(3,.32),(10,.20)]:
        smooth=blur(h,sigma)/np.maximum(blur(valid,sigma),1e-7)
        gy,gx=np.gradient(smooth)
        gx*=gain/step
        gy*=gain/step
        light=(.60*gx+.55*gy+.58)/np.sqrt(1+gx*gx+gy*gy)
        shade=shade+weight*(light-.58+np.clip((h-smooth)*gain/(sigma*step),-.7,.5)*.55)
    return np.where(valid,np.clip(np.rint(142+shade*136),0,255),0).astype('u1')
scenes=[]
def make(id,i,x,y,n,title,place,region,date,agency,spacing,crs,datum,water,reference,desc,lo,hi,gain,view):
    print(id,flush=True)
    arrays,info=grid(i,x,y,n) if i>=0 else looe(x,y,n)
    step=info['transform'][0]
    transform=rio.Affine(*info['transform'])
    t=pyproj.Transformer.from_crs(info['crs'],4326,always_xy=True)
    corners=[t.transform(*(transform*p)) for p in [(0,0),(n,0),(n,n),(0,n)]]
    lon,lat=t.transform(*(transform*(n/2,n/2)))
    dx=dy=step
    if i==1:
        geod=pyproj.Geod(ellps='GRS80')
        dx=geod.inv(lon,lat,lon+step,lat)[2]
        dy=geod.inv(lon,lat,lon,lat+step)[2]
    plane,waterURL=water
    info.update(id=id,n=n,title=title,place=place,region=region,date=date,agency=agency,spacing=spacing,horizontal=crs,datum=datum,plane=plane,waterURL=waterURL,reference=reference,description=desc,low=lo,high=hi,dx=dx,dy=dy,center=[lon,lat],corners=corners,view=view,layers=[])
    for j,z in enumerate(arrays):
        valid=np.isfinite(z)
        assert np.nanmin(z)>-100 and np.nanmax(z)<300
        print(j,valid.mean(),np.nanpercentile(z,[0,1,50,99,100]),lon,lat,dx,dy,flush=True)
        scale=1000 if j==2 else 100
        values=np.where(valid,np.rint(z*scale),-32768).astype('<i2')
        if j==2:
            values[(abs(z)<=.212)&valid]=0
        raw=values.tobytes()
        if j!=2:raw+=relief(z,dx,gain).tobytes()
        name=id+['','-2004','-change'][j]+'.bin.gz'
        payload=gzip.compress(raw,compresslevel=6,mtime=0)
        (out/name).write_bytes(payload)
        info['layers'].append(dict(file=name,bytes=len(payload),sha256=hashlib.sha256(payload).hexdigest(),min=float(np.nanmin(z)),max=float(np.nanmax(z)),samples=int(valid.sum()),scale=scale))
    scenes.append(info)
navd='NAVD88 · GEOID12B'
keyref='Regional MSL proxy from Key West station 8724580, 1983–2001. The station’s 1.662 m MSL minus 1.928 m NAVD88 gives −0.266 m.'
make('dry',0,8100,10750,1536,'Dry Tortugas','Garden Key & Bush Key','Florida','14–23 Mar 2015','NOAA NGS','1 m','NAD83 / UTM 17N',navd,keys,keyref,'Follow the hexagonal footprint of Fort Jefferson east along the narrow sand bridge to Bush Key.',-7,2,7,[.49,.49,-16,54,1.15])
make('looe',-1,1040,755,1024,'Looe Key','Outer reef','Florida','Dec 2004 · Jul–Nov 2016','USGS · USACE · NOAA','2 m pairs','NAD83(NSRS2007) / UTM 17N',navd,keys,keyref,'Compare the reef crest and the channels on its seaward slope at the same USGS sample locations.',-18,0,8,[.51,.53,13,48,1.05])
make('maui',1,28380,43820,1792,'Maui','Mākena · Puʻu Ōlaʻi','Hawaiʻi','16 Oct – 25 Nov 2013','USACE NCMP','1 m nominal','NAD83(PA11) geographic','LMSL',(0,''),'Zero is local mean sea level in the distributed DEM. The source reports a −0.601 m local adjustment, already applied.','Trace the flank of Puʻu Ōlaʻi from its summit to the submerged slopes off Mākena.',-40,100,2.45,[.46,.50,-28,49,1.08])
make('bear',2,6340,10,1280,'Sleeping Bear Dunes','North Manitou Island','Michigan','31 Aug & 3 Sep 2021','NOAA · Woolpert · NV5','2 m','NAD83(2011) / UTM 16N','NAVD88 · GEOID18',(177,lake),'Illustrative +177 m NAVD88 plane. Ludington station 9087023 averaged 177.024 m IGLD85 over both flight days (48 hourly values, UTC). Rounded for context with no local datum conversion.','Curved ridges fan out from the southern tip of North Manitou Island into Lake Michigan.',154,230,5,[.48,.40,14,49,1.15])
for id,x,y,n,title,place,desc,view in [('vineyard',28860,11750,1664,'Martha’s Vineyard','Edgartown Harbor','Two hooked shorelines mark the entrance to Edgartown Harbor, across from Chappaquiddick Island.',[.49,.48,18,58,1.07]),('nantucket',67400,12370,1408,'Nantucket','Great Point','The northern tip of Great Point bends toward the shoals of Nantucket Sound.',[.49,.50,-22,55,1.12])]:
    make(id,3,x,y,n,title,place,'Massachusetts','4 Oct – 1 Nov 2016','NOAA NGS','1 m','NAD83(2011) / UTM 19N',navd,cape,'Regional MSL proxy from Woods Hole station 8447930, 1983–2001. The station’s 1.096 m MSL minus 1.212 m NAVD88 gives −0.116 m.',desc,-8,12,5,view)
(out/'atlas.json').write_text(json.dumps(scenes,ensure_ascii=False,indent=2),encoding='utf8')
(out/'sources.json').write_text(json.dumps(dict(attribution='NOAA Office for Coastal Management, NGS, USACE JALBTCX, NOAA CO-OPS and USGS Yates et al. (2019), doi:10.5066/P9JTOOMB. Federal public data. Credit providers and retain source limitations. Not for navigation.',commands=['python scripts/fetch.py','python scripts/build.py'],files=records),indent=2),encoding='utf8')
