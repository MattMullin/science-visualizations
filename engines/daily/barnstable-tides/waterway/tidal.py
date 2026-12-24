"""Package Tide app from the validated standalone waterway engine and additional tidal connectivity tiles."""
from pathlib import Path
import sys
lite='--lite' in sys.argv
import hashlib,base64,json,gzip
def read(f):return Path(f).read_text('utf8')
def replace_between(s,start,end,value):
    return s[:s.index(start)]+value+s[s.index(end,s.index(start)):]
def embed(name,s):
    assert '</script' not in s
    return '<script type="application/octet-stream" id="embed-'+name+'">'+s+'</script>\n'
v=read('surface.vert').replace('float z=surface==1?0.:(altitude-plane)*vertical;','float z=(surface==1?plane:altitude)*vertical;')
f=read('surface.frag').replace('float f=h/(limits.y-plane);','float f=h/limits.y;').replace('1.5/(limits.y-plane)','1.5/limits.y')
f=f.replace('float d=max(0.,-h/(plane-limits.x));','''float d=max(0.,-h/9.);
   float gate=floor(texelFetch(grid,ivec2(uv*vec2(textureSize(grid,0))),0).a*255.+.5);
   bool connected=gate<.5 || (gate<254.5 && plane>=gate*.1-2.5);''').replace('if(h>=0.)discard;','if(h>=0.||!connected)discard;')
f=f.replace('vec3 c=h>0.?land(h):bottom(d);','''float shore=smoothstep(.0,.28,altitude-1.48);
   vec3 sand=mix(vec3(.48,.39,.27),vec3(.95,.82,.58),smoothstep(-2.0,1.40,altitude));
   sand*=.85+.15*smoothstep(.0,.48,h);
   vec3 exposed=mix(sand,land(altitude),shore);
   vec3 c=(h<0.&&connected)?mix(exposed,bottom(d),smoothstep(0.,.5,-h)):exposed;
   if(h<0.&&connected)c=mix(c,vec3(.86,1.,.94),.48*(1.-smoothstep(.00,.07,-h)));''')
f=f.replace('(.64+.36*smoothstep(0.,.45,d))','(.49+.51*smoothstep(0.,.51,d))').replace('1.4*shine','1.02*shine').replace('float shine=exp','float shine=exp')
f=f.replace('vec3(.10,.87,.79)','vec3(.27,.69,.64)').replace('vec3(.01,.31,.50)','vec3(.035,.29,.43)').replace('vec3(.44,.90,.79)','vec3(.55,.79,.70)').replace('vec3(.075,.68,.68)','vec3(.13,.54,.55)').replace('.19*shine','.14*shine').replace('1.02*shine','.80*shine').replace('(.3+.80*shine)','(.17+.80*shine)').replace('(a+b-1.)*.09','(a+b-1.)*.061')
a=read('app.js').replace('const plane=.03048,store=',"let plane=0,tideAvailable=false\nconst store=").replace("nav=document.querySelector('nav')","nav=$('reach')").replace(", slider=$('opacity')","")
a=replace_between(a," views.forEach(([id,title]"," await Promise.all(Object.keys", """ views.forEach(([id,title],i)=>nav.add(new Option(title,i)))
 nav.onchange=()=>go(Number(nav.value))
 beginTides()
""")
a=a.replace("go(Math.max(0,views.findIndex(s=>s[0]===location.hash.slice(1))),false)","const initial=views.findIndex(s=>s[0]===location.hash.slice(1));go(initial<0?6:initial,false)")
a=a.replace(" const n=width*height", """ let gate
 if(manifest.connection.tiles[key]){
   const encoded=packaged('wet-'+key)
   const raw=Uint8Array.fromBase64?Uint8Array.fromBase64(encoded):Uint8Array.from(atob(encoded),c=>c.charCodeAt(0))
   gate=new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer())
   if(gate.length!==width*height)throw Error('Invalid tide mask')
 }
 const n=width*height""")
