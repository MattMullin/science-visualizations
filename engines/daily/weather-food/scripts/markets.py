"""Validate map overlays with the USDM state series, then extract revised ERS tables."""
from downloads import get,Path,json
import csv,calendar
meta=json.loads(Path('data/downloads.json').read_text())
def download(name,url):
    k,m=get((name,url))
    meta[k]=m
    return Path(name)
reports={}
drought=json.loads(Path('data/drought.json').read_text())
for state in ['17','19']:
    url='https://usdmdataservices.unl.edu/api/StateStatistics/GetDroughtSeverityStatisticsByAreaPercent?aoi='+state+'&startdate=5/29/2012&enddate=8/28/2012&statisticsType=1'
    path=download('cache/usdm'+state+'.txt',url)
    text=path.read_text(encoding='utf-8-sig')
    if text.lstrip().startswith('['):
        official={i['mapDate'][:10]:float(i['d2']) for i in json.loads(text)}
    else:
        official={i['ValidStart']:float(i['D2']) for i in csv.DictReader(text.splitlines())}
    diffs=[abs(f['severe'][state]-official[f['date']]) for f in drought['frames']]
    reports[state]={'official':official,'maxDifferencePercentagePoints':round(max(diffs),3),'url':url}
    print(state,reports[state])
    assert len(diffs)==14 and max(diffs)<0.5
Path('data/usdm-check.json').write_text(json.dumps(reports,indent=2))
nass='https://www.nass.usda.gov/newsroom/archive/2013/01-11-2013'
release=download('cache/nass.html',nass).read_text(encoding='utf8',errors='ignore')
release=' '.join(release.split())
for v in ['10.8 billion','13 percent','123.4','147.2','24 percent','62 percent','8.03 billion','17 percent']:
    assert v in release,v
bench={'url':nass,'date':'2013-01-11','yieldBuAc':{'2011':147.2,'2012':123.4},'productionBillionBu':10.8,'productionChangePct':-13,'goodPctJuly29':24,'goodPctPriorYear':62,'stocksBillionBuDec1':8.03,'stocksChangePct':-17}
annual={'2011':{},'2012':{}}
frames=[]
with open('cache/ers.csv',encoding='utf-8-sig',newline='') as f:
    for row in csv.DictReader(f):
        if row['commodity']!='Corn' or row['geography']!='United States':continue
        y=row['year']
        table=row['table_name'].split('--')[0]
        period=row['timeperiod']
        attr=row['attribute']
        if table=='Table 9' and row['frequency']=='Monthly' and y in ('2012','2013'):
            assert row['unit']=='Dollars per bushel' and attr=='Price received by farmers'
            date=f'{y}-{list(calendar.month_abbr).index(period):02}'
            if date<='2013-08':frames.append({'date':date,'price':float(row['amount']) if row['amount'] else None})
        if y not in annual: continue
        if table=='Table 1' and period=='Marketing year Sep-Aug':
            for key,name,unit in [('price','Price received by farmers','Dollars per bushel'),('yield','Yield per harvested acre','Bushels per acre'),('harvested','Area harvested for grain','Million acres'),('production','Production','Million bushels')]:
                if attr==name:
                    assert row['unit']==unit
                    annual[y][key]=float(row['amount'])
        if table=='Table 4' and attr=='Ending stocks':
            assert row['unit']=='Million bushels'
            if period=='Marketing year Sep-Aug':annual[y]['ending']=float(row['amount'])
            if period=='Marketing year Q1 Sep-Nov':annual[y]['dec1']=float(row['amount'])
frames.sort(key=lambda f:f['date'])
assert len({f['date'] for f in frames})==len(frames)==20
assert [a['price'] for a in annual.values()]==[6.22,6.89] and round(annual['2012']['ending'])==821
assert round(annual['2012']['dec1']/1000,2)==8.03
source={'url':'https://www.ers.usda.gov/data-products/feed-grains-database/feed-grains-yearbook-tables','vintage':'Historical revised series, see downloads.json for retrieval and file checksum','tables':'USDA ERS Feed Grains Yearbook. U.S. corn. Table 9 monthly prices received by farmers USD/bu calendar months. Table 1 marketing years starting September: price USD/bu, yield bu/ac, harvested million acres, production million bu. Table 4 Q1 close (Dec 1) and year-end stocks million bu.'}
Path('data/markets.json').write_text(json.dumps(dict(source=source,frames=frames,annual=annual,release=bench),indent=2))
Path('data/downloads.json').write_text(json.dumps(meta,indent=2))
print(annual,frames)
