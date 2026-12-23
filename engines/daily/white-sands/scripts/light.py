"""Bake soft low-angle illumination in survey coordinates using unexaggerated relief."""
import numpy as np
from scipy import ndimage as nd
from PIL import Image
D=np.fromfile('data/elevation.bin',dtype='<i2').reshape(3,1000,1000)
y,x=np.mgrid[:1000,:1000]
bad=D[0]==-32768
k=nd.distance_transform_edt(bad,return_distances=False,return_indices=True)
def lighting(z):
 z=nd.gaussian_filter(z[tuple(k)]*.01,.62)
 dy,dx=np.gradient(z)
 sun=np.array([-.89,.456])
 incidence=(.108-dx*sun[0]-dy*sun[1])/np.sqrt(1+dx*dx+dy*dy)
 # Compute horizon tangent to the WNW along the sun vector.
 horizon=np.full_like(z,-1.)
 for r in [2,4,6,8,10,13,16,20,24,29,34,40,46,54,63,74]:
  slope=(nd.map_coordinates(z,[y+r*sun[1],x+r*sun[0]],order=1,mode='nearest')-z)/r
  horizon=np.maximum(horizon,slope)
 direct=np.clip((.133-horizon)/.05,0,1)
 local=z-nd.gaussian_filter(z,13)
 sky=(z-nd.gaussian_filter(z,38))
 ambient=.186+.085*local+.04*sky+.29*np.clip(incidence,-.5,.22)
 light=ambient+direct*.585*np.clip(incidence*4.88,0,1.12)**.68
 return np.uint8(np.clip(light*255,0,255))
Image.fromarray(np.stack([lighting(z) for z in D],axis=-1)).save('data/sun.png')