a=a.replace("if(bytes.length!==n*3)","if(bytes.length!==n*3&&bytes.length!==n*4)").replace('pixels[4*i+3]=255','pixels[4*i+3]=gate?.[i]||0')
a=replace_between(a," $('where').textContent"," history.replaceState"," nav.value=i\n")
a=a.replace("opacity:slider.value/100,clockTime:slider.value*.023","opacity:.87,clockTime:(performance.now()/1000)%1200")
a=a.replace("if(+slider.value)","if(tideAvailable)")
a=replace_between(a," $('vertical').innerHTML"," $('north').querySelector","")
a=replace_between(a," $('meta').textContent"," const max=Math.min"," $('meta').textContent='2018 LiDAR · '+step+' m grid'\n")
a=a.replace("shift=H()<510?.02:W()<741?.104:.064","shift=H()<510?.03:W()<741?.115:.09")
a=a.replace("height=plane","height=0").replace("*(height-plane)*v.ex","*height*v.ex")
a=a.replace("if(W()<600)span*=.85","if(W()<600)span*=i===6?.68:i===9?.65:.85")
a=a.replace("$('home').onclick=()=>go(0)","").replace("cancelAnimationFrame(fade);slider.value=46;v.ex=1;go(0,false)","v.ex=1;go(6,false)")
a=replace_between(a,"$('vertical').onclick","canvas.oncontextmenu","")
a=a.replace("if(!v||e.target===slider)return","if(!v||e.target===$('time')||e.target===nav)return")
a=a.replace("start().catch(fail)",read('gauge.js')+"\n"+read('tides.js')+"\n"+read('flats.js')+"""
if(!matchMedia('(prefers-reduced-motion: reduce)').matches)setInterval(()=>{
 if(v&&!document.hidden&&!playing&&!flight&&!touches.size&&pointer.hidden&&$('details').hidden&&!working.size)draw()
},170)
start().catch(fail)""")
a=a.replace("if(!manifest","if(!manifest").replace("if(v&&!document.hidden&&!playing&&!flight&&!touches.size&&pointer.hidden&&$('details').hidden&&!working.size)draw()", "if(v&&!document.hidden&&!playing&&!flight&&!touches.size&&pointer.hidden&&$('details').hidden&&!working.size&&level<=2)draw()")
s=read('index.html').replace('<title>Barnstable Harbor · Full Waterway','<title>Barnstable Harbor · Tides').replace('<link rel="stylesheet" href="style.css">','<style>'+read('style.css')+read('tides.css')+'</style>')
s=replace_between(s,'<header>','<div id="status"',read('tides.html'))
s=s.split('<footer>')[0]+read('dock.html')
views=json.loads(read('views.json'))
views.append(['basin','Main basin','Barnstable Harbor',11430,4070,-8,52,7490])
views.append(['shoal','Eastern flats','Sandy Neck to Bass Hole',15050,3230,0,74,6750])
views.append(['creeks','Marsh channels','Great Marshes',6400,3900,0,68,5740])
views.append(['scorton','Scorton Creek','East Sandwich · Cape Cod Bay',880,1060,0,69,1700])
a=a.replace(' beginTides()', ' await initFlats()\n beginTides()',1).replace('store.set(key,{values,width','store.set(key,{values,gate,width')
a=a.replace('gl.clear(gl.COLOR_BUFFER_BIT',"""gl.uniform1f(loc('lastHigh'),previousHigh)
 gl.uniform1f(loc('splitPixel'),compare?split*width:-1)
 gl.clear(gl.COLOR_BUFFER_BIT""")
a=a.replace("if(z!==-32768)text=(z/100).toFixed(2)+' m NAVD88'","""if(z!==-32768){
     const note=inspectWet(Math.round(ax+(bx-ax)*t),Math.round(ay+(by-ay)*t),z/100)
     text=(z/100).toFixed(2)+' m NAVD88'+(note?' · '+note:'')
     if(compare&&x<W()*split)text='Sentinel-2 · Aug 16, 2025'
   }""").replace("if(!v||e.target===$('time')", "if(!v||e.target===$('swipe')||e.target===$('time')")
