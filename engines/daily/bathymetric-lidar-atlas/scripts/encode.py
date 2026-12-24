from pathlib import Path
import subprocess,os,hashlib,json,re
ff=os.environ.get('FFMPEG','ffmpeg')
folder=Path('film')
master=folder/'Atlas-master.mp4'
post=folder/'Bathymetric LiDAR Atlas - 4K.mp4'
def encode(*args):
    subprocess.run([ff,'-loglevel','error','-y',*map(str,args)],check=True)
encode('-i',master,'-c:v','libx264','-threads',8,'-preset','fast','-crf',19,'-maxrate','23500k','-bufsize','32M','-pix_fmt','yuv420p','-an','-movflags','+faststart',post)
assert post.stat().st_size<100_000_000
clips=[]
for i,key in enumerate(['Dry Tortugas','Looe Key','Sleeping Bear Dunes','Marthas Vineyard','Maui']):
    path=folder/(key+' - 4K.mp4')
    encode('-ss',i*6,'-i',master,'-frames:v',180,'-c:v','copy','-an','-movflags','+faststart',path)
    clips.append(path)
videos=[]
for path in [master,post]+clips:
    r=subprocess.run([ff,'-xerror','-threads','6','-i',str(path),'-f','null','-'],capture_output=True,check=True)
    log=r.stderr.decode(errors='ignore')
    count=int(re.findall(r'frame=\s*(\d+)',log)[-1])
    assert count==(180 if path in clips else 900) and '3840x2160' in log and '30 fps' in log and 'Audio:' not in log
    videos.append(dict(path=str(path.resolve()),bytes=path.stat().st_size,sha256=hashlib.file_digest(path.open('rb'),'sha256').hexdigest(),width=3840,height=2160,fps=30,frames=count,duration=count/30,silent=True,fullDecode=True))
    print(path,count,flush=True)
(folder/'verified.json').write_text(json.dumps(videos,indent=2))
encode('-i',post,'-vf','fps=1/3,scale=512:288,tile=2x5','-frames:v',1,'-q:v',2,'cache/proof.jpg')
