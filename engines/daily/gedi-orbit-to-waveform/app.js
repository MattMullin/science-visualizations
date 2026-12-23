import {world} from './world.js'
import {overlay} from './overlay.js'
const $=s=>document.querySelector(s),stage=$('#stage'),hud=$('#hud'),ctx=hud.getContext('2d'),film=location.search.includes('film')
if(film)document.body.className='film'
const get=path=>fetch(window.localData?.['data/'+path+'.json']||'data/'+path+'.json').then(r=>r.json())
async function main(){
 const [draw,shots,source]=await Promise.all([world(stage,film),get('shots'),get('sources')])
 let t=0,playing=!film&&!matchMedia('(prefers-reduced-motion: reduce)').matches,shot=0,hover=null,chart,nav,last=performance.now()
 const seek=$('#seek'),play=$('#play'),reset=$('#reset'),speed=$('#speed'),sel=$('#shot')
 shots.forEach((s,i)=>sel.add(new Option('RH98  '+s.rh98.toFixed(1)+' m',i)))
 ;['l1','l2'].forEach((id,i)=>$('#'+id).href=source.urls[i])
 document.querySelectorAll('a').forEach(a=>{if(window.localData?.[a.getAttribute('href')])a.href=window.localData[a.getAttribute('href')];a.target='_blank';a.rel='noopener'})
 function home(){nav={yaw:0,pitch:0,zoom:1};hover=null;reset.hidden=true}
 home()
 const update=()=>{
  let s=shots[shot]
  $('#meta').textContent=s.beam+' · '+s.shot+' · '+s.utc.replace('+00:00','Z')+' · '+s.l2.lat_lowestmode.toFixed(6)+'° N, '+(-s.l2.lon_lowestmode).toFixed(6)+'° W · '+s.rx.length+' samples · '+s.inside.toLocaleString()+' airborne points inside 25 m.'
 }
 update()
 function frame(time){
  t=Math.min(37,Math.max(0,time))
  let d=film?1:Math.min(devicePixelRatio,2,2150/innerWidth)
  let w=Math.round(innerWidth*d),h=Math.round(innerHeight*d)
  if(hud.width!==w||hud.height!==h){hud.width=w;hud.height=h}
  let state=draw(t,w,h,shot,nav)
  if(film)ctx.drawImage(stage,0,0);else ctx.clearRect(0,0,w,h)
  chart=overlay(ctx,t,shots[shot],state,film,hover)
  if(film)return
  sel.hidden=t<16
  seek.value=t;seek.style.setProperty('--p',(100*t/37)+'%')
  $('time').textContent='0:'+String(Math.floor(t)).padStart(2,'0')+' / 0:37'
  document.querySelectorAll('nav button').forEach((b,i)=>b.classList.toggle('active',i===(t<7?0:t<16?1:t<26.4?2:3)))
 }
 function pause(on=true){
  playing=!on;last=performance.now()
  play.setAttribute('aria-label',playing?'Pause':'Play')
  play.innerHTML='<svg viewBox="0 0 24 24"><path d="'+(playing?'M6 4h4v16H6zm8 0h4v16h-4z':'M6 3l15 9-15 9z')+'"/></svg>'
 }
 const seekTo=v=>{pause();home();frame(v)}
 play.onclick=()=>{if(t===37)t=0;home();pause(playing)}
 seek.oninput=()=>seekTo(+seek.value)
 reset.onclick=()=>{home();frame(t)}
 sel.onchange=()=>{shot=+sel.value;update();seekTo(t<26.4?21:35)}
 document.querySelectorAll('nav button').forEach(b=>b.onclick=()=>seekTo(+b.dataset.t))
 $('#sources').onclick=()=>{pause();$('dialog').showModal()}
 $('#close').onclick=()=>$('dialog').close()
 $('#full').onclick=async()=>{if(document.fullscreenElement)await document.exitFullscreen();else if(document.documentElement.requestFullscreen)await document.documentElement.requestFullscreen();else document.body.classList.toggle('immersive')}
 document.addEventListener('keydown',e=>{
  if($('dialog').open||e.target.matches('select,input'))return
  if(e.code==='Space'){e.preventDefault();play.click()}
  if(e.key==='ArrowLeft'||e.key==='ArrowRight')seekTo(t+(e.key==='ArrowLeft'?-1:1))
 })
 const fingers=new Map()
 const manual=()=>{pause();reset.hidden=false}
 const zoom=d=>{manual();nav.zoom=Math.min(3.5,Math.max(.36,nav.zoom*d));frame(t)}
 const over=e=>chart&&e.clientX*hud.width/innerWidth>=chart.left-15&&e.clientY*hud.height/innerHeight>=chart.top&&e.clientY*hud.height/innerHeight<=chart.bottom
 hud.onpointerdown=e=>{
  if(over(e)){pause();hover=e.clientY*hud.height/innerHeight;frame(t);return}
  hud.setPointerCapture(e.pointerId);fingers.set(e.pointerId,e)
 }
 hud.onpointermove=e=>{
  let prev=fingers.get(e.pointerId)
  if(!prev){
   if(over(e)&&!playing){hover=e.clientY*hud.height/innerHeight;frame(t)}
   else if(hover!==null){hover=null;frame(t)}
   return
  }
  manual();fingers.set(e.pointerId,e)
  if(fingers.size===2){
   let other=[...fingers.values()].find(p=>p!==e),dist=p=>Math.hypot(p.clientX-other.clientX,p.clientY-other.clientY)
   zoom(dist(prev)/Math.max(1,dist(e)))
  }else{
   nav.yaw+=(prev.clientX-e.clientX)*.006;nav.pitch+=(prev.clientY-e.clientY)*.006;frame(t)
  }
 }
 hud.onpointerup=hud.onpointercancel=e=>fingers.delete(e.pointerId)
 hud.onwheel=e=>{e.preventDefault();zoom(Math.exp(e.deltaY*.001))}
 hud.ondblclick=()=>document.body.classList.remove('immersive')
 window.onresize=()=>frame(t)
 function animate(now){if(playing){frame(t+Math.min(.18,(now-last)/1000)*+speed.value);if(t>=37)pause()}last=now;requestAnimationFrame(animate)}
 pause(!playing);frame(0);$('#loading').hidden=true
 window.frameAt=seekTo;window.state=()=>({playing,t,shot,nav})
 if(!film)requestAnimationFrame(animate)
}
main().catch(e=>{$('#loading').textContent='Unable to load GEDI. '+e.message;console.error(e)})
