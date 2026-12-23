"""Independent sanity checks against raw elevations, footprint, support and known cells."""
import hashlib,json
import numpy as np
import laspy
from pathlib import Path
from PIL import Image
meta=json.loads(Path('data/manifest.json').read_bytes())
raw=Path('data/elevation.bin').read_bytes()
assert hashlib.sha256(raw).hexdigest()==meta['grid']['sha256']
d=np.frombuffer(raw,dtype='<i2').reshape(3,1000,1000)
valid=d!=-32768
assert np.all(valid==valid[0]) and valid[0].sum()==995982
assert d[valid].min()>-200 and d[valid].max()<1100
assert Image.open('data/sun.png').size==(1000,1000)
assert all(p['insideByMetres']>3700 for p in meta['park'])
a=meta['alignment']
assert a['worstXY95_m']<.43 and a['worstZ95_m']<=.101
assert a['displayThreshold_m']==.6
err=[]
for t,s in enumerate(meta['surveys']):
 path=Path('cache')/(s['prefix']+'.laz')
 assert hashlib.sha256(path.read_bytes()).hexdigest()==s['sha256']
 las=laspy.read(path)
 assert len(las.points)==s['points']==s['classes']['1']
 assert np.allclose(las.header.mins[:2],[382000,3633000],rtol=0,atol=.01)
 assert np.allclose(las.header.maxs[:2],[382999.99,3633999.99],rtol=0,atol=.01)
 x,y,z=map(np.asarray,(las.x,las.y,las.z))
 dx,dy,dz=0,0,0
 if t:
  correction=a['corrections'][t-1]
  dx,dy=correction['sampleAtEastNorth_m']
  dz=correction['subtractHeight_m']
 for p in meta['knownCells']:
  target=1210+d[t,int(p['n']-3633000),int(p['e']-382000)]*.01
  assert abs(target-p['z'][t])<1e-6
  near=(x-p['e']-dx)**2+(y-p['n']-dy)**2<=1.25**2
  assert near.sum()>=5
  err.append(abs(np.median(z[near])-dz-target))
assert max(err)<.15,err
print('Common support, LAS headers, checksums and nine reference elevations passed. Largest local raw median difference (m)',max(err))
