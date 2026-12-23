"""Validate and extract the PDS OLA v21 regional terrain tile."""
import numpy as np
from pathlib import Path
from scipy.spatial import cKDTree
from hashlib import sha256
import subprocess, json
url='https://sbnarchive.psi.edu/pds4/orex/orex.altimetry/data_derived_altimetry_lidar_tileset_models/global_tileset_models/OLAv21_05cm/Group_D/l_00050mm_alt_dtm_5727n04571_v021.obj'
for ext in ('','.xml'):
    target=Path('source/tile'+(ext or '.obj'))
    if not target.exists():
        subprocess.run(['curl','-fsSL','--retry','2',url+ext,'-o',str(target)],check=True)
data=Path('source/tile.obj').read_bytes()
digest=sha256(data).hexdigest()
assert digest=='d7bab42aa840ab5665ea6de69061ca230193fb19379297b2db9f86ea28ad5dbd'
p=np.fromstring(data[:66132066].replace(b'v',b''),sep=' ').reshape(-1,3)*1000
f=np.fromstring(data[66132066:].replace(b'f',b''),sep=' ',dtype='<u4').reshape(-1,3)-1
assert p.shape==(1002001,3) and f.shape==(2000000,3) and f.max()<len(p)
a,b=np.radians([56,43])
d=np.array([np.cos(a)*np.cos(b),np.cos(a)*np.sin(b),np.sin(a)])
r=p@d
j=np.argmax(r/np.linalg.norm(p,axis=1))
origin=d*r[j]
assert np.linalg.norm(p[j]-origin)<.05
u,v,w=p[f[::100].T]
assert np.median(np.cross(v-u,w-u)@d)>0
q=p-origin
assert abs(q).max()<65
q.astype('<f4').tofile('source/tile.xyz')
f.tofile('source/tile.idx')
# Check the terrain against nearby SVS vertices in the same frame.
m=json.loads(Path('source/mesh.json').read_text())['original']
g=np.memmap('source/v21.glb','<f4','r',offset=m['positionOffset']).reshape(-1,3)*1000
g=g[np.sum((g-origin.astype('f'))**2,axis=1)<15**2]
dist,k=cKDTree(p).query(g)
assert len(g)>4000 and np.median(dist)<.25
center=p[501000]
spacing=np.median(np.linalg.norm(np.diff(p.reshape(1001,1001,3),axis=1),axis=2))
rec=dict(url=url,label=url+'.xml',archive='https://arcnav.psi.edu/urn%3Anasa%3Apds%3Aorex.altimetry%3Adata_derived_altimetry_lidar_tileset_models',
  credits='Barnouin, Daly, Espiritu and Lauretta. OSIRIS-REx Altimetry derived lidar tileset models, PDS4 v1.0.',
  sha256=digest,bytes=len(data),vertices=len(p),triangles=len(f),centerXYZm=center.tolist(),minM=p.min(0).tolist(),maxM=p.max(0).tolist(),
  medianAdjacentSpacingM=spacing,originM=origin.tolist(),comparisonVertices=len(g),
  nearestVertexDistanceM=np.percentile(dist,[50,95]).tolist(),
  processing='Separate local DTM. km to m per PDS label. Translate to approximate 56 N, 43 E radial sightline with radius from nearest angular vertex. No axis change. Nearest tile vertex distances (median, p95) for SVS vertices within 15 m of origin check overlap, not precision. Independent meshoptimizer collapses, XYZ quantized to 2 mm. Native nominal 5 cm sampling is not browser resolution or accuracy. No touchdown pinpoint, changes or photographic data.')
print(rec)
Path('source/tile.json').write_text(json.dumps(rec,indent=2))