v=v.replace('uniform sampler2D grid;', 'uniform sampler2D grid;\nuniform float lastHigh;\nout float waterZ;')
v=v.replace('float z=(surface==1?plane:altitude)*vertical;', '''float gate=floor(v.a*255.+.5);
 float sill=gate*.1-2.5;
 bool retained=gate>.5 && gate<254.5 && plane<sill && sill<=lastHigh;
 waterZ=retained?max(plane,sill-.1):plane;
 float z=(surface==1?waterZ:altitude)*vertical;''')
f=f.replace('uniform sampler2D grid;', '''uniform sampler2D grid,wetFlats,satellite;
uniform float lastHigh,splitPixel;
in float waterZ;''')
f=f.replace('float h=altitude-plane;', '''vec2 sat=world-vec2(1.5,4.5);
 if(gl_FragCoord.x<splitPixel){
   if(surface==1)discard;
   color=vec4(texture(satellite,sat/vec2(20480.,7170.)).rgb,1.);
   return;
 }
 float h=altitude-waterZ;''')
f=f.replace('bool connected=gate<.5 || (gate<254.5 && plane>=gate*.1-2.5);','''float sill=gate*.1-2.5;
 bool trapped=gate>.5 && gate<254.5 && plane<sill && sill<=lastHigh && altitude<sill-.1;
 bool connected=trapped || gate<.5 || (gate<254.5 && plane>=sill);''')
f=f.replace('color=vec4(c,opacity*','''if(trapped)c=mix(c,vec3(.15,.38,.36),.58);
   color=vec4(c,opacity*''')
f=f.replace('sand*=.85+.15*smoothstep(.0,.48,h);','''float wet=texture(wetFlats,sat/vec2(20480.,7160.)).r*(1.-smoothstep(.10,.55,altitude));
   float low=1.-smoothstep(.15,1.4,altitude);
   sand=mix(sand,vec3(.62,.59,.47),low*.48);
   float glisten=.04*noise(world*.033)+.025*noise(world*.19);
   float tone=dot(texture(satellite,sat/vec2(20480.,7170.)).rgb,vec3(.21,.72,.07));
   float east=smoothstep(10000.,12000.,world.x);
   glisten+=east*clamp((tone-.46)*.48,-.13,.16);
   vec3 tidalFlat=mix(vec3(.24,.44,.43),vec3(.53,.60,.51),smoothstep(-1.8,.12,altitude));
   sand=mix(sand,tidalFlat,wet*.92)+low*glisten;
   sand*=.84+.16*smoothstep(.0,.48,h);''')
# Bake the verified December experiment separately from the live tide clock.
run=Path('run-dec2416')
frames=sorted(run.glob('*.gz'))
report=json.loads(read(run/'report.json'))
assert len(frames)==289 and report['dx']==16 and report['dt']==.4
rows=report['data'][-289:]
assert rows[0][0]==180000 and rows[-1][0]==266400
assert all(all(t is not None for t in row[2:5]) for row in rows)
s=s.replace('</style>',read('replay.css')+'</style>',1).replace('<section class="glass" id="tides">',read('replay.html')+'<section class="glass" id="tides">')
s+=embed('flow-index',json.dumps(dict(start='2026-12-24T05:00:00Z',data=rows)))
hashes=[]
for i,path in enumerate(frames):
    assert int(path.stem)==round(rows[i][0]/.4)
    raw=path.read_bytes()
    assert len(gzip.decompress(raw))==1280*448
    hashes.append(hashlib.sha256(raw).hexdigest())
    s+=embed('flow'+str(i),base64.b64encode(raw).decode())
a=a.replace(' await initFlats()', ' initReplay()\n await initFlats()')
a=a.replace('start().catch(fail)',read('replay.js')+'\nstart().catch(fail)')
a=a.replace('if(!v||e.target===', "if(!v||e.target===$('flowTime')||e.target===")
a=a.replace("gl.uniform1f(loc('splitPixel')","gl.uniform1i(loc('useFlow'),flowMode&&flowCode?1:0)\n gl.uniform1f(loc('splitPixel')")
a=a.replace("go(initial<0?6:initial,false)","go(initial<0?6:initial,false);if(initial<0&&requestedReplay)enterFlow()")
a=a.replace('async function start(){', "const requestedReplay=location.hash==='#flow'\nasync function start(){")
v=v.replace('out float waterZ;', 'out float waterZ;\nuniform sampler2D flowMap;\nuniform int useFlow;')
v=v.replace('float z=(surface==1?', '''if(useFlow==1){
   float code=floor(textureLod(flowMap,world/vec2(20480.,7168.),0.).r*255.+.5);
   waterZ=code>0.?(code-126.)*.02:altitude;
 }
 float z=(surface==1?''')
