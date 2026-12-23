"""Bennu Orbital B coverage. Build an illustrative footprint chronology on the global shape."""
from pathlib import Path
import sys,json,hashlib,datetime,os
import numpy as np
from scipy.spatial import cKDTree
from kernels import root,kernels,base
sys.path.insert(0,str(root/'lib'))
import spiceypy as sp
from numba import njit

out=Path('source/survey-derived')
out.mkdir(exist_ok=True)
for k in kernels:
    if not k.startswith('ck/'):sp.furnsh(str(root/k.split('/')[-1]))
weeks=sorted(root.glob('orx_sc_rel_*.bc'))
for k in weeks:sp.furnsh(str(k))
dtype=np.dtype(dict(names=['utc','et','flag','rng','az','el','hit','sc'],
 formats=['S24','<f8','<i2','<f8','<f8','<f8','3<f8','3<f8'],
 offsets=[26,50,72,74,82,90,114,162],itemsize=186))

def shape():
    cache=out/'vertices.npy'
    if cache.exists():return np.load(cache)
    m=json.loads(Path('source/mesh.json').read_text())['original']
    p=np.memmap('source/v21.glb','<f4','r',offset=m['positionOffset']).reshape(-1,3)*1000
    i=np.sort(np.random.default_rng(4000).choice(len(p),1800000,replace=False))
    p=p[i].copy()
    np.save(cache,p)
    return p

def load(file):
    d=np.fromfile(file,dtype=dtype).reshape(14,96)
    valid=np.isin(d['flag'],[0,6,100,106])
    hits=d['hit'][valid]
    assert np.all(np.diff(d['et'].ravel())>0) and np.all((np.linalg.norm(hits,axis=1)>205)&(np.linalg.norm(hits,axis=1)<300))
    assert d[0,0]['utc'].decode()[:8]==datetime.datetime.strptime(file.name[:8],'%Y%m%d').strftime('%Y-%j')
    # The frame matrices describe the almost nadir-pointed spacecraft in Bennu coordinates.
    att=np.stack([sp.pxform('ORX_SPACECRAFT','IAU_BENNU',et) for et in d['et'][:,48]])
    port=np.array([.08324347,-1.00019408,1.13003732])
    pos=d['sc'][:,48]+att@port
    v=np.einsum('nki,nij->nkj',d['hit']-pos[:,None,:],att)
    diff=np.arctan2(v[:,:,:2],v[:,:,2:])*1000-np.stack([d['az'],d['el']],axis=2)
    # Estimate PDS strip-adjustment and instrument offset for each scan.
    off=np.median(diff[valid],axis=0)
    residual=np.linalg.norm(diff[valid]-off,axis=1)
    return d,valid,pos,att,off,residual

@njit
def project(points,indices,pos,att,off,rank,first,count):
    inside=0
    np.random.seed(10000+rank)
    for k in indices:
        p=points[k]
        if (p[0]*pos[7,0]+p[1]*pos[7,1]+p[2]*pos[7,2])<0:continue
        s=6.5
        for _ in range(4):
            j=min(12,max(0,int(s)));b=s-j;a=1-b
            x=p[0]-a*pos[j,0]-b*pos[j+1,0]
            y=p[1]-a*pos[j,1]-b*pos[j+1,1]
            z=p[2]-a*pos[j,2]-b*pos[j+1,2]
            forward=x*(att[j,0,2]*a+att[j+1,0,2]*b)+y*(att[j,1,2]*a+att[j+1,1,2]*b)+z*(att[j,2,2]*a+att[j+1,2,2]*b)
            el=np.arctan((x*(att[j,0,1]*a+att[j+1,0,1]*b)+y*(att[j,1,1]*a+att[j+1,1,1]*b)+z*(att[j,2,1]*a+att[j+1,2,1]*b))/forward)*1000-off[1]
            s=13*min(1.,max(0.,(el+93)/174))
        if el< -93 or el>81:continue
        az=np.arctan((x*(att[j,0,0]*a+att[j+1,0,0]*b)+y*(att[j,1,0]*a+att[j+1,1,0]*b)+z*(att[j,2,0]*a+att[j+1,2,0]*b))/forward)*1000-off[0]
        if -91<az<87.25:
            if count[k]==0 or (k%100>=45 and np.random.random()*(count[k]+1)<1):first[k]=rank+s/13
            count[k]+=1
            inside+=1
    return inside

points=shape()
tree=cKDTree(points)
first=np.full(len(points),9999.,np.float32);count=np.zeros(len(points),'u2')
catalog=[];errors=[];samples=[];ids=[]
files=sorted(Path('source/survey').glob('*.dat'))
for rank,file in enumerate(files):
    d,valid,pos,att,off,err=load(file)
    # Limit tests to the surrounding cap. This is projected coverage, not individual visibility.
    candidates=np.asarray(tree.query_ball_point(pos[7]/np.linalg.norm(pos[7])*247,195,return_sorted=False),np.int32)
    m=project(points,candidates,pos,att,off,rank,first,count)
    errors.extend(err.tolist())
    if rank%50==0:print(rank,file.name,m,round(np.mean(count>0),3),flush=True)
    ts=d['et'].ravel()
    ijs=np.flatnonzero(valid.ravel())
    shot=d.ravel()[ijs]
    sampleTime=rank+(shot['et']-ts[0])/(ts[-1]-ts[0])
    samples.append(np.column_stack([shot['hit'],sampleTime]).astype('f'))
    catalog.append(dict(file=file.name,start=d['utc'][0,0].decode(),end=d['utc'][-1,-1].decode(),samples=len(shot),sha256Slices=hashlib.sha256(file.read_bytes()).hexdigest(),estimatedVertices=m,offsetMrad=off.tolist()))
assert len(files)==892
assert all(a['start']<b['start'] for a,b in zip(catalog,catalog[1:]))
summary=dict(scans=len(files),acceptedReturnSamples=sum(map(len,samples)),sampledVertices=len(points),coverage=float(np.mean(count>0)),appearanceAt={j:round(float(np.mean(first<j)),4) for j in [1,5,10,20,30,50,75,100,150,200,300,400,500,600,700,800,892]},angleResidualMrad=np.percentile(errors,[50,95,99]).tolist(),meanPasses=float(count.mean()),maxPasses=int(count.max()),kernels=[base+'ck/'+p.name for p in weeks])
print(summary)
(out/'summary.json').write_text(json.dumps(summary,indent=2))
(out/'catalog.json').write_text(json.dumps(catalog,indent=1))
t=first.argsort()
np.column_stack([points[t],first[t]]).astype('<f4').tofile(out/'fill.bin')
np.concatenate(samples).tofile(out/'measurements.bin')
