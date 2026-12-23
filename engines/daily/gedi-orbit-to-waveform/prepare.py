"""Build the public subset. Run after fetch.py. Optional argument: pre-clipped USGS LAZ."""
from pathlib import Path
from datetime import datetime,timezone,timedelta
from io import BytesIO
import sys, json, hashlib, struct, requests
import numpy as np, laspy, h5py, pyproj
from scipy.spatial import cKDTree
from PIL import Image
from fetch import ids,urls,station

out=Path('web/data'); out.mkdir(exist_ok=True,parents=True)
sat='https://gibs.earthdata.nasa.gov/wms/epsg4326/best/wms.cgi?SERVICE=WMS&REQUEST=GetMap&VERSION=1.1.1&LAYERS=MODIS_Terra_CorrectedReflectance_TrueColor&STYLES=&SRS=EPSG:4326&BBOX=-152,15,-92,55&WIDTH=4096&HEIGHT=3072&FORMAT=image/jpeg&TIME=2019-07-30'
ept='https://usgs-lidar-public.s3.us-west-2.amazonaws.com/CA_FEMA_Z4_B2_2018/'
def sha(p):
 with open(p,'rb') as f:return hashlib.file_digest(f,'sha256').hexdigest()
def cache(name,url):
 p=Path('cache',name)
 if not p.exists():
  r=requests.get(url,timeout=120);r.raise_for_status();p.write_bytes(r.content)
 return p

def model():
 # The VTAD GLB has several repeated opaque PNG atlases. Replace with JPEG and deduplicate.
 raw=Path('cache/iss.glb').read_bytes()
 n=struct.unpack_from('<I',raw,12)[0]; j=json.loads(raw[20:20+n]); blob=raw[28+n:]
 payload=bytearray();seen={}
 images={i['bufferView']:i for i in j['images']}
 for k,v in enumerate(j['bufferViews']):
  a=v.get('byteOffset',0);buf=blob[a:a+v['byteLength']]
  if k in images:
   tmp=BytesIO();Image.open(BytesIO(buf)).convert('RGB').save(tmp,'JPEG',quality=91,subsampling=0,optimize=True)
   buf=tmp.getvalue();images[k]['mimeType']='image/jpeg'
  if buf not in seen:
   seen[buf]=len(payload);payload.extend(buf);payload.extend(bytes(-len(payload)%4))
  v.update(byteOffset=seen[buf],byteLength=len(buf))
 j['buffers'][0]['byteLength']=len(payload)
 head=json.dumps(j,separators=(',',':')).encode();head+=b' '*(-len(head)%4)
 Path('cache/small.glb').write_bytes(struct.pack('<4sIII4s',b'glTF',2,28+len(head)+len(payload),len(head),b'JSON')+head+struct.pack('<I4s',len(payload),b'BIN\0')+payload)

def replay():
 # Query the 1 km CA Albers square directly from the public 3DEP EPT.
 from concurrent.futures import ThreadPoolExecutor
 def get(key):return cache(key.replace('/','-'),ept+key)
 bbox=pyproj.Transformer.from_crs(3310,3857,always_xy=True).transform_bounds(-160800,-195083,-159800,-194083)
 box=json.loads(get('ept.json').read_bytes())['bounds']
 def walk(k):
  for name,count in json.loads(get('ept-hierarchy/'+k+'.json').read_bytes()).items():
   level,x,y,_=map(int,name.split('-'));s=(box[3]-box[0])/2**level
   if box[0]+x*s>=bbox[2] or box[0]+(x+1)*s<=bbox[0] or box[1]+y*s>=bbox[3] or box[1]+(y+1)*s<=bbox[1]:continue
   if count<0:yield from walk(name)
   elif count:yield name
 with ThreadPoolExecutor(5) as pool:
  yield from pool.map(lambda k:get('ept-data/'+k+'.laz'),sorted(set(walk('0-0-0-0'))))

