"""Grid, register and export the three surveys. Arrays increase north up the rows."""
import json, hashlib
from pathlib import Path
import numpy as np
import scipy.ndimage as nd
import laspy
from acquire import C,X,Y,N
out=Path('data')
out.mkdir(exist_ok=True)
source=json.loads((C/'sources.json').read_bytes())
YI,XI=np.mgrid[:N,:N]
def grid(s):
 path=C/(s['prefix']+'.laz')
 assert hashlib.sha256(path.read_bytes()).hexdigest()==s['sha256']
 a=laspy.read(path)
 use=np.isin(a.classification,[1,2])&(a.withheld==0)&(a.return_number==a.number_of_returns)
 assert np.allclose(a.header.scales,0.01) and np.all(a.header.offsets==0)
 x,y,z=(v[use].astype(float)*.01-b for v,b in zip([a.X,a.Y,a.Z],[X,Y,1210]))
 # Use integer centimetres for exact half-open bin edges.
 idx=(a.Y[use]//100-Y)*N+(a.X[use]//100-X)
 assert x.min()>=0 and y.min()>=0 and x.max()<N and y.max()<N
 def bins(i,w=None):return np.bincount(i,w,minlength=N*N).reshape(N,N)
 def smooth(v):return nd.gaussian_filter(v.astype(float),.78,mode='nearest',radius=2)
 c=bins(idx)
 rough=smooth(bins(idx,z))/np.maximum(.001,smooth(c))
 # Reject positive isolated spikes even if a shrub dominates a cell.
 opening=nd.grey_opening(rough,size=5)
 ref=nd.map_coordinates(np.minimum(rough,opening+.46),[y-.5,x-.5],order=1,mode='nearest')
 ok=(z-ref>-.38)&(z-ref<.29)
 i=idx[ok]
 cnt=bins(i)
 # Local least squares plane in a 5x5 window, with Gaussian cell weights.
 # Evaluate at pixel centres. Centre coordinates before computing moments.
 u,v,w=x[ok]-N/2,y[ok]-N/2,z[ok]
 norm=smooth(cnt)
 def mean(t):return smooth(bins(i,t))/np.maximum(norm,1e-8)
 U,V,W=mean(u),mean(v),mean(w)
 xx,yy,xy=mean(u*u)-U*U,mean(v*v)-V*V,mean(u*v)-U*V
 xz,yz=mean(u*w)-U*W,mean(v*w)-V*W
 det=xx*yy-xy*xy
 dx=(yy*xz-xy*yz)/np.maximum(det,1e-6)
 dy=(xx*yz-xy*xz)/np.maximum(det,1e-6)
 fit=W+dx*(XI+.5-N/2-U)+dy*(YI+.5-N/2-V)
 valid=(nd.distance_transform_edt(cnt==0)<=1.5)&(det>.012)&(np.hypot(dx,dy)<.9)
 s.update(groundClassCells=int((bins(idx[np.asarray(a.classification)[use]==2])>0).sum()),occupiedCells=int((c>0).sum()),
          screenedPoints=int(len(i)),localRejects=int((~ok).sum()),supportedCells=int(valid.sum()))
 assert valid.mean()>.98
 print(s['date'],s['localRejects'],valid.sum(),flush=True)
 return fit,valid

def shift(a,xy):
 return nd.shift(a,(-xy[1],-xy[0]),order=1,mode='nearest')
def hp(a):return nd.gaussian_filter(a,.75)-nd.gaussian_filter(a,2.1)
def match(a,b,m):
 # normalized cross-correlation per 100 m block; parabolic lobe interpolation
 rows=[]
 for y in range(0,N,100):
  for x in range(0,N,100):
   j,i=np.where(m[y:y+100,x:x+100])
   if len(i)<400:continue
   j+=y;i+=x
   u=a[j,i]
   if u.std()<.009:continue
   c=np.array([[np.corrcoef(u,b[j+k,i+l])[0,1] for l in range(-2,3)] for k in range(-2,3)])
   v,h=np.unravel_index(c.argmax(),c.shape)
   if c[v,h]<.6 or v in (0,4) or h in (0,4):continue
   def peak(l,m,r):return .5*(l-r)/(l+r-2*m)
   rows.append([h-2+peak(*c[v,h-1:h+2]),v-2+peak(*c[v-1:v+2,h]),c[v,h]])
 assert len(rows)>=8, len(rows)
 return np.array(rows)
def stats(r):
 return dict(n=int(len(r)),median=float(np.median(r)),nmad=float(1.4826*np.median(abs(r-np.median(r)))),abs95=float(np.percentile(abs(r),95)))
g,v=zip(*(grid(s) for s in source['surveys']))
valid=np.logical_and.reduce(v)
flats=(g[0]<1.2)&valid
for d in g:
 flats &= np.hypot(*np.gradient(nd.gaussian_filter(d,2)))<.065
flats=nd.binary_erosion(flats,iterations=4)
train=flats&((XI//100+YI//100)%2==0)
test=flats&~train
aligned=[g[0]]
corrections=[]
for j in [1,2]:
 blocks=match(hp(g[0]),hp(g[j]),train)
 xy=np.median(blocks[:,:2],axis=0)
 temp=shift(g[j],xy)
 valid &= shift(v[j].astype(float),xy)>.999999
 dz=np.median((temp-g[0])[train])
 corrections.append(dict(sampleAtEastNorth_m=xy.tolist(),subtractHeight_m=dz,fitBlocks=len(blocks),medianCorrelation=np.median(blocks[:,2])))
 aligned.append(temp-dz)
 print(corrections[-1])
valid[[0,-1],:]=False
valid[:,[0,-1]]=False
# Measure repeatability on withheld flats for all pairs including the export rounding.
D=np.round(np.array(aligned)*100)/100
pairs=[]
for i,j in [(0,1),(1,2),(0,2)]:
 blocks=match(hp(D[i]),hp(D[j]),test)
 xy=stats(np.linalg.norm(blocks[:,:2],axis=1))
 z=stats((D[j]-D[i])[test])
 entry=dict(fromIndex=i,toIndex=j,xyResidual_m=xy,zResidual_m=z,medianXY_m=np.median(blocks[:,:2],axis=0).tolist())
 pairs.append(entry)
 print(entry)
horizontal=max(p['xyResidual_m']['abs95'] for p in pairs)
vertical=max(p['zResidual_m']['abs95'] for p in pairs)
limit=np.ceil(10*(vertical+.9*horizontal+.10))/10
print('xy, z, cutoff',horizontal,vertical,limit,valid.sum())
source.update(credit='Gary Kocurek (PI), University of Texas at Austin. Airborne LiDAR collected by NCALM with NSF funding. Distributed via OpenTopography.',
 license='CC BY 4.0 https://creativecommons.org/licenses/by/4.0/',changes='Cropped, screened, gridded, co-registered to January, quantized and shaded. No NASA elevation data.',
 crs='NAD83 (CORS96) / UTM zone 13N EPSG:26913 as reported by archive. NAVD88 (GEOID03) EPSG:5703. Metres.',
 grid=dict(west=X,south=Y,width=N,height=N,spacing_m=1,commonCells=int(valid.sum()),encoding='Three date-major, south-to-north rows, west-to-east cell centres. Little endian signed int16 cm relative to 1210 m. -32768 = missing in any date.'),
 screening='Class 1/2 last returns without withheld flag. Gaussian preliminary mean limited to 5x5 opening +0.46 m. Retain residuals (-0.38,+0.29) m. Unclassified sand proxy, no guaranteed bare-earth identification.',
 interpolation='Gaussian weighted local plane, sigma 0.78 cells, 5x5 bins. Require occupied bin within 1.5 cells, covariance determinant >0.012 m^4 and slope <0.9. Bilinear XY alignment, intersect support, discard outer cell.',
 alignment=dict(reference='2009-01-24',controls='Assumed stable interdunes, January <1211.2 m, all 2 m smoothed slopes <0.065, eroded 4 cells. Checkerboard 100 m fit/test. Correlate 0.75 minus 2.1 m Gaussian detail within +/-2 cells, parabolic peaks, >=400 cells, SD >=9 mm, r >=0.6. Fit median XY, then median Z. No independent benchmarks.',
 trainCells=int(train.sum()),testCells=int(test.sum()),corrections=corrections,residualPairs=pairs,
 worstXY95_m=horizontal,worstZ95_m=vertical,displayThreshold_m=limit,thresholdRule='Round up worst pair absolute Z p95 + 0.9 x worst pair radial XY block p95 + 0.10 m to 0.1 m. Empirical screen only, not a confidence interval for moving slopes.'),
 knownCells=[dict(e=X+i+.5,n=Y+j+.5,z=(1210+D[:,j,i]).round(2).tolist()) for i,j in [(120,125),(500,500),(825,725)]])
source.update(
 selection=dict(area='White Sands National Park, eastern gypsum dune field. WHSA federal fee tract 01-170. Entire crop inside both NPS polygons. No roads or buildings apparent in hillshade.',
                boundarySource='NPS Land Resources Division, layers 1 and 2. For context only. No access guidance.',
                review='https://www.nps.gov/whsa/learn/management/superintendentscompendium.htm',
                bulk='https://opentopography.s3.sdsc.edu/pc-bulk?prefix={prefix}/',pointDensityUnits='campaign points per square metre'),
 display=dict(verticalMultiplier=4,light='Synthetic WNW low sun. For shading only, sigma 0.62 m smoothing and horizon shadows. No change to profile values.',
              comparisons='Later minus earlier in aligned metres, same projected position. Uncolored through ±0.60 m. No time interpolation.'),
 transect=dict(exampleUTM=[[382410.5,3633410.5],[382490.5,3633410.5]],sample='Triangular interpolation on common 1 m mesh. Equal steps no longer than 1 m.',
               match='Five-sample moving average. Highest qualifying January local peak rising >=0.70 m over minima on both sides within 25 m. One candidate within 20 m on every date, including January. Require stability within 3 m under three- and nine-sample windows.',
               allowance='Ceiling of worst pair XY p95 plus 1 m sampling allowance plus largest shift sensitivity to alternative windows. Heuristic only. Crest identity and line orientation are not bounded.'))
binary=np.where(valid,D*100,-32768).round().astype('<i2').tobytes()
source['grid']['sha256']=hashlib.sha256(binary).hexdigest()
(out/'elevation.bin').write_bytes(binary)
(out/'manifest.json').write_text(json.dumps(source,indent=2,default=float,allow_nan=False))
np.save(C/'controls.npy',train.astype('uint8')+2*test)
