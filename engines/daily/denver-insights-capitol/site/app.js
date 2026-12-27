'use strict';
const $=id=>document.getElementById(id), canvas=document.querySelector('canvas');
const gl=canvas.getContext('webgl2',{alpha:false,antialias:false,preserveDrawingBuffer:true});
let cloud,play=false,start=0,raw=false,a,e,d,h,x,y,frame,dirty=false,timer;
const clamp=(n,min,max)=>Math.min(max,Math.max(min,n));
function shot(){
 const u=$('time').value/12000,s=u*u*(3-2*u);
 a=3.92-1.56*(.35*u+.65*s); e=.57-.32*s; d=197-134*s; h=34+31*s;x=y=0;
}
function basis(){
 const ca=Math.cos(a),sa=Math.sin(a),ce=Math.cos(e),se=Math.sin(e);
 return [[-sa,ca,0],[-ca*se,-sa*se,ce],[ca*ce,sa*ce,se]];
}
function focal(){return Math.min(innerHeight*1.505,innerWidth*1.62)}
function count(){return Math.round(cloud.length/4*$('density').value/100)}
function draw(){
 if(!cloud)return;
 const [r,u,f]=basis(),n=count(),res=Math.min(devicePixelRatio,2);
 if(canvas.width!==Math.round(innerWidth*res)||canvas.height!==Math.round(innerHeight*res)){
  canvas.width=Math.round(innerWidth*res);canvas.height=Math.round(innerHeight*res);
 }
 gl.viewport(0,0,canvas.width,canvas.height);
 gl.clear(gl.COLOR_BUFFER_BIT);
 gl.uniform3fv(loc.right,r);gl.uniform3fv(loc.up,u);gl.uniform3fv(loc.front,f);
 gl.uniform3f(loc.origin,x,y,h);
 gl.uniform4f(loc.view,innerWidth/2,innerHeight/2,d,focal());
 gl.uniform2f(loc.style,res*$('size').value/100,raw?1:0);
 gl.drawArrays(gl.POINTS,0,n);
 $('count').textContent=n.toLocaleString('en-US')+' returns · 88 m radius';
}
function render(){
 dirty=false;
 if(play){
  $('time').value=Math.min(performance.now()-start,12000);
  shot();if(+$('time').value===12000)pause();
 }
 draw();if(play)request();
}
function request(){if(!dirty){dirty=true;frame=requestAnimationFrame(render)}}
function pause(){play=false;$('play').textContent=+$('time').value===12000?'↻ Replay':'▶ Fly'}
function fly(){
 if(!cloud)return;
 if(play)return pause();
 if(+$('time').value===12000)$('time').value=0;
 start=performance.now()-$('time').value;play=true;$('play').textContent='Ⅱ Pause';request();
}
function note(str){clearTimeout(timer);$('info').hidden=false;$('info').textContent=str;timer=setTimeout(()=>$('info').hidden=true,3200)}
function pick(X,Y){
 if(!cloud)return;
 const [r,u,f]=basis(),F=focal(),N=count()*4,k=12/3937;
 let best=64,Z;
 for(let i=0;i<N;i+=4){
  const P=(cloud[i]-32768)*k-x,Q=(cloud[i+1]-32768)*k-y,R=(cloud[i+2]-32768)*k-h;
  const depth=d-P*f[0]-Q*f[1]-R*f[2];if(depth<1)continue;
  const dx=innerWidth/2-X+(P*r[0]+Q*r[1])*F/depth;
  if(Math.abs(dx)>8)continue;
  const dy=innerHeight/2-Y-(P*u[0]+Q*u[1]+R*u[2])*F/depth;
  if(dx*dx+dy*dy<best){best=dx*dx+dy*dy;Z=R+h+5250*1200/3937}
 }
 note(Z===undefined?'No nearby return':Z.toFixed(2)+' m NAVD88 · nearest projected return');
}
const fingers=new Map();
let tap,lastTap=0;
canvas.onpointerdown=ev=>{
 pause();canvas.setPointerCapture(ev.pointerId);fingers.set(ev.pointerId,ev);
 tap=fingers.size===1?ev:null;
};
canvas.oncontextmenu=ev=>ev.preventDefault();
canvas.onpointermove=ev=>{
 const old=fingers.get(ev.pointerId);if(!old)return;
 let dx=ev.clientX-old.clientX,dy=ev.clientY-old.clientY;
 if(tap&&Math.hypot(ev.clientX-tap.clientX,ev.clientY-tap.clientY)>4)tap=null;
 const other=[...fingers.values()].find(p=>p.pointerId!==ev.pointerId);
 if(other||ev.shiftKey||ev.buttons===2){
  if(other){
   const dist=p=>Math.max(1,Math.hypot(p.clientX-other.clientX,p.clientY-other.clientY));
   d=clamp(d*dist(old)/dist(ev),5,900);dx/=2;dy/=2;
  }
  const [r,u]=basis(),K=d/focal();
  x+=K*(dy*u[0]-dx*r[0]);y+=K*(dy*u[1]-dx*r[1]);h+=K*dy*u[2];
 }else{a-=dx*.007;e=clamp(e+dy*.006,-.15,1.55)}
 fingers.set(ev.pointerId,ev);request();
};
canvas.onpointercancel=ev=>{tap=null;fingers.delete(ev.pointerId)};
canvas.onpointerup=ev=>{
 fingers.delete(ev.pointerId);
 if(tap){
  if(document.body.classList.contains('clean')){
   if(performance.now()-lastTap<400)clean(false);else fly();
   lastTap=performance.now();
  }else pick(ev.clientX,ev.clientY);
 }
 tap=null;
};
canvas.onwheel=ev=>{ev.preventDefault();pause();d=clamp(d*Math.exp(ev.deltaY*.001),5,900);request()};
function clean(on){
 document.body.classList.toggle('clean',on);
 if(!on&&document.fullscreenElement)document.exitFullscreen();
}
$('full').onclick=()=>{clean(true);document.documentElement.requestFullscreen?.().catch(()=>{})};
$('exit').onclick=()=>clean(false);
document.onfullscreenchange=()=>{if(!document.fullscreenElement)clean(false)};
document.onkeydown=ev=>{
 if(ev.key==='Escape')clean(false);
 if(ev.key.toLowerCase()==='h')clean(!document.body.classList.contains('clean'));
 if(ev.code==='Space'&&ev.target===document.body){ev.preventDefault();fly()}
};
$('play').onclick=fly;
$('reset').onclick=()=>{$('time').value=0;pause();shot();request()};
$('time').oninput=()=>{pause();shot();request()};
$('size').oninput=$('density').oninput=window.onresize=request;
$('color').onclick=()=>{
 raw=!raw;$('color').textContent=raw?'Intensity':'Elevation';
 $('legend').textContent=raw?'INTENSITY · RAW':'ELEVATION · NAVD88';
 $('scale').textContent=raw?'600 — 6,600':'1,600 — 1,685 m';request();
};
const loc={};
async function init(){
 if(!gl)throw Error('WebGL 2 is required');
 const program=gl.createProgram();
 function add(type,src){
  const shader=gl.createShader(type);gl.shaderSource(shader,'#version 300 es\n'+src);gl.compileShader(shader);
  if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(shader));
  gl.attachShader(program,shader);
 }
 add(gl.VERTEX_SHADER,`
 layout(location=0) in vec4 point;
 uniform vec3 right,up,front,origin;
 uniform vec4 view;
 uniform vec2 style;
 out vec3 col;
 void main(){
 vec3 p=(point.xyz-32768.)*(12./3937.),v=p-origin;
 float z=view.z-dot(front,v),k=view.w/max(z,1.);
 gl_Position=vec4(vec2(dot(right,v),dot(up,v))*k/view.xy,z<1.?2.:0.,1.);
 gl_PointSize=style.x*(1.55+min(3.,.082*k));
 float t=style.y>.5?(point.w-600.)*85./6000.:p.z;
 vec3 c=mix(vec3(33,67,104),vec3(47,130,157),clamp(t/10.,0.,1.));
 c=mix(c,vec3(112,198,212),clamp((t-10.)/12.,0.,1.));
 c=mix(c,vec3(218,239,229),clamp((t-22.)/12.,0.,1.));
 c=mix(c,vec3(244,147,61),clamp((t-34.)/11.,0.,1.));
 c=mix(c,vec3(255,189,63),clamp((t-45.)/20.,0.,1.));
 c=mix(c,vec3(255,249,198),clamp((t-65.)/20.,0.,1.));
 col=c/255.*clamp((88.-length(p.xy))/18.,.06,1.)*clamp(view.z/z,.45,1.25)*(style.y>.5?1.:.54+.62*min(1.,point.w/4400.));
 }`);
 add(gl.FRAGMENT_SHADER,`precision highp float;
 in vec3 col;
 out vec4 frag;
 void main(){vec2 v=2.*gl_PointCoord-1.;frag=vec4(col*max(0.,1.-dot(v,v)) + vec3(4,8,12)/255.,1.);}`);
 gl.linkProgram(program);if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program));
 gl.useProgram(program);
 for(const key of ['right','up','front','origin','view','style'])loc[key]=gl.getUniformLocation(program,key);
 gl.clearColor(4/255,8/255,12/255,1);gl.enable(gl.BLEND);gl.blendEquation(gl.MAX);
 const parts=await Promise.all(Array.from({length:7},async(_,i)=>{
  const response=await fetch('cloud-'+i+'.bin');
  if(!response.ok)throw Error('Download failed');
  return response.arrayBuffer();
 }));
 const data=await new Blob(parts).arrayBuffer();
 if(data.byteLength!==2602072*8)throw Error('Incomplete point cloud');
 gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());gl.bufferData(gl.ARRAY_BUFFER,data,gl.STATIC_DRAW);
 gl.enableVertexAttribArray(0);gl.vertexAttribPointer(0,4,gl.UNSIGNED_SHORT,false,0,0);
 cloud=new Uint16Array(data);shot();draw();$('info').hidden=true;
}
init().catch(err=>{$('info').textContent=err.message;console.error(err)});
