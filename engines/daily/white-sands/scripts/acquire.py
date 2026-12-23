"""Run from project root. Fail closed on changed listings, geometry or byte counts."""
from pathlib import Path
import xml.etree.ElementTree as ET
import hashlib,json,requests,shapefile,laspy
import shapely as sh
import numpy as np
from requests.adapters import HTTPAdapter
from urllib3.util.retry import Retry
C=Path('cache')
C.mkdir(exist_ok=True)
BASE='https://opentopography.s3.sdsc.edu/pc-bulk'
NPS='https://services1.arcgis.com/fBc8EJBxQRMcHlei/arcgis/rest/services/NPS_Land_Resources_Division_Boundary_and_Tract_Data_Service/FeatureServer'
X,Y,N=382000,3633000,1000
DATES=[('2009-01-24','NM09_01Kocurek','012013.26913.1','G9Q23X5P',4.19),
       ('2009-09-26','NM09_09Kocurek','012013.26913.2','G9ZK5DMD',5.63),
       ('2010-06-06','NM10_Kocurek','022012.26913.1','G97D2S2D',4.62)]
session=requests.Session()
session.mount('https://',HTTPAdapter(max_retries=Retry(total=4,backoff_factor=1,status_forcelist=[429,500,502,503,504])))
def get(url,name,size=None):
 p=C/name
 if not p.exists() or (size and size!=p.stat().st_size):
  r=session.get(url,timeout=100)
  r.raise_for_status()
  assert not size or len(r.content)==size
  p.write_bytes(r.content)
 return p
def counts(x):
 return {str(k):int(v) for k,v in zip(*np.unique(x,return_counts=True))}
def main():
 crop=sh.box(X,Y,X+N,Y+N)
 checks=[]
 for i,field in [(2,'UNIT_CODE'),(1,'ALPHA')]:
  url=requests.Request('GET',f'{NPS}/{i}/query',params=dict(where=field+"='WHSA'",outFields='*',outSR=26913,f='geojson')).prepare().url
  features=json.loads(get(url,f'whsa{i}.json').read_bytes())['features']
  matches=[(f['properties'],sh.geometry.shape(f['geometry'])) for f in features if sh.geometry.shape(f['geometry']).contains(crop)]
  props,poly=matches[0]
  assert (props.get('STATUS')=='Federal' if i==1 else props.get('UNIT_CODE')=='WHSA')
  checks.append(dict(url=url,object=props['OBJECTID'],insideByMetres=round(poly.boundary.distance(crop),1)))
 surveys=[]
 for date,prefix,ot,doi,density in DATES:
  listing=ET.parse(get(BASE+'?prefix='+prefix+'/',prefix+'.xml'))
  assert listing.findtext('{*}IsTruncated')=='false'
  sizes={c.findtext('{*}Key'):int(c.findtext('{*}Size')) for c in listing.findall('{*}Contents')}
  index=next(k for k in sizes if k.endswith('_TileIndex.zip'))
  reader=shapefile.Reader(str(get(BASE+'/'+index,prefix+'.zip',sizes[index])))
  keys=[prefix+'/'+r.record[0] for r in reader.iterShapeRecords() if crop.intersection(sh.box(*r.shape.bbox)).area>0]
  assert len(keys)==1
  key=keys[0]
  print(date,key,sizes[key],flush=True)
  path=get(BASE+'/'+key,prefix+'.laz',sizes[key])
  points=laspy.read(path)
  h=points.header
  info=dict(date=date,record='https://portal.opentopography.org/lidarDataset?opentopoID=OTLAS.'+ot,doi='https://doi.org/10.5069/'+doi,campaignDensity=density,
   prefix=prefix,url=BASE+'/'+key,bytes=sizes[key],sha256=hashlib.sha256(path.read_bytes()).hexdigest(),las=str(h.version),
   pointFormat=h.point_format.id,min=h.mins.tolist(),max=h.maxs.tolist(),scale=h.scales.tolist(),offset=h.offsets.tolist(),points=h.point_count,
   classes=counts(points.classification),returns=counts(points.number_of_returns),withheld=int(np.sum(points.withheld)))
  print(info,flush=True)
  surveys.append(info)
 (C/'sources.json').write_text(json.dumps(dict(park=checks,surveys=surveys),indent=2))
if __name__=='__main__':main()
