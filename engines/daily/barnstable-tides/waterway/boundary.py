"""Derive the open-bay boundary from NOAA astronomical predictions. No measured water levels."""
from pathlib import Path
import datetime as dt,hashlib,json,subprocess,numpy as np
t0=dt.datetime(2026,12,22,3)
def secs(s):return (dt.datetime.fromisoformat(s)-t0).total_seconds()
def read(p):return json.loads(Path(p).read_bytes())['predictions']
def sha(p):return hashlib.sha256(Path(p).read_bytes()).hexdigest()
url='https://api.tidesandcurrents.noaa.gov/api/prod/datagetter?application=BarnstableTide&station=8443970&product=predictions&datum=MLLW&time_zone=gmt&units=metric&interval=6&format=json&begin_date=20261221&end_date=20261226'
if not Path('boston.json').exists():subprocess.run(['curl','-fsSL','--retry','3',url,'-o','boston.json'],check=True)
b=read('boston.json')
time=np.array([secs(a['t']) for a in b])
z=np.array([float(a['v']) for a in b])
assert np.all(np.diff(time)==360)
events=[(secs(a['t']),float(a['v']),660 if a['type']=='H' else 1800) for a in read('predictions.json') if -86400<=secs(a['t'])<400000]
height=[];end=secs('2026-12-25T05:00:00')
times=list(range(0,int(end)+1,60))
for t in times:
 a=next(i for i,row in enumerate(events) if row[0]>t)
 t1,z1,d1=events[a-1];t2,z2,d2=events[a]
 ratio=(t-t1)/(t2-t1)
 lo,mid,hi=np.interp([t1-d1,t1-d1+ratio*(t2-d2-t1+d1),t2-d2],time,z)
 assert max(abs(lo-z1),abs(hi-z2))<.1
 height.append(round(z1+(z2-z1)*np.clip((mid-lo)/(hi-lo),0,1)-1.732,5))
Path('forcing.json').write_text(json.dumps(dict(startUTC=t0.isoformat()+'Z',seconds=end,times=times,levels=height,units='metres NAVD88',referenceURL=url,referenceSHA=sha('boston.json'),localSHA=sha('predictions.json'))))
print(end,height[0],min(height),max(height))
