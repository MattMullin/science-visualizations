import * as T from './vendor/three.module.min.js'
import {profile} from './profile.js'
const $=id=>document.getElementById(id), canvas=$('scene'), status=$('status')
const dates=['24 Jan 2009','26 Sep 2009','6 Jun 2010'], pairs=[[0,1],[1,2],[0,2]],pairLabels=['Jan – Sep 09','Sep 09 – Jun 10','Jan 09 – Jun 10']
const W=1000,L=W*W, V=4, rad=Math.PI/180
const scene=new T.Scene(), camera=new T.PerspectiveCamera(34,1,.5,5000)
const home={x:55,z:40,yaw:36,pitch:12.6,d:378}
let split=false,fraction=.5
let pose={...home}, date=0,change=false,pair=2,grid,mesh,renderer,material,full,coarse,frame,settle,trace,manifest
const clamp=(a,l,h)=>Math.min(h,Math.max(l,a))
function build(step){
 const list=new Uint32Array(Math.ceil(999/step)**2*6)
 let n=0
 for(let y=1;y+step<=998;y+=step)for(let x=1;x+step<=998;x+=step){
  const i=y*W+x,j=i+step,k=i+W*step,l=k+step
  if(grid[i]===-32768||grid[j]===-32768||grid[k]===-32768||grid[l]===-32768)continue
  if(step>1){
   let gap=false
   for(let r=0;r<=step;r++)for(let c=0;c<=step;c++)gap ||= grid[i+r*W+c]===-32768
   if(gap)continue
  }
  list[n++]=i;list[n++]=j;list[n++]=k;list[n++]=k;list[n++]=j;list[n++]=l
 }
 return new T.BufferAttribute(list.subarray(0,n),1)
}
async function init(){
 const [buf,light,meta]=await Promise.all([
  fetch('data/elevation.bin').then(r=>r.arrayBuffer()),
  new T.TextureLoader().loadAsync('data/sun.png'),
  fetch('data/manifest.json').then(r=>r.json())])
 manifest=meta
 grid=new Int16Array(buf)
 if(grid.length!==L*3)throw Error('Incomplete survey grid')
 light.flipY=false;light.anisotropy=4
 $('records').innerHTML=meta.surveys.map((s,i)=>'<a href="'+s.doi+'">'+dates[i]+' · '+s.doi.slice(16)+'</a>').join('')
 renderer=new T.WebGLRenderer({canvas,antialias:true,preserveDrawingBuffer:true})
 renderer.setClearColor(0xf8f7f2)
 const geom=new T.BufferGeometry(),xyz=new Float32Array(L*3)
 for(let i=0;i<L;i++){xyz[3*i]=i%W-499.5;xyz[3*i+1]=0;xyz[3*i+2]=499.5-Math.floor(i/W)}
 geom.setAttribute('position',new T.BufferAttribute(xyz,3))
 for(let t=0;t<3;t++)geom.setAttribute('z'+t,new T.BufferAttribute(grid.subarray(t*L,t*L+L),1))
 full=build(1);coarse=build(3);geom.setIndex(full)
 material=new T.ShaderMaterial({uniforms:{sun:{value:light},epoch:{value:0},base:{value:-1},dist:{value:302},cut:{value:meta.alignment.displayThreshold_m}},
 vertexShader:`
 attribute float z0,z1,z2;
 uniform int epoch,base;
 varying vec2 st;
 varying float dep,diff;
 void main(){
  vec3 p=position;
  float cm=epoch==0?z0:epoch==1?z1:z2;
  p.y=cm*0.04;
  diff=(cm-(base==0?z0:z1))*.01;
  st=vec2(.5+p.x*.001,.5-p.z*.001);
  vec4 mv=modelViewMatrix*vec4(p,1.);
  dep=-mv.z;
  gl_Position=projectionMatrix*mv;
 }`,
 fragmentShader:`
 uniform sampler2D sun;
 uniform int epoch,base;
 uniform float dist,cut;
 varying vec2 st;
 varying float dep,diff;
 void main(){
  vec3 l=texture2D(sun,st).rgb;
  float k=epoch==0?l.r:epoch==1?l.g:l.b;
  vec3 dark=vec3(.145,.205,.256),mid=vec3(.595,.638,.666),cream=vec3(.91,.865,.78),white=vec3(1.,.988,.94);
  vec3 c=mix(dark,mid,smoothstep(-.07,.36,k));
  c=mix(c,cream,smoothstep(.26,.65,k));
  c=mix(c,white,smoothstep(.59,1.,k));
  if(base>=0){
    c=mix(vec3(.66,.695,.7),vec3(.99,.98,.94),k);
    if(abs(diff)>cut+.00001){
     vec3 ink=diff>0.?vec3(.78,.254,.078):vec3(.064,.337,.512);
     c=mix(c,ink*(.84+.25*k),.55+.45*smoothstep(cut,3.,abs(diff)));
    }
  }
  float haze=.69*smoothstep(.83,2.9,dep/dist);
  c=mix(c,vec3(.973,.969,.949),haze);
  float grain=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.00584))));
  gl_FragColor=vec4(c+(grain-.5)*.021,1.);
 }`})
 mesh=new T.Mesh(geom,material);mesh.frustumCulled=false;scene.add(mesh)
 trace=profile({$,sample,project,render,about,dates,manifest,focus(){pose={x:-49.5,z:115,yaw:0,pitch:47,d:Math.max(205,170/camera.aspect)};document.body.classList.add("moved");render()}})
 bind();buttons();resize();status.hidden=true
 window.dunes={sample,project,get pose(){return {...pose}},get mode(){return [change,date,pair]},shot(p,t,mode=false){Object.assign(pose,p);change=mode;if(mode){pair=t;date=pairs[t][1]}else date=t;render()},ready:true}
}
function sample(x,z,t){
 let a=x+499.5,b=499.5-z,i=Math.floor(a),j=Math.floor(b)
 if(i<1||i>=998||j<1||j>=998)return NaN
 const q=t*L+j*W+i,s=grid[q],u=grid[q+1],v=grid[q+W],w=grid[q+W+1]
 if(Math.min(s,u,v,w)===-32768)return NaN
 a-=i;b-=j
 return 1210+.01*(a+b<=1?s+(u-s)*a+(v-s)*b:w+(v-w)*(1-a)+(u-w)*(1-b))
}
function project(x,z,t=date){
 const v=new T.Vector3(x,(sample(x,z,t)-1210)*V,z).project(camera)
 return [(1+v.x)*canvas.clientWidth/2,(1-v.y)*canvas.clientHeight/2,v.z]
}
function pick(px,py){
 const ray=new T.Raycaster()
 ray.setFromCamera({x:px*2/canvas.clientWidth-1,y:1-2*py/canvas.clientHeight},camera)
 const p=new T.Vector3()
 function difference(d){ray.ray.at(d,p);return p.y-V*(sample(p.x,p.z,date)-1210)}
 let prev=NaN
 for(let s=0;s<3000;s+=.6){
  const h=difference(s)
  if(h<=0&&prev>=0){
   let l=s-.6,r=s
   for(let j=0;j<11;j++){let m=(l+r)/2;if(difference(m)>0)l=m;else r=m}
   return {x:p.x,z:p.z}
  }
  prev=h
 }
}
function render(fast=false){
 const {yaw,pitch,d,x,z}=pose,a=yaw*rad,b=pitch*rad
 camera.position.set(x+d*Math.cos(b)*Math.sin(a),8+d*Math.sin(b),z+d*Math.cos(b)*Math.cos(a))
 camera.lookAt(x,8,z);camera.updateMatrixWorld()
 mesh.geometry.setIndex(fast?coarse:full)
 const u=material.uniforms
 u.dist.value=d;u.epoch.value=date;u.base.value=change&&!split?pairs[pair][0]:-1
 renderer.render(scene,camera)
 if(split){
  renderer.setScissorTest(true)
  renderer.setScissor(0,0,Math.round(canvas.clientWidth*fraction),canvas.clientHeight)
  u.epoch.value=pairs[pair][0];renderer.render(scene,camera)
  renderer.setScissorTest(false)
 }
 $('north').style.transform='rotate('+yaw+'deg)'
 const mpp=2*d*Math.tan(camera.fov*rad/2)/canvas.clientHeight
 const len=[1,2,5,10,20,25,50,100,200,500].filter(m=>m/mpp<105).at(-1)||1
 $('scale').style.width=len/mpp+'px';$('scale').textContent=len+' m'
 trace.paint(date)
}
function request(){
 document.body.classList.add('moved')
 if(!frame)frame=requestAnimationFrame(()=>{frame=null;render(true)})
 clearTimeout(settle);settle=setTimeout(()=>render(),130)
}
function resize(){
 let {clientWidth:w,clientHeight:h}=canvas
 renderer.setPixelRatio(Math.min(2,devicePixelRatio))
 renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix()
 render();trace.resize()
}
function buttons(){
 $('dates').replaceChildren(...(change?pairLabels:dates).map((label,i)=>{
  const b=document.createElement('button');b.textContent=label;b.setAttribute('aria-pressed',i===(change?pair:date))
  b.onclick=()=>{if(change){pair=i;date=pairs[i][1]}else date=i;buttons();render()}
  return b
 }))
 $('surface').setAttribute('aria-pressed',!change);$('delta').setAttribute('aria-pressed',change)
 $('legend').hidden=!change
 $('divider').hidden=!split
 document.body.classList.toggle('splitting',split)
 $('swipe').textContent=split?'Height change':'Swipe'
 $('legend').querySelector('b').textContent=split?pairs[pair].map(i=>dates[i]).join('   |   '):'Height change'
}
function about(crest=false){
 $('about').showModal();$('about').scrollTop=crest?$('crestNotes').offsetTop-12:0
}
function zoom(f){document.body.classList.add("moved");pose.d=clamp(pose.d*f,78,1800);pose.pitch=Math.max(pose.pitch,Math.asin(35/pose.d)/rad)}
function pan(dx,dy){
 const r=pose.yaw*rad,g=pose.d*.61/canvas.clientHeight,forward=dy/Math.max(.32,Math.sin(pose.pitch*rad))
 pose.x=clamp(pose.x-g*(Math.cos(r)*dx+Math.sin(r)*forward),-440,440)
 pose.z=clamp(pose.z+g*(Math.sin(r)*dx-Math.cos(r)*forward),-440,440)
}
function bind(){
 $('info').onclick=()=>about()
 const grip=$('grip')
 function divide(v){
  fraction=clamp(v,.075,.925);$('divider').style.left=fraction*100+'%';render()
 }
 grip.onpointerdown=e=>grip.setPointerCapture(e.pointerId)
 grip.onpointermove=e=>{if(grip.hasPointerCapture(e.pointerId))divide(e.clientX/canvas.clientWidth)}
 grip.onkeydown=e=>{if(e.key.startsWith('Arrow')){e.stopPropagation();divide(fraction+(e.key==='ArrowLeft'?-.05:.05))}}
 $('swipe').onclick=()=>{split=!split;buttons();divide(.5)}
 $('draw').addEventListener('click',()=>{if(change)$('surface').click()})
 $('full').onclick=async()=>{
  if(split)$('swipe').click()
  const on=document.body.classList.toggle('clean')
  try{if(on)await document.documentElement.requestFullscreen();else if(document.fullscreenElement)await document.exitFullscreen()}catch{}
  resize()
 }
 document.onfullscreenchange=()=>{if(!document.fullscreenElement)document.body.classList.remove('clean');resize()}
 $('surface').onclick=()=>{change=split=false;buttons();render()}
 $('delta').onclick=()=>{$('close').click();change=true;date=pairs[pair][1];buttons();render()}
 $('plus').onclick=()=>{zoom(.75);render()}
 $('minus').onclick=()=>{zoom(1.33);render()}
 $('home').onclick=()=>{pose={...home};document.body.classList.remove('moved');render()}
 window.onresize=resize
 window.onkeydown=e=>{
  if($('about').open)return
  if(e.key==='Escape'){if(document.body.classList.contains('clean'))$('full').click();else $('close').click()}
  if(e.key==='f'&&!e.ctrlKey&&!e.metaKey)$('full').click()
  if(e.key==='r')$('home').click()
  if(e.key==='ArrowRight'||e.key==='ArrowLeft')$('dates').children[((change?pair:date)+(e.key==='ArrowRight'?1:2))%3].click()
 }
 canvas.onwheel=e=>{e.preventDefault();zoom(Math.exp(clamp(e.deltaY*.001,-.45,.45)));request()}
 canvas.oncontextmenu=e=>e.preventDefault()
 const touches=new Map()
 let start,moved
 canvas.onpointerdown=e=>{
  canvas.setPointerCapture(e.pointerId);touches.set(e.pointerId,e)
  start=e;moved=touches.size>1
 }
 canvas.onpointermove=e=>{
  const old=touches.get(e.pointerId)
  if(!old)return
  const dx=e.clientX-old.clientX,dy=e.clientY-old.clientY
  if(Math.hypot(e.clientX-start.clientX,e.clientY-start.clientY)>4)moved=true
  touches.set(e.pointerId,e)
  if(touches.size===2){
   const other=[...touches.values()].find(p=>p!==e)
   const gap=p=>Math.max(1,Math.hypot(p.clientX-other.clientX,p.clientY-other.clientY))
   zoom(gap(old)/gap(e));pan(dx/2,dy/2)
  }else if(e.shiftKey||e.buttons===2)pan(dx,dy)
  else if(moved){
   pose.yaw-=dx*.24
   pose.pitch=clamp(pose.pitch+dy*.16,Math.max(7,Math.asin(35/pose.d)/rad),87)
  }
  request()
 }
 canvas.onpointercancel=e=>touches.delete(e.pointerId)
 canvas.onpointerup=e=>{
  touches.delete(e.pointerId)
  if(!moved&&document.body.classList.contains('clean'))$('full').click()
  else if(!moved&&trace.drawing)trace.add(pick(e.clientX,e.clientY))
 }
}
init().catch(e=>{status.textContent='Unable to load terrain. Use the local server and a WebGL 2 browser.';console.error(e)})
