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
let film=false,spin=true,speed=1,pin,draw,last=0,dirty=true;
const cache=new Map();
const exporting=location.search==='?capture';
if(exporting) playing=false;
const pressed=(id,on)=>$(id).setAttribute('aria-pressed',String(on));
const showStatus=msg=>{
  $('status').hidden=!msg;
  if(msg) $('status').textContent=msg;
};
function fail(err){showStatus(err.message);pause(true);console.error(err)}
async function download(index){
  const url='./fields/'+String(index).padStart(3,'0')+'.bin.gz';
  for(let attempt=0;attempt<3;attempt++){
    try{
      const res=await fetch(url,{cache:attempt?'reload':'default'});
      if(!res.ok)throw Error('HTTP '+res.status);
      let data=new Uint8Array(await res.arrayBuffer());
      // Vite sets Content-Encoding. Static file servers can return the gzip file as-is.
      if(data[0]===31&&data[1]===139){
        const stream=new Blob([data]).stream().pipeThrough(new DecompressionStream('gzip'));
        data=new Uint8Array(await new Response(stream).arrayBuffer());
      }
      if(data.length!==1152*721*4) throw Error('Invalid GEOS grid');
      return data;
    }catch(err){
      if(attempt===2)throw Error('GEOS sample '+index+' failed to load ('+err.message+'). Check prepare.py.');
      await new Promise(resolve=>setTimeout(resolve,250));
    }
  }
}
function field(index){
  if(!cache.has(index)){
    const entry={};
    entry.ready=download(index).then(data=>{entry.data=data}).catch(err=>{entry.error=err});
    cache.set(index,entry);
  }
  return cache.get(index);
}
function pair(t){
  const i=Math.floor(t);
  for(const k of cache.keys()) if(k<i-2||k>i+7) cache.delete(k);
  const a=field(i), b=field(Math.min(i+1,359));
  if(a.error||b.error) throw a.error||b.error;
  if(playing&&i+2<360) field(i+2);
  return a.data&&b.data?[a.data,b.data]:null;
}
function layout(){
  const w=innerWidth,h=innerHeight;
  const compact=w<=850||h<=540;
  const top=exporting?0:compact?(h<=540?60:128):Math.min(92,.105*h);
  const base=exporting?0:compact?(h<=540?96:185):Math.min(132,.14*h);
  const space=h-top-base;
  const width=compact||exporting?w*.975:w*.92;
  let r=view.map?Math.min(width/4,space/2):Math.min(width/2,space/2);
  if(!compact&&!exporting&&!view.map) r=Math.min(r,(w-520)/2+.04*w);
  let x=w/2;
  if(!compact&&!exporting&&view.map){
    x+=83;
    r=Math.min(r,(w-298-Math.min(128,w*.062))/4);
  }
  Object.assign(view,{w,h,x,y:top+space/2,r:Math.max(50,r)*view.zoom});
  dirty=true;
}
function reset(){
  view.zoom=1;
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
  $('hint').textContent=film?'NASA SVS  ·  #5572':'Click Earth to sample';
  if(pin&&!film){
    const coord=(x,pos,neg)=>Math.abs(x/rad).toFixed(2)+'°'+(x>=0?pos:neg);
    $('hint').innerHTML='<button title="Clear reading">'+coord(pin.lat,'N','S')+' '+coord(pin.lon,'E','W')+' ×</button>';
    $('hint').firstChild.onclick=()=>{pin=null;legend()};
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
  setSpin(false);legend();
}
function reading(a,b){
  $('pin').hidden=!pin||film;
  if(!pin||film) return;
  const d=wrap(pin.lon-view.lon),l=pin.lat,c=Math.cos(view.lat),s=Math.sin(view.lat);
  const x=view.map?d*2/pi:Math.cos(l)*Math.sin(d);
  const y=view.map?(l-view.lat)*2/pi:c*Math.sin(l)-s*Math.cos(l)*Math.cos(d);
  $('pin').hidden=!view.map&&s*Math.sin(l)+c*Math.cos(l)*Math.cos(d)<0;
  $('pin').style.left=view.x+view.r*x+'px';
  $('pin').style.top=view.y-view.r*y+'px';
  const tau=q=>Math.expm1(q/22)*.001;
  document.querySelectorAll('.reading').forEach((el,i)=>{
    const k=i+pin.index;
    el.textContent=(tau(a[k])*(1-view.t%1)+tau(b[k])*(view.t%1)).toFixed(3);
  });
}
function clock(){
  const n=film?video.currentTime/video.duration:view.t/359;
  $('scrub').value=359*n;
  $('track').style.setProperty('--progress',100*n+'%');
  if(film){
    const stamp=t=>Math.floor(t/60)+':'+String(Math.floor(t%60)).padStart(2,'0');
    $('date').textContent=stamp(video.currentTime)+' / '+stamp(video.duration);
    $('time').textContent='NASA SVS';
  }else{
    const d=new Date(Date.UTC(2024,7,1,1,30+Math.round(180*view.t)));
    $('date').textContent=d.toUTCString().slice(5,16);
    $('time').textContent=d.toISOString().slice(11,16)+' UTC';
  }
  $('scrub').setAttribute('aria-valuetext',$('date').textContent+' '+$('time').textContent);
}
function pause(value){
  playing=!value;
  $('play').innerHTML=icon(playing?'pause':'play');
  $('play').title=playing?'Pause':'Play';
  if(film&&playing) video.play().catch(err=>{if(film&&playing)fail(err)});
  else video.pause();
  dirty=true;
}
function mode(useFilm){
  film=useFilm;
  pressed('data',!film);pressed('film',film);
  $('source').textContent=film?'NASA SVS  /  GEOS':'NASA GMAO  /  GEOS-FP';
  $('labels').innerHTML=(film?['0:00','0:15','0:30','0:45','1:00','1:13']:['Aug 1','Aug 10','Aug 19','Aug 28','Sep 6','Sep 14']).map(x=>'<span>'+x+'</span>').join('');
  if(film&&!video.src) video.src='./studio.mp4';
  video.playbackRate=speed;
  pause(!playing);legend();
}
function seek(n){
  if(film&&video.duration) video.currentTime=clamp(n/359,0,1)*video.duration;
  else if(!film) view.t=clamp(n,0,359);
  dirty=true;
}
function setSpin(on){spin=on;pressed('spin',on)}
function zoom(s){view.zoom=clamp(view.zoom*s,1,7);layout()}
$('film').onclick=()=>mode(true);
$('data').onclick=()=>mode(false);
$('play').onclick=()=>pause(playing);
$('scrub').oninput=e=>{pause(true);seek(+e.target.value)};
$('globe').onclick=()=>projection(false);
$('map').onclick=()=>projection(true);
$('spin').onclick=()=>setSpin(!spin);
$('plus').onclick=()=>zoom(1.3);
$('minus').onclick=()=>zoom(1/1.3);
$('home').onclick=reset;
$('speed').onclick=()=>{
  speed=speed===2?.25:speed*2;
  video.playbackRate=speed;
  $('speed').textContent=speed+'×';
};
$('full').onclick=()=>document.fullscreenElement?document.exitFullscreen():document.documentElement.requestFullscreen();
let resume;
$('info').onclick=()=>{resume=playing;pause(true);$('about').showModal()};
$('close').onclick=()=>$('about').close();
$('about').onclose=()=>pause(!resume);
video.onseeked=video.onloadeddata=()=>{dirty=true};
video.onerror=()=>{if(film)fail(Error('Cannot open studio.mp4. Run media.py to prepare the SVS film.'))};
window.onresize=layout;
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
let moved=0;
const span=()=>{const [a,b]=pointers.values();return Math.hypot(a.clientX-b.clientX,a.clientY-b.clientY)};
canvas.onwheel=e=>{e.preventDefault();zoom(Math.exp(-e.deltaY*.0015))};
canvas.onpointerdown=e=>{
  canvas.setPointerCapture(e.pointerId);
  if(!pointers.size)moved=0;
  pointers.set(e.pointerId,e);
};
canvas.onpointermove=e=>{
  const prev=pointers.get(e.pointerId);
  if(!prev)return;
  const before=pointers.size===2?span():0;
  pointers.set(e.pointerId,e);
  if(before){moved=10;zoom(span()/before);return}
  const dx=e.clientX-prev.clientX,dy=e.clientY-prev.clientY;
  moved+=Math.hypot(dx,dy);
  if(moved<4)return;
  setSpin(false);
  const scale=(view.map?pi/2:1)/view.r;
  view.lon=wrap(view.lon-dx*scale);
  view.lat=clamp(view.lat+dy*scale,-pi/2,pi/2);
  dirty=true;
};
canvas.onpointerup=e=>{pointers.delete(e.pointerId);if(moved<4)sample(e.clientX,e.clientY)};
canvas.onpointercancel=e=>pointers.delete(e.pointerId);

let waiting=0;
function tick(now){
  const dt=Math.min(.08,(now-last)/1000);
  last=now;
  if(!dirty&&!playing)return;
  if(film&&video.error){dirty=false;return}
  const next=view.t+dt*speed*5;
  const t=(!film&&playing&&!dirty)?(next>359?0:next):view.t;
  const frames=film?(video.readyState>=2?[null,null]:null):pair(t);
  if(!frames){
    waiting||=now;
    if(now-waiting>300)showStatus(film?'Loading SVS film…':'Loading GEOS fields…');
    return;
  }
  waiting=0;showStatus('');
  if(playing&&spin&&!view.map)view.lon=wrap(view.lon+dt*speed*2*pi/72);
  view.t=t;
  draw(view,...frames,film?video:null);
  reading(...frames);clock();dirty=false;
}
function loop(now){
  try{tick(now)}catch(error){fail(error);dirty=false;cache.clear()}
  requestAnimationFrame(loop);
}
async function start(){
  layout();mode(false);
  draw=await renderer(canvas);
  if(import.meta.env.DEV && ['?walkthrough','?timelapse'].includes(location.search)){
    const {tour}=location.search==='?timelapse'
      ?await import('./timelapse.js'):await import('./walkthrough.js');
    const pose=tour({view,sample,layout,pause,setSpin});
    window.walkFrame=async seconds=>{
      pose(seconds);
      const i=Math.floor(view.t);
      const a=field(i),b=field(Math.min(i+1,359));
      await Promise.all([a.ready,b.ready]);
      const grids=pair(view.t);
      showStatus('');
      draw(view,...grids,null);
      reading(...grids);clock();
    };
    return;
  }
  if(exporting){
    const print=document.createElement('canvas');
    print.width=innerWidth;print.height=innerHeight;
    const ctx=print.getContext('2d');
    window.renderAt=async(t,lon,lat,zoom=1,map=false,clean=false)=>{
      Object.assign(view,{t,lon:lon*rad,lat:lat*rad,zoom,map});layout();
      pair(t);
      await Promise.all([...cache.values()].map(x=>x.ready));
      draw(view,...pair(t),null);
      if(clean||map) return canvas.toDataURL('image/jpeg',.97).split(',')[1];
      ctx.drawImage(canvas,0,0);
      ctx.save();
      ctx.scale(innerWidth/1920,innerHeight/1080);
      ctx.font='500 25px "Segoe UI",sans-serif';
      ctx.fillStyle='#90f0e2';
      ctx.fillText('NASA  /  GEOS-FP',72,942);
      ctx.font='500 42px "Segoe UI",sans-serif';
      ctx.fillStyle='white';
      const stamp=new Date(Date.UTC(2024,7,1,1,30+Math.round(180*t)));
      ctx.fillText(stamp.toUTCString().slice(5,16),70,1000);
      ctx.font='500 26px "Segoe UI",sans-serif';
      names.forEach((label,i)=>{
        ctx.fillStyle=colors[i];
        ctx.beginPath();ctx.arc(1640,855+i*46,8,0,2*pi);ctx.fill();
        ctx.fillStyle='#edf4f9';ctx.fillText(label,1666,864+i*46);
      });
      ctx.restore();
      return print.toDataURL('image/jpeg',.97).split(',')[1];
    };
  }else requestAnimationFrame(loop);
}
start().catch(fail);
