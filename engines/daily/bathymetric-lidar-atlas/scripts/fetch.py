import concurrent.futures as cf,subprocess,re,sys
from pathlib import Path
cache=Path('cache')
cache.mkdir(exist_ok=True)
noaa='https://noaa-nos-coastal-lidar-pds.s3.us-east-1.amazonaws.com/dem/'
usgs='https://coastal.er.usgs.gov/data-release/doi-P9JTOOMB/'
dirs=['FL_DryTortugas_NGS_DEM_2015_6212','USACE_Maui_HI_LMSL_DEM_2013_9337','MI_SlpBear_DEM_2021_9449','NGS_MA_marthasvineyard_nantucket_DEM_2016_8461']
def get(url,name=None):
    p=cache/(name or url.split('/')[-1])
    if not p.exists():
        tmp=str(p)+'.part'
        subprocess.run(['curl','-fsSL','--retry','3','--max-time','240',url,'-o',tmp],check=True)
        Path(tmp).replace(p)
        print(p,p.stat().st_size,flush=True)
    return p
def many(urls):
    with cf.ThreadPoolExecutor(6) as pool: list(pool.map(get,urls))
if __name__=='__main__':
    urls=[usgs+'data/'+f+'.zip' for f in ['2004_LooeKey_Lidar_Clip','2016_LooeKey_Lidar_Clip','LooeKey_IntersectPoints','Lidar_EdgeEffects_Removed_Areas']]
    for d in dirs:
        base=noaa+d+'/'
        index=get(base+'index.html',d+'.html').read_text()
        urls.extend(base+f for f in re.findall('href="([^"/]+(?:vrt|xml|zip|tif))"',index) if not f.endswith('tif') or d==dirs[0])
    many(urls)
