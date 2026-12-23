import * as T from 'three'
import {vehicle} from './vehicle.mjs'
import {geometry,vertexShader,fragmentShader} from './site/render.js'
import {levels} from './site/levels.js'
const $=s=>document.querySelector(s)
const canvas=$('canvas'),args=new URLSearchParams(location.search)
window.asset??=x=>x
const mobile=!args.has('detail')&&(matchMedia('(pointer:coarse)').matches||innerWidth<720)
const V=(...a)=>new T.Vector3(...a),Q=()=>new T.Quaternion()
const pi=Math.PI,rad=pi/180,clamp=(x,l=0,h=1)=>Math.min(h,Math.max(l,x))
const mix=(a,b,t)=>a+(b-a)*t,ease=t=>t*t*(3-2*t),step=(a,b,t)=>ease(clamp((t-a)/(b-a)))
let realtime=false,stamp=0
let film=0,mode='film',playing=!args.has('pause'),overlay=true,dx=0,dy=0,zoom=1
const gl=new T.WebGLRenderer({canvas,antialias:true,powerPreference:'high-performance'})
gl.setClearColor(0x040609);gl.shadowMap.enabled=true;gl.shadowMap.type=T.PCFShadowMap
gl.toneMapping=T.ACESFilmicToneMapping;gl.toneMappingExposure=1.18
const scene=new T.Scene(),cam=new T.PerspectiveCamera(43,1,.07,1700)
const light=new T.DirectionalLight(0xfff5e5,3.65)
light.castShadow=true
light.shadow.mapSize.setScalar(mobile?1024:2048)
Object.assign(light.shadow.camera,{left:-3.6,right:3.6,top:3.6,bottom:-3.6,near:4,far:16})
light.shadow.camera.updateProjectionMatrix()
light.shadow.bias=-.00018;light.shadow.normalBias=.002
scene.add(light,light.target,new T.HemisphereLight(0xd2deff,0xb19d85,.25))
const sky=new T.Scene()
sky.add(new T.Mesh(new T.SphereGeometry(12,56,32),new T.ShaderMaterial({side:T.BackSide,
vertexShader:'varying vec3 p;void main(){p=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
fragmentShader:`varying vec3 p;void main(){vec3 u=normalize(p);
 float rim=pow(max(0.,dot(u,normalize(vec3(.6,-.35,.65)))),16.);
 float low=pow(max(0.,dot(u,normalize(vec3(-.7,.2,-.4)))),6.);
 gl_FragColor=vec4(vec3(.06,.073,.095)+rim*vec3(1.5,1.38,1.2)+low*vec3(.42,.54,.68),1.);}`})))
const pm=new T.PMREMGenerator(gl)
scene.environment=pm.fromScene(sky,.04).texture;scene.environmentIntensity=.7
pm.dispose()

const fetchAsset=async(name,json=false)=>{
 const res=await fetch(window.asset(name))
 if(!res.ok)throw Error(name)
 return json?res.json():res.arrayBuffer()
}
const [track,buffer,normals,globalShape,relief]=await Promise.all([
 fetchAsset('track.json',true),fetchAsset('returns.bin'),fetchAsset('normals.bin'),geometry(mobile?'mobile':'detail'),
 new T.TextureLoader().loadAsync(window.asset(mobile?'../data/small.jpg':'../data/relief.jpg'))])
const {frames,meta}=track
const {craft,wings}=await vehicle(V(...meta.aperture))
scene.add(craft)
const n=buffer.byteLength/12,f32=new Float32Array(buffer),s16=new Int16Array(buffer),u16=new Uint16Array(buffer)
const times=new Float32Array(n),xyz=new Float32Array(3*n)
for(let i=0;i<n;i++){
 times[i]=f32[i*3]
 for(let j=0;j<3;j++)xyz[3*i+j]=s16[6*i+2+j]*.01
}
const sun=V(),viewDir=V(),lastSun=V(),lightMatrix=new T.Matrix4()
const depthSize=Math.min(gl.capabilities.maxTextureSize,mobile?1536:3072)
const shadow=new T.WebGLRenderTarget(depthSize,depthSize,{depthTexture:new T.DepthTexture(depthSize,depthSize)})
shadow.depthTexture.compareFunction=T.LessEqualCompare
shadow.depthTexture.magFilter=shadow.depthTexture.minFilter=T.LinearFilter
const shadowScene=new T.Scene(),lamp=new T.OrthographicCamera(-300,300,300,-300,100,800)
const depthMesh=new T.Mesh(globalShape,new T.MeshDepthMaterial({side:T.DoubleSide,colorWrite:false}))
shadowScene.add(depthMesh);relief.wrapS=T.RepeatWrapping;relief.anisotropy=4
const uniforms={relief,depths:shadow.depthTexture,lightMatrix,sun,viewDir,pixel:600/depthSize,extent:600,localTile:false,elevation:false,
 tileOrigin:V(),referenceRadius:levels.radius,heightRange:new T.Vector2(...levels.globalRange),
 ramp:levels.palette.map(x=>new T.Color(x).convertLinearToSRGB())}
