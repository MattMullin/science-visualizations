from fetch import *
import numpy as np,rasterio as rio,pyproj,xml.etree.ElementTree as ET

def select(i,lon,lat,size):
    vrt=next(cache.glob(dirs[i][:-5]+'*vrt'))
    with rio.open(vrt) as r:
        x,y=pyproj.Transformer.from_crs(4326,r.crs,always_xy=True).transform(lon,lat)
        cy,cx=r.index(x,y)
        print(i,lon,lat,x,y,cx,cy)
    files=[]
    for src in ET.parse(vrt).iter('DstRect'):
        a,b,c,d=map(float,[src.get(k) for k in ('xOff','yOff','xSize','ySize')])
        files.append(abs(cx-a-c/2)<size/2+c/2 and abs(cy-b-d/2)<size/2+d/2)
    names=[n.text for n,j in zip(ET.parse(vrt).iter('SourceFilename'),files) if j]
    return [noaa+dirs[i]+'/'+n.lstrip('./') for n in names]
