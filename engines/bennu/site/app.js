import {levels} from './levels.js'
import {createSurface} from './render.js'
const $=s=>document.querySelector(s),canvas=$('canvas')
const query=new URLSearchParams(location.search)
const mobile=query.get('quality')==='mobile'||(!query.has('quality')&&(matchMedia('(pointer:coarse)').matches||innerWidth<=710))
const bare=value=>document.body.classList.toggle('bare',value)
bare(query.has('clean'))
const home={lon:93,lat:23,span:685,x:0,y:0,side:-1}
const places=[home,
 {lon:127.59,lat:-45.86,span:135,label:'Benben Saxum',sub:'45.86° S · 127.59° E'},
 {lon:256.51,lat:-17.96,span:112,label:'Amihan Saxum',sub:'17.96° S · 256.51° E'},
 {lon:41.8,lat:55.9,span:67,label:'Nightingale',sub:'55.9° N · 41.8° E · Sample site'}]
const s={...home,elevation:query.has('elevation')||document.body.dataset.mode==='elevation'},clamp=(v,a,b)=>Math.min(b,Math.max(a,v))
const unit=()=>s.span/Math.min(innerWidth,innerHeight)
const mix=(a,b,t)=>a+(b-a)*t
const ease=t=>t*t*(3-2*t)
const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches
let loadTile,loadId=0,render,frame=0,move,paused,mode='',lastTap,dirty=true
let sample,marker,lastLegend=''
const signed=(v,precision=0)=>(v>0?'+':'')+v.toFixed(precision).replace('-','−')
function clearSample(){
 $('#pin').hidden=true
 $('#reading').textContent='Tap the surface to read its height'
}
function showLegend(){
 const mode=s.elevation?(s.tile?'local':'global'):'off'
 if(mode===lastLegend)return
 lastLegend=mode
 document.body.classList.toggle('mapped',s.elevation)
 $('#legend').hidden=!s.elevation
 $('#elevation').setAttribute('aria-pressed',String(s.elevation))
 if(!s.elevation)return
 $('#heightLabel').textContent=s.tile?'Local scale · m':'Elevation · m'
 $('#datum').textContent='Zero at '+levels.radius.toFixed(1)+' m radius'
 $('#spectrum').style.background='linear-gradient(to right,'+levels.palette.join(',')+')'
 const [lo,hi]=s.tile?levels.tileRange:levels.globalRange
 $('#ticks').replaceChildren()
 for(let i=0;i<=5;i++){
   const label=document.createElement('span')
   label.textContent=signed(lo+(hi-lo)*i/5)
   label.style.left=i*20+'%'
   $('#ticks').append(label)
 }
}
function inspect(x,y){
 if(!s.elevation||!sample)return
 if(dirty)draw()
 const hit=sample(x,y)
 if(!hit)return clearSample()
 const pin=$('#pin')
 pin.style.left=x+'px';pin.style.top=y+'px';pin.hidden=false
 $('#reading').textContent='≈ '+signed(hit.height,1)+' m  ·  '+Math.abs(hit.lat).toFixed(1)+'° '+(hit.lat<0?'S':'N')+'  '+hit.lon.toFixed(1)+'° E'
}
$('#elevation').onclick=()=>{menu(false);s.elevation=!s.elevation;request()}
function labelSite(){
 const el=$('#sample')
 const p=marker()
 el.hidden=!p||p.x<10||p.y<10||p.x>innerWidth-10||p.y>innerHeight-10
 if(el.hidden)return
 el.style.left=p.x+'px';el.style.top=p.y+'px'
 el.classList.toggle('flip',p.x>innerWidth-155)
 el.classList.toggle('below',p.y<148)
 // Keep the target visible without covering controls at the viewport edge.
 el.classList.toggle('dot',p.y>innerHeight-63||p.y<65||!$('#menu').hidden)
}
function draw(){
 if(!render)return
 showLegend();clearSample()
 document.body.classList.toggle('near',s.span<580||Math.hypot(s.x,s.y)>50)
 const meters=unit(),want=meters*(innerWidth<=460?53:innerWidth<=960?74:112),base=10**Math.floor(Math.log10(want))
 const len=[1,2,5,10].map(x=>base*x).reduce((a,b)=>Math.abs(b-want)<Math.abs(a-want)?b:a)
 $('#scale span').textContent=len<1?Math.round(len*100)+' cm':len+' m'
 $('#scale div').style.width=len/meters+'px'
 render(s,innerWidth,innerHeight,meters)
 labelSite()
 dirty=false
}
function request(){
 dirty=true
 if(!frame)frame=requestAnimationFrame(tick)
}
function tick(now){
 frame=0
 if(move){
   const t=clamp((now-move.start)/move.duration,0,1)
   move.fn(t);dirty=true
   if(t===1)stop(false)
   else frame=requestAnimationFrame(tick)
 }
 if(dirty)draw()
}
function playState(){
 $('#play span').textContent=mode==='flight'?'Pause':paused?'Play':'Flyby'
 $('#playPath').setAttribute('d',mode==='flight'?'M5 4h4v16H5z M15 4h4v16h-4z':'M6 4 20 12 6 20Z')
}
function menu(show){
 $('#menu').hidden=!show
 if(marker)labelSite()
 $('#places').setAttribute('aria-expanded',String(show))
}
function stop(clear=true){
 if(loadId){loadId++;$('#loading').hidden=true}
 move=null;paused=null;mode='';playState()
 if(clear)$('#caption').hidden=true
}
function animate(fn,duration,type='goto'){
 mode=type;move={fn,duration,start:performance.now()};playState();request()
}
function leaveTile(){
 if(!s.tile)return
 Object.assign(s,{tile:false,full:false,lon:41.8,lat:55.9,span:67,x:0,y:0})
 $('#tileCaption').hidden=true
}
async function closeUp(full=false,resetView=true){
 if(!loadTile)return
 stop();menu(false)
 const id=++loadId
 $('#loading').textContent=full?'Loading the 5 cm grid…':'Loading Nightingale…';$('#loading').hidden=false
 try{
   await loadTile(full)
   if(id!==loadId)return
   if(resetView)Object.assign(s,{tile:true,lon:41.8,lat:55.9,span:Math.min(22,36*Math.min(innerWidth,innerHeight)/Math.max(innerWidth,innerHeight)),x:0,y:0})
   s.full=full
   $('#grid').setAttribute('aria-pressed',String(full))
   $('#grid').textContent=full?'5 cm grid ✓':'Load 5 cm grid'
   $('#tileCaption').hidden=false
   $('#loading').hidden=true
   request()
 }catch(err){
   if(id===loadId)$('#loading').textContent='Tile unavailable. Choose Places to retry.'
   console.error(err)
 }
}
$('#local').onclick=()=>closeUp()
$('#grid').onclick=()=>closeUp(!s.full,false)
$('#siteLabel').onclick=()=>{
 if(s.tile){
   s.x=0;s.y=0;zoom(.5)
 }else if(s.span<100)closeUp()
 else go(3)
}
$('#back').onclick=()=>go(3)
function go(k){
 stop();menu(false);leaveTile()
 const target=places[k],a={...s},delta=((target.lon-a.lon)%360+540)%360-180
 if(!k)s.side=-1
 const far=Math.abs(delta)+Math.abs(a.lat-target.lat)>28
 function update(t){
   const u=ease(t),turn=ease(clamp((t-.12)/.63,0,1))
   s.lon=a.lon+delta*turn;s.lat=mix(a.lat,target.lat,turn)
   const back=far?ease(Math.min(t*3,1)):u
   s.x=a.x*(1-back);s.y=a.y*(1-back)
   s.span=far?mix(mix(a.span,home.span,back),target.span,ease(clamp((t-.53)/.47,0,1))):mix(a.span,target.span,u)
   if(t===1&&k){
     $('#caption').innerHTML=target.label+'<small>'+target.sub+'</small>'
     if(k===3){
       const link=document.createElement('button')
       link.textContent='Open close-up →';link.onclick=()=>closeUp()
       $('#caption').append(link)
     }
     $('#caption').hidden=false
   }
 }
 if(reduced){update(1);request()}else animate(update,far?1650:850)
}
// Continuous orbit with a slow approach to the southern boulder field.
function fly(t){
 const u=ease(t)+.098*Math.sin(2*Math.PI*t)*Math.sin(Math.PI*t)**2, z=Math.sin(Math.PI*t)**2
 Object.assign(s,{lon:93+69.18*u,lat:home.lat+(-45.86-home.lat)*z,span:685-524*z,x:0,y:0,side:-1})
}
function play(){
 menu(false);leaveTile()
 if(mode==='flight'){
   paused={...move,elapsed:performance.now()-move.start};mode='';move=null;playState()
 }else if(paused){
   move={...paused,start:performance.now()-paused.elapsed};paused=null;mode='flight';playState();request()
 }else{
   stop()
   if(Math.abs(s.lon-home.lon)<.01&&Math.abs(s.lat-home.lat)<.01&&s.span===home.span&&!s.x&&!s.y&&s.side===-1)return animate(fly,16000,'flight')
   const a={...s},delta=((93-a.lon)%360+540)%360-180
   animate(t=>{
     if(t>=.11)return fly((t-.11)/.89)
     const u=ease(t/.11)
     Object.assign(s,{lon:a.lon+delta*u,lat:mix(a.lat,home.lat,u),span:mix(a.span,685,u),x:a.x*(1-u),y:a.y*(1-u),side:mix(a.side,-1,u)})
   },18000,'flight')
 }
}
function constrain(){
 const r=Math.hypot(s.x,s.y),limit=s.tile?Math.max(6,15*Math.cos((s.lat-56)*Math.PI/180)*Math.cos((s.lon-43)*Math.PI/260)):218+.27*s.span
 if(r>limit){s.x*=limit/r;s.y*=limit/r}
 if(s.tile){s.lat=clamp(s.lat,13,99);s.lon=clamp(s.lon,-12,98)}
 else s.lat=clamp(s.lat,-90,90)
 request()
}
function zoom(f,x=innerWidth/2,y=innerHeight/2,center=false){
 stop()
 const m=unit();s.span=s.tile?clamp(s.span*f,5,95):clamp(s.span*f,46,1150)
 const d=center?m:m-unit()
 s.x+=(x-innerWidth/2)*d;s.y-=(y-innerHeight/2)*d
 constrain()
}
function pan(dx,dy){s.x-=dx*unit();s.y+=dy*unit();constrain()}
function rotate(dx,dy){
 const rate=s.tile?95/Math.min(innerWidth,innerHeight):unit()*.245
 s.lon-=dx*rate;s.lat+=dy*rate;constrain()
}
const fingers=new Map()
canvas.onpointerdown=e=>{
 if(e.button>2)return
 stop();menu(false);canvas.setPointerCapture(e.pointerId)
 fingers.set(e.pointerId,{x:e.clientX,y:e.clientY,travel:0,time:performance.now(),pan:e.shiftKey||e.button!==0})
 if(fingers.size>1)for(const f of fingers.values())f.travel=10
}
canvas.onpointermove=e=>{
 const f=fingers.get(e.pointerId)
 if(!f)return
 const dx=e.clientX-f.x,dy=e.clientY-f.y
 f.travel+=Math.hypot(dx,dy)
 if(fingers.size===2){
   const other=[...fingers.values()].find(a=>a!==f)
   const dist=(x,y)=>Math.max(8,Math.hypot(other.x-x,other.y-y))
   zoom(dist(f.x,f.y)/dist(e.clientX,e.clientY),(f.x+other.x)/2,(f.y+other.y)/2)
   pan(dx/2,dy/2)
 }else if(f.pan||e.shiftKey)pan(dx,dy)
 else rotate(dx,dy)
 f.x=e.clientX;f.y=e.clientY
}
canvas.onlostpointercapture=e=>fingers.delete(e.pointerId)
canvas.onpointerup=e=>{
 const f=fingers.get(e.pointerId);fingers.delete(e.pointerId)
 const now=performance.now()
 if(f&&f.travel<6&&now-f.time<390&&!f.pan){
   if(document.body.classList.contains('bare'))bare(false)
   else if(lastTap&&now-lastTap.time<340&&Math.hypot(lastTap.x-f.x,lastTap.y-f.y)<25){
     zoom(.46,f.x,f.y,true);lastTap=null
   }else {lastTap={...f,time:now};inspect(f.x,f.y)}
 }
}
canvas.oncontextmenu=e=>e.preventDefault()
canvas.addEventListener('wheel',e=>{
 e.preventDefault();zoom(Math.exp(clamp(e.deltaY*(e.deltaMode?16:1),-250,250)*.0015),e.clientX,e.clientY)
},{passive:false})
$('#places').onclick=()=>menu($('#menu').hidden)
for(const button of document.querySelectorAll('[data-view]'))button.onclick=()=>go(+button.dataset.view)
$('#play').onclick=play
$('#light').onclick=()=>{stop(false);s.side=s.side<0?1:-1;request()}
$('#reset').onclick=()=>go(0)
$('#plus').onclick=()=>zoom(.72)
$('#minus').onclick=()=>zoom(1/.72)
$('#clean').onclick=()=>{menu(false);bare(true);canvas.focus()}
$('#info').onclick=()=>{menu(false);if(mode==='flight')play();$('dialog').showModal()}
$('#close').onclick=()=>$('dialog').close()
$('#full').hidden=!document.fullscreenEnabled
$('#full').onclick=async()=>{
 if(document.fullscreenElement)await document.exitFullscreen()
 else await document.documentElement.requestFullscreen()
}
document.addEventListener('fullscreenchange',()=>$('#full').title=document.fullscreenElement?'Exit fullscreen (F)':'Fullscreen (F)')
window.onresize=request
window.onkeydown=e=>{
 if(e.metaKey||e.ctrlKey||e.altKey||$('dialog').open)return
 if(e.code==='Space'&&e.target.closest('button'))return
 const k=e.key.toLowerCase(),dir={arrowleft:[-1,0],arrowright:[1,0],arrowup:[0,-1],arrowdown:[0,1]}[k]
 if(dir){stop();(e.shiftKey?pan:rotate)(dir[0]*40,dir[1]*40)}
 else if(k==='e')$('#elevation').click()
 else if(k==='h'){menu(false);bare(!document.body.classList.contains('bare'));canvas.focus()}
 else if(k==='escape'){menu(false);bare(false);stop()}
 else if([' ','r','f','l','i','+','=','-'].includes(k))$({ ' ':'#play',r:'#reset',f:'#full',l:'#light',i:'#info','+':'#plus','=':'#plus','-':'#minus'}[k]).click()
 else return
 e.preventDefault()
}
try{
 const surface=await createSurface(canvas,mobile)
 const paint=surface.draw;loadTile=surface.loadTile;sample=surface.sample;marker=surface.marker
 render=(...args)=>{const text=s.side<0?'Sun left':'Sun right';if($('#light span').textContent!==text)$('#light span').textContent=text;paint(...args)}
 draw();$('#loading').hidden=true
 window.bennu={quality:mobile?'mobile':'detail',state:()=>({...s}),frame(t){stop();leaveTile();bare(true);fly(clamp(t,0,1));draw()}}
 if(query.has('nightingale'))closeUp(query.has('full'))
 else if(query.has('fly'))play()
}catch(err){
 console.error(err);$('#loading').textContent='Could not open the 3D model. Check your connection and open this page in a browser with WebGL 2 enabled.'
}