const terrain=new T.Mesh(globalShape,new T.ShaderMaterial({vertexShader,fragmentShader:fragmentShader.replace('vec3(.013,.017,.024)','vec3(.018,.022,.030)'),
 uniforms:Object.fromEntries(Object.entries(uniforms).map(([k,v])=>[k,{value:v}]))}))
scene.add(terrain)
const scanGeo=new T.BufferGeometry()
scanGeo.setAttribute('position',new T.BufferAttribute(xyz,3))
scanGeo.setAttribute('normal',new T.BufferAttribute(new Int8Array(normals),3,true))
scanGeo.setAttribute('epoch',new T.BufferAttribute(times,1))
const cloud=new T.Points(scanGeo,new T.ShaderMaterial({transparent:true,depthWrite:false,
 uniforms:{sun:{value:sun},now:{value:0},size:{value:1},only:{value:false}},
 vertexShader:`attribute float epoch;uniform vec3 sun;uniform float now,size;uniform bool only;varying vec3 c;varying float op;
 void main(){
  vec4 v=modelViewMatrix*vec4(position,1.);
  float a=max(0.,now-epoch);
  float hot=exp(-a*.35);
  float r=clamp((length(position)-231.)/38.,0.,1.);
  vec3 ramp=mix(mix(vec3(.27,.44,1.),vec3(.13,.88,.81),smoothstep(.0,.53,r)),vec3(1.,.71,.3),smoothstep(.53,1.,r));
  c=mix(only?ramp:vec3(.13,.8,.78),vec3(.87,1.,.97),hot);
  float shading=.55+.61*max(0.,dot(normal,normalize(sun+vec3(.0,-.45,.35))));
  c*=mix(shading,1.,hot);
  op=only?.96:.25+.6*hot;
  if(!only)v.z+=.6;
  gl_Position=projectionMatrix*v;
  gl_PointSize=clamp(size/(-v.z),1.,5.)*(1.+.42*hot);
 }`,
 fragmentShader:`varying vec3 c;varying float op;void main(){float d=length(gl_PointCoord-.5);gl_FragColor=vec4(c,op*(1.-smoothstep(.27,.5,d)));}`}))
scene.add(cloud)
const rays=new T.Group();scene.add(rays)
const beamGeo=new T.PlaneGeometry(1,1)
const beam=new T.Mesh(beamGeo,new T.ShaderMaterial({transparent:true,depthWrite:false,blending:T.AdditiveBlending,side:T.DoubleSide,
 uniforms:{a:{value:V()},b:{value:V()},screen:{value:new T.Vector2()},opacity:{value:1}},
 vertexShader:`uniform vec3 a,b;uniform vec2 screen;varying float perp;
 void main(){
  vec4 p=projectionMatrix*viewMatrix*vec4(a,1.);
  vec4 q=projectionMatrix*viewMatrix*vec4(b,1.);
  if(p.w<.08)p=mix(p,q,clamp((.08-p.w)/(q.w-p.w),0.,1.));
  vec2 dir=normalize((q.xy/q.w-p.xy/p.w)*screen);
  vec4 dst=mix(p,q,uv.x);perp=uv.y*2.-1.;
  dst.xy+=vec2(-dir.y,dir.x)*perp*16.*dst.w/screen;
  gl_Position=dst;
 }`,fragmentShader:`varying float perp;uniform float opacity;
 void main(){float d=abs(perp);gl_FragColor=vec4(vec3(.26,.99,.91),opacity*(.9*exp(-d*d*90.)+.24*exp(-d*d*6.)));}`}))
