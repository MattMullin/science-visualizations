"""Run in waterway/desktop after generating the compact tides edition."""
from pathlib import Path
import json,base64,hashlib
src=Path('..').resolve()
dest=src.parent/'Barnstable Desktop'
dest.mkdir(exist_ok=True)
read=lambda p:Path(p).read_text('utf8')
page=read(src.parent/'Barnstable Tides - Compact.html')
# Keep the tested live water shader, tiles and registered imagery. Exclude the
# dated replay, controls, gauge inputs and pointer handling.
def sub(s,start,end,repl=''):
    i=s.index(start)
    return s[:i]+repl+s[s.index(end,i):]
body=page[page.index('<script type="application/octet-stream" id="embed-creeks.gz"'):]
data,logic=body.split('<script>',1)
engine,data4=logic.split('</script>',1)
engine=engine[:engine.index('function stop(){')]
engine=sub(engine,' views.forEach',' await Promise.all(Object.keys',' await initCreeks();await initFlats()\n')
engine=sub(engine,' const initial=','\n}'," initEdge();selectScene(location.hash.slice(1));beginClock()")
engine=engine.replace('[gl.FRAGMENT_SHADER,fragment]', '[gl.FRAGMENT_SHADER,edgeShader(fragment)]')
engine=engine.replace(' creekUniforms()', " gl.uniform1i(loc('wideView'),heading===0?1:0)\n creekUniforms()")
engine=sub(engine,'function go(','function draw()',"""function selectScene(id){
 let i=views.findIndex(row=>row[0]===id)
 if(i<0)i=0
 heading=i
 v=view(i)
 if(i===0){
   // Fit the entire surveyed window between the clock and tide readout.
   const portrait=W()/H()<.93
   v.x=10240;v.y=portrait?3584:3760;v.tilt=82;v.yaw=portrait?-90:0
   v.span=fit()*Math.max((portrait?7168:20480)/W(),(portrait?20480:7168)/(H()*.68))
 }
 if(i===9){v.x=875;v.y=1070;v.span=1710;v.tilt=67}
 if(i===6){v.span=6800;v.y=3950}
 document.body.dataset.view=views[i][0]
 $('place').textContent=i===0?'Barnstable Harbor':views[i][1]
 draw()
}
""")
engine=sub(engine,' shift=H()', ' const span=', ' shift=0\n')
engine=sub(engine," $('north').querySelector", ' if(!failed)status')
engine=engine.replace('step=Math.max(step,4)','step=heading===0?4:heading===9&&innerWidth/innerHeight>=1.3?1:Math.max(step,4)')
engine=engine.replace('while(!keys.every(k=>store.has(k))&&step<8){step*=2','while(!keys.every(k=>store.has(k))&&step<8){step=Math.max(4,2*step)')
engine=engine.replace('gl.uniform1i(loc(\'useFlow\'),flowMode&&flowCode?1:0)',"gl.uniform1i(loc('useFlow'),0)")
engine=engine.replace('preserveDrawingBuffer:true','preserveDrawingBuffer:false').replace('antialias:true','antialias:false')
engine=engine.replace(" $('source').href=URL.createObjectURL(new Blob([json],{type:'application/json'}))","")
engine=engine.replace('clockTime:(performance.now()/1000)%1200','clockTime:(performance.now()/1700)%1200')
engine=engine.replace('function fail(e){',"function fail(e){window.chrome?.webview?.postMessage('failed');")
# Scorton Creek has an extra 1 m inset. The full harbor uses the 4 m grid.
meta=json.loads(read(src/'tidal-survey.json'))
for j in range(5):
 for i in range(4):
    k=f'1-{i}-{j}'
    for folder,key,records in [('tiles',k,meta['tiles']),('wet','wet-'+k,meta['connection']['tiles'])]:
        if k not in records:continue
        raw=(src/folder/(k+'.gz')).read_bytes()
        assert hashlib.sha256(raw).hexdigest()==(records[k]['sha256'] if folder=='tiles' else records[k])
        data+=f'<script type="application/octet-stream" id="embed-{key}">'+base64.b64encode(raw).decode()+'</script>\n'
tides=read(src/'tides.js').split('function chart(')[0]
flats=read(src/'flats.js').split('function displayCheck(')[0]
creeks=read(src/'creeks.js').split("$('channels').onchange")[0]
js='\n'.join([engine,tides,flats,creeks,read('wall.js')])
page=read('wall.html')+data+data4.split('</body>')[0]+'<script>'+js+'</script></body></html>'
out=dest/'Tides.html'
out.write_bytes(page.encode())
print(out,out.stat().st_size)
