"""From waterway/desktop after node movie.mjs. FFMPEG can specify a local binary."""
from pathlib import Path
import os,subprocess,json,re,hashlib,sys
ff=os.getenv('FFMPEG','ffmpeg')
wide='--scorton' not in sys.argv
label='harbor' if wide else 'scorton'
frames=Path('../../cache/harbor-frames' if wide else '../../cache/tide-frames')
out=Path('../../film');out.mkdir(exist_ok=True)
master=out/('Barnstable Harbor - Master.mp4' if wide else 'Scorton Creek - Master.mp4')
post=out/('Barnstable Harbor - Full Tide Cycle - 4K.mp4' if wide else 'Scorton Creek - Barnstable Tides - 4K.mp4')
def encode(*params):
 subprocess.run([ff,'-y','-v','error','-xerror',*map(str,params)],check=True)
data=json.loads((frames/'frames.json').read_bytes())
assert len(data)==900 and all(0<b[0]-a[0]<51100 for a,b in zip(data,data[1:]))
assert abs(data[0][1]+1.793)<.001 and abs(data[-1][1]+2.209)<.001
proof=[]
for file,extra in [(master,['-preset','veryfast','-crf',14]),(post,['-preset','fast','-crf',18,'-maxrate','21600k','-bufsize','30M'])]:
 print('Encoding',file,flush=True)
 encode('-threads',5,'-framerate',30,'-i',frames/'%04d.jpg','-frames:v',900,'-vf','scale=in_range=full:out_range=tv:in_color_matrix=bt601:out_color_matrix=bt709,format=yuv420p','-color_primaries','bt709','-colorspace','bt709','-color_trc','bt709','-an','-c:v','libx264','-threads',10,*extra,'-movflags','+faststart',file)
 run=subprocess.run([ff,'-xerror','-threads','6','-i',str(file),'-f','null','-'],capture_output=True,check=True)
 log=run.stderr.decode(errors='ignore')
 assert int(re.findall(r'frame=\s*(\d+)',log)[-1])==900 and '3840x2160' in log and '30 fps' in log and 'Audio:' not in log and '00:00:30.00' in log
 proof.append(dict(name=file.name,bytes=file.stat().st_size,sha256=hashlib.sha256(file.read_bytes()).hexdigest(),dimensions=[3840,2160],seconds=30,frames=900,fps=30,fullDecode=True,silent=True))
 print(proof[-1],flush=True)
assert post.stat().st_size<100_000_000
encode('-i',post,'-vf',r'select=eq(n\,0)+eq(n\,170)+eq(n\,415)+eq(n\,590)+eq(n\,750)+eq(n\,899),scale=600:338,tile=2x3','-frames:v',1,'-q:v',2,f'../../cache/{label}-contact.jpg')
(out/f'{label}-verified.json').write_text(json.dumps(proof,indent=2))
