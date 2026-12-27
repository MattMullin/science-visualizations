"""Run inside release directory. Needs Python 3.12, numpy 2.3.5, curl."""
from pathlib import Path
import hashlib,json,struct,subprocess,numpy as np
manifest=Path('site/source.json')
m=json.loads(manifest.read_text())
cloud=[]
for t in m['tiles']:
    f=Path('../'+t['id']+'.las')
    if not f.exists():
        subprocess.run(['curl','-fLsS','--retry','3',t['las_https_path'],'-o',str(f)],check=True)
    assert hashlib.sha256(f.read_bytes()).hexdigest()==t['sha256']
    h=f.open('rb').read(227)
    offset=struct.unpack_from('<I',h,96)[0]
    assert struct.unpack_from('<BHI',h,104)==(3,34,t['pc:count'])
    assert struct.unpack_from('<6d',h,131)==(.01,.01,.01,0,0,0)
    a=np.memmap(f,dtype='3<i4,<u2,V20',mode='r',offset=offset)
    p=a['f0']-np.array(m['origin_ft'])*100
    keep=np.hypot(*p[:,:2].T)*12/3937<=88
    t['retained']=int(keep.sum())
    print(t['id'],keep.sum(),p[keep].min(0),p[keep].max(0))
    cloud.append(np.column_stack([p[keep],a['f1'][keep]]))
q=np.concatenate(cloud)
np.random.default_rng(13).shuffle(q)
q[:,:3]+=32768
assert q.min()>=0 and q.max()<65536
data=q.astype('<u2').tobytes()
for i in range(0,len(data),3000000):
    Path(f'site/cloud-{i//3000000}.bin').write_bytes(data[i:i+3000000])
m.update(crop='88 m horizontal radius around origin, all returns retained in disk, seeded random order',count=len(q),cloud_sha256=hashlib.sha256(data).hexdigest())
manifest.write_text(json.dumps(m,indent=2)+'\n')
print(len(q))