f=f.replace('in float waterZ;', 'in float waterZ;\nuniform sampler2D flowMap;\nuniform int useFlow;')
f=f.replace('if(surface==1){','''if(useFlow==1){
   float code=floor(texture(flowMap,world/vec2(20480.,7168.)).r*255.+.5);
   trapped=false;
   connected=code>0.;
   h=connected?altitude-(code-126.)*.02:0.;
   d=max(0.,-h/9.);
 }
 if(surface==1){''')
f=f.replace('if(h<0.&&connected)c=mix(c,vec3(.86,1.,.94),.48*','if(h<0.&&connected)c=mix(c,vec3(.86,1.,.94),(useFlow==1?.04:.48)*')
f=f.replace('if(trapped)c=mix(c,vec3(.15,.38,.36),.58);','''if(trapped)c=mix(c,vec3(.15,.38,.36),.58);
   if(useFlow==1)c=mix(vec3(.28,.47,.46),c,smoothstep(.04,.35,-h));''')
meta=json.loads(read('tidal-survey.json'))
meta['channels']=json.loads(read('creeks.json'))
raw=Path('creeks.gz').read_bytes()
assert hashlib.sha256(raw).hexdigest()==meta['channels']['sha256']
s+=embed('creeks.gz',base64.b64encode(raw).decode())
a=a.replace("start().catch(fail)",read('creeks.js')+'\nstart().catch(fail)').replace(' initReplay()', ' await initCreeks()\n initReplay()',1)
a=a.replace("gl.uniform1f(loc('lastHigh')","creekUniforms()\n gl.uniform1f(loc('lastHigh')")
a=a.replace('&&level<=2)draw()', '&&(level<=2||heading===1||heading===8||heading===9))draw()')
a=a.replace("let text='No survey value'", """const [cx,cy]=world(x,y,plane)
 let text=creekAt(cx,cy)>0?'Mapped water · Bed unknown':'No survey value'
 if(compare&&x<W()*split&&creekAt(cx,cy))text='Sentinel-2 · Aug 16, 2025'""")
a=a.replace("const note=inspectWet(", """const note=creekAt(cx,cy)>=150?(cx<1160&&cy<2320?'Mapped creek · depth unknown':'Aerial water · depth unknown'):inspectWet(""")
a=a.replace("if(!v||e.target===$('flowTime')","if(!v||e.target===$('channels')||e.target===$('flowTime')")
f=f.replace('void main(){',read('creeks.glsl')+'\nvoid main(){')
f=f.replace('if(missing>0.000001) discard;', '''vec2 mapped=showCreeks==1?channelAt(world):vec2(0.);
 if(missing>.000001){
   if(mapped.r<.2||surface==0)discard;
   if(gl_FragCoord.x<splitPixel)color=vec4(texture(satellite,(world-vec2(1.5,4.5))/vec2(20480.,7170.)).rgb,1.);
   else color=vec4(mappedSurface(mapped),1.);
   return;
 }''')
f=f.replace('float shade=tex.b*255./142.;','''float shade=tex.b*255./142.;''')
f=f.replace('color=vec4(c,1.);','''if(mapped.r>.5){
     float creek=smoothstep(.61,1.,mapped.r);
     float amount=mix(.79,.96,creek);
     if(connected&&h<0.)amount*=1.-smoothstep(.0,.80,-h);
     vec3 water=mappedSurface(mapped);
     water=mix(water,vec3(.26,.64,.64),.44*(1.-creek));
     if(mapped.g>0.&&world.x<1160.&&world.y<2320.){
       amount=.94*smoothstep(.51,.93,mapped.r);
       if(connected&&h<0.)amount*=1.-smoothstep(.14,1.05,-h);
       water+=vec3(.02,.105,.058);
     }
     if(connected&&h<0.)water=mix(water,vec3(.24,.63,.63),.27*smoothstep(0.,.25,-h));
     c=mix(c,water*clamp(.72+.28*shade,.65,1.26),amount);
   }
   color=vec4(c,1.);''')
