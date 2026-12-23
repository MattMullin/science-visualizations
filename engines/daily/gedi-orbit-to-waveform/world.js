import * as T from 'three'
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js'
import {MeshoptDecoder} from 'three/examples/jsm/libs/meshopt_decoder.module.js'
import {mount,payload} from './instrument.js'
const V=(...v)=>new T.Vector3(...v),pi=Math.PI
export const clamp=x=>Math.max(0,Math.min(1,x))
export const mix=(a,b,u)=>a+(b-a)*u
export const ease=(a,b,t)=>{let v=clamp((t-a)/(b-a));return v*v*(3-2*v)}
export async function world(canvas,film){
 const resource=url=>window.localData?.[url]||url
 T.DefaultLoadingManager.setURLModifier(resource)
 const renderer=new T.WebGLRenderer({canvas,antialias:true,alpha:false,powerPreference:'high-performance',preserveDrawingBuffer:film})
 const orbit=new T.Scene(),forest=new T.Scene(),cam=new T.PerspectiveCamera(38,1,.025,2500)
 const [station,earth,...plots]=await Promise.all([
  new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync('data/station.glb'),
  new T.TextureLoader().loadAsync('data/pacific.jpg'),
  ...[0,1,2].map(i=>fetch(resource('data/plot'+i+'.bin')).then(r=>r.arrayBuffer()))])
 const sky=new T.Mesh(new T.SphereGeometry(1050,48,24),new T.ShaderMaterial({
  side:T.BackSide,depthWrite:false,uniforms:{tex:{value:earth},time:{value:0}},
  vertexShader:`varying vec3 ray;
  void main(){ray=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
  fragmentShader:`uniform sampler2D tex;uniform float time;varying vec3 ray;
  void main(){
    vec3 d=normalize(ray);
    float dip=-d.y;
    float h=dip-.343;
    vec3 col=vec3(.004,.009,.019)+vec3(.016,.032,.063)*exp(-abs(h)*8.);
    col+=vec3(.12,.36,.83)*exp(-abs(h)*77.)+vec3(.47,.42,.22)*exp(-abs(h)*270.);
    float s=max(0.,dot(d,normalize(vec3(-.68,-.01,-.91))));
    col+=vec3(1.,.71,.4)*(.12*pow(s,18.)+.32*pow(s,170.)+.52*pow(s,1300.)+1.6*pow(s,16000.));
    if(h>0.){
     float dist=(dip-sqrt(max(0.,dip*dip-.343*.343)))*6771.;
     vec2 p=vec2(d.x,d.z)*dist;
     vec2 uv=vec2(.503,.29)+vec2(p.x/5360.,p.y/2950.)+vec2(.0013,-.001)*time;
     uv=1.-abs(mod(uv,2.)-1.);
     vec3 c=texture2D(tex,uv).rgb;
     c=pow(c,vec3(1.12,1.05,1.))*vec3(.91,.96,1.);
     c=mix(c,vec3(.075,.23,.44),.18+.4*exp(-h*13.));
     col=c*(.69+.28*s)+vec3(.09,.28,.51)*exp(-h*11.)+vec3(.56,.63,.68)*exp(-h*90.);
    }
    gl_FragColor=vec4(col,1.);
  }`}))
 sky.renderOrder=-10;orbit.add(sky)
 const iss=station.scene;orbit.add(iss)
 iss.traverse(o=>{if(o.isMesh){o.castShadow=o.receiveShadow=true}})
 const sun=new T.DirectionalLight(0xffebce,4.1);sun.target.position.copy(mount);sun.position.copy(mount).add(V(-8,-13,-35))
 orbit.add(sun,sun.target,new T.HemisphereLight(0xc7dbff,0x91b9ed,1.17))
 const edge=new T.DirectionalLight(0xcee9ff,1.65);edge.position.set(6,4,3);orbit.add(edge)
 renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFShadowMap
 sun.castShadow=true;sun.shadow.mapSize.setScalar(film?4096:2048)
 Object.assign(sun.shadow.camera,{near:.1,far:125,top:50,bottom:-50,left:-50,right:50})
 sun.shadow.normalBias=.018;sun.shadow.bias=-.00012
 const ports=payload(orbit)
 const cloudUniforms={height:{value:0},focus:{value:0},scan:{value:65},isolate:{value:0}}
 const cloudMat=new T.ShaderMaterial({uniforms:cloudUniforms,transparent:true,depthWrite:true,
 vertexShader:`uniform float height,focus,scan,isolate;attribute float hag;varying vec4 tint;
 void main(){
  float r=length(position.xz);
  float inside=1.-smoothstep(12.4,12.6,r);
  float light=fract(sin(dot(position.xz,vec2(12.41,77.31)))*24361.);
  float h=clamp(hag/40.,0.,1.);
  vec3 c=mix(vec3(.10,.28,.25),vec3(.43,.65,.37),sqrt(h));
  c=mix(c,vec3(.95,.91,.53),pow(h,3.));
  if(hag<0.)c=vec3(.59,.47,.32);
  c*=.74+.45*light;
  float slice=exp(-abs(position.y-scan)*.95)*inside;
  c=mix(c,vec3(1.,.77,.34),.17*inside*focus);
  c=c*(1.-.65*focus*(1.-inside))+slice*vec3(1.,.75,.45);
  float a=(1.-smoothstep(94.,155.,r))*(1.-isolate*(1.-inside));
  vec4 eye=modelViewMatrix*vec4(position,1.);
  gl_PointSize=clamp(height*(.42+.14*light+slice*.19+isolate*.32)/max(1.,-eye.z),1.2,height*.013);
  tint=vec4(c,a);gl_Position=projectionMatrix*eye;
 }`,fragmentShader:`varying vec4 tint;
 void main(){float r=length(gl_PointCoord-.5);if(r>.49||tint.a<.02)discard;
 gl_FragColor=vec4(tint.rgb*(1.-.46*r),tint.a*(1.-smoothstep(.26,.5,r)));}`})
 const clouds=plots.map(data=>{
  let v=new Int16Array(data),arr=new Float32Array(v.length/4*3),hag=new Float32Array(v.length/4)
  for(let i=0;i<hag.length;i++){for(let j=0;j<3;j++)arr[i*3+j]=v[i*4+j]*.01;hag[i]=v[4*i+3]*.01}
  let g=new T.BufferGeometry();g.setAttribute('position',new T.BufferAttribute(arr,3));g.setAttribute('hag',new T.BufferAttribute(hag,1))
  const points=new T.Points(g,cloudMat);forest.add(points);return points
 })
 const tunnel=new T.Mesh(new T.CylinderGeometry(12.5,12.5,110,96,1,true),new T.ShaderMaterial({
  transparent:true,depthWrite:false,side:T.DoubleSide,blending:T.AdditiveBlending,
  uniforms:{alpha:{value:0}},vertexShader:`varying vec3 n;varying vec3 e;varying float y;
  void main(){vec4 p=modelViewMatrix*vec4(position,1.);n=normalMatrix*normal;e=-p.xyz;y=position.y+53.;gl_Position=projectionMatrix*p;}`,
  fragmentShader:`uniform float alpha;varying vec3 n;varying vec3 e;varying float y;
  void main(){float f=pow(1.-abs(dot(normalize(n),normalize(e))),5.);
   gl_FragColor=vec4(1.,.69,.26,alpha*(.035+.32*f)*smoothstep(-2.,3.,y));}`}))
 tunnel.position.y=53;forest.add(tunnel)
 const swath=new T.Scene()
 const grid=new T.GridHelper(7800,130,0x39474b,0x223238)
 grid.material.transparent=true;grid.material.opacity=.38;swath.add(grid)
 swath.fog=new T.FogExp2(0x04090d,.00023)
 const dark=new T.Color(0x04090d);swath.background=forest.background=dark
 const cameraPath=new T.CatmullRomCurve3([[51,46,143],[53,32,108],[51,15,64],[40,4,32],[29,-3.2,17.1],[22.4,-4.1,11.3],[17.75,-4.28,10.74],[15.94,-5.25,11.93],[15.65,-5.55,13.12]].map(p=>V(...p)))
 let last=-1,W,H
 function draw(t,w,h,shot,nav){
  if(W!==w||H!==h){renderer.setSize(w,h,false);W=w;H=h}
  const aspect=w/h,portrait=aspect<.9
  let pos,look,roll=0,shift=0,scene,fov=38
  if(t<10){
   scene=orbit
   let f=clamp(t/8.6);pos=cameraPath.getPoint(f);look=V(0,2,2).lerp(mount,ease(.3,5.55,t));look.y-=.43*ease(5,7,t)
   roll=mix(-.19,.13,ease(0,7,t));fov=39
   if(t>8.6){
    let a=ease(8.6,10,t);pos.lerp(V(16.28,-9,14.64),a);look.lerp(V(16.9,-20,14.8),a)
   }
   if(portrait)pos.sub(look).multiplyScalar(mix(2.2,1.85,ease(1,5,t))).add(look)
   const close=t>=4
   if(last!==close){
    let s=close?5:65;Object.assign(sun.shadow.camera,{top:s,bottom:-s,left:-s,right:s})
    sun.shadow.camera.updateProjectionMatrix();sun.shadow.normalBias=close?.003:.034
    renderer.shadowMap.needsUpdate=true;last=close
   }
   sky.material.uniforms.time.value=t
  }else if(t<16){
   scene=swath;let a=ease(12.7,16,t)
   pos=V(620,2560,3100).lerp(V(-1505,260,35),a)
   look=V(0,0,0).lerp(V(-1500,0,-30),a)
   pos.sub(look).multiplyScalar(Math.max(1,1.66/aspect)).add(look)
   fov=45
  }else{
   scene=forest
   const a=ease(16,22,t),b=ease(23,29,t)
   const angle=mix(.07,1.67,ease(16,31,t))+.012*(t-29)
   const elevation=mix(1.42,.32,a)-.32*b
   const distance=mix(218,94,a)+38*b
   const d=distance*(portrait?1.18+.75*b:1)
   look=V(0,mix(11,18,a),0);pos=V(Math.sin(angle)*Math.cos(elevation),Math.sin(elevation),Math.cos(angle)*Math.cos(elevation)).multiplyScalar(d).add(look)
   shift=portrait?-.25*b:-.17*b
   clouds.forEach((o,i)=>o.visible=i===shot)
   cloudUniforms.height.value=h;cloudUniforms.focus.value=ease(17,20,t)
   cloudUniforms.scan.value=mix(47,-6,clamp((t-20)/6.5));cloudUniforms.isolate.value=1*ease(23,28,t)
   tunnel.material.uniforms.alpha.value=ease(16,18,t)*(1-b)
  }
  let v=pos.clone().sub(look),s=new T.Spherical().setFromVector3(v)
  s.theta+=nav.yaw;s.phi=T.MathUtils.clamp(s.phi+nav.pitch,.02,pi-.02);s.radius*=nav.zoom
  cam.position.copy(look).add(v.setFromSpherical(s));cam.up.set(0,1,0);cam.lookAt(look);cam.rotateZ(roll)
  cam.fov=fov;cam.aspect=aspect;cam.far=scene===swath?36000:2200;cam.near=scene===swath?1:.025
  cam.updateProjectionMatrix();cam.projectionMatrix.elements[8]=-2*shift
  sky.position.copy(cam.position);renderer.render(scene,cam);renderer.shadowMap.autoUpdate=false
  return {project:(x,y,z)=>{let p=V(x,y,z).project(cam);return [(1+p.x)*w/2,(1-p.y)*h/2,p.z]},ports,mount}
 }
 return draw
}