beam.frustumCulled=false;rays.add(beam)
// A fan spans a short history of returns, never a simultaneous sheet of light.
const segments=64,fanData=new Float32Array(segments*9),fanGeo=new T.BufferGeometry()
fanGeo.setAttribute('position',new T.BufferAttribute(fanData,3))
const fan=new T.Mesh(fanGeo,new T.MeshBasicMaterial({side:T.DoubleSide,transparent:true,depthWrite:false,opacity:.105,blending:T.AdditiveBlending,color:0x54f3e1,toneMapped:false}))
fan.frustumCulled=false;rays.add(fan)
const dotGeo=new T.BufferGeometry()
dotGeo.setAttribute('position',new T.BufferAttribute(new Float32Array(3),3))
const dot=new T.Points(dotGeo,new T.ShaderMaterial({transparent:true,depthWrite:false,depthTest:false,blending:T.AdditiveBlending,
 vertexShader:'void main(){gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);gl_PointSize=24.;}',
 fragmentShader:'void main(){float d=length(gl_PointCoord-.5);gl_FragColor=vec4(.35,1.,.95,exp(-d*d*22.)*.64+1.-smoothstep(.035,.1,d));}'}))
dot.frustumCulled=false;rays.add(dot)
function at(t,arr,key){
 let l=0,h=arr.length
 while(l<h){const m=(l+h)>>1;if((key?arr[m][0]:arr[m])<=t)l=m+1;else h=m}
 return Math.max(0,l-1)
}
const epoch=Date.parse(meta.utc),target=V(-36.85,-232.2,62.28)
function pose(t){
 const i=Math.min(frames.length-2,at(t,frames,true)),a=frames[i],b=frames[i+1],f=(t-a[0])/(b[0]-a[0])
 const q=j=>Q().fromArray(a,j).slerp(Q().fromArray(b,j),f).normalize()
 craft.position.fromArray(a,1).lerp(V().fromArray(b,1),f)
 craft.quaternion.copy(q(4));wings[0].quaternion.copy(q(8));wings[1].quaternion.copy(q(12))
 sun.fromArray(a,16).lerp(V().fromArray(b,16),f).normalize()
 light.position.copy(craft.position).addScaledVector(sun,10)
 light.target.position.copy(craft.position)
}
function scan(t,fast){
 const j=at(t,times),origin=craft.localToWorld(V(...meta.aperture))
 const hit=V().fromArray(xyz,j*3)
 const u=beam.material.uniforms
 u.a.value.copy(origin);u.b.value.copy(hit);u.screen.value.set(canvas.width,canvas.height)
 u.opacity.value=fast?.32:.98
 dot.position.copy(hit)
 const span=fast?390:36
 for(let i=0;i<segments;i++){
   origin.toArray(fanData,i*9)
   for(let k=0;k<2;k++){
     const index=Math.max(0,j-Math.round(span*(i+k)/segments))
     for(let l=0;l<3;l++)fanData[9*i+3+3*k+l]=xyz[index*3+l]
   }
 }
 fanGeo.attributes.position.needsUpdate=true
 fan.material.opacity=fast?.028:.105
 beam.visible=dot.visible=!fast
 scanGeo.setDrawRange(0,j+1)
 cloud.material.uniforms.now.value=t
 return j
}
function resize(){
 const d=Math.min(devicePixelRatio,mobile?1.55:2)
 gl.setSize(Math.round(innerWidth*d),Math.round(innerHeight*d),false)
 cam.aspect=innerWidth/innerHeight
}
resize()

