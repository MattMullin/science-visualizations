"""Validate the chronological samples, opening footprint and final video."""
import cv2,json,hashlib
from pathlib import Path
import numpy as np
from scipy.spatial import cKDTree
root=Path('source/survey-derived')
cat=json.loads((root/'catalog.json').read_text())
summary=json.loads((root/'summary.json').read_text())
assert len(cat)==summary['scans']==892
assert all(a['end']<b['start'] for a,b in zip(cat,cat[1:]))
assert all(hashlib.sha256((Path('source/survey')/x['file']).read_bytes()).hexdigest()==x['sha256Slices'] for x in cat)
mesh=np.fromfile(root/'fill.bin','<f4').reshape(-1,4)
hits=np.fromfile(root/'measurements.bin','<f4').reshape(-1,4)
for data in (mesh,hits):
 assert np.isfinite(data).all() and np.all(np.diff(data[:,3])>=0) and data[0,3]>=0 and data[-1,3]<=892
assert len(hits)==summary['acceptedReturnSamples'] and len(mesh)==summary['sampledVertices']
# Independent spatial registration check on the first projected strip.
scan=np.fromfile('site/flight/returns.bin',np.dtype([('t','<f4'),('p','<i2',(3,)),('range','<u2')]))
pts=scan['p']*.01
sample=mesh[mesh[:,3]<1]
distance,idx=cKDTree(pts).query(sample[:,:3])
err=abs(scan['t'][idx]/scan['t'][-1]-sample[:,3])
result=dict(first=cat[0]['file'],last=cat[-1]['file'],scanCount=len(cat),samples=len(hits),meshPoints=len(mesh),
    firstScanCheck=dict(comparisonPoints=len(pts),projectedPoints=len(sample),
        nearestDistanceMetresP50P95P99=np.percentile(distance,[50,95,99]).tolist(),
        normalizedTimeDifferenceP50P95P99=np.percentile(err,[50,95,99]).tolist()))
print(result,flush=True)
assert np.percentile(distance,95)<1 and np.percentile(err,95)<.02
import sys
scale=2 if '--4k' in sys.argv else 1
tag='-4K' if scale==2 else ''
video=Path('Bennu-Survey-Surface'+tag+'.mp4')
cap=cv2.VideoCapture(str(video))
w,h,fps=[int(cap.get(key)) for key in (cv2.CAP_PROP_FRAME_WIDTH,cv2.CAP_PROP_FRAME_HEIGHT,cv2.CAP_PROP_FPS)]
assert (w,h,fps)==(1920*scale,1080*scale,30)
frame=0
margins=[]
colors={}
changes={}
previous=None
while True:
 ok,im=cap.read()
 if not ok:break
 center=im[::6*scale,500*scale:1420*scale:6*scale]
 assert (center.max(2)>25).sum()>2000,frame
 if frame>=360 or frame<105:
  lines=np.flatnonzero(im[:,450*scale:1470*scale:3*scale].max(axis=(1,2))>45)
  margins.append(min(lines[0],h-lines[-1]-1))
 if frame in (0,104,105,194,195,1049,1102,1150,1229):
  colors[frame]=float(np.mean(np.ptp(center,axis=2)>38))
 if frame in (104,105,194,195):
  changes[frame]=float(cv2.absdiff(center,previous).mean())
 previous=center
 if frame in [0,104,105,194,195,231,364,495,658,770,855,980,1049,1102,1150,1229]:
  cv2.imwrite('review/surveyfilm'+tag+str(frame)+'.jpg',im,[cv2.IMWRITE_JPEG_QUALITY,96])
 frame+=1
cap.release()
assert frame==1230 and min(margins)>20
assert changes[105]>changes[104]*3 and changes[195]>changes[194]*3
assert colors[1049]>colors[1102]>colors[1150] and colors[1229]<.01
result["cutDifferences"]=changes
result["colorFractions"]=colors
result['output']=dict(video=video.name,width=w,height=h,fps=fps,decodedFrames=frame,seconds=frame/fps,
  minVerticalClearancePixels=int(min(margins)),bytes=video.stat().st_size,sha256=hashlib.sha256(video.read_bytes()).hexdigest())
print(result['output'])
Path('review/survey-surface-video'+tag+'.json').write_text(json.dumps(result,indent=2))