meta['replay']=dict(startUTC='2026-12-24T05:00:00Z',hours=24,stepSeconds=.4,outputSeconds=300,spacing=16,spinupHours=50,source='NOAA astronomical prediction proxy at open bay boundary',scheme='2D shallow water finite volume local Lax-Friedrichs, hydrostatic reconstruction, Manning friction. Uncalibrated.',samplesRowColumn=report['samples'],maxBudgetError=report['maxBudgetError'],sha256=hashes)
meta['lowWater']=json.loads(read('flats.json'))
meta['lowWater']['render']='The 20 m consensus tint is softened for display (1.4 pixel Gaussian radius), fading above +0.10 to +0.55 m NAVD88. The eastern flat shading incorporates August visible brightness. No elevations are inferred from color.'
meta['pools']='Where preceding predicted high reaches a mapped outlet, retain possible pool water 10 cm below its first connected threshold. No drainage timing or measured local depth.'
for name,digest in meta['lowWater']['files'].items():
    raw=Path(name).read_bytes()
    assert hashlib.sha256(raw).hexdigest()==digest
    s+=embed(name,base64.b64encode(raw).decode())
meta['prediction']={'events':'https://api.tidesandcurrents.noaa.gov/api/prod/datagetter?begin_date=20250101&end_date=20291231&station=8447335&product=predictions&datum=MLLW&time_zone=gmt&interval=hilo&units=metric&format=json&application=BarnstableTide','offsets':'https://api.tidesandcurrents.noaa.gov/mdapi/prod/webapi/stations/8447335/tidepredoffsets.json','sha256':hashlib.sha256(Path('predictions.json').read_bytes()).hexdigest(),'VDatum':json.loads(read('datum.json'))}
meta['reference']='Beach Point MLLW to NAVD88 offset of -1.732 m from NOAA VDatum, reported 0.117 m uncertainty. One illustrative water level across the harbor. No storm surge or current model.'
meta['pier']={'station':'https://dashboard.hohonu.io/station/hohonu-41/Town-Pier-Barnstable-Harbor-Barnstable-MA','datum_table_updated':'2026-12-20','MLLW_m_sensor':-5.370,'NAVD88_m_sensor':-3.709,'api':'https://hohonu.readme.io/reference/viewwaterlevel','max_age_minutes':15,'auto':'QC 2, rollup 1, NAVD88 m, observations only'}
for name,payload in [('views.json',json.dumps(views)),('survey.json',json.dumps(meta)),('surface.vert',v),('surface.frag',f),('predictions',read('predictions.json'))]:
    s+=embed(name,payload)
if lite:
    s=s.replace('Zoom to the 1 m grid or explore 2, 4 and 8 m overviews.', 'This smaller edition uses 4 and 8 m overviews of the 1 m survey.')
    a=a.replace(' let keys=visibleKeys(step)',' step=Math.max(step,4)\n let keys=visibleKeys(step)').replace('v.span*f,120,','v.span*f,500,')
out=Path('../Barnstable Tides - Compact.html' if lite else '../Barnstable Tides.html')
with out.open('wb') as f:
    f.write(s.encode())
    for step in ((8,4) if lite else (8,4,2,1)):
        for key,desc in meta['tiles'].items():
            if not key.startswith(str(step)+'-'):continue
            data=Path('tiles',key+'.gz').read_bytes()
            assert hashlib.sha256(data).hexdigest()==desc['sha256']
            if key in meta['connection']['tiles']:
                extra=Path('wet',key+'.gz').read_bytes()
                assert hashlib.sha256(extra).hexdigest()==meta['connection']['tiles'][key]
                f.write(embed('wet-'+key,base64.b64encode(extra).decode()).encode())
            f.write(embed(key,base64.b64encode(data).decode()).encode())
        if step==8:f.write(('<script>'+a+'</script>\n').encode())
    f.write(b'</body></html>')
print(out,out.stat().st_size)

