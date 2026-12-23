"""Independent checks on raw source files, dates, units and the browser-facing data files.
Run from the project directory after fetching original records.
"""
from datetime import date,timedelta,datetime
import json,re,csv
from pathlib import Path
def read(k): return json.loads(Path(k).read_text(encoding='utf-8-sig'))
def data(k): return read('data/'+k+'.json')
def check():
    info={}
    with open('cache/ers.csv',encoding='utf-8-sig') as handle:
        rows=[r for r in csv.DictReader(handle) if r['commodity']=='Corn' and r['geography']=='United States' and r['year'] in ('2011','2012','2013')]
    m=data('markets')
    for i,r in enumerate(m['frames']):
        year,month=2012+i//12,i%12+1
        assert r['date']==f'{year}-{month:02}'
        matches=[x for x in rows if x['table_name'].startswith('Table 9--') and x['timeperiod']==date(year,month,1).strftime('%b') and int(x['year'])==year]
        assert len(matches)==1 and matches[0]['unit']=='Dollars per bushel' and float(matches[0]['amount'])==r['price']
    assert len(m['frames'])==20
    for y,p in [(2011,6.22),(2012,6.89)]:
        assert float(next(x['amount'] for x in rows if x['table_name'].startswith('Table 1--') and x['attribute']=='Price received by farmers' and x['timeperiod']=='Marketing year Sep-Aug' and int(x['year'])==y))==m['annual'][str(y)]['price']==p
    assert round(m['annual']['2012']['ending'])==821 and round(m['annual']['2012']['dec1']/1000,2)==8.03
    release=' '.join(Path('cache/nass.html').read_text(encoding='utf8',errors='ignore').split())
    for phrase in ['10.8 billion bushels, 13 percent below','123.4 bushels per acre, down from 147.2','July 29, only 24 percent','compared to 62 percent','down 17 percent from 2011','8.03 billion bushels']:
        assert phrase in release,phrase
    assert m['release']['yieldBuAc']=={'2011':147.2,'2012':123.4}
    info['ERS months checked']=len(m['frames'])
    info['NASS Jan 11 2013 release']='pass'
    differences=[]
    d=data('drought')['frames']
    for state in ('17','19'):
        with open('cache/usdm'+state+'.txt',encoding='utf-8-sig') as handle:
            stats={r['MapDate']:float(r['D2']) for r in csv.DictReader(handle)}
        for i,f in enumerate(d):
            dt=date(2012,5,29)+timedelta(weeks=i)
            assert dt.isoformat()==f['date']
            assert len(f['severe'])==203 and all(0<=v<=100 for v in f['severe'].values())
            differences.append(abs(stats[dt.strftime('%Y%m%d')]-f['severe'][state]))
    assert max(differences)<.021 and len(differences)==28
    info['USDM state comparisons']=len(differences)
    info['USDM maximum absolute discrepancy (percentage points)']=round(max(differences),2)
    observations=[]
    for i,report in enumerate(sorted(Path('cache/usda').glob('*.txt'))):
        txt=report.read_text(encoding='latin1').split('Corn Condition - Selected States: Week Ending ')[1]
        dt=date(2012,6,3)+timedelta(weeks=i)
        assert datetime.strptime(txt.splitlines()[0].strip(),'%B %d, %Y').date()==dt
        assert date.fromisoformat(report.stem)==dt+timedelta(days=2 if i==13 else 1)
        def good(name):
            line=next(r for r in txt.splitlines() if r.startswith(name+' '))
            arr=[int(x) if x!='-' else 0 for x in line.split(':')[1].split()]
            assert sum(arr)==100
            return sum(arr[-2:])
        values={'US':good('18 States'),'17':good('Illinois'),'19':good('Iowa')}
        if i==8: assert values['US']==24 and good('Previous year')==62
        observations.append((dt.isoformat(),report.stem,values))
    assert len(observations)==14
    info['Weekly NASS reports parsed']=len(observations)
    if Path('data/land.json').exists():
        land=data('land')
        assert len(land['frames'])==14
        for (dt,p,v),f in zip(observations,land['frames']):
            assert f['date']==dt and f['published']==p and all(f['good'][k]==v[k] for k in v)
        info['Corn condition observations verified']=42
        for state,values in [('17',[157,105]),('19',[172,137])]:
            assert [land['annual'][state][yr]['yield'] for yr in ('2011','2012')]==values
        for f in data('counties')['features']:
            assert f['id'] in land['annual']
        info['County keys verified']=201
    if Path('data/weather.json').exists():
        wx=data('weather');raw=read('cache/point.json')
        assert raw['header']['time_standard']=='LST'
        keys=['T2M_MAX','PRECTOTCORR','GWETROOT']
        assert [raw['parameters'][k]['units'] for k in keys]==['C','mm/day','1']
        t,r,s=[list(raw['properties']['parameter'][k].values()) for k in keys]
        lon,lat=raw['geometry']['coordinates'][:2]
        n=wx['lat'].index(lat)*len(wx['lon'])+wx['lon'].index(lon)
        assert len(wx['frames'])==14
        for i,f in enumerate(wx['frames']):
            assert f['date']==(date(2012,6,3)+timedelta(weeks=i)).isoformat()
            for key,top in [('heat',7),('rain',3000),('wet',1)]:
                for col in (key,key+'Normal'):
                    assert len(f[col])==len(wx['lon'])*len(wx['lat'])
                    assert all(v==None or 0<=v<=top for v in f[col])
        ref=[sum(x>=35 for x in t),sum(r),sum(s)/len(s)]
        result=[wx['frames'][5][k][n] for k in ['heat','rain','wet']]
        assert all(abs(a-b)<tol for a,b,tol in zip(ref,result,[.001,.06,.006])),(ref,result)
        info['POWER API July 2–8 2012 LST, 40 N 90 W [hot days, rainfall mm, mean fraction]']=result
        endpoint='https://power.larc.nasa.gov/api/temporal/daily/point?parameters=T2M_MAX,PRECTOTCORR,GWETROOT&community=AG&latitude=40&longitude=-90&start=19810702&end=20100708&format=JSON&time-standard=LST'
        if not Path('qa/review-normal.json').exists():
            import urllib.request
            urllib.request.urlretrieve(endpoint,'qa/review-normal.json')
        baseline=read('qa/review-normal.json')
        assert baseline['header']['time_standard']=='LST'
        def values(key):
            a=[baseline['properties']['parameter'][key][f'{yr}070{day}'] for yr in range(1981,2011) for day in range(2,9)]
            assert len(a)==210 and -999 not in a
            return a
        t,r,s=map(values,keys)
        ref=[sum(x>=35 for x in t)/30,sum(r)/30,sum(s)/210]
        result=[wx['frames'][5][k+'Normal'][n] for k in ['heat','rain','wet']]
        info['1981–2010 July 2–8 LST normal check']={'URL':endpoint,'API':ref,'app':result}
        assert all(abs(a-b)<tol for a,b,tol in zip(ref,result,[.006,.06,.006])),(ref,result)
    print(json.dumps(info,indent=2))
    if Path('data/weather.json').exists() and Path('data/land.json').exists():
        Path('qa/review-data.json').write_text(json.dumps(info,indent=2))
if __name__=='__main__':check()
