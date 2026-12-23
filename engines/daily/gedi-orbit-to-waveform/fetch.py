"""Get only the Big Sur pair. Configure Earthdata Login in ~/.netrc."""
from pathlib import Path
import requests,sys
ids=["GEDI01_B_2019211060844_O03562_03_T00848_02_006_02_V003","GEDI02_A_2019211060844_O03562_03_T00848_02_004_02_V003"]
urls=[f'https://data.lpdaac.earthdatacloud.nasa.gov/lp-prod-protected/{g[:8]}.003/{g}/{g}.h5' for g in ids]
station='https://assets.science.nasa.gov/content/dam/science/psd/solar/2023/09/i/ISS_stationary.glb'
if __name__=='__main__':
 Path('cache').mkdir(exist_ok=True)
 for name,url in zip(['L1.h5','L2.h5','iss.glb'],urls+[station]):
  dst=Path('cache',name)
  if dst.exists() or (sys.argv[1:] and name not in sys.argv):continue
  with requests.get(url,stream=True,timeout=180) as r:
   print(name,r.status_code,r.headers.get('Content-Length'),flush=True)
   if r.status_code!=200:raise RuntimeError('Check Earthdata access')
   temp=dst.with_suffix('.partial')
   with temp.open('wb') as f:
    for b in r.iter_content(1024**2):f.write(b)
   temp.replace(dst)
