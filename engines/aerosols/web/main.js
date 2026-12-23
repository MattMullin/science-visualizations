import {renderer} from './earth.js';

const $=id=>document.getElementById(id);
const paths={
  globe:'M21 12A9 9 0 1 1 3 12A9 9 0 1 1 21 12M3 12H21M12 3C6 8 6 16 12 21C18 16 18 8 12 3',
  map:'M2 5L9 3L15 6L22 4V19L15 21L9 18L2 20ZM9 3V18M15 6V21',
  info:'M21 12A9 9 0 1 1 3 12A9 9 0 1 1 21 12M12 11V16M12 7.5V8',
  full:'M4 9V4H9M15 4H20V9M20 15V20H15M9 20H4V15',
  home:'M4 11A8 8 0 1 1 5 16M4 5V11H10',
  plus:'M5 12H19M12 5V19',minus:'M5 12H19',close:'M6 6L18 18M18 6L6 18',
  eye:'M2 12Q12 -2 22 12Q12 26 2 12M15 12A3 3 0 1 1 9 12A3 3 0 1 1 15 12',
  off:'M3 3L21 21M6 6Q4 8 2 12Q8 20 15 18M10 5Q16 4 22 12L19 16',
  spin:'M7 7C-3 10 2 17 16 16M11 12L16 16L11 20M17 7Q24 9 21 13M12 4V8',
  pause:'M6 4H10V20H6ZM14 4H18V20H14Z',play:'M6 3L21 12L6 21Z'
};
function icon(key){
  const fill=['play','pause'].includes(key);
  return `<svg viewBox="0 0 24 24" aria-hidden="true" stroke="currentColor" stroke-width="${fill?0:1.65}" fill="${fill?'currentColor':'none'}" stroke-linecap="round" stroke-linejoin="round"><path d="${paths[key]}"/></svg>`;
}
for(const b of document.querySelectorAll('[data-icon]')) b.insertAdjacentHTML('afterbegin',icon(b.dataset.icon));
const names=['Black carbon','Dust','Sea salt','Sulfate'];
const colors=['#ff794e','#d69aff','#7cd4ff','#64eb73'];
const pi=Math.PI, rad=pi/180;
const clamp=(x,min,max)=>Math.min(max,Math.max(min,x));
const wrap=x=>x-2*pi*Math.floor((x+pi)/(2*pi));
const view={map:false,lon:-62*rad,lat:9*rad,zoom:1,t:0,layers:[1,1,1,1]};
const video=document.createElement('video');
video.muted=video.loop=video.playsInline=true;
video.setAttribute('aria-hidden','true');
video.style.cssText='position:absolute;width:1px;height:1px;opacity:0;pointer-events:none';
document.body.append(video);
video.onloadedmetadata=()=>{if(video.paused)video.currentTime=.035};
let playing=!matchMedia('(prefers-reduced-motion: reduce)').matches;
let film=false,spin=true,speed=3,pin,draw,last=0,dirty=true,dragging=false;

