import * as T from 'three'
import {geometry,vertexShader,fragmentShader} from './site/render.js'
import {levels} from './site/levels.js'
const V=(...a)=>new T.Vector3(...a), rad=Math.PI/180
const sat=v=>Math.min(1,Math.max(0,v)), mix=(a,b,x)=>a+(b-a)*x
function step(a,b,t){let x=sat((t-a)/(b-a));return x*x*(3-2*x)}
const read=async file=>(await fetch(file)).arrayBuffer()
async function layer(name){
 const data=new Uint8Array(await read('source/survey-derived/'+name+'.bin'))
 if(data.length!==8192*4096)throw Error(name)
 const tex=new T.DataTexture(data,8192,4096,T.RedFormat)
 tex.wrapS=T.RepeatWrapping;tex.generateMipmaps=true;tex.minFilter=T.LinearMipmapLinearFilter
 tex.magFilter=T.LinearFilter;tex.anisotropy=4;tex.needsUpdate=true
 return tex
}
const [geo,relief,first,fill,real,catalog,panMap,albedoMap]=await Promise.all([
 geometry('detail'),new T.TextureLoader().loadAsync('site/data/relief.jpg'),
 read('site/flight/returns.bin'),read('source/survey-derived/fill.bin'),
 read('source/survey-derived/measurements.bin'),fetch('source/survey-derived/catalog.json').then(x=>x.json()),layer('pan'),layer('albedo')])
if(catalog.length!==892)throw Error('incomplete survey')
const W=innerWidth*1.5,H=innerHeight*1.5
const gl=new T.WebGLRenderer({antialias:true,powerPreference:'high-performance'})
gl.setSize(W,H);gl.setClearColor(0x030609)
const scene=new T.Scene(),cam=new T.OrthographicCamera(-1,1,1,-1,100,1500)
const sun=V(),viewDir=V(),east=V(),north=V(),lightMatrix=new T.Matrix4()
const depthSize=innerWidth>=3840?4096:3072
const shadow=new T.WebGLRenderTarget(depthSize,depthSize,{depthTexture:new T.DepthTexture(depthSize,depthSize)})
shadow.depthTexture.compareFunction=T.LessEqualCompare
shadow.depthTexture.magFilter=shadow.depthTexture.minFilter=T.LinearFilter
const shadowScene=new T.Scene(),lamp=new T.OrthographicCamera(-300,300,300,-300,100,800)
shadowScene.add(new T.Mesh(geo,new T.MeshDepthMaterial({side:T.DoubleSide,colorWrite:false})))
relief.wrapS=T.RepeatWrapping;relief.anisotropy=4
const u={panMap,albedoMap,expose:-400,relief,depths:shadow.depthTexture,lightMatrix,sun,viewDir,pixel:600/depthSize,extent:600,localTile:false,elevation:true,
 tileOrigin:V(),referenceRadius:levels.radius,heightRange:new T.Vector2(...levels.globalRange),
 ramp:levels.palette.map(x=>new T.Color(x).convertLinearToSRGB()),cut:0,axis:V(),ambient:0,epoch:0,life:0,ptSize:0}
const uniforms=Object.fromEntries(Object.entries(u).map(([k,v])=>[k,{value:v}]))
const sweep=`
 uniform vec3 axis;uniform float cut;
 float boundary(vec3 p){return dot(axis,p)-cut+.52*(length(p)-245.);}
`
const frag=sweep+'uniform float ambient,expose;uniform sampler2D panMap,albedoMap;\n'+fragmentShader.replace('gl_FragColor=vec4(display,1.);',`
 float r=boundary(P);
 vec3 natural=pow(color,vec3(.50))*vec3(.76,.93,1.16)*ambient;
 vec3 raised=display*(.89+.15*mu+.06*facing);
 vec3 paint=mix(natural,raised,smoothstep(-7.,12.,r));
 if(expose> -390.){
   // Both north-up PolyCam georasters use east longitude, central meridian 180.
   vec2 ll=vec2(atan(P.y,P.x)*.159154943,.5-asin(clamp(normalize(P).z,-1.,1.))*.318309886);
   vec2 ddx=dFdx(ll),ddy=dFdy(ll);
   ddx.x-=floor(ddx.x+.5);ddy.x-=floor(ddy.x+.5);
   float pan=textureGrad(panMap,ll,ddx,ddy).r;
   float albedo=textureGrad(albedoMap,ll,ddx,ddy).r;
   float valid=smoothstep(.025,.18,albedo)*(1.-smoothstep(.26,.313,abs(ll.y-.5)));
   float scale=mix(.70+.93*pan,.40+1.19*albedo,valid);
   vec3 photo=pow(color,vec3(.495))*vec3(.79,.806,.826)*scale;
   photo=photo/(1.+.10*photo*photo*photo);
   float reveal=1.-smoothstep(-72.,72.,dot(axis,P)-expose);
   paint=mix(paint,photo,reveal);
 }
 gl_FragColor=vec4(paint,1.);`)
