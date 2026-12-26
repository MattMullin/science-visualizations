import hashlib,json,re
from pathlib import Path
p=Path(__file__).resolve().parent
def digest(f):
 return dict(bytes=f.stat().st_size,sha256=hashlib.sha256(f.read_bytes()).hexdigest())
data=dict(versions=dict(python='3.12',numpy='2.3.5',scipy='1.17.0',Pillow='13.0.0',gcc='14.2.0',ffmpeg='7.1.6',playwright='1.62.0',chromium='138'),
 inputs={name:dict(url=url,**digest(Path(name))) for name,url in re.findall("get\\('([^']+)','([^']+)'",(p/'prepare.py').read_text())},
 assets={f.name:digest(f) for f in sorted(p.iterdir()) if f.suffix in ['.gz','.jpg','.png']},
 master=dict(width=3840,height=2160,fps=24,frames=360,codec='h264',audio=False,**digest(Path('Pillars.mp4'))))
(p/'manifest.json').write_text(json.dumps(data,indent=2)+'\n')
