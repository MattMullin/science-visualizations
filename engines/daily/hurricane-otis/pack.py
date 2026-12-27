"""Package the explorer as a single offline HTML for private review."""
import base64,json,pathlib
p=pathlib.Path(__file__).resolve().parent
w=p/'web';frames=json.loads((w/'timeline.json').read_text())['frames']
for f in frames:
    f['file']='data:image/jpeg;base64,'+base64.b64encode((w/f['file']).read_bytes()).decode()
html=(w/'index.html').read_text()
html=html.replace('<script>','<script>window.OTIS_FRAMES='+json.dumps(frames,separators=(',',':'))+';</script>\n<script>',1)
html=html.replace('src="frames/000.jpg"','src="'+frames[0]['file']+'"',1)
(p/'output'/'hurricane-otis-explorer.html').write_text(html)
