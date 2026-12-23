import * as T from 'three'
import {OrbitControls} from 'three/examples/jsm/controls/OrbitControls.js'
import {satellite} from './orbiter.js'
import D from './assets/track.json'
import earth from './assets/earth.webp'
import island from './assets/island.webp'

const $=id=>document.getElementById(id)
const capture=new URLSearchParams(location.search).has('capture')
const cinema=true
if(capture)document.body.className='capture'
const gl=$('gl'),hud=$('hud'),ctx=hud.getContext('2d')
const renderer=new T.WebGLRenderer({canvas:gl,antialias:true,preserveDrawingBuffer:capture})
const scene=new T.Scene(), camera=new T.PerspectiveCamera(36,1,5,32000)
const controls=new OrbitControls(camera,gl)
controls.minDistance=95;controls.maxDistance=17700;controls.maxPolarAngle=Math.PI*.495
controls.zoomSpeed=1.15;controls.rotateSpeed=.55
const V=(...v)=>new T.Vector3(...v), rad=Math.PI/180, mix=(a,b,t)=>a+(b-a)*t
const sat=x=>Math.max(0,Math.min(1,x))
const smooth=(a,b,t)=>{const v=sat((t-a)/(b-a));return v*v*(3-2*v)}
const R=6378.137,e2=.00669437999014, O=D.offset,N=D.time.length
function up(lat,lon){const a=lat*rad,b=lon*rad;return V(Math.cos(a)*Math.cos(b),Math.cos(a)*Math.sin(b),Math.sin(a))}
function surface(lat,lon){
 const u=up(lat,lon),r=R/Math.sqrt(1-e2*u.z*u.z)
 u.z*=1-e2;return u.multiplyScalar(r)
}
const sites=D.path.map(([a,b,x,y,z,h])=>({a,b,g:surface(a,b),u:up(a,b),p:V(x,y,z),h}))
const mid=sites[O+207],Y=mid.u.clone(),Z=sites[O+414].g.clone().sub(sites[O].g).cross(Y).normalize(),X=Y.clone().cross(Z)
const rotation=new T.Matrix4().makeBasis(X,Y,Z).transpose()
const origin=mid.g.clone().applyMatrix4(rotation)
const local=p=>p.applyMatrix4(rotation).sub(origin)
for(const s of sites){local(s.g);local(s.p);s.u.applyMatrix4(rotation)}
function interp(i,k){
 const ix=Math.floor(i),a=sites[O+ix],b=sites[O+ix+1]
 return a[k].clone().lerp(b[k],i-ix)
}
const point=(i,h=0)=>interp(i,'g').addScaledVector(interp(i,'u'),h)
scene.background=new T.Color(0x02050c)
const loader=new T.TextureLoader()
const textures=Promise.all([earth,island].map(url=>loader.loadAsync(url)))
const world=new T.Group()
world.position.copy(origin).negate();world.setRotationFromMatrix(rotation)
scene.add(world)
const globe=new T.SphereGeometry(1,512,256)
const xyz=globe.attributes.position,uv=globe.attributes.uv
for(let i=0;i<xyz.count;i++){
 const p=surface(uv.getY(i)*180-90,uv.getX(i)*360-180)
 xyz.setXYZ(i,p.x,p.y,p.z)
}
// Longitude and geodetic latitude increase rightwards and upwards respectively.
const ground=new T.ShaderMaterial({
 uniforms:{base:{value:null},detail:{value:null}},
 vertexShader:`varying vec2 coord; varying vec3 normalW,view;
 void main(){coord=uv; vec4 w=modelMatrix*vec4(position,1.);
 normalW=mat3(modelMatrix)*normalize(position*vec3(1.,1.,1.00674));
 view=cameraPosition-w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}`,
 fragmentShader:`uniform sampler2D base,detail; varying vec2 coord; varying vec3 normalW,view;
 void main(){
 vec2 p=(coord*vec2(360.,180.)-vec2(96.,96.))/vec2(30.,26.);
 float d=min(min(p.x,p.y),min(1.-p.x,1.-p.y));
 vec3 col=mix(texture2D(base,coord).rgb,texture2D(detail,p).rgb,smoothstep(0.,.07,d));
 float mu=max(dot(normalize(normalW),normalize(view)),0.);
 float haze=exp(-mu*14.);
 gl_FragColor=vec4(col*(1.03-.4*haze)+vec3(.13,.42,.74)*haze+vec3(.3,.43,.44)*pow(haze,5.),1.);}`
})
world.add(new T.Mesh(globe,ground))
const air=new T.Mesh(new T.SphereGeometry(1,256,128),new T.ShaderMaterial({
 transparent:true,side:T.BackSide,depthWrite:false,blending:T.AdditiveBlending,
 vertexShader:`varying vec3 p;void main(){p=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);}`,
 fragmentShader:`varying vec3 p;uniform vec3 center;uniform vec3 axis;
 vec3 scaleV(vec3 v){return v+axis*dot(v,axis)*.00336409;}
 void main(){vec3 eye=scaleV(cameraPosition-center), ray=normalize(scaleV(p-cameraPosition));
 float h=max(0.,length(cross(eye,ray))-6378.137);
 vec3 col=vec3(.11,.43,.87)*exp(-h/19.)+vec3(.37,.53,.6)*exp(-h/4.)+vec3(.015,.055,.17)*exp(-h/68.);
 gl_FragColor=vec4(col,1.-smoothstep(105.,180.,h));}`,
 uniforms:{center:{value:world.position},axis:{value:V(0,0,1).applyMatrix4(rotation)}}}))