function camera(which,f){
 const point=V(),eye=V(),up=V(),port=V(...meta.aperture)
 const portrait=cam.aspect<.95
 const sideAngle=portrait?27+14*step(0,8,f):28+19*step(0,8,f)
 const rel=(v)=>v.applyQuaternion(craft.quaternion).add(craft.position)
 let fov=42
 if(which==='ship'){
   const h=sideAngle*rad
   const side=V(Math.cos(h),Math.sin(h),0)
   up.set(Math.sin(h),-Math.cos(h),0)
   const a=(portrait?36:37)*rad
   const b=a*(portrait?.355:.51)
   const distance=(portrait?12.2:10.8)+.76*Math.cos(f*.36)
   eye.copy(side).multiplyScalar(distance*Math.sin(a));eye.z=-distance*Math.cos(a)
   point.copy(eye).addScaledVector(side,-distance*Math.sin(b));point.z+=distance*Math.cos(b)
   if(portrait){up.copy(side).negate();up.z=-Math.tan(b);fov=92}
   else fov=Math.max(45,78/cam.aspect)
   if(mode==='ship'){
     point.set(0,0,.25)
     eye.multiplyScalar(.97)
     fov=portrait?81:44
   }
   rel(eye);rel(point);up.applyQuaternion(craft.quaternion)
 }else if(which==='deck'){
   const u=step(8,12,f)
   eye.set(1.42-1.32*u,-2.95,2.89+u*.44)
   point.copy(port).add(V(-.12,.18,.13))
   up.set(0,0,1);fov=48
   rel(eye);rel(point);up.applyQuaternion(craft.quaternion)
 }else{
   const u=step(12,21,f),v=step(20,24.35,f)
   const a=which==='cloud'?.48-.85*v:.32+.19*u
   const b=which==='cloud'?.65-.35*v:.29+.16*u
   const distance=which==='cloud'?(portrait?276:216):mix(640,154,u)
   const axis=target.clone().normalize(),east=V(-axis.y,axis.x,0).normalize(),north=axis.clone().cross(east)
   up.copy(north)
   point.copy(target)
   eye.copy(point).addScaledVector(axis,distance*Math.cos(a)*Math.cos(b)).addScaledVector(east,distance*Math.sin(a)*Math.cos(b)).addScaledVector(north,-distance*Math.sin(b))
   fov=portrait?78:47
 }
 if(dx||dy){
    const delta=eye.clone().sub(point),right=up.clone().cross(delta).normalize()
    delta.applyAxisAngle(right,dy).applyAxisAngle(up.clone().normalize(),dx)
    up.applyAxisAngle(right,dy)
    eye.copy(point).add(delta)
 }
 cam.position.copy(eye);cam.up.copy(up);cam.lookAt(point)
 cam.fov=clamp(fov*zoom,12,104);cam.near=which==='ship'||which==='deck'?.085:1.5
 cam.updateProjectionMatrix()
 viewDir.copy(eye).normalize()
}
function paint(f){
 film=clamp(f,0,24)
 const which=mode==='film'?(film<8?'ship':film<12?'deck':film<21?'ground':'cloud'):mode
 // Opening follows individual mirror sweeps. Later frames compress the remaining observation.
 const t=realtime?mix(meta.start,meta.end,film/24):film<=12?meta.start+.059*film:mix(meta.start+.708,meta.end,clamp((film-12)/11.3))
 stamp=t;pose(t);camera(which,realtime?(which==='ground'?19:which==='deck'?9:which==='cloud'?22:3):film)
 const j=scan(t,!realtime&&film>12)
 fan.visible=t<meta.end
 craft.visible=which==='ship'||which==='deck'
 terrain.visible=which!=='cloud'
 cloud.visible=which==='cloud'||overlay
 rays.visible=overlay&&which!=='cloud'&&t<meta.end
 const u=cloud.material.uniforms
 u.size.value=canvas.height*(which==='cloud'?.59:.33);u.only.value=which==='cloud'
 if(terrain.visible&&lastSun.distanceToSquared(sun)>.0000004){
   lamp.position.copy(sun).multiplyScalar(450);lamp.up.set(0,0,1);lamp.lookAt(0,0,0)
   gl.setRenderTarget(shadow);gl.render(shadowScene,lamp);gl.setRenderTarget(null)
   lightMatrix.multiplyMatrices(lamp.projectionMatrix,lamp.matrixWorldInverse)
   lastSun.copy(sun)
 }
 gl.render(scene,cam)
 $('#scrub').value=Math.round(film*1000)
 $('#time').textContent=new Date(epoch+t*1000).toISOString().slice(11,23)+' UTC'
 $('#phase').textContent=({ship:'Mapping Bennu',deck:'OSIRIS-REx Laser Altimeter',ground:'Scanning the surface',cloud:'Measured returns'})[which]
 const speed=realtime?(film===24?'Complete':'Real time'):film<=12?'Slow motion':film>=23.3?'Scan complete':'Time lapse'
 $('#readout').textContent=which==='cloud'?(j+1).toLocaleString('en-US')+' points  ·  1 in 9 valid returns':
   (500+u16[6*j+5]/100).toFixed(1)+' m range  ·  '+speed+(overlay?'  ·  Beam illustrated':'')
 $('#rays').disabled=which==='cloud'
 $('#rays').textContent=which==='cloud'?'Point cloud':'Laser overlay'
}
let last=0
function tick(now){
 if(playing){
    if(last)paint(film+(realtime?(now-last)*.024/(meta.end-meta.start):Math.min(.1,(now-last)/1000)))
    if(film>=24)play(false)
 }
 last=now
 requestAnimationFrame(tick)
}
function play(on){
 if(on&&film>=24)paint(0)
 playing=on;last=0
 $('#play').textContent=on?'Pause':film>=24?'Replay':'Play'
}
function select(m){
 mode=m;dx=dy=0;zoom=1
 for(const b of document.querySelectorAll('[data-mode]'))b.setAttribute('aria-pressed',String(b.dataset.mode===m))
 if(m==='film'){realtime=false;$('#actual').setAttribute('aria-pressed','false');film=0;play(true)}
 if(!realtime&&m==='ship'&&film>=23.3){film=3;play(false)}
 if(!realtime&&(m==='ground'||m==='cloud')&&film<13){film=m==='cloud'?23.5:17;play(false)}
 paint(film)
}
const clean=()=>document.body.classList.toggle('clean')
$('#actual').onclick=()=>{
 if(realtime){select('film');return}
 realtime=true
 $('#actual').setAttribute('aria-pressed','true')
 const current=mode==='film'?(film<8?'ship':film<12?'deck':film<21?'ground':'cloud'):mode
 film=24*(stamp-meta.start)/(meta.end-meta.start)
 if(film>=24)film=0
 select(current)
 play(true)
}
$('#play').onclick=()=>play(!playing)
$('#scrub').oninput=e=>{paint(e.target.value/1000);play(false)}
$('#rays').onclick=()=>{overlay=!overlay;$('#rays').setAttribute('aria-pressed',String(overlay));paint(film)}
for(const b of document.querySelectorAll('[data-mode]'))b.onclick=()=>select(b.dataset.mode)
$('#hide').onclick=clean;$('#full').hidden=!document.fullscreenEnabled
$('#full').onclick=()=>document.fullscreenElement?document.exitFullscreen():document.documentElement.requestFullscreen()
$('#about').onclick=()=>{play(false);$('dialog').showModal()};$('#close').onclick=()=>$('dialog').close()
onresize=()=>{resize();paint(film)}
onkeydown=e=>{
 if($('dialog').open||e.ctrlKey||e.metaKey)return
 if(e.code==='Space'){e.preventDefault();play(!playing)}
 if(e.key.toLowerCase()==='h')clean()
 if(e.key.toLowerCase()==='f')$('#full').click()
 if(e.key==='Escape')document.body.classList.remove('clean')
}
const fingers=new Map()
canvas.onpointerdown=e=>{canvas.setPointerCapture(e.pointerId);fingers.set(e.pointerId,{x:e.clientX,y:e.clientY,dist:0})}
canvas.onpointermove=e=>{
 const p=fingers.get(e.pointerId)
 if(!p)return
 const x=e.clientX,y=e.clientY
 p.dist+=Math.hypot(x-p.x,y-p.y)
 if(fingers.size===2){
   const o=[...fingers.values()].find(q=>q!==p)
   zoom=clamp(zoom*Math.max(6,Math.hypot(p.x-o.x,p.y-o.y))/Math.max(6,Math.hypot(x-o.x,y-o.y)),.31,1.7)
 }else if(p.dist>3){
   if(mode==='film')select(film<8?'ship':film<12?'deck':film<21?'ground':'cloud')
   dx=clamp(dx-(x-p.x)*.005,mode==='ship'?-7:-1.35,mode==='ship'?7:1.35);dy=clamp(dy+(y-p.y)*.004,-.84,.84)
 }
 p.x=x;p.y=y;paint(film)
}
canvas.onpointerup=e=>{if(fingers.get(e.pointerId)?.dist<4&&document.body.classList.contains('clean'))clean();fingers.delete(e.pointerId)}
canvas.onlostpointercapture=e=>fingers.delete(e.pointerId)
canvas.onwheel=e=>{e.preventDefault();zoom=clamp(zoom*Math.exp(e.deltaY*.001),.31,1.7);paint(film)}
if(args.has('clean'))clean()
$('#message').hidden=true
select('film');play(!args.has('pause'))
window.flight={frame:t=>{play(false);paint(t)},state:()=>({film,mode,overlay,playing,realtime,stamp}),meta}
requestAnimationFrame(tick)
