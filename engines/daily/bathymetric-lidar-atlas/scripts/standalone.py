"""Embed the atlas assets for a single local file that needs no server."""
import base64,json
from pathlib import Path
def read(name):return Path(name).read_text('utf8')
files={p.as_posix():base64.b64encode(p.read_bytes()).decode() for p in [*Path('data').glob('*'),*Path('.').glob('terrain.*')] if p.is_file()}
s=read('index.html').replace('<link rel="stylesheet" href="style.css">','<style>'+read('style.css')+'</style>')
s=s.replace('<script type="module" src="app.js"></script>','<script type="module">\nwindow.atlasFiles='+json.dumps(files)+';\n'+read('app.js')+'</script>')
Path('Bathymetric LiDAR Atlas.html').write_text(s,'utf8')
