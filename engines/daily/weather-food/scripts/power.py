"""Compact POWER Zarr subset. Extract without materializing the global cube."""
from downloads import get,json,Path,date,ThreadPoolExecutor,timedelta
import numpy as np
import zarr
url='https://nasa-power.s3.us-west-2.amazonaws.com/merra2/temporal/power_merra2_daily_temporal_lst.zarr/'
variables={'T2M_MAX':('heat','C'),'PRECTOTCORR':('rain','mm/day'),'GWETROOT':('wet','1')}
def fetch(key):
    p=Path('cache/nasa')/key
    p.parent.mkdir(exist_ok=True,parents=True)
    return get((p.as_posix(),url+key))
with ThreadPoolExecutor(4) as pool:
    files=dict(pool.map(fetch,['.zmetadata','lat/0','lon/0','time/0']))
    z=zarr.open_consolidated('cache/nasa',mode='r')
    assert z.attrs['time_standard']=='Local Solar Time (LST)' and z.attrs['version']=='POWER Version 10.0.0'
    assert z.time.attrs['units']=='days since 1980-12-31 00:00:00' and np.array_equal(z.time[:11600],np.arange(11600))
    assert z.lon[133]==-96.875 and z.lat[253]==36.5
    for name,(key,unit) in variables.items():
        assert z[name].attrs['units']==unit and z[name].chunks==(5844,15,15)
    files.update(pool.map(fetch,[f'{v}/{t}.{r}.{c}' for v in variables for t in [0,1] for r in [16,17] for c in [8,9]]))
ends=[date(2012,6,3)+timedelta(weeks=i) for i in range(14)]
frames=[{'date':str(d)} for d in ends]
def flatten(a):
    return [round(float(v),5) if np.isfinite(v) else None for v in a.ravel()]
for name,(key,unit) in variables.items():
    # Undo small binary rounding errors introduced by POWER's fixed-scale codec.
    cube=np.round(z[name][:11600,253:269,133:150].astype(float),2)
    assert z[name].attrs['significant_digits']==2
    cube[(cube<z[name].attrs['valid_min'])|(cube>z[name].attrs['valid_max'])]=np.nan
    for end,f in zip(ends,frames):
        samples=[]
        for y in [*range(1981,2011),2012]:
            i=(end.replace(year=y)-date(1980,12,31)).days
            week=cube[i-6:i+1]
            if key=='heat':v=np.where(np.isfinite(week),week>=35,np.nan).sum(axis=0)
            elif key=='rain':v=week.sum(axis=0)
            else:v=week.mean(axis=0)
            samples.append(v)
        f[key]=flatten(samples[-1])
        f[key+'Normal']=flatten(np.mean(samples[:-1],axis=0))
source={'title':'NASA POWER version 10.0.0 daily MERRA-2 · local solar time','url':url+'.zmetadata',
 'units':{'heat':'count of days T2M_MAX >= 35 C','rain':'sum of daily PRECTOTCORR mm/day, in mm','wet':'mean GWETROOT, relative saturation fraction'},
 'processing':'Native cells at centers in lat and lon. Flattened row-major from southwest eastward. Seven local solar days through date inclusive. Normal is mean of 30 same-calendar weeks in 1981–2010. Require all days, all years. No resampling or crop weights.',
 'inputs':files}
Path('data/weather.json').write_text(json.dumps({'lat':z.lat[253:269].tolist(),'lon':z.lon[133:150].tolist(),'source':source,'frames':frames},allow_nan=False,separators=(',',':')))
print('Heat by week, central Illinois', [f['heat'][6*17+12] for f in frames])