const base=new Map(),motion=new Map(),detail=new Map();
let target=-1,pausedTarget=false,worker;
const phone=matchMedia('(max-width:850px),(max-height:540px)');
const native=new Map(), windowSize=phone.matches?16:24;
let quality=navigator.connection?.saveData?'lite':'auto', nativePlaying=false;
const notes={
  auto:'Loads a quick preview, then sharper animation. Pause for the native NASA grid.',
  native:'Streams the 1,152 × 721 grid during playback. Allow up to 195 MB for the first loop. Slower connections use the preview until detail arrives.',
  lite:'Uses smaller animation grids. Pause to load detail for just that moment.'
};
$('qualityMode').value=quality;
$('qualityNote').textContent=notes[quality];
$('qualityMode').onchange=e=>{
  quality=e.target.value;
  $('qualityNote').textContent=notes[quality];
  if(quality==='lite')motion.clear();
  if(quality!=='native'){native.clear();nativePlaying=false}
  worker.postMessage({mode:quality});
  pair.current=null;dirty=true;
};
if(window!==window.top)document.body.classList.add('embedded');
const pressed=(id,on)=>$(id).setAttribute('aria-pressed',String(on));
const showStatus=msg=>{
  $('status').hidden=!msg;
  if(msg) $('status').textContent=msg;
};
function fail(err){failed=!film;showStatus(err.message);pause(true);console.error(err)}
const surfaces=new Map();
async function decodeForWorker(key,jpeg){
  const img=new Image(),url=URL.createObjectURL(new Blob([jpeg],{type:'image/jpeg'}));
  try{
    img.src=url;
    await img.decode();
    const w=img.naturalWidth,height=img.naturalHeight;
    if(!surfaces.has(w)){
      const c=document.createElement('canvas');
      c.width=w;c.height=height;
      surfaces.set(w,c.getContext('2d',{willReadFrequently:true}));
    }
    const ctx=surfaces.get(w);
    ctx.drawImage(img,0,0);
    const pixels=ctx.getImageData(0,0,w,height).data;
    worker.postMessage({key,pixels,w,height},[pixels.buffer]);
  }catch{worker.postMessage({key})}
  finally{URL.revokeObjectURL(url)}
}
let failed=false;
function fields(){
  worker=new Worker('./fields.js');
  worker.onerror=()=>fail(Error('Unable to open the timeline. Reload to retry.'));
  worker.onmessage=({data:{frames,type,key,jpeg}})=>{
    if(type==='decode'){decodeForWorker(key,jpeg);return}
    if(type==='failed'){fail(Error('Unable to load GEOS data. Reload to retry.'));return}
    if(type==='partial'){$('source').textContent='GEOS-FP · Partial data';return}
    for(const frame of frames){
      if(type==='base')base.set(frame.id,frame);
      if(type==='native'&&quality==='native'&&(frame.id-target+360)%360<12)native.set(frame.id,frame);
      if(type==='motion'&&quality!=='lite'&&near(frame.id))motion.set(frame.id,frame);
      if(type==='detail'&&pausedTarget&&[target,target+1].includes(frame.id))detail.set(frame.id,frame);
    }
    if(!playing||dragging)dirty=true;
  };
  worker.postMessage({init:true,mode:quality,windowSize});
}
function near(id){return (id-target+360)%360<windowSize||(target-id+360)%360<=4}
function pair(t){
  const i=Math.floor(t), stopped=!playing&&!dragging;
  if(target!==i||pausedTarget!==stopped){
    target=i;pausedTarget=stopped;detail.clear();
    for(const n of motion.keys())if(!near(n))motion.delete(n);
    for(const n of native.keys())if((n-i+360)%360>=12)native.delete(n);
    worker.postMessage({at:i,paused:stopped,active:visible&&!film&&!dragging});
  }
  if(!base.size)return null;
  // Interpolate by actual time separation even before every frame is available.
  if(nativePlaying && !(native.has(i)&&native.has((i+1)%360)))nativePlaying=false;
  if(!nativePlaying && quality==='native' && [0,1,2,3,4].every(n=>native.has((i+n)%360)))nativePlaying=true;
  const grid=id=>detail.get(id)||((nativePlaying||stopped)&&native.get(id))||motion.get(id)||base.get(id);
  // Finish the current blend before switching resolution during playback.
  if(playing&&pair.current&&t>=pair.current[0].id&&t<pair.current[1].id){
    const [a,b]=pair.current;
    view.fraction=(t-a.id)/(b.id-a.id);
    return pair.current;
  }
  let l=i,r=Math.min(i+1,359);
  while(l>0&&!grid(l))l--;
  while(r<359&&!grid(r))r++;
  view.fraction=l===r?0:(t-l)/(r-l);
  const a=playing&&pair.current?.[1].id===l?pair.current[1]:grid(l);
  pair.current=playing?[a,grid(r)]:null;
  return pair.current||[a,grid(r)];
}
function layout(){
  const w=innerWidth,h=innerHeight;
  const compact=w<=850||h<=540;
  const landscape=compact&&w>h&&h<=540;
  const top=compact?(landscape?10:$('mode').getBoundingClientRect().bottom+8):Math.min(92,.105*h);
  const bottom=compact?(landscape?$('track').getBoundingClientRect().top-8:$('touchHint').getBoundingClientRect().top-6):h-Math.min(132,.14*h);
  const space=bottom-top;
  const width=compact?(landscape?w-2*($('layers').getBoundingClientRect().right+6):w*.95):w*.92;
  let r=view.map?Math.min(width/4,space/2):Math.min(width/2,space/2);
  if(!compact&&!view.map) r=Math.min(r,(w-520)/2+.04*w);
  let x=w/2;
  if(!compact&&view.map){
    x+=83;
    r=Math.min(r,(w-298-Math.min(128,w*.062))/4);
  }
  Object.assign(view,{w,h,x,y:top+space/2,r:Math.max(50,r)*view.zoom});
  dirty=true;
}
function reset(){
  view.zoom=1;stopFling();setSpin(true);
  view.lon=view.map?0:-62*rad;
  view.lat=view.map?0:9*rad;
  pin=null;layout();legend();
}
function projection(map){
  view.map=map;
  document.body.classList.toggle('flat',map);
  pressed('map',map);pressed('globe',!map);
  $('spin').hidden=map;
  reset();
}
function legend(){
  $('resetLayers').hidden=film||view.layers.every(Boolean);
  $('caption').textContent=film?'Color key':pin?'AOT at 550 nm':'Layers';
  document.body.classList.toggle('sampling',!!pin&&!film);
  $('touchHint').textContent=(view.map?'Drag to pan':'Drag to rotate')+' · Pinch to zoom'+(film?'':' · Tap to inspect');
  $('hint').textContent=film?'NASA SVS  ·  #5572':'Click Earth to sample';
  if(pin&&!film){
    const coord=(x,pos,neg)=>Math.abs(x/rad).toFixed(2)+'°'+(x>=0?pos:neg);
    $('hint').innerHTML='<button title="Clear reading">'+coord(pin.lat,'N','S')+' '+coord(pin.lon,'E','W')+' ×</button>';
    $('hint').firstChild.onclick=()=>{pin=null;legend()};
    $('touchHint').replaceChildren($('hint').firstChild.cloneNode(true));
    $('touchHint').firstChild.onclick=$('hint').firstChild.onclick;
  }
  document.querySelectorAll('#layers button').forEach((b,i)=>{
    b.disabled=film;
    b.setAttribute('aria-pressed',String(film||!!view.layers[i]));
    b.lastChild.innerHTML=film?'':pin?'…':icon(view.layers[i]?'eye':'off');
  });
  dirty=true;
}
for(const [i,name] of names.entries()){
  const b=document.createElement('button');
  b.innerHTML='<span class="swatch" style="--color:'+colors[i]+'"></span>'+name+'<span class="reading"></span>';
  b.onclick=()=>{view.layers[i]^=1;legend()};
  $('layers').append(b);
}
$('resetLayers').onclick=()=>{view.layers.fill(1);legend()};
function sample(x,y){
  if(film) return;
  x=(x-view.x)/view.r;y=(view.y-y)/view.r;
  const z=Math.sqrt(1-x*x-y*y),s=Math.sin(view.lat),c=Math.cos(view.lat);
  const lat=view.map?view.lat+y*pi/2:Math.asin(c*y+s*z);
  const lon=wrap(view.lon+(view.map?x*pi/2:Math.atan2(x,c*z-s*y)));
  if(!Number.isFinite(lat)||Math.abs(lat)>pi/2||Math.abs(x)>2){pin=null;legend();return}
  const j=Math.round((lat/rad+90)*4),i=Math.round((lon/rad+180)/.3125)%1152;
  pin={lon:(i*.3125-180)*rad,lat:(j*.25-90)*rad,index:(j*1152+i)*4};
  stopFling();setSpin(false);pause(true);legend();
}
function reading(a,b){
  if(!pin||film){$('pin').hidden=true;return}
  const d=wrap(pin.lon-view.lon),l=pin.lat,c=Math.cos(view.lat),s=Math.sin(view.lat);
  const x=view.map?d*2/pi:Math.cos(l)*Math.sin(d);
  const y=view.map?(l-view.lat)*2/pi:c*Math.sin(l)-s*Math.cos(l)*Math.cos(d);
  $('pin').hidden=!view.map&&s*Math.sin(l)+c*Math.cos(l)*Math.cos(d)<0;
  $('pin').style.left=view.x+view.r*x+'px';
  $('pin').style.top=view.y-view.r*y+'px';
  const tau=q=>Math.expm1(q/22)*.001;
  document.querySelectorAll('.reading').forEach((el,i)=>{
    const sample=f=>{
      const col=Math.round((pin.lon/rad+180)*f.w/360)%f.w;
      const row=Math.round((pin.lat/rad+90)*(f.h-1)/180);
      return tau(f.grid[(row*f.w+col)*4+i]);
    };
    el.textContent='≈'+(sample(a)*(1-view.fraction)+sample(b)*view.fraction).toFixed(3);
  });
}
function clock(){
  const n=film?video.currentTime/video.duration:Math.min(359,view.t)/359;
  $('scrub').value=359*n;
  $('track').style.setProperty('--progress',100*n+'%');
  if(film){
    const stamp=t=>Math.floor(t/60)+':'+String(Math.floor(t%60)).padStart(2,'0');
    $('date').textContent=stamp(video.currentTime)+' / '+stamp(video.duration);
    $('time').textContent='NASA SVS';
  }else{
    const d=new Date(Date.UTC(2024,7,1,1,30+Math.round(180*Math.min(view.t,359))));
    $('date').textContent=d.toUTCString().slice(5,16);
    $('time').textContent=d.toISOString().slice(11,16)+' UTC';
  }
  $('scrub').setAttribute('aria-valuetext',$('date').textContent+' '+$('time').textContent);
}
function pause(value){
  playing=!value;
  $('play').innerHTML=icon(playing?'pause':'play');
  $('play').title=playing?'Pause':'Play';
  $('play').setAttribute('aria-label',$('play').title);
  if(film&&playing) video.play().catch(err=>{if(film&&playing)fail(err)});
  else video.pause();
  dirty=true;
}
function mode(useFilm){
  film=useFilm;
  worker?.postMessage({active:visible&&!film});
  pressed('data',!film);pressed('film',film);
  $('source').textContent=film?'NASA SVS  /  GEOS':'NASA GMAO  /  GEOS-FP';
  $('labels').innerHTML=(film?['0:00','0:15','0:30','0:45','1:00','1:13']:['Aug 1','Aug 10','Aug 19','Aug 28','Sep 6','Sep 14']).map(x=>'<span>'+x+'</span>').join('');
  if(film&&!video.src) video.src='./v1/studio.mp4';
  speed=film?1:3;
  $('speed').textContent=speed+'×';
  video.playbackRate=speed;
  pause(!playing);legend();
}
function seek(n){
  pair.current=null;
  if(film&&video.duration) video.currentTime=clamp(n/359,0,1)*video.duration;
  else if(!film) view.t=clamp(n,0,359);
  dirty=true;
}
function setSpin(on){if(on)stopFling();spin=on;pressed('spin',on)}
function zoom(s){view.zoom=clamp(view.zoom*s,1,7);layout()}
$('film').onclick=()=>mode(true);
$('data').onclick=()=>mode(false);
$('play').onclick=()=>pause(playing);
const slider=$('scrub');
let resumeScrub=false;
slider.onpointerdown=e=>{
  resumeScrub=playing;
  dragging=true;
  slider.setPointerCapture(e.pointerId);
  pause(true);
};
slider.oninput=e=>{if(playing)pause(true);seek(+e.target.value)};
slider.onpointerup=slider.onpointercancel=slider.onlostpointercapture=()=>{
  if(!dragging)return;
  dragging=false;
  worker.postMessage({active:visible&&!film});
  pause(!resumeScrub);
};
$('globe').onclick=()=>projection(false);
$('map').onclick=()=>projection(true);
$('spin').onclick=()=>setSpin(!spin);
$('plus').onclick=()=>zoom(1.3);
$('minus').onclick=()=>zoom(1/1.3);
$('home').onclick=reset;
$('speed').onclick=()=>{
  const rates=film?[.5,1,1.5,2]:[.5,1,2,3,4];
  speed=rates[(rates.indexOf(speed)+1)%rates.length];
  video.playbackRate=speed;
  $('speed').textContent=speed+'×';
};
$('full').onclick=async()=>{
  try{
    if(document.fullscreenElement)await document.exitFullscreen();
    else await document.documentElement.requestFullscreen();
  }catch{if(window!==window.top)window.open(location.href,'_blank','noopener')}
};
if(!document.fullscreenEnabled&&window===window.top)$('full').hidden=true;
let resume;
$('info').onclick=()=>{resume=playing;pause(true);$('about').showModal()};
$('close').onclick=()=>$('about').close();
$('about').onclose=()=>pause(!resume);
video.onseeked=video.onloadeddata=()=>{dirty=true};
video.onerror=()=>{if(film)fail(Error('NASA film unavailable. Select GEOS data to return to the globe.'))};
window.onresize=layout;
window.visualViewport?.addEventListener('resize',layout);
window.onkeydown=e=>{
  if($('about').open||e.target.matches('input,button')) return;
  if(e.code==='Space'){e.preventDefault();pause(playing)}
  if(e.key==='ArrowRight'||e.key==='ArrowLeft'){
    pause(true);
    const direction=e.key==='ArrowRight'?1:-1;
    seek(film?+$('scrub').value+direction*359/video.duration:Math.round(view.t)+direction);
  }
};
const canvas=$('world'),pointers=new Map();
let moved=0, vx=0, vy=0, lastMove=0, tapTimer, tap;
function stopFling(){vx=vy=0}
function moveView(dx,dy){
  const scale=(view.map?pi/2:1)/view.r;
  view.lon=wrap(view.lon-dx*scale);
  view.lat=clamp(view.lat+dy*scale,-pi/2,pi/2);
  dirty=true;
}
function pinch(){
  const [a,b]=pointers.values();
  return {x:(a.clientX+b.clientX)/2,y:(a.clientY+b.clientY)/2,
          span:Math.max(1,Math.hypot(a.clientX-b.clientX,a.clientY-b.clientY))};
}
function zoomAt(factor,before,after=before){
  const old=view.zoom;
  zoom(factor);
  const scale=view.zoom/old;
  moveView(after.x-view.x-(before.x-view.x)*scale,after.y-view.y-(before.y-view.y)*scale);
}
canvas.onwheel=e=>{
  if(window!==window.top&&!document.fullscreenElement&&!document.hasFocus()&&!e.ctrlKey)return;
  e.preventDefault();zoomAt(Math.exp(-e.deltaY*.0015),{x:e.clientX,y:e.clientY})
};
canvas.onpointerdown=e=>{
  if(e.button!==0||pointers.size>=2)return;
  stopFling();
  if(e.pointerType==='touch'&&tap)clearTimeout(tapTimer);
  canvas.setPointerCapture(e.pointerId);
  moved=pointers.size?12:0;
  lastMove=e.timeStamp;
  pointers.set(e.pointerId,e);
  if(pointers.size===2){clearTimeout(tapTimer);tap=null;setSpin(false)}
};
canvas.onpointermove=e=>{
  const prev=pointers.get(e.pointerId);
  if(!prev)return;
  const before=pointers.size===2?pinch():null;
  pointers.set(e.pointerId,e);
  if(before){
    const after=pinch();
    zoomAt(after.span/before.span,before,after);
    lastMove=e.timeStamp;
    return;
  }
  const dx=e.clientX-prev.clientX,dy=e.clientY-prev.clientY;
  moved+=Math.hypot(dx,dy);
  if(moved<(e.pointerType==='touch'?8:4))return;
  clearTimeout(tapTimer);tap=null;
  if(spin)setSpin(false);
  const dt=Math.max(8,e.timeStamp-lastMove);
  lastMove=e.timeStamp;
  if(!matchMedia('(prefers-reduced-motion:reduce)').matches){
    vx=.55*vx+.45*clamp(1000*dx/dt,-1250,1250);
    vy=.55*vy+.45*clamp(1000*dy/dt,-900,900);
  }
  moveView(dx,dy);
};
canvas.onpointerup=e=>{
  if(!pointers.delete(e.pointerId)||pointers.size)return;
  if(e.timeStamp-lastMove>80)stopFling();
  if(moved>=(e.pointerType==='touch'?8:4))return;
  const x=e.clientX,y=e.clientY;
  if(e.pointerType!=='touch'){sample(x,y);return}
  if(tap&&Math.hypot(x-tap.x,y-tap.y)<38){
    clearTimeout(tapTimer);tap=null;
    setSpin(false);
    if(view.zoom>1.1){view.zoom=1;layout()}
    else zoomAt(2.2,{x,y});
    return;
  }
  clearTimeout(tapTimer);
  tap={x,y};
  tapTimer=setTimeout(()=>{tap=null;sample(x,y)},245);
};
canvas.onpointercancel=canvas.onlostpointercapture=e=>{
  if(pointers.delete(e.pointerId)){moved=12;stopFling()}
};

