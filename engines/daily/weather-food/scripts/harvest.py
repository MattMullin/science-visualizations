"""Read archived NASS Crop Progress and the NASS annual survey mirror."""
from downloads import json,Path,datetime
import re,sys
sys.path.insert(0,'cache/deps')
import duckdb
records=json.loads(Path('data/ag-downloads.json').read_text())
frames=[]
for p in sorted(Path('cache/usda').glob('2012-*.txt')):
    report=p.read_text(encoding='latin1')
    table=report.split('Corn Condition - Selected States: Week Ending ')[1]
    end=datetime.strptime(table.splitlines()[0].strip(),'%B %d, %Y').date()
    values={}
    for k,label in [('17','Illinois'),('19','Iowa'),('US','18 States')]:
        row=re.search('^'+label+r'\s*\.*:\s*(.*)$',table,re.MULTILINE)[1].split()
        # In this table the dash denotes zero, covered by the row-total test.
        parts=[int(x) if x!='-' else 0 for x in row]
        assert len(parts)==5 and sum(parts)==100
        values[k]=parts[-2]+parts[-1]
    frames.append(dict(date=str(end),published=p.stem,good=values,url=records[p.as_posix()]['url']))
keys=['17','19']+[c['id'] for c in json.loads(Path('data/counties.json').read_text())['features']]
annual={k:{str(y):{'yield':None,'acres':None} for y in [2011,2012]} for k in keys}
for filename,field,criteria in [('yield','yield',"unit='BU / ACRE' and not per_planted_acre"),('area_production','acres',"unit='ACRES' and statistic='area_harvested'")]:
    rows=duckdb.sql(f"""
      select case when agg_level='STATE' then state_fips else county_fips end as fips,year,value,value_flag
      from 'cache/usda/{filename}.parquet'
      where commodity='CORN' and class='ALL CLASSES' and practice='ALL PRODUCTION PRACTICES'
      and utilization='GRAIN' and state_fips in ('17','19') and not is_other_counties
      and agg_level in ('STATE','COUNTY') and year in (2011,2012) and {criteria}
    """).fetchall()
    seen=set()
    for k,y,v,flag in rows:
        assert k in annual and (k,y) not in seen
        seen.add((k,y))
        a=annual[k][str(y)]
        if flag:a[field+'Flag']=flag
        elif v is not None:a[field]=v
    print(field,len(rows))
for record in annual.values():
    for a in record.values():
        if a['yield'] is None or a['acres'] is None:a['status']='Flagged or unavailable as a separate estimate in the annual extract. No redistribution of Other Counties.'
source={'url':'https://huggingface.co/datasets/Project-AgML/usda_nass_crop_statistics/tree/0773bd22d8507b0029e4ed27e4e05faa3c2fbad2','title':'USDA NASS survey via AgML, 2026 snapshot, CC0. Source URLs and retrieval timestamps in ag-downloads.json.',
'series':'Annual yield.parquet bu per harvested acre and area_production.parquet harvested acres, corn for grain all practices, no aggregated Other Counties. Weekly NASS Crop Progress % good + excellent from Corn Condition tables in original dated releases. US represents the 18 selected states, acreage weighted.'}
Path('data/land.json').write_text(json.dumps(dict(source=source,frames=frames,annual=annual),separators=(',',':')))
