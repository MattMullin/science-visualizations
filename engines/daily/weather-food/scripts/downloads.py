"""Download only the 14 weekly USDM cut dates, one ERS file and static assets."""
from datetime import date,timedelta,datetime,timezone
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
import os, subprocess, hashlib, json
os.chdir(Path(__file__).resolve().parents[1])
for d in ['vendor','cache','data']: Path(d).mkdir(exist_ok=True)
dates=[(date(2012,5,29)+timedelta(weeks=i)).strftime('%Y%m%d') for i in range(14)]
links={f'cache/{day}.zip':f'https://droughtmonitor.unl.edu/Data/shapefiles_m/USDM_{day}_M.zip' for day in dates}
cdn='https://cdn.jsdelivr.net/npm/'
links.update({'cache/us.json':cdn+'us-atlas@3.0.1/counties-10m.json',
 'cache/ers.csv':'https://www.ers.usda.gov/media/5766/feed-grains-yearbook-tables-all-years.csv?v=22050',
 'vendor/d3.min.js':cdn+'d3@7.9.0/dist/d3.min.js',
 'vendor/d3-LICENSE.txt':cdn+'d3@7.9.0/LICENSE',
 'vendor/atlas-LICENSE.txt':cdn+'us-atlas@3.0.1/LICENSE'})
for family in ('newsreader','inter'):
    base=cdn+'@fontsource-variable/'+family+'@5/'
    links[f'vendor/{family}-OFL.txt']=base+'LICENSE'
    for style in (['normal','italic'] if family=='newsreader' else ['normal']):
        key=family+('-italic' if style=='italic' else '')
        links['vendor/'+key+'.woff2']=base+'files/'+family+'-latin-wght-'+style+'.woff2'
def get(item):
    dest,url=item
    p=Path(dest)
    if not p.exists():
        temp=p.with_suffix('.part')
        subprocess.run(['curl.exe' if os.name=='nt' else 'curl','--retry','3','--max-time','90','-fsSL',url,'-o',str(temp)],check=True)
        temp.replace(p)
    print(dest,p.stat().st_size,flush=True)
    return dest,{'url':url,'retrieved':datetime.fromtimestamp(p.stat().st_mtime,timezone.utc).isoformat(),'sha256':hashlib.sha256(p.read_bytes()).hexdigest()}
if __name__=='__main__':
    with ThreadPoolExecutor(4) as pool: downloads=dict(pool.map(get,links.items()))
    Path('data/downloads.json').write_text(json.dumps(downloads,indent=2))