air.scale.set(R+185,R+185,6356.752+185);world.add(air)
let seed=1729
const rng=()=>((seed=(1664525*seed+1013904223)>>>0)/4294967296)
const stars=[],colors=[]
for(let i=0;i<18500;i++){
 stars.push(...V().setFromSphericalCoords(20000,Math.acos(2*rng()-1),2*Math.PI*rng()).toArray())
 const a=.008+.31*Math.pow(rng(),9);colors.push(a*.78,a*.86,a)
}
const starGeom=new T.BufferGeometry()
starGeom.setAttribute('position',new T.Float32BufferAttribute(stars,3));starGeom.setAttribute('color',new T.Float32BufferAttribute(colors,3))
const sky=new T.Points(starGeom,new T.PointsMaterial({size:1.35,vertexColors:true,sizeAttenuation:false}));scene.add(sky)
function trace(points,color,opacity){
 const l=new T.Line(new T.BufferGeometry().setFromPoints(points),new T.LineBasicMaterial({color,transparent:true,opacity,depthWrite:false}))
 scene.add(l);return l
}
trace(sites.map(s=>s.g.clone().addScaledVector(s.u,.65)),0x9adce3,.54)
const orbit=trace(sites.map(s=>s.p),0x8bbaff,.45)
const craft=satellite();scene.add(craft);craft.rotation.set(.11,-.61,.08)
craft.scale.setScalar(21)
scene.add(new T.HemisphereLight(0xd1e4ff,0x5f86bc,1.45))
const sun=new T.DirectionalLight(0xfff0d9,3.3);sun.position.set(-4,6,4);scene.add(sun)
const rim=new T.DirectionalLight(0x91bfff,2.1);rim.position.set(4,1,-2);scene.add(rim)
const palette=['#553453','#914054','#c65848','#e88346','#f6ae56','#fbd57c','#fff6c8']
const level=x=>sat(Math.log(x/.02)/Math.log(1.25/.02))
function rgb(x){
 const u=level(x)*6,i=Math.min(5,Math.floor(u))
 return new T.Color(palette[i]).lerp(new T.Color(palette[i+1]),u-i)
}
// Independent quads on the measured ground arc. Each cell occupies its native bin only.
function curtain(key){
 const records=D[key].slice().sort((a,b)=>a[0]-b[0])
 const geom=new T.BufferGeometry(),positions=[],stretch=[],col=[],index=[],flags=[]
 for(const [i,j,v,err,q=0] of records){
   const k=positions.length/3,c=key==='cloud'?new T.Color(0xefffff):key==='clear'?new T.Color(0x387e94):rgb(v)
   for(const dx of [-.5,.5])for(const dz of [-.5,.5]){
     positions.push(...point(i+dx,.12).toArray())
     stretch.push(...interp(i+dx,'u').multiplyScalar(D.z[j]+dz*(D.z[1]-D.z[0])).toArray())
     col.push(...c.toArray());flags.push(q)
   }
   index.push(k,k+2,k+1,k+1,k+2,k+3)
 }
 for(const [n,a] of Object.entries({position:positions,stretch,color:col,flag:flags}))geom.setAttribute(n,new T.Float32BufferAttribute(a,n==='flag'?1:3))
 geom.setIndex(index)
 const material=new T.ShaderMaterial({side:T.DoubleSide,transparent:key==='clear',depthWrite:key!=='clear',uniforms:{height:{value:1},limit:{value:2},front:{value:1000},hatch:{value:12}},
 vertexShader:`attribute vec3 stretch,color;attribute float flag;uniform float height,limit;varying vec3 tint;attribute float column;varying float along;
 void main(){along=column;tint=color;gl_Position=flag>limit?vec4(2.,2.,2.,1.):projectionMatrix*modelViewMatrix*vec4(position+height*stretch,1.);}`,
 fragmentShader:`varying vec3 tint;varying float along;uniform float front,hatch;void main(){if(along>front)discard;gl_FragColor=vec4(tint,${key==="clear"?"0.42+0.16*smoothstep(.83,.99,fract((gl_FragCoord.x-gl_FragCoord.y)/hatch))":"1."});
 #include <colorspace_fragment>
 }`})
 geom.setAttribute('column',new T.Float32BufferAttribute(records.flatMap(([i])=>[i-.5,i-.5,i+.5,i+.5]),1))
 const mesh=new T.Mesh(geom,material);mesh.frustumCulled=false;scene.add(mesh)
 return {key,records,mesh,material,update(i,height){
   mesh.visible=enabled(key)&&!enabled("signal");material.uniforms.height.value=height;material.uniforms.limit.value=enabled('strict')?1:2
   material.uniforms.hatch.value=10*unit*ratio;material.uniforms.front.value=cinema?i:1000
   const stop=records.findIndex(r=>r[0]>i+(cinema ? .5 : 0))
   geom.setDrawRange(0,6*(stop<0?records.length:stop))
 }}
}
const layers=['aerosol','cloud','clear'].map(curtain)
const enabled=k=>$(k).getAttribute('aria-pressed')==='true'
let w,h,ratio,unit,portrait,playing=!capture,manual=false,t=0,info=false,selected=null,dirty=true
function size(){
 w=innerWidth;h=innerHeight;portrait=w/h<.98
 unit=Math.max(.66,Math.min(w/700,h/850))
 ratio=capture?1:Math.min(window.devicePixelRatio,2)
 renderer.setPixelRatio(ratio);renderer.setSize(w,h,false)
 hud.width=w*ratio;hud.height=h*ratio;ctx.setTransform(ratio,0,0,ratio,0,0)
 camera.aspect=w/h;camera.updateProjectionMatrix();dirty=true
 sky.material.size=1.25*ratio*unit
}
size();addEventListener('resize',size)
// L1B is an independent native-resolution view, never used as a dust mask.
const single=D.l1
const beta=new Float32Array(Uint8Array.from(atob(single.values),c=>c.charCodeAt(0)).buffer)
const betaColors=['#17244c','#23528d','#35bbbc','#f9d967','#ff8548','#fff8d9']
function makeSignal(){
 const n=single.lat.length,m=single.z.length
 const pixels=new Uint8Array(2048*Math.ceil(n*m/2048)*4)
 const lut=betaColors.map(c=>new T.Color(c).convertLinearToSRGB().toArray())
 for(let r=0;r<beta.length;r++){
   const b=beta[r];if(!Number.isFinite(b))continue
   const v=sat(Math.asinh(b/.001)/Math.asinh(50))*5,k=Math.min(4,Math.floor(v))
   for(let j=0;j<3;j++)pixels[4*r+j]=Math.round(255*mix(lut[k][j],lut[k+1][j],v-k))
   pixels[4*r+3]=255
 }
 const map=new T.DataTexture(pixels,2048,pixels.length/(4*2048))
 map.needsUpdate=true
 const pos=[],stretch=[],uv=[],tri=[]
 const center=single.lat.map((a,i)=>local(surface(a,single.lon[i])))
 const normals=single.lat.map((a,i)=>up(a,single.lon[i]).applyMatrix4(rotation))
 for(let i=0;i<=n;i++){
   const j=Math.max(0,Math.min(i-1,n-2))
   const g=center[j].clone().lerp(center[j+1],i-.5-j)
   const normal=normals[j].clone().lerp(normals[j+1],i-.5-j)
   for(const k of [0,m]){
     pos.push(...g.toArray())
     stretch.push(...normal.clone().multiplyScalar(single.z[0]+(k-.5)*(single.z[1]-single.z[0])).toArray())
     uv.push(i,k)
   }
   const r=i*2
   if(i<n)tri.push(r,r+2,r+1,r+1,r+2,r+3)
 }
 const geom=new T.BufferGeometry()
 for(const [name,arr] of Object.entries({position:pos,stretch,uv}))geom.setAttribute(name,new T.Float32BufferAttribute(arr,name==='uv'?2:3))
 geom.setIndex(tri)
 const mat=new T.ShaderMaterial({side:T.DoubleSide,uniforms:{map:{value:map},height:{value:60},front:{value:0}},
 vertexShader:`attribute vec3 stretch;uniform float height;varying vec2 cell;
 void main(){cell=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position+stretch*height,1.);}`,
 fragmentShader:`uniform sampler2D map;uniform float front;varying vec2 cell;
 void main(){if(cell.x>front)discard;int i=int(cell.x)*200+int(cell.y);
 vec4 color=texelFetch(map,ivec2(i%2048,i/2048),0);if(color.a<.5)discard;gl_FragColor=color;}`})
 const mesh=new T.Mesh(geom,mat);mesh.frustumCulled=false;scene.add(mesh)
 return mesh
}
let signal
const heightAt=t=>60+120*smooth(10.4,14.8,t)
const scan=t=>Math.min(N-.5,t<0?233*(1+t/12):233+10.7*t+15*(1-Math.exp(-.65*t)))
function shot(t){
 const wide=smooth(3.25,7.2,t),end=smooth(9.2,14.95,t)
 const front=scan(t),i=Math.min(N-1,front)
 const height=heightAt(t),age=Math.max(t,0)
 if(!manual){
   const pivot=mix(mix(i-(19+4.8*Math.min(age,3.7)),i-38,wide),203,end)
   const target=point(pivot,mix(mix(142,246,wide),436,end))
   const fit=Math.max(1,.8/camera.aspect,capture?1:Math.min(1.37,845/h))
   const dist=mix(mix(753+11*age,2330,wide),Math.max(3660,5620*.8/camera.aspect),end)*mix(fit,1,end)
   const az=mix(mix(.775-.052*age,-.61+.04*(age-7),wide),.07-.045*(t-14),end)
   const el=mix(mix(.37-.022*age,.36-.014*(age-7),wide),.19-.011*(t-14),end)
   camera.fov=mix(51,36,wide);camera.updateProjectionMatrix()
   controls.target.copy(target)
   camera.position.copy(target).add(V().setFromSphericalCoords(dist,Math.PI/2-el,az))
   camera.lookAt(target)
 }
 camera.updateMatrixWorld()
 craft.position.copy(interp(i,'p'))
 const opacity=1-smooth(10.3,11.8,t)
 craft.visible=opacity>0;orbit.material.opacity=.45*opacity
 craft.traverse(p=>{if(p.material){p.material.opacity=opacity;p.material.transparent=opacity<1}})
 sky.position.copy(camera.position)
 layers.forEach(l=>l.update(front,height))
 if(enabled('signal')&&!signal)signal=makeSignal()
 if(signal){
   signal.visible=enabled('signal')
   signal.material.uniforms.height.value=height
   signal.material.uniforms.front.value=(front+.5)*15
 }
 renderer.render(scene,camera)
 draw(t,i,height)
}
