"""Local NASS archive and frozen AgML mirror for annual records."""
from downloads import get,date,timedelta,json,Path,ThreadPoolExecutor
import re
Path('cache/usda').mkdir(exist_ok=True)
revision='0773bd22d8507b0029e4ed27e4e05faa3c2fbad2'
def report(i):
    day=(date(2012,6,4)+timedelta(weeks=i,days=int(i==13))).isoformat()
    site='https://esmis.nal.usda.gov'
    k,m=get(('cache/usda/'+day+'.html',site+'/publication/crop-progress/'+day))
    link=re.search(r'href="([^"]+\.txt)"',Path(k).read_text(encoding='utf8')).group(1)
    return get(('cache/usda/'+day+'.txt',site+link if link.startswith('/') else link))
if __name__=='__main__':
    with ThreadPoolExecutor(3) as pool: meta=dict(pool.map(report,range(14)))
    for name in ['area_production','yield']:
        path=name+'.parquet'
        k,m=get(('cache/usda/'+path,'https://huggingface.co/datasets/Project-AgML/usda_nass_crop_statistics/resolve/'+revision+'/parquet/'+path))
        meta[k]=m
    Path('data/ag-downloads.json').write_text(json.dumps(meta,indent=2))
