"""Independent checks of extracted observations, clocks, crosswalk and report vintages."""
from downloads import Path,json,get,datetime,timezone,hashlib,timedelta,date
from statistics import mean
def load(key):return json.loads(Path('data/'+key+'.json').read_text(encoding='utf-8-sig'))
land,markets,drought,weather,counties=[load(k) for k in ['land','markets','drought','weather','counties']]
point='https://power.larc.nasa.gov/api/temporal/daily/point?parameters=T2M_MAX,PRECTOTCORR,GWETROOT&community=AG&latitude=40&longitude=-90&start=20120702&end=20120708&format=JSON&time-standard=LST'
name,record=get(('cache/point.json',point))
check=json.loads(Path(name).read_text())
assert check['header']['time_standard']=='LST'
params=check['properties']['parameter']
idx=weather['lat'].index(40)*len(weather['lon'])+weather['lon'].index(-90)
f=next(w for w in weather['frames'] if w['date']=='2012-07-08')
expected=[sum(x>=35 for x in params['T2M_MAX'].values()),sum(params['PRECTOTCORR'].values()),mean(params['GWETROOT'].values())]
actual=[f[k][idx] for k in ['heat','rain','wet']]
print('July 2-8 LST 40N 90W API and Zarr',expected,actual)
assert all(abs(a-b)<=tol for a,b,tol in zip(actual,expected,[0,0.06,0.006]))
assert len(weather['frames'])==len(land['frames'])==len(drought['frames'])==14
for i,(w,l,d) in enumerate(zip(weather['frames'],land['frames'],drought['frames'])):
    end=date(2012,6,3)+timedelta(weeks=i)
    assert w['date']==l['date']==str(end)
    assert d['date']==str(end-timedelta(days=5))
    assert l['published']==str(end+timedelta(days=1+(i==13)))
    for k,limit in [('heat',7),('wet',1),('rain',2000)]:
        for key in [k,k+'Normal']:
            assert len(w[key])==len(weather['lat'])*len(weather['lon'])
            assert all(v is None or (0<=v<=limit and (key!='heat' or v==int(v))) for v in w[key])
    assert all(0<=v<=100 for v in d['severe'].values())
for i,us,il,ia in [(0,72,66,75),(9,23,4,16)]:
    values=land['frames'][i]['good']
    assert [values[k] for k in ['US','17','19']]==[us,il,ia]
assert land['frames'][8]['good']['US']==markets['release']['goodPctJuly29']==24
assert len(counties['features'])==201
missing={y:[c['id'] for c in counties['features'] if land['annual'][c['id']][y]['yield'] is None] for y in ['2011','2012']}
assert [len(v) for v in missing.values()]==[5,12]
assert [markets['annual'][y]['price'] for y in ['2011','2012']]==[6.22,6.89]
assert markets['frames'][7]==dict(date='2012-08',price=7.63)
print('Missing counties',missing)
result={'compiledUTC':datetime.now(timezone.utc).isoformat(),'case':'Weather → Food · Iowa and Illinois · 2012','weather':weather.get('source'),'land':land.get('source'),'drought':drought['source'],'markets':markets['source'],'vintage':markets['release'],'missingYieldFips':missing,
'calendar':'Daily NASA POWER local solar time, trailing weeks through Sundays. USDM valid on prior Tuesdays. Crop conditions by Sunday, annual yields by harvest year. National ERS prices by month. Marketing years start in September.',
'geometry':'Census 2018 cartographic boundaries via us-atlas 3.0.1, 1:10m. Two-state pilot. No cropland weighting. USDM D2 or worse as a percent of mapped area, calculated before display simplification.',
'links':{'ERS attribution':'https://www.ers.usda.gov/data-products/charts-of-note/76883','ERS marketing years':'https://www.ers.usda.gov/amber-waves/2014/november/higher-corn-returns-changes-corn-farm-dynamics','NASS':'https://www.nass.usda.gov/Quick_Stats/','NASA POWER':'https://registry.opendata.aws/nasa-power/'},
'checks':{'NASApoint':{'independentAPI':expected,'extracted':actual,'units':['days >=35 C','mm','fraction']},'USDM':load('usdm-check')},
'inputs':{**load('downloads'),**load('ag-downloads'),name:record},
'outputs':{f.name:hashlib.sha256(f.read_bytes()).hexdigest() for f in Path('data').glob('*.json') if f.name!='manifest.json'}}
result['weeklyReleases']=[dict(date=f['date'],published=f['published'],url=f['url']) for f in land['frames']]
result['mapDates']=[dict(valid=f['date'],file=f['source']) for f in drought['frames']]
if Path('qa/review-data.json').exists():
    result['checks']['independentReview']=json.loads(Path('qa/review-data.json').read_text())
Path('data/manifest.json').write_text(json.dumps(result,indent=2,ensure_ascii=False),encoding='utf8')
