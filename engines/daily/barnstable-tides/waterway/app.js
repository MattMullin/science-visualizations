'use strict';
(()=>{
const $=id=>document.getElementById(id), canvas=$('map'), nav=document.querySelector('nav')
const gl=canvas.getContext('webgl2',{alpha:false,antialias:true,preserveDrawingBuffer:true})
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x)), rad=x=>x*Math.PI/180
const status=$('status'), pointer=$('pick'), slider=$('opacity')
const W=()=>innerWidth,H=()=>innerHeight, fit=()=>Math.min(W(),H()*1.95)
const plane=.03048,store=new Map(),working=new Set(),touches=new Map()
const p=gl?.createProgram(),locs={}
let manifest,views,heading=0,v,ppm,shift,level=8,nextFrame=0,fade=0,orbiting=false
let loaded=false,failed=false,queue=[],visible=new Set(),flight=0
function fail(e){failed=true;console.error(e);status.textContent=e.message;status.hidden=false}
function packaged(id){return $('embed-'+id)?.textContent}
async function content(id){return packaged(id)??await(await fetch(id)).text()}
async function start(){
 if(!gl)throw Error('Open in a browser with WebGL 2.')
 const [json,presets,vertex,fragment]=await Promise.all(['survey.json','views.json','surface.vert','surface.frag'].map(content))
 manifest=JSON.parse(json);views=JSON.parse(presets)
 $('source').href=URL.createObjectURL(new Blob([json],{type:'application/json'}))
 for(const [type,src] of [[gl.VERTEX_SHADER,vertex],[gl.FRAGMENT_SHADER,fragment]]){
   const shader=gl.createShader(type)
   gl.shaderSource(shader,'#version 300 es\nprecision highp float;\nprecision highp int;\nprecision highp sampler2D;\n'+src)
   gl.compileShader(shader)
   if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(shader))
   gl.attachShader(p,shader)
 }
 gl.linkProgram(p)
 if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(p))
 gl.useProgram(p);gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA)
 gl.enable(gl.DEPTH_TEST);gl.disable(gl.DITHER)
 gl.clearColor(.018,.051,.089,1)
 views.forEach(([id,title],i)=>{
   let b=document.createElement('button')
   b.textContent=title
   const path=id+'.jpg',src=packaged(path)
   b.style.setProperty('--picture','url('+(src?'data:image/jpeg;base64,'+src:path)+')')
   b.onclick=()=>go(i)
   nav.append(b)
 })
 await Promise.all(Object.keys(manifest.tiles).filter(k=>k.startsWith('8-')).map(decode))
 loaded=true
 go(Math.max(0,views.findIndex(s=>s[0]===location.hash.slice(1))),false)
}
async function decode(key){
 const [step,x,y]=key.split('-').map(Number)
 const width=Math.min(513,manifest.width/step-x*512),height=Math.min(513,manifest.height/step-y*512)
 let bytes
 if(packaged('survey.json')){
    if(!$('embed-'+key)&&document.readyState==='loading')await new Promise(r=>document.addEventListener('DOMContentLoaded',r,{once:true}))
    const s=packaged(key)
    if(!s)throw Error('Missing survey tile. Please reopen this file.')
    if(Uint8Array.fromBase64)bytes=Uint8Array.fromBase64(s)
    else{
      const str=atob(s);bytes=new Uint8Array(str.length)
      for(let i=0;i<str.length;i++)bytes[i]=str.charCodeAt(i)
    }
 }else bytes=new Uint8Array(await(await fetch('tiles/'+key+'.gz')).arrayBuffer())
 if(bytes[0]===31&&bytes[1]===139)bytes=new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer())
 const n=width*height
 if(bytes.length!==n*3)throw Error('Incomplete survey tile.')
 const values=new Int16Array(n),pixels=new Uint8Array(n*4)
 let h=0
 for(let i=0;i<n;i++){
    if(i%width===0)h=0
    h=(h+(bytes[i]|bytes[n+i]<<8))&65535
    values[i]=h
    pixels[4*i]=(h>>8)^128
    pixels[4*i+1]=h&255
    pixels[4*i+2]=bytes[2*n+i]
    pixels[4*i+3]=255
 }
 const tex=gl.createTexture()
 gl.bindTexture(gl.TEXTURE_2D,tex)
 for(let fn of [gl.TEXTURE_MIN_FILTER,gl.TEXTURE_MAG_FILTER])gl.texParameteri(gl.TEXTURE_2D,fn,gl.LINEAR)
 for(let fn of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])gl.texParameteri(gl.TEXTURE_2D,fn,gl.CLAMP_TO_EDGE)
 gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,width,height,0,gl.RGBA,gl.UNSIGNED_BYTE,pixels)
 store.set(key,{values,width,height,tex,x:x*512*step,y:y*512*step})
}
function pump(){
 while(queue.length&&working.size<4&&!failed){
    const key=queue.shift()
    if(store.has(key)||working.has(key))continue
    working.add(key)
    decode(key).catch(fail).finally(()=>{
      working.delete(key);pump()
      if([...visible].every(k=>store.has(k)))draw()
    })
 }
}
function view(i){
 let [,,,x,y,yaw,tilt,span]=views[i]
 if(i===0){
   if(H()/W()>1.27){
     yaw=-75;tilt=69
     span=fit()*Math.max(22400/(H()*.53),11900/(W()*.96))
     x=10300;y=3530
   }else if(W()/H()<1.3){yaw=-12;tilt=61}
 }else if(W()<600)span*=.85
 return {x,y,span,yaw,tilt,ex:v?.ex||1}
}
function go(i,animate=true){
 if(!loaded)return
 closeInfo();heading=i
 const dest=view(i),from=v
 $('where').textContent=views[i][2]
 Array.from(nav.children).forEach((b,n)=>b.setAttribute('aria-current',n===i))
 history.replaceState(null,'','#'+views[i][0])
 document.body.dataset.view=views[i][0]
 cancelAnimationFrame(flight);flight=0
 if(!animate||!from||matchMedia('(prefers-reduced-motion:reduce)').matches){
    v=dest;draw();return
 }
 const start=performance.now()
 const turn=((dest.yaw-from.yaw)%360+540)%360-180
 function travel(now){
   const k=clamp((now-start)/680,0,1),t=k*k*(3-2*k)
   v={...dest}
   for(const name of ['x','y','tilt','span'])v[name]=from[name]+(dest[name]-from[name])*t
   v.yaw=from.yaw+turn*t
   v.span+=.32*Math.hypot(from.x-dest.x,from.y-dest.y)*Math.sin(Math.PI*t)
   flight=k<1?requestAnimationFrame(travel):0
   draw()
 }
 flight=requestAnimationFrame(travel)
}
function draw(){
 pointer.hidden=true
 if(loaded&&!nextFrame)nextFrame=requestAnimationFrame(()=>{nextFrame=0;render()})
}
function inverse(dx,dy){
 const a=rad(v.yaw),c=Math.cos(a),s=Math.sin(a)
 return [c*dx+s*dy,-s*dx+c*dy]
}
function world(x,y,height=plane){
 const tilt=rad(v.tilt)
 const [u,w]=inverse((x-W()/2)/ppm,((y-H()*(1-shift)/2)/ppm+Math.cos(tilt)*(height-plane)*v.ex)/Math.sin(tilt))
 return [v.x+u,v.y+w]
}
function visibleKeys(step){
 const corners=[world(0,0),world(W(),0),world(0,H()),world(W(),H())]
 const padding=step+55*v.ex/Math.tan(rad(v.tilt)),size=step*512
 const X=corners.map(p=>p[0]),Y=corners.map(p=>p[1])
 const xmin=Math.max(0,Math.floor((Math.min(...X)-padding)/size))
 const xmax=Math.floor((Math.max(...X)+padding)/size)
 const ymin=Math.max(0,Math.floor((Math.min(...Y)-padding)/size))
 const ymax=Math.floor((Math.max(...Y)+padding)/size)
 const keys=[]
 for(let y=ymin;y<=ymax;y++)for(let x=xmin;x<=xmax;x++){
    const key=step+'-'+x+'-'+y
    if(manifest.tiles[key])keys.push(key)
 }
 return keys
}
function loc(k){return locs[k]??=gl.getUniformLocation(p,k)}
function render(){
 const r=Math.min(devicePixelRatio,2),width=Math.round(W()*r),height=Math.round(H()*r)
 if(canvas.width!==width||canvas.height!==height){canvas.width=width;canvas.height=height;gl.viewport(0,0,width,height)}
 ppm=fit()/v.span
 shift=H()<510?.02:W()<741?.104:.064
 const span=Math.max(W(),H()*.63)/ppm
 let step=span>12288?8:span>5800?4:span>2850?2:1
 let keys=visibleKeys(step)
 while(keys.length>42&&step<8){step*=2;keys=visibleKeys(step)}
 visible=new Set(keys)
 if(!flight){
    queue=keys.filter(k=>!store.has(k)&&!working.has(k))
    pump()
 }
 while(!keys.every(k=>store.has(k))&&step<8){step*=2;keys=visibleKeys(step)}
 level=step
 const tiles=keys.map(k=>{
   const tile=store.get(k);store.delete(k);store.set(k,tile);return tile
 })
 for(const [k,t] of store){
   if(store.size<=72)break
   if(!k.startsWith('8-')&&!visible.has(k)&&!keys.includes(k)){gl.deleteTexture(t.tex);store.delete(k)}
 }
 for(const [k,t] of Object.entries({tilt:rad(v.tilt),yaw:rad(v.yaw),ppm:ppm*r,vertical:v.ex,plane,shift,opacity:slider.value/100,clockTime:slider.value*.023}))gl.uniform1f(loc(k),t)
 for(const [k,t] of Object.entries({center:[v.x,v.y],cell:[step,step],screen:[width,height],limits:[-11,15]}))gl.uniform2f(loc(k),...t)
 gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT)
 gl.disable(gl.BLEND)
 function pass(surface){
   gl.uniform1i(loc('surface'),surface)
   for(const tile of tiles){
     gl.bindTexture(gl.TEXTURE_2D,tile.tex)
     gl.uniform2f(loc('origin'),tile.x,tile.y)
     gl.drawArraysInstanced(gl.TRIANGLE_STRIP,0,2*tile.width,tile.height-1)
   }
 }
 pass(0)
 if(+slider.value){gl.enable(gl.BLEND);pass(1)}
 $('vertical').innerHTML=v.ex+'× <span>height</span>'
 $('value').textContent=slider.value+'%'
 $('north').querySelector('svg').style.transform='rotate('+v.yaw+'deg)'
 $('meta').textContent='2018 USACE LiDAR  ·  '+step+' m '+(step===1?'native grid':'overview')+'  ·  NAVD88'
 $('home').hidden=heading===0&&v.span>=view(0).span*.96
 const max=Math.min(130,W()*.21)/ppm
 const meters=[1,2,5,10,20,50,100,200,500,1000,2000,5000,10000].filter(i=>i<=max).pop()||1
 $('scale').firstElementChild.textContent=meters>=1000?meters/1000+' km':meters+' m'
 $('scale').lastElementChild.style.width=meters*ppm+'px'
 if(!failed)status.hidden=true
 document.body.dataset.level=step
 document.body.dataset.ready=String(!flight&&[...visible].every(k=>store.has(k)))
}
function stop(){cancelAnimationFrame(flight);flight=0}
function pan(dx,dy){
 stop()
 const [x,y]=inverse(dx/ppm,dy/ppm/Math.sin(rad(v.tilt)))
 v.x=clamp(v.x-x,0,manifest.width);v.y=clamp(v.y-y,0,manifest.height)
}
function orbit(x,y){stop();v.yaw+=x*.33;v.tilt=clamp(v.tilt+y*.27,19,90)}
function zoom(f,x=W()/2,y=H()*(1-shift)/2){
 const old=v.span
 v.span=clamp(v.span*f,120,Math.max(30000,view(0).span*1.25))
 pan((x-W()/2)*(v.span/old-1),(y-H()*(1-shift)/2)*(v.span/old-1))
 draw()
}
function elevation(i,j){
 const t=store.get(level+'-'+Math.floor(i/512)+'-'+Math.floor(j/512))
 return t?t.values[(j%512)*t.width+(i%512)]:-32768
}
function inspect(x,y){
 if(!v||flight)return
 const sample=z=>world(x,y,z).map(a=>a/level-.5)
 const top=manifest.max+.1,base=manifest.min-.1
 const [ax,ay]=sample(top),[bx,by]=sample(base)
 const cuts=[0,1]
 for(const [start,end] of [[ax,bx],[ay,by],[ax+ay,bx+by]]){
   for(let k=Math.floor(Math.min(start,end))+1;k<Math.max(start,end);k++)cuts.push((k-start)/(end-start))
 }
 cuts.sort((a,b)=>a-b)
 let text='No survey value'
 for(let j=1;j<cuts.length;j++){
   const lo=cuts[j-1],hi=cuts[j],m=(lo+hi)/2
   if(hi-lo<1e-10)continue
   const u=ax+(bx-ax)*m,w=ay+(by-ay)*m
   if(u<0||u>=manifest.width/level-1||w<0||w>=manifest.height/level-1)continue
   const col=Math.floor(u),row=Math.floor(w),first=u-col+w-row<=1
   const h=first?elevation(col,row):elevation(col+1,row+1)
   const b=first?elevation(col+1,row):elevation(col,row+1)
   const d=first?elevation(col,row+1):elevation(col+1,row)
   if(Math.min(h,b,d)===-32768)continue
   const diff=t=>{
     const fx=ax+(bx-ax)*t-col,fy=ay+(by-ay)*t-row
     return (h+(b-h)*(first?fx:1-fx)+(d-h)*(first?fy:1-fy))/100-(top+(base-top)*t)
   }
   const left=diff(lo),right=diff(hi)
   if(left*right>0)continue
   const t=left===right?m:lo-left*(hi-lo)/(right-left)
   const z=elevation(Math.round(ax+(bx-ax)*t),Math.round(ay+(by-ay)*t))
   if(z!==-32768)text=(z/100).toFixed(2)+' m NAVD88'
   break
 }
 pointer.textContent=text;pointer.hidden=false
 pointer.style.left=clamp(x+14,5,W()-pointer.offsetWidth-6)+'px'
 pointer.style.top=Math.max(6,y-46)+'px'
}
function closeInfo(){$('details').hidden=true;$('info').setAttribute('aria-expanded',false)}
$('info').onclick=()=>{const open=$('details').hidden;$('details').hidden=!open;$('info').setAttribute('aria-expanded',open)}
$('north').onclick=()=>{if(v){stop();v.tilt=90;v.yaw=0;draw()}}
$('plus').onclick=()=>v&&zoom(.7)
$('minus').onclick=()=>v&&zoom(1/.7)
$('orbit').onclick=()=>{$('orbit').setAttribute('aria-pressed',orbiting=!orbiting)}
$('home').onclick=()=>go(0)
$('reset').onclick=()=>{
 if(!v)return
 if(orbiting)$('orbit').click()
 cancelAnimationFrame(fade);slider.value=46;v.ex=1;go(0,false)
}
$('vertical').onclick=()=>{if(v){stop();v.ex=v.ex===1?4:1;draw()}}
slider.oninput=()=>{cancelAnimationFrame(fade);draw()}
$('fade').onclick=()=>{
 cancelAnimationFrame(fade)
 const start=performance.now(),from=+slider.value,to=from>0?0:100
 function frame(now){
   const t=clamp((now-start)/1600,0,1)
   slider.value=from+(to-from)*t*t*(3-2*t)
   draw()
   if(t<1)fade=requestAnimationFrame(frame)
 }
 fade=requestAnimationFrame(frame)
}
canvas.oncontextmenu=e=>e.preventDefault()
canvas.onwheel=e=>{e.preventDefault();if(v)zoom(Math.exp(clamp(e.deltaY,-200,200)*.0017),e.clientX,e.clientY)}
canvas.onpointerdown=e=>{
 if(!v)return
 stop();closeInfo()
 canvas.setPointerCapture(e.pointerId);touches.set(e.pointerId,e)
 pointer.hidden=true
}
canvas.onpointermove=e=>{
 const prev=touches.get(e.pointerId)
 if(!prev){if(e.pointerType==='mouse')inspect(e.clientX,e.clientY);return}
 const x=e.clientX-prev.clientX,y=e.clientY-prev.clientY
 touches.set(e.pointerId,e)
 if(touches.size>=2){
   const b=Array.from(touches.values()).find(t=>t!==e)
   const dist=t=>Math.max(5,Math.hypot(b.clientX-t.clientX,b.clientY-t.clientY))
   zoom(dist(prev)/dist(e),(e.clientX+b.clientX)/2,(e.clientY+b.clientY)/2);pan(x/2,y/2)
 }else if(orbiting||e.shiftKey||e.buttons===2)orbit(x,y)
 else pan(x,y)
 draw()
}
canvas.onpointerup=e=>{touches.delete(e.pointerId);if(e.pointerType==='touch'&&!touches.size)inspect(e.clientX,e.clientY)}
canvas.onpointercancel=e=>touches.delete(e.pointerId)
canvas.onpointerleave=e=>{if(e.pointerType==='mouse')pointer.hidden=true}
window.onkeydown=e=>{
 if(e.key==='Escape'){closeInfo();pointer.hidden=true}
 if(!v||e.target===slider)return
 if(e.key==='Home')$('reset').click()
 if(e.key==='+'||e.key==='=')zoom(.8)
 if(e.key==='-')zoom(1.25)
 if(!e.key.startsWith('Arrow'))return
 e.preventDefault()
 const x=(e.key==='ArrowRight')-(e.key==='ArrowLeft'),y=(e.key==='ArrowDown')-(e.key==='ArrowUp')
 if(e.shiftKey)pan(x*36,y*36)
 else orbit(x*24,y*24)
 draw()
}
window.addEventListener('resize',()=>{if(v)go(heading,false)})
start().catch(fail)
})()