def subset():
 a,b=[h5py.File('cache/L%d.h5'%i) for i in (1,2)]
 t=pyproj.Transformer.from_crs(4326,3310,always_xy=True)
 shots=[]
 for beam,number in [('BEAM0001',35620100300247437),('BEAM0000',35620000300252137),('BEAM0000',35620000300252126)]:
  u,v=a[beam],b[beam]
  i,=np.where(u['shot_number'][:]==number)[0]; j,=np.where(v['shot_number'][:]==number)[0]
  assert v['l2a_quality_flag_rel3'][j]==v['l2a_quality_flag_rel2'][j]==v['l2_algrunflag'][j]==1
  assert v['degrade_flag'][j]==u['geolocation/degrade'][i]==u['stale_return_flag'][i]==u['rx_clipflag'][i]==0
  assert abs(u['delta_time'][i]-v['delta_time'][j])<1e-6
  epoch=float(u['ancillary/master_time_epoch'][0]);assert epoch==1198800018
  dt=float(u['delta_time'][i]); utc=datetime(2018,1,1,tzinfo=timezone.utc)+timedelta(seconds=dt)
  start=int(u['rx_sample_start_index'][i]);n=int(u['rx_sample_count'][i])
  assert start>0 and int(u['rx_sample_start_index'][i+1])>=start+n and u["rxwaveform"][start-1+n]==0
  w=u['rxwaveform'][start-1:start-1+n]
  assert len(w)==n and np.isfinite(w).all() and min(w)>0
  geo={k:float(u['geolocation/'+k][i]) for k in 'altitude_instrument elevation_bin0 elevation_lastbin latitude_bin0 longitude_bin0 latitude_lastbin longitude_lastbin local_beam_elevation local_beam_azimuth bounce_time_offset_bin0 bounce_time_offset_lastbin'.split()}
  l2={k:float(v[k][j]) for k in 'lat_lowestmode lon_lowestmode elev_lowestmode elev_highestreturn l2a_quality_flag_rel3 l2a_quality_flag_rel2 degrade_flag sensitivity num_detectedmodes selected_algorithm'.split()}
  frac=(geo['elevation_bin0']-l2['elev_lowestmode'])/(geo['elevation_bin0']-geo['elevation_lastbin'])
  assert 0<frac<1
  for k,k2 in [('latitude','lat'),('longitude','lon')]:
   assert abs(geo[k+'_bin0']*(1-frac)+geo[k+'_lastbin']*frac-l2[k2+'_lowestmode'])<.00001
  x,y=t.transform(l2['lon_lowestmode'],l2['lat_lowestmode'])
  assert abs(x+160300)<487.5 and abs(y+194583)<487.5
  s=dict(beam=beam,shot=str(number),utc=utc.isoformat(),delta_time=dt,x=x,y=y,rx_sample_start_index=start,rx_sample_count=n,geo=geo,l2=l2,rh98=round(float(v['rh'][j,98]),2),rx=w.tolist(),noise=float(u['noise_mean_corrected'][i]))
  print(number,utc,x,y,s['rh98'],s['noise']);shots.append(s)
 return shots

def cloud(shots):
 trans=pyproj.Transformer.from_crs(3857,3310,always_xy=True)
 sets=[[] for s in shots]
 for path in ([sys.argv[1]] if len(sys.argv)>1 else replay()):
  with laspy.open(path) as reader:
   for c in reader.chunk_iterator(500000):
    x,y=trans.transform(np.asarray(c.x),np.asarray(c.y));z=np.asarray(c.z);cl=np.asarray(c.classification)
    mask=(x>=-160800)&(x<-159800)&(y>=-195083)&(y<-194083)&((cl==1)|(cl==2))
    for s,parts in zip(shots,sets):
     dx=x-s['x'];dy=s['y']-y;m=mask&(dx*dx+dy*dy<155**2)
     if m.any():parts.append(np.c_[dx[m],z[m],dy[m],cl[m]])
 for i,(s,parts) in enumerate(zip(shots,sets)):
  a=np.vstack(parts);a=a[np.lexsort(a.T)]
  g=a[a[:,3]==2,:3];tree=cKDTree(g[:,[0,2]])
  ref=np.median(g[tree.query([0,0],k=15)[1],1])
  r=np.hypot(a[:,0],a[:,2]);keep=(r<55)|(np.random.default_rng(41).random(len(a))<(55/r)**2)
  a=a[keep];r=r[keep]
  h=a[:,1]-np.median(g[tree.query(a[:,[0,2]],k=5)[1],1],axis=1)
  s.update(ground2018=float(ref),returns=len(a),inside=int((r<=12.5).sum()),airborneP98=round(float(np.percentile(h[(r<=12.5)&(a[:,3]==1)],98)),2))
  a[:,1]-=ref;a[:,3]=np.where(a[:,3]==2,-1,np.maximum(0,h))
  np.rint(a*100).astype('<i2').tofile(out/f'plot{i}.bin')
  print(s['returns'],s['inside'],s['ground2018'],s['airborneP98'])
if __name__=='__main__':
 model()
 earth=cache('earth.jpg',sat)
 Image.open(earth).crop((0,0,4096,1800)).save(out/'pacific.jpg',quality=93)
 shots=subset();cloud(shots)
 (out/'shots.json').write_text(json.dumps(shots,separators=(',',':')))
 sources=dict(granules=ids,urls=urls,station=station,modis=sat,usgs=ept+'ept.json',sha256={k:sha('cache/'+k) for k in ['L1.h5','L2.h5','iss.glb','earth.jpg']})
 (out/'sources.json').write_text(json.dumps(sources,indent=2))
