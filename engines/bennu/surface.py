"""Bake radial normal and cavity shading from the unreduced OLA mesh."""
import hashlib, json, math
from pathlib import Path
import numpy as np
from raster import raster
from PIL import Image
from scipy.ndimage import gaussian_filter, distance_transform_edt

meta=json.loads(Path('source/mesh.json').read_text())
src=meta['original']
f='source/v21.glb'
verts=np.memmap(f,'<f4','r',offset=src['positionOffset']).reshape(-1,3)*1000
faces=np.memmap(f,'<u4','r',offset=src['indexOffset'],shape=(src['triangles'],3))
if src['signedVolumeM3']<0: faces=faces[:,::-1]
r=np.linalg.norm(verts,axis=1)
lat=np.arcsin(verts[:,2]/r)
lon=np.arctan2(verts[:,1],verts[:,0])
checks=[]
for a,b,name in [(-45.86,127.59,'Benben Saxum'),(-17.96,256.51,'Amihan Saxum'),(56,43,'Nightingale region')]:
    d=np.hypot(np.degrees(lat)-a,(np.degrees(lon)%360-b)*math.cos(math.radians(a)))*4.3
    k=np.argmax(np.where(d<22,r,0))
    checks.append(dict(name=name,lat=a,east=b,centerRadiusM=float(np.mean(r[d<3])),
      ringMedianRadiusM=float(np.median(r[(d>25)&(d<32)])),localMaxLat=float(np.degrees(lat[k])),
      localMaxEast=float(np.degrees(lon[k])%360)))
print(checks,flush=True)

w=4096
z,n=raster(verts,faces,(lon/(2*np.pi)+.5)*w-.5,(.5-lat/np.pi)*w/2-.5,r,w)
holes=z==0
if holes.any():
    ij=tuple(distance_transform_edt(holes,return_distances=False,return_indices=True)[:,holes])
    z[holes]=z[ij]
    n[holes]=n[ij]
n/=np.maximum(1e-6,np.linalg.norm(n,axis=2,keepdims=True))
# Store a shape-based cavity approximation in the length of the normal.
occ=np.zeros_like(z)
for s in (1.6,5,14):
    diff=gaussian_filter(z,s,mode=('nearest','wrap'))-z
    occ+=np.clip(diff/(s*.36),-.05,.45)*.42
n*=np.clip(.96-occ,.4,1)[:,:,None]
data=Path('site/data/relief.jpg')
Image.fromarray(np.uint8(np.clip((n+1)*127.5,0,255))).save(data,quality=94,subsampling=0,optimize=True)
meta['derived']['relief']={'bytes':data.stat().st_size,'sha256':hashlib.sha256(data.read_bytes()).hexdigest(),
 'resolution':[w,w//2],'filledPixels':int(holes.sum()),'method':'Outermost radius in lon/lat, interpolated area-weighted vertex normals. Nearest fill for uncovered pixels. Gaussian radial residual at 1.6, 5, 14 px scales modulates length for illustrative cavity shading. JPEG 4:4:4 quality 94. No albedo or photography.'}
meta.update({
 'credits':'NASA / University of Arizona / CSA / York University / MDA. NASA SVS model by Kel Elkins. Interactive visualization for Matt Mullin, Daily Science Visualizations.',
 'sourcePage':'https://science.nasa.gov/svs/asteroid-bennu-3d-models/',
 'unitCheck':'Raw coordinates interpreted as km by comparison to published extents. Multiply by 1000 for m. No recentering or axis swap. Positive signed volume indicates outward winding.',
 'dimensionsReference':'https://earthsciences.gsfc.nasa.gov/sed/content/uploadFiles/publication_files/Lauretta2019.pdf#page=4',
 'orientation':'Right-handed body coordinates. North +Z, 0 E +X, 90 E +Y. Empirical landmark checks with approximate local vertex neighborhoods (3 m center, 25–32 m ring, peak within 22 m). Not precision registration.',
 'landmarks':checks,'gazetteer':'https://planetarynames.wr.usgs.gov/SearchResults?Target=152_Bennu',
 'sampleRegionSource':'https://ntrs.nasa.gov/api/citations/20220006342/downloads/Dworkin.assessing.STI.pdf',
 'processing':'SVS OLA v21 Poisson reconstruction, not raw returns. Simplified sequentially with meshoptimizer 0.25.0 by edge collapse to detail then mobile. Error is a step estimate, not accuracy. Stored XYZ rounded to cm (not measurement precision), int16x4 + uint32 indices, meshopt compressed. Uniform material, simulated shadows. No site tile, displacement or post-TAG comparison.',
 'display':'Orthographic. Bar indicates projected distance in the screen plane, not surface path length.'})
Path('site/manifest.json').write_text(json.dumps(meta,indent=2))
print(meta['derived']['relief'])

mobile=Path('site/data/small.jpg')
Image.open(data).resize((2048,1024),Image.Resampling.LANCZOS).save(mobile,quality=92,subsampling=0,optimize=True)
meta['derived']['small']={'bytes':mobile.stat().st_size,'sha256':hashlib.sha256(mobile.read_bytes()).hexdigest(),'method':'relief.jpg downsampled with Lanczos to 2048 x 1024, JPEG 4:4:4 quality 92'}
Path('site/manifest.json').write_text(json.dumps(meta,indent=2))
