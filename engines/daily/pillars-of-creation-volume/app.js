const $=s=>document.querySelector(s), c=$('canvas'), g=c.getContext('webgl2',{alpha:false,antialias:false})
const play=$('#play'),seek=$('#seek'),preset=$('#preset'),obs=$('#observations'),info=$('dialog')
let running=false,ms=0,last=0,dirty=true,ir=0,center,dist,yaw,pitch,lens,budget=650000,settle=0
function stop(){running=false;play.textContent='Play'}
function fly(t){
 ms=t;seek.value=t;$('#time').textContent='0:'+String(Math.floor(t/1000)).padStart(2,'0')
 t/=15000
 const s=t*t*(3-2*t)
 center=[-.5+2.2*s+Math.max(0,1-innerWidth/innerHeight)*4*(1-s),-8,15+10*s];dist=158-132*(t*.34+s*.66);lens=.435-.035*s
 yaw=pitch=0;preset.selectedIndex=t===0?0:t===1?2:3;dirty=true
}
fly(0)
play.onclick=()=>{if(running)return stop();if(ms>=15000)fly(0);last=performance.now();running=true;play.textContent='Pause'}
seek.oninput=()=>{stop();fly(+seek.value)}
preset.onchange=()=>{
 stop();let i=preset.selectedIndex;fly(i===2?15000:0)
 if(i===1){yaw=1.48;center=[0,-13,10];dist=155;lens=.62;preset.selectedIndex=1}
}
$('#ir').onclick=$('#visible').onclick=e=>{
 ir=+(e.target.id==='ir');$('#visible').classList.toggle('active',!ir);$('#ir').classList.toggle('active',!!ir);dirty=true
}
$('#compare').onclick=e=>{
 stop();obs.hidden=!obs.hidden;$('footer').hidden=!obs.hidden;e.target.textContent=obs.hidden?'Observations':'Back to 3D'
 $('#label').textContent=obs.hidden?'M16 · Science visualization':'M16 · Observations in mapped color'
 $('#hide').hidden=!obs.hidden;dirty=true
}
$('#about').onclick=()=>{stop();info.showModal()}
$('#hide').onclick=()=>{if(obs.hidden)document.body.classList.toggle('clean')}
onkeydown=e=>{
 if(info.open)return
 if(e.key.toLowerCase()==='h')$('#hide').click()
 if(e.code==='Space'&&obs.hidden&&![ 'BUTTON','INPUT','SELECT'].includes(e.target.tagName)){e.preventDefault();play.click()}
}
function basis(){
 let a=Math.cos(yaw),b=Math.sin(yaw),u=Math.cos(pitch),v=Math.sin(pitch)
 return [[b*u,a*u,v],[a,-b,0],[-v*b,-v*a,u]]
}
function edit(r=1){
 stop();preset.selectedIndex=3;dist=Math.max(3,Math.min(450,dist*r));dirty=true;settle=performance.now()+180
}
const fingers=new Map()
c.oncontextmenu=e=>e.preventDefault()
c.onpointerdown=e=>{
 if(document.body.classList.contains('clean')){$('#hide').click();return}
 c.setPointerCapture(e.pointerId);fingers.set(e.pointerId,e)
}
c.onlostpointercapture=e=>fingers.delete(e.pointerId)
c.onpointermove=e=>{
 const old=fingers.get(e.pointerId);if(!old)return
 fingers.set(e.pointerId,e)
 const other=[...fingers.values()].find(p=>p!==e),dx=e.clientX-old.clientX,dy=e.clientY-old.clientY
 if(other||e.shiftKey||e.buttons===2){
 const [,r,u]=basis(),scale=dist*lens/innerHeight/(other?2:1)
 center=center.map((v,i)=>v+(dy*u[i]-dx*r[i])*scale)
 if(other){let span=p=>Math.max(1,Math.hypot(p.clientX-other.clientX,p.clientY-other.clientY));return edit(span(old)/span(e))}
 }else{yaw+=dx*.006;pitch=Math.min(1.53,Math.max(-1.53,pitch+dy*.006))}
 edit()
}
c.onwheel=e=>{e.preventDefault();edit(Math.exp(e.deltaY*.0012))}
onresize=()=>dirty=true
async function setup(){
 if(!g)throw Error('WebGL2 required')
 const program=g.createProgram()
 function shader(type,src){
 const s=g.createShader(type);g.shaderSource(s,src);g.compileShader(s)
 if(!g.getShaderParameter(s,g.COMPILE_STATUS))throw Error(g.getShaderInfoLog(s))
 g.attachShader(program,s)
 }
 shader(g.VERTEX_SHADER,`#version 300 es
 void main(){gl_Position=vec4(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.,0.,1.);}`)
 shader(g.FRAGMENT_SHADER,await(await fetch('dust.frag')).text())
 g.linkProgram(program);if(!g.getProgramParameter(program,g.LINK_STATUS))throw Error(g.getProgramInfoLog(program))
 g.useProgram(program)
 const loc=name=>g.getUniformLocation(program,name)
 function tex(unit,name,target,mode){
 g.activeTexture(g.TEXTURE0+unit);g.bindTexture(target,g.createTexture());g.uniform1i(loc(name),unit)
 for(const p of [g.TEXTURE_MIN_FILTER,g.TEXTURE_MAG_FILTER])g.texParameteri(target,p,g.LINEAR)
 for(const p of [g.TEXTURE_WRAP_S,g.TEXTURE_WRAP_T,g.TEXTURE_WRAP_R])g.texParameteri(target,p,mode)
 }
 let data=new Uint8Array(await(await fetch('dust.gz')).arrayBuffer())
 if(data[0]===31&&data[1]===139)data=new Uint8Array(await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer())
 if(data.length!==192*320*384*2)throw Error('Invalid volume')
 tex(0,'volume',g.TEXTURE_3D,g.CLAMP_TO_EDGE)
 g.texImage3D(g.TEXTURE_3D,0,g.RG8,192,320,384,0,g.RG,g.UNSIGNED_BYTE,data)
 let seed=17
 tex(1,'grain',g.TEXTURE_3D,g.REPEAT)
 g.texImage3D(g.TEXTURE_3D,0,g.RGB8,64,64,64,0,g.RGB,g.UNSIGNED_BYTE,Uint8Array.from({length:64**3*3},()=> (seed=Math.imul(1664525,seed)+1013904223|0)>>>24))
 const sky=new Image();sky.src='sky.jpg';await sky.decode()
 tex(2,'sky',g.TEXTURE_2D,g.MIRRORED_REPEAT)
 g.pixelStorei(g.UNPACK_FLIP_Y_WEBGL,true);g.texImage2D(g.TEXTURE_2D,0,g.RGB,g.RGB,g.UNSIGNED_BYTE,sky)
 $('#status').hidden=true
 let prev=0,wasMoving=false
 function draw(now){
 requestAnimationFrame(draw)
 if(!obs.hidden)return
 if(running){fly(Math.min(ms+Math.max(0,now-last),15000));last=now;if(ms>=15000)stop()}
 let moving=running||now<settle
 if(!dirty&&moving===wasMoving)return
 if(moving&&wasMoving)budget=Math.max(110000,Math.min(1800000,budget*(now-prev>42?.8:now-prev<24?1.08:1)))
 prev=now;wasMoving=moving;dirty=false
 let ratio=Math.min(devicePixelRatio,Math.sqrt((moving?budget:2200000)/(innerWidth*innerHeight)))
 let w=Math.round(innerWidth*ratio),h=Math.round(innerHeight*ratio)
 if(c.width!==w||c.height!==h){c.width=w;c.height=h;g.viewport(0,0,w,h)}
 let [f,r,u]=basis()
 for(let [key,v] of Object.entries({forward:f,right:r,up:u,eye:center.map((x,i)=>x-dist*f[i])}))g.uniform3fv(loc(key),v)
 g.uniform1f(loc('lens'),lens*Math.max(1,(lens===.62?1.1:.92)*h/w));g.uniform1f(loc('ir'),ir)
 g.uniform1f(loc('stepSize'),moving?(budget<350000?.57:.37):.21)
 g.uniform2f(loc('res'),w,h);g.drawArrays(g.TRIANGLES,0,3)
 }
 requestAnimationFrame(draw)
}
setup().catch(e=>{console.error(e);$('#status').textContent='3D unavailable · Open Observations or try a WebGL2 browser.'})
