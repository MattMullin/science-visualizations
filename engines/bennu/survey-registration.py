"""Check OCAMS alignment against the OLA surface on the same equirectangular grid."""
from pathlib import Path
import numpy as np,cv2,json
from scipy.ndimage import gaussian_filter
root=Path('source/survey-derived')
# Magnitude of surface normal changes and local contrast in PolyCam data should be correlated.
norm=cv2.imread('site/data/relief.jpg').astype('f')
def contrast(r):
 r=r[520:1528]
 hi=np.abs(r-cv2.GaussianBlur(r,(0,0),2))
 if r.ndim==3:hi=hi.mean(axis=2)
 return cv2.GaussianBlur(hi,(0,0),4)[::4,::4].ravel()
x=contrast(norm)
out={}
for k in ('pan','albedo'):
 a=np.fromfile(root/(k+'.bin'),np.uint8).reshape(4096,8192)
 m=cv2.resize(a,(4096,2048),interpolation=cv2.INTER_AREA).astype('f')
 y=contrast(np.roll(m,2048,axis=1)).reshape(-1,1024)
 r=lambda z:np.corrcoef(x,z.ravel())[0,1]
 out[k]=dict(asMapped=r(y),wrongMeridian=r(np.roll(y,512,axis=1)),latitudeFlipped=r(y[::-1]),longitudeFlipped=r(y[:,::-1]))
 print(k,out[k])
 assert out[k]['asMapped']>max(list(out[k].values())[1:])
(root/'registration.json').write_text(json.dumps(out,indent=2))
