"""Extract time-ordered OLA returns, flight attitude and Sun geometry for one Orbital B scan."""
from pathlib import Path
import sys, shutil, json, hashlib, datetime
import numpy as np
from kernels import root, kernels, base, get, download
sys.path.insert(0,str(root/'lib'))
import spiceypy as sp
from scipy.spatial.transform import Rotation

out=Path('site/flight')
out.mkdir(exist_ok=True,parents=True)
url='https://sbnarchive.psi.edu/pds4/orex/orex.ola_v5_0/data_calibrated_l2a_v21/orbit_b/20190701_ola_scil2Aid04000_v002'
ship='https://assets.science.nasa.gov/content/dam/science/psd/solar/2023/09/o/Osiris_Rex.glb'
for key in ('xml','dat'):get(url+'.'+key,root/('scan.'+key))
get(ship,root/'vtad.glb')
def digest(p):
 h=hashlib.sha256()
 with open(p,'rb') as f:
    for b in iter(lambda:f.read(1<<20),b''):h.update(b)
 return h.hexdigest()
assert digest(root/'vtad.glb')=='8d9c3f8122386d978aeed096c6dbdd5ddce8e7f6c80107ce88be19db1f4f61db'
sha=digest(root/'scan.dat')
assert sha=='81d8e21d6b71d9c1c30be4941447937672bb1df6b35be249d3f81a6d5ab9262e'
shutil.copyfile(root/'vtad.glb',out/'vehicle.glb')
download()
for k in kernels: sp.furnsh(str(root/k.split('/')[-1]))
dtype=np.dtype(dict(names=['utc','et','flag','rng','az','el','hit','sc'],
 formats=['S24','<f8','<i2','<f8','<f8','<f8','3<f8','3<f8'],
 offsets=[26,50,72,74,82,90,114,162],itemsize=186))
d=np.memmap(root/'scan.dat',dtype=dtype,mode='r')
assert len(d)==3351360
times=d['et'].copy()
assert np.all(np.diff(times)>0)
start=datetime.datetime.strptime(d[0]['utc'].decode(),'%Y-%jT%H:%M:%S.%f')
valid=np.flatnonzero(np.isin(d['flag'],[0,6,100,106]))
# Keep full time order and every ninth accepted hit, including clipped ends.
ids=np.unique(np.r_[valid[::9],valid[-1]])
rows=d[ids]
elapsed=rows['et']-times[0]
hit=rows['hit']
assert np.all((np.linalg.norm(hit,axis=1)>210)&(np.linalg.norm(hit,axis=1)<295))
# Float seconds plus three cm coordinates and recorded range in cm from 500 m.
points=np.empty(len(ids),dtype=[('sec','<f4'),('xyz','<i2',3),('range','<u2')])
points['sec']=elapsed
points['xyz']=np.rint(hit*100)
assert np.all((rows['rng']>500000)&(rows['rng']<1000000))
points['range']=np.rint(rows['rng']*.1-50000)
points.tofile(out/'returns.bin')
# Normals are a rendering aid only. No points are interpolated or moved.
from scipy.spatial import cKDTree
tree=cKDTree(hit)
normals=[]
for i in range(0,len(hit),16000):
    q=hit[i:i+16000]
    _,inds=tree.query(q,k=14)
    local=hit[inds]
    local-=local.mean(axis=1,keepdims=True)
    _,axes=np.linalg.eigh(local.transpose(0,2,1)@local)
    normal=axes[:,:,0]
    normal[(normal*q).sum(axis=1)<0]*=-1
    normals.append(normal)
np.rint(np.concatenate(normals)*127).astype('i1').tofile(out/'normals.bin')
frames=[]
for i in np.r_[np.arange(0,len(d),5000),len(d)-1]:
 t=float(times[i])
 def q(frame,to='ORX_SPACECRAFT'):
    return Rotation.from_matrix(sp.pxform(frame,to,t)).as_quat().tolist()
 frames.append([t-times[0],*d[i]['sc'],*q('ORX_SPACECRAFT','IAU_BENNU'),
    *q('ORX_SA_PY'),*q('ORX_SA_NY'),*sp.vhat(sp.spkpos('SUN',t,'IAU_BENNU','NONE','2101955')[0])])
aperture=sp.spkpos('-64401',times[0],'ORX_SPACECRAFT','NONE','-64')[0]*1000
# Independent cross-check. OLA mirror alignment and strip adjustments can produce small residuals.
check=rows[::100]
attitude=np.stack([sp.pxform('ORX_SPACECRAFT','IAU_BENNU',x) for x in check['et']])
body=np.einsum('nji,nj->ni',attitude,check['hit']-check['sc'])-aperture
err=np.linalg.norm(body,axis=1)-check['rng']/1000
angleErr=np.arctan2(body[:,:2],body[:,2:])*1000-np.stack([check['az'],check['el']],axis=1)
print('Range residuals',np.percentile(np.abs(err),[50,95,100]),'m. Angle residuals mrad',np.percentile(np.linalg.norm(angleErr,axis=1),[50,95,100]))
assert np.percentile(np.abs(err),95)<.2 and np.median(body[:,2])>600
meta=dict(data=url+'.dat',label=url+'.xml',sha256=sha,model=ship,modelSource='https://science.nasa.gov/resource/osiris-rex-3d-model/',modelSHA256=digest(out/'vehicle.glb'),
 scan=4000,utc=start.isoformat()+'Z',utcLast=d[-1]['utc'].decode(),records=len(d),accepted=len(valid),samples=len(ids),
 status=[0,6,100,106],duration=times[-1]-times[0],start=elapsed[0],end=elapsed[-1],aperture=aperture.tolist(),
 boundsM=[rows['rng'].min()/1000,rows['rng'].max()/1000],
 quantization='1 cm for sample XYZ and recorded range. One in nine accepted returns, and last accepted shot. Display normals from 14 nearest retained points by PCA. ET relative to first record. Coordinates in IAU_BENNU.',
 pointing='PDS L2A v21 adjusted spacecraft trajectory. SPICE CK bus and solar panel orientations interpolated between 5000-record samples. Geometric sunlight based on Bennu reference ephemeris. OLA steering center -64401 defines illustrated ray origin.',
 sourceNotes='Record UTC and Observation_Area agree on July 1. The XML identification title includes a conflicting February date. The sequence uses the UTC and ET in the records. Invalid and scan-edge flags are excluded per SIS 7.0.',
 assumptions='Adapted NASA VTAD model rescaled to 6.2 m open span. Extended sampling arm removed for survey, stow hardware simplified. Virtual camera, lighting response and colored laser paths are illustrations. Visible persistence, time compression, slow motion and enlarged sample dots aid reading.',
 rangeResidual95M=float(np.percentile(abs(err),95)),kernels=[base+k for k in kernels],
 credits='NASA / University of Arizona / CSA / York University / MDA · NASA VTAD spacecraft · NASA SVS global shape by Kel Elkins · NASA NAIF · PDS Small Bodies Node')
print(meta)
(out/'sources.json').write_text(json.dumps(meta,indent=2))
(out/'track.json').write_text(json.dumps(dict(meta=meta,frames=np.round(frames,9).tolist()),separators=(',',':')))