let waiting=0,visible=true;
new IntersectionObserver(([entry])=>{
  visible=entry.isIntersecting;
  worker?.postMessage({active:visible&&!film});
  if(film&&playing){
    if(visible)video.play().catch(()=>pause(true));
    else video.pause();
  }
}).observe(canvas);
function tick(now){
  const dt=Math.min(.08,(now-last)/1000);
  last=now;
  if(!visible||failed&&!film)return;
  if(!pointers.size&&(vx||vy)){
    moveView(vx*dt,vy*dt);
    const f=Math.exp(-6*dt);
    vx*=f;vy*=f;
    if(Math.hypot(vx,vy)<4)stopFling();
  }
  if(!dirty&&!playing&&!(dragging&&resumeScrub))return;
  if(film&&video.error){dirty=false;return}
  const advance=playing&&(film||!!base.size)&&!document.hidden;
  const t=!film&&advance?(view.t+dt*speed*5)%360:view.t;
  if((advance||dragging&&resumeScrub)&&spin&&!view.map)view.lon=wrap(view.lon+dt*speed*2*pi/72);
  const frames=film?(video.readyState>=2?[null,null]:null):pair(Math.min(t,359));
  if(!frames){
    waiting||=now;
    if(now-waiting>300)showStatus(film?'Loading SVS film…':'Loading GEOS fields…');
    return;
  }
  waiting=0;showStatus('');
  view.t=t;
  const resolution=film?'film':String(Math.min(frames[0].w,frames[1].w));
  if(canvas.dataset.grid!==resolution)canvas.dataset.grid=resolution;
  draw(view,...frames,film?video:null);
  reading(...frames);clock();dirty=false;
}
function loop(now){
  try{tick(now)}catch(error){fail(error);dirty=false}
  requestAnimationFrame(loop);
}
async function start(){
  layout();mode(false);
  fields();
  draw=await renderer(canvas);
  requestAnimationFrame(loop);
}
start().catch(fail);
