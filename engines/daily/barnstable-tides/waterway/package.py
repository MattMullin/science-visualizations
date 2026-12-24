from pathlib import Path
import json,base64,hashlib,sys
def read(f):return Path(f).read_text('utf8')
def embed(name,s):
    assert '</script' not in s
    return '<script type="application/octet-stream" id="embed-'+name+'">'+s+'</script>\n'
s=read('index.html').replace('<link rel="stylesheet" href="style.css">','<style>'+read('style.css')+'</style>')
s=s.split('<script type="module"')[0]
for name in ['survey.json','views.json','surface.vert','surface.frag']:
    s+=embed(name,read(name))
for v in json.loads(read('views.json')):
    name=v[0]+'.jpg'
    s+=embed(name,base64.b64encode(Path(name).read_bytes()).decode())
out=Path('../Barnstable Harbor - Full Waterway.html')
with out.open('wb') as f:
    f.write(s.encode())
    for step in (8,4,2,1):
        for key,desc in json.loads(read('survey.json'))['tiles'].items():
            if not key.startswith(str(step)+'-'):continue
            data=Path('tiles',key+'.gz').read_bytes()
            assert hashlib.sha256(data).hexdigest()==desc['sha256']
            f.write(embed(key,base64.b64encode(data).decode()).encode())
        if step==8:f.write(('<script>'+read('app.js')+'</script>\n').encode())
    f.write(b'</body></html>')
print(out,out.stat().st_size)
