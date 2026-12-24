const $=id=>document.getElementById(id), canvas=$('map'), nav=document.querySelector('nav')
const gl=canvas.getContext('webgl2',{alpha:false,antialias:true,preserveDrawingBuffer:true})
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x)), rad=x=>x*Math.PI/180
const status=$('status'), pointer=$('pick'), slider=$('opacity')
let scenes,scene,index,mode,grid,v,ppm,shift,token=0,pending=false,panning=false,waterAnimation=0
const touches=new Map(), textures=new Map(), data=new Map()
const W=()=>innerWidth,H=()=>innerHeight
const labels=['Dry Tortugas','Looe Key','Maui','Sleeping Bear','Vineyard']
const years=['2015','2016','2013','2021','2016','2016']
const p=gl?.createProgram()
function fail(e){console.error(e);status.textContent=e.message;status.hidden=false}
async function fetchOK(path){
 if(window.atlasFiles?.[path])return new Response(Uint8Array.from(atob(window.atlasFiles[path]),c=>c.charCodeAt(0)))
 const r=await fetch(path)
 if(!r.ok)throw Error('Unable to read '+path)
 return r
}
async function start(){
 if(!gl)throw Error('WebGL 2 is required for this atlas.')
 await Promise.all(['vert','frag'].map(async ext=>{
   const shader=gl.createShader(ext==='vert'?gl.VERTEX_SHADER:gl.FRAGMENT_SHADER)
   gl.shaderSource(shader,'#version 300 es\nprecision highp float;\nprecision highp int;\nprecision highp sampler2D;\n'+await(await fetchOK('terrain.'+ext)).text())
   gl.compileShader(shader)
   if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(shader))
   gl.attachShader(p,shader)
 }))
 gl.linkProgram(p)
 if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(p))
 gl.useProgram(p)
 gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA)
 gl.enable(gl.DEPTH_TEST)
 gl.disable(gl.DITHER)
 gl.clearColor(.018,.051,.089,1)
 scenes=await(await fetchOK('data/atlas.json')).json()
 labels.forEach((label,i)=>{
   let b=document.createElement('button')
   b.textContent=label
   b.setAttribute('aria-label',i===4?'Martha’s Vineyard and Nantucket':scenes[i].title)
   b.style.setProperty('--picture','url('+asset('data/'+scenes[i].id+'.jpg')+')')
   b.onclick=()=>select(i)
   if(i===3)b.innerHTML='<span>Sleeping<wbr> Bear</span>'
   if(i===4)b.innerHTML='<span class="long">Martha’s Vineyard</span><span class="short">Vineyard</span>'
   nav.append(b)
 })
 select(Math.max(0,scenes.findIndex(s=>s.id===location.hash.slice(1))))
}
async function layer(s,j){
 const key=s.layers[j].file
 if(!data.has(key)){
   let bytes=new Uint8Array(await(await fetchOK('data/'+key)).arrayBuffer())
   if(bytes[0]===31&&bytes[1]===139)bytes=new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer())
   const n=s.n*s.n
   if(bytes.length!==n*(j===2?2:3))throw Error('Incomplete data. Reload to retry.')
   data.set(key,{values:new Int16Array(bytes.buffer,0,n),shade:bytes.subarray(n*2)})
 }
 return data.get(key)
}
function bind(){
 const {n,id}=scene, key=id+mode
 if(!textures.has(key)){
   const pixels=new Uint8Array(n*n*4)
   for(let i=0;i<n*n;i++){
     let value=grid.values[i]+32768
     pixels[4*i]=value>>8
     pixels[4*i+1]=value&255
     pixels[4*i+2]=grid.shade[i]
     pixels[4*i+3]=mode===2?128+clamp(Math.round(grid.delta[i]/10),-127,127):128
   }
   const tex=gl.createTexture()
   textures.set(key,tex)
   gl.bindTexture(gl.TEXTURE_2D,tex)
   for(let fn of [gl.TEXTURE_MIN_FILTER,gl.TEXTURE_MAG_FILTER])gl.texParameteri(gl.TEXTURE_2D,fn,gl.LINEAR)
   for(let fn of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])gl.texParameteri(gl.TEXTURE_2D,fn,gl.CLAMP_TO_EDGE)
   gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,n,n,0,gl.RGBA,gl.UNSIGNED_BYTE,pixels)
   if(textures.size>3){
     const oldest=textures.keys().next().value
     gl.deleteTexture(textures.get(oldest));textures.delete(oldest)
   }
 }else gl.bindTexture(gl.TEXTURE_2D,textures.get(key))
}
async function select(i,j=0,keep=false){
 const tag=++token,s=scenes[i]
 status.hidden=false;status.textContent='Loading '+s.title+'…'
 pointer.hidden=true
 cancelAnimationFrame(waterAnimation)
 try{
  const primary=await layer(s,j===1?1:0)
  const delta=j===2?(await layer(s,2)).values:null
  if(tag!==token)return
  grid={...primary,delta}
  scene=s;index=i;mode=j
  closeInfo()
  bind()
  updateUI()
  if(!keep)reset()
  render()
  status.hidden=true
  document.body.dataset.scene=s.id
  document.body.dataset.mode=mode
  history.replaceState(null,'','#'+s.id)
 }catch(e){if(tag===token)fail(e)}
}
function asset(path){return window.atlasFiles?.[path]?'data:image/jpeg;base64,'+window.atlasFiles[path]:path}
function sourceURL(path){return window.atlasFiles?.[path]?URL.createObjectURL(new Blob([Uint8Array.from(atob(window.atlasFiles[path]),c=>c.charCodeAt(0))],{type:'application/json'})):path}
function updateUI(){
 const s=scene
 $('title').textContent=s.title
 $('where').textContent=s.place+' · '+s.region
 $('meta').textContent=(index===1?['2016','2004','2004 → 2016'][mode]:years[index])+'   ·   '+s.spacing+(index===1?' · USGS DEM':' LiDAR DEM')+'   ·   '+s.datum.split(' ')[0]
 Array.from(nav.children).forEach((b,i)=>b.setAttribute('aria-current',i===Math.min(index,4)))
 const m=$('modes')
 m.replaceChildren()
 m.hidden=index!==1&&index<4
 const options=index===1?['2016','2004','Change']:['Vineyard','Nantucket']
 options.forEach((label,k)=>{
   const b=document.createElement('button')
   b.textContent=label;b.setAttribute('aria-pressed',index===1?k===mode:index===k+4)
   b.onclick=()=>index===1?select(1,k,true):select(4+k)
   m.append(b)
 })
 $('quantity').textContent=mode===2?'Change · ±0.212 m masked':'Elevation · m '+s.datum.split(' ')[0]
 const f=100*(s.plane-s.low)/(s.high-s.low)
 const stops=['#0c2454','#0c5d87','#13adad','#70e6c9','#f4e0a3','#dfbb7b','#758a50','#38593d']
 const landEnd=100-f
 const positions=[0,.28*f,.58*f,.83*f,f,f+Math.min(.37,1.5/(s.high-s.plane))*landEnd,f+.55*landEnd,100]
 $('colors').style.background=mode===2?'linear-gradient(90deg,#ff692e,#5e6e7a 44%,#5e6e7a 56%,#26eddb)':'linear-gradient(90deg,'+stops.map((c,i)=>c+' '+positions[i]+'%').join(',')+')'
 $('ticks').innerHTML=(mode===2?['−1','0','+1 m']:[s.low,'',s.high]).map(t=>'<span>'+t+'</span>').join('')
 $('water').classList.toggle('change',mode===2)
 slider.disabled=$('fade').disabled=mode===2
 $('vertical').title='Toggle 1× / 4× vertical scale'
 $('value').textContent=mode===2?'Off':slider.value+'%'
 const link=(url,title)=>'<a href="'+sourceURL(url)+'" target="_blank" rel="noopener">'+title+' ↗</a>'
 $('details').innerHTML='<h2>'+s.title+'</h2><p>'+s.description+'</p><hr><p>'+s.agency+' · '+s.date+'<br>'+s.spacing+' · '+s.horizontal+'<br>'+s.datum+' · metres<br>Crop centre '+s.center[1].toFixed(5)+'° N, '+Math.abs(s.center[0]).toFixed(5)+'° W</p>'+
 (index===1?'<p>USGS paired the 0.956 m and 1 m DEMs on a 2 m grid after excluding edge effects. Change uses published 2016 minus 2004 elevations. Gray marks differences within ±0.212 m. Color saturates at ±1 m. The surface shows 2016 relief.</p>':'')+
 '<p>Water plane at '+s.plane+' m. '+s.reference+'</p><p>Readings show elevation relative to the datum. Water opacity is illustrative. Shading emphasizes slopes. Dark gaps lack survey values. Not for navigation.</p>'+
 link(s.metadata,'Survey record')+link(s.source,'Original files')+(s.waterURL?link(s.waterURL,'Gauge'):'')+link('data/atlas.json','Crops')+link('data/sources.json','Sources')
}
function reset(){
 if(!scene)return
 const [x,y,yaw,tilt,span]=scene.view
 v={x,y,yaw,tilt,span:span*(W()<600?.78:1),ex:1}
 if(W()<600&&index===0)v.x=.52
 panning=false;$('pan').setAttribute('aria-pressed',false)
 slider.value=68
 cancelAnimationFrame(waterAnimation)
 pointer.hidden=true
 draw()
}
function draw(){
 pointer.hidden=true
 if(!pending&&scene){pending=true;requestAnimationFrame(()=>{pending=false;render()})}
}
function render(){
 if(!scene)return
 const s=scene,n=s.n,r=Math.min(devicePixelRatio,2)
 const width=Math.round(W()*r),height=Math.round(H()*r)
 if(canvas.width!==width||canvas.height!==height){canvas.width=width;canvas.height=height;gl.viewport(0,0,width,height)}
 ppm=Math.min(W(),H()*1.85)/(v.span*n*s.dx)
 shift=H()<510?.02:W()<741?.09:.08
 const loc=k=>gl.getUniformLocation(p,k)
 for(const [k,t] of Object.entries({tilt:rad(v.tilt),yaw:rad(v.yaw),ppm:ppm*r,vertical:v.ex,plane:s.plane,shift,opacity:slider.value/100,clockTime:slider.value*.023}))gl.uniform1f(loc(k),t)
 for(const [k,t] of Object.entries({center:[v.x*n,v.y*n],cell:[s.dx,s.dy],screen:[width,height],limits:[s.low,s.high]}))gl.uniform2f(loc(k),...t)
 gl.uniform1i(loc('change'),+(mode===2))
 gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT)
 gl.disable(gl.BLEND)
 const pass=k=>{gl.uniform1i(loc('surface'),k);gl.drawArraysInstanced(gl.TRIANGLE_STRIP,0,2*n,n-1)}
 pass(0)
 if(+slider.value&&mode!==2){gl.enable(gl.BLEND);pass(1)}
 $('vertical').innerHTML=v.ex+'× <span>height</span>'
 $('value').textContent=mode===2?'Off':slider.value+'%'
 $('north').querySelector('svg').style.transform='rotate('+v.yaw+'deg)'
 const max=Math.min(130,W()*.21)/ppm
 const meters=[1,2,5,10,20,50,100,200,500,1000,2000].filter(i=>i<=max).pop()||1
 $('scale').firstElementChild.textContent=meters+' m'
 $('scale').lastElementChild.style.width=meters*ppm+'px'
}
function inverse(dx,dy){
 const a=rad(v.yaw),c=Math.cos(a),s=Math.sin(a)
 return [(c*dx+s*dy)/scene.dx,(-s*dx+c*dy)/scene.dy]
}
function pan(dx,dy){
 const [x,y]=inverse(dx/ppm,dy/ppm/Math.sin(rad(v.tilt)))
 v.x=clamp(v.x-x/scene.n,0,1);v.y=clamp(v.y-y/scene.n,0,1)
}
function orbit(x,y){v.yaw+=x*.33;v.tilt=clamp(v.tilt+y*.27,16,90)}
function zoom(f,x=W()/2,y=H()*(1-shift)/2){
 const old=v.span
 v.span=clamp(v.span*f,.08,2.6)
 pan((x-W()/2)*(v.span/old-1),(y-H()*(1-shift)/2)*(v.span/old-1))
 draw()
}
// Orthographic sight line, front to back. Only accept the actual drawn triangle.
function inspect(x,y){
 if(!scene)return
 const {n,plane}=scene,a=rad(v.tilt),s=Math.sin(a),c=Math.cos(a)
 const layer=scene.layers[mode===1?1:0]
 const dx=(x-W()/2)/ppm,dy=(y-H()*(1-shift)/2)/ppm
 const sample=z=>{
    const [u,w]=inverse(dx,(dy+c*(z-plane)*v.ex)/s)
    return [v.x*n+u-.5,v.y*n+w-.5]
 }
 const top=layer.max+.1,base=layer.min-.1
 // Partition the ray at every grid edge, including the triangle diagonals.
 // Altitude on each interval is linear, so its intersection is exact.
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
   if(u<0||u>=n-1||w<0||w>=n-1)continue
   const col=Math.floor(u),row=Math.floor(w),i=col+row*n
   const first=u-col+w-row<=1
   const ids=first?[i,i+1,i+n]:[i+n+1,i+n,i+1]
   const [h,b,d]=ids.map(k=>grid.values[k])
   if(Math.min(h,b,d)===-32768)continue
   const diff=t=>{
     const fx=ax+(bx-ax)*t-col,fy=ay+(by-ay)*t-row
     return (h+(b-h)*(first?fx:1-fx)+(d-h)*(first?fy:1-fy))/100-(top+(base-top)*t)
   }
   const left=diff(lo),right=diff(hi)
   if(left*right>0)continue
   const t=left===right?m:lo-left*(hi-lo)/(right-left)
   const k=Math.round(ax+(bx-ax)*t)+Math.round(ay+(by-ay)*t)*n
   if(grid.values[k]===-32768)break
   text=mode===2?(grid.delta[k]===0?'Within ±0.212 m':'Δ '+(grid.delta[k]>0?'+':'')+(grid.delta[k]/1000).toFixed(3)+' m'):(grid.values[k]/100).toFixed(2)+' m '+scene.datum.split(' ')[0]
   break
 }
 pointer.textContent=text;pointer.hidden=false
 pointer.style.left=clamp(x+14,5,W()-pointer.offsetWidth-6)+'px'
 pointer.style.top=Math.max(6,y-46)+'px'
}
function closeInfo(){$('details').hidden=true;$('info').setAttribute('aria-expanded',false)}
$('info').onclick=()=>{const open=$('details').hidden;$('details').hidden=!open;$('info').setAttribute('aria-expanded',open)}
$('north').onclick=()=>{if(v){v.tilt=90;v.yaw=0;draw()}}
$('plus').onclick=()=>v&&zoom(.75)
$('minus').onclick=()=>v&&zoom(1/.75)
$('pan').onclick=()=>{$('pan').setAttribute('aria-pressed',panning=!panning)}
$('reset').onclick=reset
$('vertical').onclick=()=>{if(v){v.ex=v.ex===1?4:1;draw()}}
slider.oninput=()=>{cancelAnimationFrame(waterAnimation);draw()}
$('fade').onclick=()=>{
 cancelAnimationFrame(waterAnimation)
 const start=performance.now(),from=+slider.value,to=from>0?0:100
 function frame(now){
   const t=clamp((now-start)/1600,0,1)
   slider.value=from+(to-from)*t*t*(3-2*t)
   draw()
   if(t<1)waterAnimation=requestAnimationFrame(frame)
 }
 waterAnimation=requestAnimationFrame(frame)
}
canvas.oncontextmenu=e=>e.preventDefault()
canvas.onwheel=e=>{e.preventDefault();if(v){pointer.hidden=true;zoom(Math.exp(clamp(e.deltaY,-200,200)*.0017),e.clientX,e.clientY)}}
canvas.onpointerdown=e=>{
 if(!v)return
 closeInfo()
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
   zoom(dist(prev)/dist(e));pan(x/2,y/2)
 }else if(panning||e.shiftKey||e.buttons===2)pan(x,y)
 else orbit(x,y)
 draw()
}
canvas.onpointerup=e=>{touches.delete(e.pointerId);if(e.pointerType==='touch'&&!touches.size)inspect(e.clientX,e.clientY)}
canvas.onpointercancel=e=>touches.delete(e.pointerId)
canvas.onpointerleave=e=>{if(e.pointerType==='mouse')pointer.hidden=true}
onkeydown=e=>{
 if(e.key==='Escape'){closeInfo();pointer.hidden=true}
 if(!v||e.target===slider)return
 if(e.key==='Home')reset()
 if(e.key==='+'||e.key==='=')zoom(.8)
 if(e.key==='-')zoom(1.25)
 if(!e.key.startsWith('Arrow'))return
 e.preventDefault()
 const x=(e.key==='ArrowRight')-(e.key==='ArrowLeft'),y=(e.key==='ArrowDown')-(e.key==='ArrowUp')
 if(e.shiftKey)pan(x*36,y*36)
 else orbit(x*24,y*24)
 draw()
}
window.addEventListener('resize',draw)
start().catch(fail)
