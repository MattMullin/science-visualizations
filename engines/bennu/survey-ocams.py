"""Acquire geospatial reflectance and panchromatic rasters for WebGL."""
from pathlib import Path
import requests,hashlib,concurrent.futures,json
import numpy as np
import rasterio as rio
from rasterio.enums import Resampling
base='https://assets.science.nasa.gov/content/dam/science/cds/svs/a000000/a005000/a005069/'
sources={'pan':'Bennu_global_FB34_FB56_ShapeV28_GndControl_MinnaertPhase30_PAN_8bit.tif',
         'albedo':'Bennu_global_ShapeV20_GndControl_ROLOphase_ALBEDO_8bit_v6.tif'}
dest=Path('source/survey-derived')
def fetch(k):
    file=Path('source')/sources[k]
    url=base+sources[k]
    if not file.exists():
        tmp=file.with_suffix('.partial')
        with requests.get(url,stream=True,timeout=180) as response,tmp.open('wb') as f:
            response.raise_for_status()
            for x in response.iter_content(1024*1024):f.write(x)
        with rio.open(tmp) as dataset:assert dataset.width>=25000
        tmp.replace(file)
    with rio.open(file) as d:
        print(k,d.shape,d.transform,d.crs,d.bounds,d.nodata,d.count,flush=True)
        a=d.read(1,out_shape=(4096,8192),resampling=Resampling.average)
        print(k,a.dtype,np.percentile(a[a>0],[1,5,25,50,75,95,99]),np.mean(a>0,axis=1)[::256],flush=True)
        a.tofile(dest/(k+'.bin'))
        return dict(layer=k,source=url,sha256=hashlib.sha256(file.read_bytes()).hexdigest(),dimensions=d.shape,transform=list(d.transform),crs=str(d.crs),nodata=d.nodata)
with concurrent.futures.ThreadPoolExecutor(2) as pool:
    rows=list(pool.map(fetch,sources))
(dest/'ocams.json').write_text(json.dumps(rows,indent=2))
