import * as T from 'three';
import {OrbitControls} from 'three/examples/jsm/controls/OrbitControls.js';
import {LineSegments2} from 'three/examples/jsm/lines/LineSegments2.js';
import {LineSegmentsGeometry} from 'three/examples/jsm/lines/LineSegmentsGeometry.js';
import {LineMaterial} from 'three/examples/jsm/lines/LineMaterial.js';
const data=__DATA__,meta=__META__;
const $=id=>document.getElementById(id),cv=$('view'),{W,H}=data,ft=1/.3048;
let scene,renderer,cam,ctrl,heights,mesh,sides,lines,base,ringData;
const {cell=2.5,origin=-10,step=.01,baseY=0,low=0,interval=50,depth=.115}=data;
const meters=code=>(code&16383)*step+origin;
const num=n=>Number(n).toFixed(8);
let overhead=0,dissolve=false;
let w,h,mode=0,pin=null,factor=4,split=0,anim=0,playing=false,playhead=0,batch=false,touch=null;
const ray=new T.Raycaster(),clamp=T.MathUtils.clamp;
const shader=`
uniform sampler2D surface,photo;
uniform float divider,device,relief,blend;
uniform vec2 texel;
varying vec2 st;
float elev(vec2 coord){
 vec4 pixel=texture2D(surface,coord);
 vec2 pair=pixel.a<.5?texture2D(surface,st).rg:pixel.rg;
 return dot(pair,vec2(${num(step*255)},${num(step*65280)})) + (${num(origin)});
}
vec2 slope(float s){
 vec2 u=vec2(texel.x*s,0.),v=vec2(0.,texel.y*s);
 return vec2(elev(st+u)-elev(st-u),elev(st+v)-elev(st-v))/(s*${num(2*cell)});
}
vec3 palette(float t){
 vec3 a=vec3(20,83,120),b=vec3(25,150,144),c=vec3(122,197,152),d=vec3(216,217,128),e=vec3(255,199,105),f=vec3(238,135,80),g=vec3(255,240,208);
 vec3 col=mix(a,b,clamp(t,0.,1.));
 col=mix(col,c,clamp(t-1.,0.,1.));col=mix(col,d,clamp(t-2.,0.,1.));
 col=mix(col,e,clamp(t-3.,0.,1.));col=mix(col,f,clamp(t-4.,0.,1.));col=mix(col,g,clamp(t-5.,0.,1.));
 return col/255.;
}
void main(){
 if(texture2D(surface,st).a<.5) discard;
 float y=elev(st);
 float scale=max(length(dFdx(st/texel)),length(dFdy(st/texel)));
 float step1=clamp(.45*scale,1.,6.);
 vec2 a=slope(step1), b=slope(step1*3.), c=slope(step1*9.);
 vec2 sun=vec2(.78,.625);
 float shade=dot(.44*a+.32*b+.24*c,sun);
 float light=clamp(.96+shade*2.23-.54*length(a-b),.38,1.26);
 vec3 rgb=palette((y-(${num(low*.3048)}))/${num(interval*.3048)});
 rgb=mix(rgb*vec3(.63,.8,1.05),rgb*vec3(1.06,1.035,.99),smoothstep(.46,1.14,light))*light;
 float water=texture2D(surface,st).b;
 rgb=mix(rgb,vec3(.045,.185,.285)+vec3(.035,.078,.085)*clamp(light,0.,1.),smoothstep(.25,.73,water));
 // Tone curve, gentle color separation and detail from the next mip level
 vec3 p=texture2D(photo,st).rgb;
 vec3 low=texture2D(photo,st,1.5).rgb;
 p+=.46*(p-low);
 vec3 clean=p;
 p=clamp((p-vec3(.158,.20,.165))*vec3(1.37,1.44,1.46),0.,1.);
 p=pow(p,vec3(.92,.88,.86));
 float lum=dot(p,vec3(.2126,.7152,.0722));
 p=mix(vec3(lum),p,1.32);
 p+=vec3(.002,.04,.096)*(1.-smoothstep(.02,.58,lum));
 ${data.town?"p=mix(clean,p,.32);":""}
 p*=clamp(1.01+(1.13*shade+.65*dot(c,sun))*relief,.57,1.28);
 float dx=gl_FragCoord.x/device-divider;
 vec3 outColor=mix(p,rgb,smoothstep(-5.,5.,dx));
 outColor=mix(outColor,vec3(.97,.98,.92),.88*(1.-smoothstep(.45,1.3,abs(dx))));
 gl_FragColor=vec4(blend<0.?outColor:mix(rgb,p,blend),1.);
}`;
async function decode(key,type){
 const src=data[key];let parts=[];
 for(let i=0;i<src.length;i+=1048576){
  let bin=atob(src.slice(i,i+1048576)),buf=new Uint8Array(bin.length);
  for(let j=0;j<bin.length;j++)buf[j]=bin.charCodeAt(j);parts.push(buf)
 }
 const stream=new Blob(parts).stream().pipeThrough(new DecompressionStream('gzip'));
 return new type(await new Response(stream).arrayBuffer())
}
async function load(){
 renderer=new T.WebGLRenderer({canvas:cv,antialias:true,preserveDrawingBuffer:true});
 renderer.setClearColor(0x080f16);renderer.setPixelRatio(Math.min(2,devicePixelRatio));
 scene=new T.Scene();cam=new T.OrthographicCamera(-10,10,9,-9,.1,300);
 ctrl=new OrbitControls(cam,cv);ctrl.maxPolarAngle=Math.PI*.499;ctrl.minZoom=.45;ctrl.maxZoom=32;
 ctrl.touches.ONE=T.TOUCH.ROTATE;ctrl.touches.TWO=T.TOUCH.DOLLY_PAN;
 const readPhoto=async()=>{
   const im=new Image();im.src=window.PHOTO;await im.decode();
   if(im.width!==W||im.height!==H)throw Error('Alignment error');
   const small=renderer.capabilities.maxTextureSize<Math.max(W,H)||!data.town&&navigator.maxTouchPoints>0&&innerWidth<1100;
   let src=im;
   if(small){
    src=document.createElement('canvas');src.width=W/2;src.height=H/2;
    src.getContext('2d').drawImage(im,0,0,src.width,src.height);
   }
   const tx=new T.Texture(src);tx.flipY=false;tx.anisotropy=Math.min(renderer.capabilities.getMaxAnisotropy(),4);tx.needsUpdate=true;return tx
 };
 const [photo,bytes,xy,indices]=await Promise.all([readPhoto(),decode('dem',Uint8Array),decode('xy',Float32Array),decode('idx',Uint32Array)]);
 let pixels=W*H;
 const small=renderer.capabilities.maxTextureSize<Math.max(W,H);
 const div=small?2:1,tw=W/div,th=H/div;
 heights=new Uint16Array(pixels);
 let tex=new Uint8Array(tw*th*4);
 for(let y=0;y<H;y++){
  let value=0;
  for(let x=0;x<W;x++){
   let i=y*W+x;value=(value+bytes[i]+(bytes[pixels+i]<<8))&65535;
   heights[i]=value;
   if(x%div||y%div)continue;
   const k=4*(y/div*tw+x/div);
   tex[k]=value&255;tex[k+1]=(value>>8)&63;tex[k+2]=value&16384?255:0;tex[k+3]=value&32768?0:255
  }
 }
 const field=new T.DataTexture(tex,tw,th,T.RGBAFormat,T.UnsignedByteType);
 field.magFilter=field.minFilter=T.LinearFilter;field.needsUpdate=true;
 const positions=new Float32Array(xy.length/2*3),uv=new Float32Array(xy.length);
 for(let i=0;i<xy.length/2;i++){
  let x=xy[2*i],y=xy[2*i+1],code=heights[Math.floor(y)*W+Math.floor(x)]&16383;
  if(!code&&!data.town)throw Error('Invalid terrain vertex');
  positions[3*i]=(x-W/2)*cell/1000;positions[3*i+1]=(meters(code)-baseY)/1000;positions[3*i+2]=(y-H/2)*cell/1000;
  uv[2*i]=x/W;uv[2*i+1]=y/H
 }
 const g=new T.BufferGeometry();g.setAttribute('position',new T.BufferAttribute(positions,3));g.setAttribute('uv',new T.BufferAttribute(uv,2));g.setIndex(new T.BufferAttribute(indices,1));
 const mat=new T.ShaderMaterial({uniforms:{photo:{value:photo},divider:{value:0},device:{value:renderer.getPixelRatio()},relief:{value:1},blend:{value:-1},surface:{value:field},texel:{value:new T.Vector2(1/tw,1/th)}},
 vertexShader:'varying vec2 st; void main(){st=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',fragmentShader:shader});
 mesh=new T.Mesh(g,mat);scene.add(mesh);
 const edge=[],wall=[],wi=[],cols=[];
 ringData=[];
 for(const [start,n] of data.rings)for(let k=0;k<n;k++){
  const i=start+k,j=start+(k+1)%n;
  const v=Array.from(positions.subarray(i*3,i*3+3)),b=Array.from(positions.subarray(j*3,j*3+3));
  ringData.push(v);edge.push(...v,...b);
  const a=wall.length/3;
  wall.push(...v,v[0],-1,v[2],...b,b[0],-1,b[2]);
  const sl=(b[0]-v[0])/Math.hypot(v[0]-b[0],v[2]-b[2]);
  const bright=new T.Color('#40595c').multiplyScalar(.79+sl*.28).toArray(),dark=new T.Color('#172733').toArray();
  cols.push(...bright,...dark,...bright,...dark);wi.push(a,a+1,a+2,a+1,a+3,a+2)
 }
 const wallGeo=new T.BufferGeometry();
 wallGeo.setAttribute('position',new T.Float32BufferAttribute(wall,3));wallGeo.setAttribute('color',new T.Float32BufferAttribute(cols,3));wallGeo.setIndex(wi);
 sides=new T.Mesh(wallGeo,new T.MeshBasicMaterial({side:T.DoubleSide,vertexColors:true}));scene.add(sides);
 const rim=new LineSegmentsGeometry();rim.setPositions(edge);
 lines=new LineSegments2(rim,new LineMaterial({color:0xc5f2e7,linewidth:1.25,transparent:true,opacity:.76,depthTest:true,depthWrite:false}));
 lines.renderOrder=3;scene.add(lines);
 $('sourceLink').href=URL.createObjectURL(new Blob([JSON.stringify(meta,null,2)],{type:'application/json'}));
 $('status').hidden=true;
 bounds();w=cv.clientWidth;h=cv.clientHeight;reset();ctrl.addEventListener('change',draw);
 ctrl.addEventListener('start',()=>dragging=true);ctrl.addEventListener('end',()=>dragging=false);
 $('exports').disabled=false;
 window.addEventListener('resize',size);
 window.demo={pose,exaggerate,draw,view,size,frame,compare,showExport,state:()=>({spinning,base,factor,split,playing,playhead,overhead,dissolve,mode,zoom:cam.zoom,pos:cam.position.toArray(),aim:ctrl.target.toArray(),sample:pin?.code,error:renderer.getContext().getError()})}
}
function format(){
 const f=mode?1:factor;
 const caption=split===1?'Optical imagery':split===0?(data.town?'Elevation':'LiDAR relief'):(data.town?'Optical / Elevation':'Optical  /  LiDAR');
 $('datum').textContent=mode===2?'MassGIS · Town '+(data.town||261):(mode?'North up':overhead>.9999?'Nadir  ·  Grid north':'Vertical scale  '+Number(f.toFixed(1))+'×');
 $('reading').textContent=mode===2?'Municipal boundary':pin?Math.round(meters(pin.code)*ft)+' ft'+(pin.code&16384?' · Water':''):caption;
 $('hint').textContent=mode===2?'Drag to pan · Scroll to zoom':mode===1?'Tap for elevation · Drag to pan · Scroll to zoom':'Tap for elevation · Drag to orbit · Shift-drag to pan';
 $('height').disabled=mode!==0;$('amount').textContent=mode?'Plan view':'Height '+Number(f.toFixed(1))+'×';$('height').value=f;
 $('mix').value=Math.round(split*1000);
 $('mix').setAttribute('aria-valuetext',Math.round(split*100)+'% aerial');
 $('spin').hidden=mode!==0;
 $('stage').classList.toggle('outline',mode===2);
 $('stage').classList.toggle('allphoto',split===1);
 $('stage').classList.toggle('alllidar',split===0);
 document.querySelectorAll('nav button').forEach((b,i)=>b.setAttribute('aria-pressed',i===mode));
}
// Use a single horizontal bounding circle, independent of camera heading.
let spinning=false,dragging=false,transition=null,clock=0,center,radius,limits;
const axis=new T.Vector3(0,1,0);
function bounds(){
 const box=new T.Box3().setFromPoints(ringData.map(v=>new T.Vector3(...v)));
 mesh.geometry.computeBoundingBox();
 const {min,max}=mesh.geometry.boundingBox;
 limits={width:box.max.x-box.min.x,height:box.max.z-box.min.z,top:max.y,mid:box.getCenter(new T.Vector3())};
 center=limits.mid.clone();center.y=0;
 // Minimize the maximum radius along the boundary. Recheck every vertex for containment.
 for(let i=0;i<100;i++){
  let far,largest=-1;
  for(const v of ringData){
   const d=(v[0]-center.x)**2+(v[2]-center.z)**2;
   if(d>largest){largest=d;far=v}
  }
  if(i===99){radius=Math.sqrt(largest);break}
  center.x+=(far[0]-center.x)/(i+3);center.z+=(far[2]-center.z)/(i+3)
 }
}
function size(){
 w=cv.clientWidth;h=cv.clientHeight;if(!w||!h)return;
 renderer.setSize(w,h,false);lines.material.resolution.set(w,h);
 lines.material.linewidth=(mode===2?2:1.2)*Math.min(1.6,w/1150+.5);
 fit()
}
function fit(){
 const top=document.querySelector('header').getBoundingClientRect().bottom;
 const bottom=document.querySelector('footer').getBoundingClientRect().top;
 const room=Math.max(h*.42,bottom-top);
 // Only called on resize or an explicit view change. Never during orbit or layer mixing.
 const angle=w<h?.93:.58;
 const width=mode?limits.width:2*radius;
 const height=mode?limits.height:2*radius*Math.sin(angle)+(limits.top*factor+depth)*Math.cos(angle);
 base=Math.max(width/(w*.92),height/(room*.94));
 const cy=((top+bottom)/2-h/2)*base;
 cam.left=-w*base/2;cam.right=w*base/2;cam.top=cy+h*base/2;cam.bottom=cy-h*base/2;
 cam.updateProjectionMatrix();draw()
}
function draw(){
 if(!mesh||batch)return;
 const uniforms=mesh.material.uniforms;
 uniforms.relief.value=mode?0:(1-overhead)*.45;uniforms.blend.value=dissolve?split:-1;
 cam.updateMatrixWorld();
 const u=cam.matrixWorld.elements,off=(cam.left+cam.right)/2;
 let l=w,r=0;
 if(split>0&&split<1&&!dissolve){
  for(const [x,,z] of ringData){
   const px=w*.5+(u[0]*(x-ctrl.target.x)+u[2]*(z-ctrl.target.z)-off)*cam.zoom/base;
   l=Math.min(l,px);r=Math.max(r,px)
  }
 }
 const edge=split===0?-20:split===1?w+20:T.MathUtils.lerp(Math.max(0,l)-7,Math.min(w,r)+7,split);
 uniforms.divider.value=edge;
 $('handle').style.left=edge+'px';
 $('handle').hidden=mode===2||split===0||split===1||playing||dissolve;
 window.edgeLimits=[Math.max(0,l)-7,Math.min(w,r)+7];

 $('stage').style.setProperty('--shade',clamp((cam.zoom-1)*2.8,0,1));
 const pixels=cam.zoom/base;
 let miles=[10,5,2,1,.5,.25,.125,.0625,.03125,.015625,.0078125,.00390625,.001953125].find(d=>pixels*d*1.609344<w*.18)||.0009765625;
 $('distance').style.width=(miles*1.609344*pixels)+'px';$('distance').textContent=(miles<.25?Math.round(miles*5280)+' ft':miles+' mi');
 renderer.render(scene,cam);
 $('pin').hidden=!pin;
 if(pin){
  const pt=new T.Vector3(pin.x,pin.y*mesh.scale.y,pin.z).project(cam);
  $('pin').style.left=((pt.x+1)*.5*w)+'px';$('pin').style.top=((1-pt.y)*.5*h)+'px'
 }
}
function exaggerate(n){
 factor=n;mesh.scale.y=mode?.0001:n;lines.scale.y=mesh.scale.y;
 const a=sides.geometry.attributes.position;

 const pairs=lines.geometry.attributes;
 for(let i=0;i<a.count;i+=4){
  a.setY(i,pairs.instanceStart.getY(i/4)*n);a.setY(i+2,pairs.instanceEnd.getY(i/4)*n);a.setY(i+1,-depth);a.setY(i+3,-depth);
 }
 a.needsUpdate=true;sides.geometry.computeBoundingSphere();format();draw()
}
function pose(a,e,zoom=1){
 const focus=mode?limits.mid:center;
 ctrl.target.set(focus.x,mode?0:(factor*limits.top-depth)/2,focus.z);
 cam.position.setFromSphericalCoords(60,Math.PI/2-e,a).add(ctrl.target);
 cam.zoom=zoom;cam.updateProjectionMatrix();ctrl.update()
}
const ease=t=>.5-.5*Math.cos(Math.PI*clamp(t,0,1));
function mixAt(s){
 const t=(s%16+16)%16;
 return ease((t-2)/4)-ease((t-10)/4)
}
function turn(delta){
 cam.position.sub(ctrl.target).applyAxisAngle(axis,delta).add(ctrl.target);
 batch=true;ctrl.update();batch=false
}
function refresh(){
 $('tour').textContent=playing?'Pause':'Play';
 $('spin').setAttribute('aria-pressed',String(spinning));
 $('tour').hidden=mode===2;
 $('spin').title=spinning?'Stop automatic rotation':'Rotate at a fixed scale';
 format();draw()
}
function schedule(){
 if(anim||!(playing||spinning||transition))return;
 clock=performance.now();anim=requestAnimationFrame(tick)
}
function tick(now){
 anim=0;
 const dt=clamp((now-clock)/1000,0,.1);clock=now;
 if(spinning&&!dragging)turn(.112*dt);
 if(playing){
  playhead=(playhead+dt)%16;split=mixAt(playhead);dissolve=true;
 }else if(transition){
  transition.time+=dt;
  split=T.MathUtils.lerp(transition.begin,transition.goal,ease(transition.time/1.35));
  if(transition.time>=1.35){split=transition.goal;transition=null}
 }
 format();draw();
 if(playing||spinning||transition)anim=requestAnimationFrame(tick)
}
function stop(){
 cancelAnimationFrame(anim);anim=0;playing=false;spinning=false;transition=null;refresh()
}
function view(i){
 batch=true;stop();mode=i;pin=null;overhead=mode?1:0;
 ctrl.enableRotate=i===0;ctrl.mouseButtons.LEFT=i?T.MOUSE.PAN:T.MOUSE.ROTATE;ctrl.touches.ONE=i?T.TOUCH.PAN:T.TOUCH.ROTATE;
 mesh.visible=i!==2;sides.visible=i===0;
 exaggerate(factor);pose(i?0:w<h?-.24:.62,i?Math.PI/2:w<h?.93:.58);
 batch=false;refresh();size()
}
function reset(){factor=data.start||4;split=0;playhead=0;dissolve=false;view(0)}
function compare(x){
 playing=false;transition=null;dissolve=false;split=clamp(x,0,1);refresh()
}
function tour(){
 if(playing){stop();return}
 transition=null;pin=null;
 if(Math.abs(mixAt(playhead)-split)>.0001)playhead=split===1?8:split===0?0:2+4*Math.acos(1-2*split)/Math.PI;
 playing=true;spinning=!mode;dissolve=true;refresh();schedule()
}
function frame(sec){
 // Repeatable offline movie renderer. Same projection for all 480 frames.
 batch=true;playhead=sec;split=mixAt(sec);dissolve=true;
 pose(.62+.112*sec,.58);batch=false;format();draw()
}
function probe(e){
 if(mode===2)return;
 ray.setFromCamera(new T.Vector2(2*e.clientX/w-1,1-e.clientY*2/h),cam);
 const hit=ray.intersectObject(mesh,false)[0];
 pin=null;
 if(hit){
  const code=heights[Math.floor(hit.uv.y*H)*W+Math.floor(hit.uv.x*W)];
  if(!(code&32768)&&(code&16383))pin={x:hit.point.x,y:hit.point.y/mesh.scale.y,z:hit.point.z,code}
 }
 format();draw()
}
cv.addEventListener('pointerdown',e=>{touch=e.isPrimary?[e.clientX,e.clientY]:null});
cv.addEventListener('pointerup',e=>{if(touch&&e.isPrimary&&Math.hypot(e.clientX-touch[0],e.clientY-touch[1])<5)probe(e);touch=null});
$('height').oninput=e=>exaggerate(+e.target.value);
$('mix').oninput=e=>compare(+e.target.value/1000);
$('tour').onclick=tour;
for(const [id,goal] of [['lidar',0],['aerial',1]])$(id).onclick=()=>{
 playing=false;pin=null;dissolve=true;transition={begin:split,goal,time:0};refresh();schedule()
};
$('handle').onpointerdown=e=>$('handle').setPointerCapture(e.pointerId);
$('handle').onpointermove=e=>{
 if(!$('handle').hasPointerCapture(e.pointerId))return;
 const [l,r]=window.edgeLimits;
 compare(clamp((e.clientX-l)/(r-l),0,1))
};
$('reset').onclick=reset;document.querySelectorAll('nav button').forEach((b,i)=>b.onclick=()=>view(i));
$('spin').onclick=()=>{spinning=!spinning;pin=null;refresh();schedule()};
$('fullscreen').onclick=()=>document.fullscreenElement?document.exitFullscreen():$('stage').requestFullscreen();
if(!document.fullscreenEnabled)$('fullscreen').hidden=true;
$('about').onclick=()=>{stop();$('info').showModal()};$('close').onclick=()=>$('info').close();
import {Muxer,ArrayBufferTarget} from './vendor/mp4-muxer.mjs';
const fileTown=()=> (data.town?meta.municipality:'Sandwich')+' MA';
const download=(blob,filename)=>{
 const a=document.createElement('a');a.download=filename;a.href=URL.createObjectURL(blob);
 document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),60000)
};
// Export renders into a separate framebuffer and camera. No DOM, perspective, zoom or pan is copied.
function capture(width,height,video){
 const target=new T.WebGLRenderTarget(width,height,{samples:video?Math.min(2,renderer.capabilities.maxSamples):0});
 const output=document.createElement('canvas');output.width=width;output.height=height;
 const ctx=output.getContext('2d',{alpha:false}),pixels=new Uint8Array(width*height*4),image=ctx.createImageData(width,height);
 const focus=video?center:limits.mid;
 const exportCam=new T.OrthographicCamera(-1,1,1,-1,.1,300);
 const angle=.58;
 const high=limits.top*factor;
 const ew=video?2*radius:limits.width,eh=video?2*radius*Math.sin(angle)+(high+depth)*Math.cos(angle):limits.height;
 const pitch=Math.max(ew/width,eh/height)/.925;
 exportCam.left=-pitch*width/2;exportCam.right=-exportCam.left;exportCam.top=pitch*height/2;exportCam.bottom=-exportCam.top;exportCam.updateProjectionMatrix();
 const aim=new T.Vector3(focus.x,video?(high-depth)/2:0,focus.z);
 const uniforms=mesh.material.uniforms;
 function render(t,layer){
  if(renderer.getContext().isContextLost())throw Error('Graphics memory unavailable. Try again on desktop.');
  if(video)exportCam.position.setFromSphericalCoords(60,Math.PI/2-angle,.62+t*.112).add(aim);
  else {exportCam.up.set(0,0,-1);exportCam.position.copy(aim);exportCam.position.y+=60}
  exportCam.lookAt(aim);
  const prev=[mesh.scale.y,lines.scale.y,mesh.visible,sides.visible,uniforms.blend.value,uniforms.relief.value,lines.material.linewidth];
  try{
   mesh.visible=true;sides.visible=video;
   mesh.scale.y=lines.scale.y=video?factor:1;
   uniforms.blend.value=video?mixAt(t):layer;uniforms.relief.value=video?.45:0;
   lines.material.linewidth=video?1.35:2;
   renderer.setRenderTarget(target);renderer.render(scene,exportCam);
   renderer.readRenderTargetPixels(target,0,0,width,height,pixels);
   if(renderer.getContext().getError())throw Error('Could not render the requested size.');
  }finally{
   renderer.setRenderTarget(null);
   [mesh.scale.y,lines.scale.y,mesh.visible,sides.visible,uniforms.blend.value,uniforms.relief.value,lines.material.linewidth]=prev;
  }
  const row=width*4;
  for(let y=0;y<height;y++)image.data.set(pixels.subarray(y*row,(y+1)*row),(height-1-y)*row);
  ctx.putImageData(image,0,0);
  return output
 }
 return {render,output,dispose:()=>{target.dispose();output.width=output.height=1}}
}
const panel=$('exportPanel'),status=$('exportStatus'),closeExport=$('closeExport');
const yieldUI=()=>new Promise(r=>requestAnimationFrame(r));
let exporting=false,cancel=false,resume=null;
function showExport(){
 if(!mesh||panel.open)return;
 resume={playing,spinning,transition};stop();status.textContent='';
 panel.showModal()
}
function finishExport(){
 if(exporting){cancel=true;status.textContent='Cancelling…';return}
 panel.close()
}
panel.oncancel=e=>{e.preventDefault();finishExport()};
panel.onclose=()=>{
 if(resume){({playing,spinning,transition}=resume);resume=null;refresh();schedule()}
};
$('exports').onclick=showExport;closeExport.onclick=finishExport;
function progress(n){status.textContent='Rendering orbit · '+Math.round(n*100)+'%'}
async function makeClip(source){
 const width=1920,height=1080,fps=30,total=fps*16;
 const cfg={codec:'avc1.420028',width,height,bitrate:12500000,framerate:fps,latencyMode:'realtime'};
 const support=window.VideoEncoder&&await VideoEncoder.isConfigSupported(cfg).catch(()=>null);
 if(support?.supported){
  const mux=new Muxer({target:new ArrayBufferTarget(),video:{codec:'avc',width,height,frameRate:fps},fastStart:'in-memory'});
  let failure;
  const enc=new VideoEncoder({output:(c,m)=>mux.addVideoChunk(c,m),error:e=>failure=e});
  try{
   enc.configure(cfg);
   for(let i=0;i<total;i++){
    if(cancel)return;
    if(failure)throw failure;
    while(enc.encodeQueueSize>5&&!cancel&&!failure)await yieldUI();
    const f=new VideoFrame(source.render(i/fps),{timestamp:Math.round(i*1e6/fps),duration:Math.round((i+1)*1e6/fps)-Math.round(i*1e6/fps)});
    try{enc.encode(f,{keyFrame:i%60===0})}finally{f.close()}
    if(i%3===0){progress(i/total);await yieldUI()}
   }
   await enc.flush();if(failure)throw failure;
   mux.finalize();return [new Blob([mux.target.buffer],{type:'video/mp4'}),'mp4']
  }finally{if(enc.state!=='closed')enc.close()}
 }
 const mime=window.MediaRecorder&&['video/mp4','video/webm;codecs=vp9','video/webm'].find(t=>MediaRecorder.isTypeSupported(t));
 if(!mime||!source.output.captureStream)throw Error('For HD video, open this map in a recent desktop Chrome or Edge.');
 const stream=source.output.captureStream(fps),chunks=[];
 try{
  const rec=new MediaRecorder(stream,{mimeType:mime,videoBitsPerSecond:12500000});
  const done=new Promise(ok=>rec.onstop=ok);rec.ondataavailable=e=>{if(e.data.size)chunks.push(e.data)};
  const start=performance.now();rec.start();
  while(!cancel&&rec.state==='recording'){
   const t=Math.min(16,(performance.now()-start)/1000);
   source.render(t);progress(t/16);if(t>=16)break;await yieldUI()
  }
  if(rec.state==='recording')rec.stop();await done;
  if(!chunks.length&&!cancel)throw Error('Video unavailable in this browser.');
  return [new Blob(chunks,{type:mime}),mime.includes('mp4')?'mp4':'webm']
 }finally{stream.getTracks().forEach(t=>t.stop())}
}
async function saveExport(kind){
 if(exporting)return;
 exporting=true;cancel=false;let src;
 const video=kind==='clip';
 const setBusy=busy=>{
  for(const btn of panel.querySelectorAll('button[data-kind]'))btn.disabled=busy;
  closeExport.textContent=busy?'Cancel':'Close';
 };
 setBusy(true);
 status.textContent=video?'Preparing orbit…':'Rendering north-up image…';
 try{
  await yieldUI();
  if(video){
   src=capture(1920,1080,true);
   const result=await makeClip(src);
   if(!cancel&&result)download(result[0],fileTown()+' - Orbit 1080p.'+result[1])
  }else{
   src=capture(3072,3072,false);
   src.render(0,kind==='photo'?1:0);
   const blob=await new Promise(ok=>src.output.toBlob(ok,'image/png'));
   if(!blob)throw Error('Image export failed. Try again on desktop.');
   if(!cancel)download(blob,fileTown()+' - Nadir '+(kind==='photo'?'Optical':'Elevation')+'.png')
  }
  status.textContent=cancel?'Cancelled.':'Download started.'
 }catch(e){status.textContent=cancel?'Cancelled.':e.message}
 finally{src?.dispose();setBusy(false);exporting=false;draw()}
}
panel.querySelectorAll('[data-kind]').forEach(btn=>btn.onclick=()=>saveExport(btn.dataset.kind));

// Dispatch once on touch release even when a preceding drag suppresses Chrome's synthetic click.
document.querySelectorAll('button').forEach(button=>{
 let start=null,last=-Infinity;
 button.addEventListener('pointerdown',e=>{if(e.pointerType==='touch'&&e.isPrimary)start=[e.clientX,e.clientY]});
 button.addEventListener('pointercancel',()=>start=null);
 button.addEventListener('pointerup',e=>{
  if(!start||e.pointerType!=='touch'||!e.isPrimary)return;
  if(Math.hypot(e.clientX-start[0],e.clientY-start[1])<9){
   last=performance.now();button.click();
  }
  start=null
 });
 button.addEventListener('click',e=>{
  if(e.isTrusted&&e.detail!==0&&performance.now()-last<650){e.preventDefault();e.stopImmediatePropagation()}
 },true)
});
window.ready=load().catch(e=>{$('status').textContent='Please open in a WebGL 2 browser.';throw e})
