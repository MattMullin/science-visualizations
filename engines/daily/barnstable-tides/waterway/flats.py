"""Reproducible low-water reference for the Barnstable viewer. Native Sentinel SCL, no inferred depths."""
import json,hashlib,subprocess
from pathlib import Path
from datetime import datetime,timezone
import numpy as np,rasterio as rio
from rasterio.windows import Window
from PIL import Image,ImageFilter
ids=['S2B_19TCG_20250602_0_L2A','S2C_19TCG_20250816_0_L2A','S2C_19TCG_20260423_0_L2A']
events=[(datetime.fromisoformat(r['t']).replace(tzinfo=timezone.utc),float(r['v'])) for r in json.load(open("predictions.json"))["predictions"] if r['type']=='L']
rows=[];water=[]
for id in ids:
 dt=id.split('_')[2]
 root=f'https://sentinel-cogs.s3.us-west-2.amazonaws.com/sentinel-s2-l2a-cogs/19/T/CG/{dt[:4]}/{int(dt[4:6])}/{id}/'
 item=json.loads(subprocess.check_output(['curl','-fsSL','--retry','2',root+id+'.json']))
 time=datetime.fromisoformat(item['properties']['datetime'])
 diff,lo,level=min((abs((time-s).total_seconds()),s,h) for s,h in events)
 assert diff<16*60
 meta=dict(id=id,stac=root+id+'.json',captured=time.isoformat(),noaaLowUTC=lo.isoformat(),noaaLow_mMLLW=level)
 with rio.Env(GDAL_DISABLE_READDIR_ON_OPEN='EMPTY_DIR',CPL_VSIL_CURL_ALLOWED_EXTENSIONS='.tif',GDAL_HTTP_TIMEOUT='30',GDAL_HTTP_MAX_RETRY='2'):
  for name,step,h in [('SCL',20,358),('TCI',10,717)]:
   if name=='TCI' and id!=ids[1]:continue
   with rio.open(root+name+'.tif') as r:
    assert r.crs.to_epsg()==32619 and r.res==(step,step)
    row,col=r.index(380400,4623760)
    win=Window(col,row,20480//step,h)
    assert r.window_bounds(win)==(380400,4623760-step*h,400880,4623760)
    a=r.read(window=win)
    meta[name]=dict(source=root+name+'.tif',window=list(win.flatten()),sha256Bands=hashlib.sha256(a.tobytes()).hexdigest())
    if name=='TCI':Image.fromarray(a.transpose(1,2,0)).save('august.jpg',quality=94,subsampling=0)
    else:
     water.append(a[0]==6)
     meta['class6CellsEast']=int(water[-1][130:210,710:825].sum())
 rows.append(meta)
votes=np.sum(water,axis=0)
Image.fromarray(np.where(votes>=2,255,0).astype('uint8')).filter(ImageFilter.GaussianBlur(1.4)).save('flats-mask.png')
info=dict(scenes=rows,credit='Contains modified Copernicus Sentinel data (2025, 2026). Sentinel-2 L2A COGs via AWS Open Data.',crs='WGS 84 / UTM zone 19N, EPSG:32619',eastBounds=[394600,4619560,396900,4621160],eastPixels=9200,consensusEast=int((votes[130:210,710:825]>=2).sum()),method='Class 6 on at least two of three 20 m SCL scenes near predicted low water. Historical wet-flat indication only, not a present shoreline or depth. The 10 m August TCI is displayed separately. UTM grid alignment approximate to within a source pixel.',files={p:hashlib.sha256(Path(p).read_bytes()).hexdigest() for p in ['august.jpg','flats-mask.png']})
Path('flats.json').write_text(json.dumps(info,indent=2),'utf8')
print(info['consensusEast'],[m['class6CellsEast'] for m in rows])