const rock=new T.Mesh(geo,new T.ShaderMaterial({vertexShader,fragmentShader:frag,uniforms}))
scene.add(rock)

function points(data,kind){
 const g=new T.BufferGeometry(),buf=new T.InterleavedBuffer(data,4)
 g.setAttribute('position',new T.InterleavedBufferAttribute(buf,3,0))
 g.setAttribute('acquired',new T.InterleavedBufferAttribute(buf,1,3))
 const opacity={value:1}
 const mat=new T.ShaderMaterial({transparent:true,depthWrite:false,blending:T.AdditiveBlending,
  uniforms:{...uniforms,opacity},defines:{KIND:kind},
  vertexShader:sweep+`
 attribute float acquired;
 uniform sampler2D relief;uniform vec3 sun,viewDir;
 uniform float epoch,life,ptSize,opacity;
 varying vec4 hue;
 void main(){
   vec3 p=position;float r=boundary(p);
   vec3 q=normalize(p);
   vec2 uv=vec2(atan(p.y,p.x)*.159154943+.5,asin(clamp(q.z,-1.,1.))*.318309886+.5);
   vec3 n=normalize(textureLod(relief,uv,0.).xyz*2.-1.);
   float face=max(dot(q,viewDir),.0);
   float mu=max(dot(n,sun),.0);
   float lit=clamp(.16+.67*mu+.20*max(dot(n,viewDir),0.),.10,1.);
   float age=(epoch-acquired)/life;
   float hot=1.-smoothstep(.03,1.,age);
   float edge=smoothstep(-25.,1.,r);
   float alpha=opacity*(1.-smoothstep(-3.,10.,r));
   vec3 tint=mix(vec3(.045,.37,.66),vec3(.44,.96,1.),lit);
   vec3 c=tint*(.31+.64*lit)*(.51+.55*face);
   c=mix(c,vec3(.52,1.,.99),hot*.80)+edge*vec3(.36,.57,.54);
   float size=ptSize*(1.72+.46*hot+.48*edge);
   #if KIND == 1
     c=mix(vec3(.21,.82,1.),vec3(.95,1.,1.),hot);
     alpha*=hot*.69;
     size=ptSize*2.5;
   #elif KIND == 2
     c*=.68;size=ptSize*(1.76+.53*hot);
   #endif
   hue=vec4(c,alpha);
   vec4 mv=modelViewMatrix*vec4(p,1.);
   mv.z+=.78;
   gl_Position=projectionMatrix*mv;
   gl_PointSize=max(1.,size);
 }`,
 fragmentShader:`varying vec4 hue;void main(){float radius=length(gl_PointCoord*2.-1.);
 gl_FragColor=vec4(hue.rgb,hue.a*(1.-smoothstep(.39,1.,radius)));}`})
 const cloud=new T.Points(g,mat);cloud.frustumCulled=false;scene.add(cloud)
 function count(x){let l=0,h=buf.count;while(l<h){let m=(l+h)>>1;if(data[4*m+3]<=x)l=m+1;else h=m}return l}
 return (time,fade,start=-1)=>{const a=count(start),b=count(time);cloud.visible=fade>.001&&b>a;opacity.value=fade;g.setDrawRange(a,b-a)}
}
const orig=new Float32Array(first),s16=new Int16Array(first),strip=new Float32Array(first.byteLength/3)
for(let i=0;i<first.byteLength/12;i++){
 for(let j=0;j<3;j++)strip[4*i+j]=s16[6*i+j+2]/100
 strip[4*i+3]=orig[i*3]/orig[orig.length-3]
}
const foundation=points(new Float32Array(fill),0),echoes=points(new Float32Array(real),1),scan=points(strip,2)
// Editorial time, in seconds, and the corresponding fractional scan count.
function progress(t){
 if(t<8)return sat((t-5.43)/2.57)
 if(t<12)return 1+.5*(t-8)+.81*(t-8)**2
 if(t<17)return 15.96+7*(t-12)+3.45*(t-12)**2
 return Math.min(892,137.21+41.5*(t-17)+(892-137.21-41.5*7)*((t-17)/7)**2)
}
function frame(t){
 const intro=t<2.5
 const clock=intro?1000:progress(t)
 const wide=step(7.2,10.65,t),finish=step(22,30,t)
 const drift=Math.max(0,t-8)
 // Ease into the last rotation without stopping on the color boundary.
 const hold=Math.max(0,t-33)
 const lon=6.9*hold*hold/(hold+1.6)+6.4*(hold-1.7*(1-Math.exp(-hold/1.7)))+(intro?95-9*t:261-5*(t-7)-16*(drift-(drift>2?1:drift*(1-drift/4)))+4.5*Math.max(0,t-22)**2/(Math.max(0,t-22)+2))
 const lat=intro?-18+3*t:15-51*step(8,13,t)+68*step(13,21.5,t)-47*step(21.5,31,t)-6*step(33,40,t)
 const roll=(intro?16:7+10*step(8,14,t)-23*step(14,22,t)+22*step(22,32,t))*rad
 const span=intro?565-6*t:mix(165,605,wide)-29*finish-15*step(34,40,t)
 const a=lon*rad,b=lat*rad
 viewDir.set(Math.cos(b)*Math.cos(a),Math.cos(b)*Math.sin(a),Math.sin(b))
 east.set(-Math.sin(a),Math.cos(a),0).applyAxisAngle(viewDir,roll)
 north.crossVectors(viewDir,east)
 cam.position.copy(viewDir).multiplyScalar(800);cam.up.copy(north);cam.lookAt(0,0,0)
 cam.left=-span*W/H/2;cam.right=-cam.left;cam.bottom=-span/2;cam.top=-cam.bottom;cam.updateProjectionMatrix()
 sun.copy(viewDir).multiplyScalar(.57+.035*step(33,38,t)).addScaledVector(east,-.82).addScaledVector(north,.55).normalize()
 lamp.position.copy(sun).multiplyScalar(450);lamp.up.set(0,0,1);lamp.lookAt(0,0,0)
 gl.setRenderTarget(shadow);gl.render(shadowScene,lamp);gl.setRenderTarget(null)
 lightMatrix.multiplyMatrices(lamp.projectionMatrix,lamp.matrixWorldInverse)
 const cut=intro?-53-166*step(-.45,3.3,t):330-660*step(24.5,30.25,t)
 const life=t<8?.068:Math.min(36,.068+Math.max(0,t-8)*.84+Math.max(0,t-12)**2*.22)
 u.axis.copy(east).addScaledVector(north,-.37).normalize()
 uniforms.expose.value=-400+800*step(33.6,37.95,t);uniforms.cut.value=cut;uniforms.epoch.value=clock+42*Math.max(0,t-24)
 uniforms.life.value=life;uniforms.ptSize.value=H/1080*(1+.36*(1-wide)*(intro?0:1))
 uniforms.ambient.value=intro?.085:mix(.35,.21,wide)-.12*step(10,22,t)
 const alpha=1-step(24,24.9,t)
 foundation(clock,t>=30.25?0:intro?1:step(7.8,9.55,t))
 echoes(clock,!intro?alpha*step(8,10,t):0,clock-life)
 scan(clock,!intro?(1-step(8.15,10.45,t))/(1+8*wide):0)
 gl.render(scene,cam)
 return [gl.domElement,clock,catalog[Math.max(0,Math.min(891,Math.floor(clock)))].file]
}
window.survey={frame,levels}
