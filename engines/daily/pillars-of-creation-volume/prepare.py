"""Run in a scratch directory. Outputs web assets beside this script."""
import hashlib,subprocess,numpy as np
from pathlib import Path
from PIL import Image
from scipy import ndimage as nd
root=Path(__file__).resolve().parent
def get(name,url,digest):
 if not Path(name).exists(): subprocess.run(['curl','-fL',url,'-o',name],check=True)
 assert hashlib.sha256(Path(name).read_bytes()).hexdigest()==digest
get('m.stl','https://assets.science.nasa.gov/content/dam/science/cds/3d/resources/printable/pillars-of-creation/Pillars%20of%20Creation%20(positions).stl','7895b0b7446b5793e51b4bc560f6a90b26ef8cfef70fcc39ef5017616f5d4489')
get('obs.png','https://assets.science.nasa.gov/dynamicimage/assets/science/missions/webb/science/2022/10/STScI-01GFNQZAFP4YXE5X0JB9SXBFD9.png?w=3200&h=1546&fit=clip','94e3e3a82814a9cca0b63ab7604182c948a334ef4cd0afb857e365cac03b782e')
im=Image.open('obs.png')
for i,x in enumerate([0,1600]): im.crop((x,0,x+1600,1545)).save(root/['hubble.jpg','webb.jpg'][i],quality=93)
# Intersect +Y rays with each triangle at subpixel-offset X,Z grid positions.
v=np.fromfile('m.stl','3f4,(3,3)f4,u2',offset=84)['f1'].astype(float)
v=(v+[24,64,30])*4-.50013
cross=np.zeros((384,320,192),np.uint8)
for t in np.array_split(v,80):
 a,b,c=t.transpose(1,0,2)
 b,c=b-a,c-a
 det=b[:,0]*c[:,2]-c[:,0]*b[:,2]
 lo=np.ceil(t.min(1)).astype(int)
 size=np.maximum(0,np.ceil(t.max(1)).astype(int)-lo)
 count=size[:,0]*size[:,2]
 k=np.repeat(np.arange(len(t)),count)
 r=np.arange(len(k))-np.repeat(np.cumsum(count)-count,count)
 x=lo[k,0]+r%size[k,0]
 z=lo[k,2]+r//size[k,0]
 dx,dz=x-a[k,0],z-a[k,2]
 s=(dx*c[k,2]-dz*c[k,0])/det[k]
 u=(dz*b[k,0]-dx*b[k,2])/det[k]
 y=np.ceil(a[k,1]+s*b[k,1]+u*c[k,1]).astype(int)
 mask=(s>=0)&(u>=0)&(s+u<=1)
 np.bitwise_xor.at(cross,(y[mask],z[mask],x[mask]),1)
solid=np.bitwise_xor.accumulate(cross,axis=0)
print('unpaired',solid[-1].sum(),flush=True)
solid=nd.median_filter(solid,size=3)
d=nd.distance_transform_edt(solid)-nd.distance_transform_edt(1-solid)
sdf=np.uint8(np.clip(128+nd.gaussian_filter(d,.7)*6,0,255))
sdf.tofile('sdf')
for j in range(0,384,24):
 p=np.argwhere(solid[j:j+24])
 if len(p):print(j/4-64,p.min(0)[1:]/4-[30,24],p.max(0)[1:]/4-[30,24])
