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
 ctrl=new OrbitControls(cam,cv);ctrl.maxPolarAngle=Math.PI*.49;ctrl.minZoom=.45;ctrl.maxZoom=32;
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
 size();reset();ctrl.addEventListener('change',()=>!batch&&cam.zoom===1&&ctrl.target.lengthSq()<.0001?fit():draw());ctrl.addEventListener('start',interrupt);
 window.addEventListener('resize',size);
 window.demo={pose,exaggerate,draw,view,size,frame,compare,state:()=>({factor,split,playing,playhead,overhead,dissolve,mode,zoom:cam.zoom,pos:cam.position.toArray(),aim:ctrl.target.toArray(),sample:pin?.code,error:renderer.getContext().getError()})}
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
function size(){
 w=cv.clientWidth;h=cv.clientHeight;renderer.setSize(w,h,false);
 lines.material.resolution.set(w,h);lines.material.linewidth=(mode===2?2:1.2)*Math.min(1.6,w/1150+.5);
 if(playing||document.body.classList.contains('movie'))frame(playhead);
 else fit();
}
function fit(){
 cam.updateMatrixWorld(true);
 const top=document.querySelector('header').getBoundingClientRect().bottom;
 const bottom=document.querySelector('footer').getBoundingClientRect().top;
 const room=Math.max(h*.45,bottom-top);
 const movie=document.body.classList.contains('movie');
 const u=cam.matrixWorld.elements;
 let l=1e3,r=-1e3,b=1e3,t=-1e3;
 for(const [x,y,z] of ringData){
  const X=u[0]*x+u[2]*z;l=Math.min(l,X);r=Math.max(r,X);
  const yy=u[4]*x+u[6]*z;
  b=Math.min(b,yy-u[5]*(mode?0:depth));t=Math.max(t,yy+u[5]*(mode?0:y*(data.town?Math.max(4,factor):4)));
 }
 const space=movie&&w>h*1.45?T.MathUtils.lerp(room*.94,h*.932,overhead):room*.94;
 base=Math.max((r-l)/(w*(movie?.89:.91)),(t-b)/space);
 const cy=(b+t)/2+((top+bottom)/2-h/2)*base;
 cam.left=(l+r-w*base)/2;cam.right=(l+r+w*base)/2;cam.top=cy+h*base/2;cam.bottom=cy-h*base/2;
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
 const c=Math.cos(e),d=60;
 ctrl.target.set(0,0,0);
 cam.position.set(d*Math.sin(a)*c,d*Math.sin(e),d*Math.cos(a)*c);
 cam.zoom=zoom;cam.updateProjectionMatrix();ctrl.update()
}
function stop(){
 cancelAnimationFrame(anim);anim=0;playing=false;$('spin').textContent='Orbit';
 $('tour').textContent=playhead>0&&playhead<19?'Resume':'Play';draw()
}
function interrupt(){playhead=0;dissolve=false;overhead=0;stop();format()}
function view(i){
 interrupt();mode=i;pin=null;batch=true;
 ctrl.enableRotate=i===0;ctrl.mouseButtons.LEFT=i?T.MOUSE.PAN:T.MOUSE.ROTATE;ctrl.touches.ONE=i?T.TOUCH.PAN:T.TOUCH.ROTATE;
 mesh.visible=i!==2;sides.visible=i===0;
 exaggerate(factor);pose(i?0:w<h?-.24:.62,i?Math.PI/2:w<h?.93:.58);batch=false;size()
}
function reset(){factor=data.start||4;split=0;view(0)}
function compare(x){split=clamp(x,0,1);format();draw()}
function frame(sec){
 batch=true;playhead=sec;pin=null;
 const smooth=(a,b)=>{const x=clamp((sec-a)/(b-a),0,1);return .5-.5*Math.cos(Math.PI*x)};
 // View direction converges to nadir. Keep the projection fixed through both dissolves.
 overhead=smooth(3.6,7.8);
 const ang=(w<h?-.25:.62)*(1-smooth(0,7.8));
 const elev=T.MathUtils.lerp((w<h?.93:.58)+.035*smooth(0,3.6),Math.PI/2,overhead);
 dissolve=true;
 split=smooth(9,11.6)-smooth(14.4,17);
 exaggerate(T.MathUtils.lerp(data.start||4,1,overhead));
 pose(ang,elev);
 fit();
 batch=false;draw();
}
function tour(){
 if(playing)return stop();
 const from=playhead>=19?0:playhead;view(0);
 playing=true;$('tour').textContent='Pause';
 const start=performance.now();
 function tick(now){
  frame(clamp(from+(now-start)*.001,0,19));
  if(playhead<19)anim=requestAnimationFrame(tick);else stop()
 }
 anim=requestAnimationFrame(tick)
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
$('height').oninput=e=>{const n=+e.target.value;interrupt();exaggerate(n);if(data.town&&cam.zoom===1)fit()};
$('mix').oninput=e=>{const n=+e.target.value/1000;interrupt();compare(n)};
$('tour').onclick=tour;
for(const [id,value] of [['lidar',0],['aerial',1]])$(id).onclick=()=>{
 interrupt();const begin=split,start=performance.now();
 function tick(now){
  const t=clamp((now-start)/1000,0,1);
  compare(t===1?value:T.MathUtils.lerp(begin,value,.5-.5*Math.cos(Math.PI*t)));
  if(t<1)anim=requestAnimationFrame(tick);else anim=0;
 }
 anim=requestAnimationFrame(tick)
};
$('handle').onpointerdown=e=>{interrupt();$('handle').setPointerCapture(e.pointerId)};
$('handle').onpointermove=e=>{
 if(!$('handle').hasPointerCapture(e.pointerId))return;
 const [l,r]=window.edgeLimits;
 compare(clamp((e.clientX-l)/(r-l),0,1))
};
$('reset').onclick=reset;document.querySelectorAll('nav button').forEach((b,i)=>b.onclick=()=>view(i));
$('spin').onclick=()=>{
 if(anim&&$('spin').textContent==='Pause')return stop();interrupt();
 $('spin').textContent='Pause';let last=performance.now();
 function tick(now){
 const a=Math.min(.05,(now-last)/1000)*.09;last=now;
 cam.position.sub(ctrl.target).applyAxisAngle(new T.Vector3(0,1,0),a).add(ctrl.target);
 ctrl.update();anim=requestAnimationFrame(tick)
 }
 anim=requestAnimationFrame(tick)
};
$('fullscreen').onclick=()=>document.fullscreenElement?document.exitFullscreen():$('stage').requestFullscreen();
if(!document.fullscreenEnabled)$('fullscreen').hidden=true;
$('about').onclick=()=>{stop();$('info').showModal()};$('close').onclick=()=>$('info').close();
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
