import * as THREE from 'three';
import {Manifest, SnapshotCache, modelTimes, timePair} from './data';

const R=2.5;
const MAX_TRAIL_PARTICLES=65536;
const simVertex=`
in vec3 position; out vec2 uv;
void main(){uv=position.xy*.5+.5;gl_Position=vec4(position,1.);}`;
const fieldFunctions=`
uniform sampler2D field0; uniform sampler2D field1; uniform float blend;
uniform vec4 grid; uniform vec2 gridStep; uniform float periodicLon;
vec4 cell(sampler2D tex, ivec2 p){
  ivec2 n=textureSize(tex,0);p.x=periodicLon>.5?(p.x%n.x+n.x)%n.x:clamp(p.x,0,n.x-1);p.y=clamp(p.y,0,n.y-1);
  return texelFetch(tex,p,0);
}
vec4 sampleOne(sampler2D tex,vec2 loc){
  vec2 q=vec2((mod(loc.x+360.,360.)-grid.x)/gridStep.x,(loc.y-grid.y)/gridStep.y);
  if(q.y<0.||q.y>float(textureSize(tex,0).y-1))return vec4(0.);
  if(periodicLon<.5&&(q.x<0.||q.x>float(textureSize(tex,0).x-2)))return vec4(0.);
  if(periodicLon>.5)q.x=mod(q.x+float(textureSize(tex,0).x),float(textureSize(tex,0).x));
  ivec2 p=ivec2(floor(q));vec2 f=fract(q);
  vec4 a=cell(tex,p),b=cell(tex,p+ivec2(1,0)),c=cell(tex,p+ivec2(0,1)),d=cell(tex,p+ivec2(1,1));
  if(min(min(a.a,b.a),min(c.a,d.a))<.5)return vec4(0.);
  return mix(mix(a,b,f.x),mix(c,d,f.x),f.y);
}
vec4 field(vec2 loc){
  vec4 a=sampleOne(field0,loc),b=sampleOne(field1,loc);
  if(a.a<.5||b.a<.5)return vec4(0.);
  return mix(a,b,blend);
}
`;
const simFragment=`
precision highp float; precision highp sampler2D;
in vec2 uv;out vec4 outState;
uniform sampler2D state;uniform float dt;uniform float tick;uniform float maxAge;uniform vec4 seedBounds;uniform float colorMode;
${fieldFunctions}
float hash(uint id,uint salt){
  uint x=id*0x9e3779b9u+uint(tick)*0x85ebca6bu+salt;
  x^=x>>16;x*=0x7feb352du;x^=x>>15;x*=0x846ca68bu;x^=x>>16;
  return float(x)*(1./4294967295.);
}
vec2 velocityDeg(vec2 loc){
  vec4 f=field(loc);
  if(f.a<.5)return vec2(0.);
  float cosLat=max(.12,cos(radians(loc.y)));
  return vec2(f.x/(111320.*cosLat),f.y/110574.);
}
void main(){
  ivec2 ij=ivec2(gl_FragCoord.xy);
  vec4 s=texelFetch(state,ij,0);
  uint id=uint(ij.y*textureSize(state,0).x+ij.x);
  vec2 mid=s.xy+velocityDeg(s.xy)*dt*.5;
  vec2 next=s.xy+velocityDeg(mid)*dt;
  next.x=mod(next.x+720.,360.);
  vec4 f=field(next);
  if(s.z>=maxAge||abs(next.y)>82.||f.a<.5||length(next-s.xy)>10.){
    next=vec2(mix(seedBounds.x,seedBounds.z,hash(id,1u)),periodicLon>.5?degrees(asin(mix(-.98,.98,hash(id,9u)))):mix(seedBounds.y,seedBounds.w,hash(id,9u)));
    s.z=0.;s.w=-1.;
  }else{
    s.z+=dt;
    s.w=colorMode<.5?clamp((f.z+2.)/32.,0.,1.):clamp(length(f.xy)/1.5,0.,1.);
  }
  s.xy=next;
  outState=s;
}`;
const copyFragment=`
precision highp float;precision highp sampler2D;
in vec2 uv;out vec4 color;uniform sampler2D state;
void main(){color=texelFetch(state,ivec2(gl_FragCoord.xy),0);}`;
const trailVertex=`
precision highp float;precision highp sampler2D;
uniform sampler2D older;uniform sampler2D newer;
uniform mat4 modelViewMatrix;uniform mat4 projectionMatrix;
uniform float trailAlpha;uniform float colorMode;
out vec3 vColor;out float vAlpha;
vec3 sphere(vec2 loc){float lat=radians(loc.y),lon=radians(loc.x);return vec3(cos(lat)*sin(lon),sin(lat),cos(lat)*cos(lon))*${R+0.013};}
vec3 ramp(float t){
  vec3 cold=vec3(.03,.16,.59),cyan=vec3(0.,.67,.79),green=vec3(.15,.81,.47),gold=vec3(.86,.88,.11),hot=vec3(.94,.18,.05);
  if(t<.35)return mix(cold,cyan,t/.35);
  if(t<.55)return mix(cyan,green,(t-.35)/.20);
  if(t<.72)return mix(green,gold,(t-.55)/.17);
  return mix(gold,hot,(t-.72)/.28);
}
vec3 speedRamp(float t){
  vec3 deep=vec3(.06,.19,.46),blue=vec3(.20,.43,.69),pale=vec3(.63,.79,.87),white=vec3(.97,.99,.97);
  if(t<.34)return mix(deep,blue,t/.34);
  if(t<.72)return mix(blue,pale,(t-.34)/.38);
  return mix(pale,white,(t-.72)/.28);
}
void main(){
  int width=textureSize(older,0).x;ivec2 p=ivec2(gl_InstanceID%width,gl_InstanceID/width);
  vec4 a=texelFetch(older,p,0),b=texelFetch(newer,p,0);
  vec2 loc=gl_VertexID==0?a.xy:b.xy;
  float metric=gl_VertexID==0?a.w:b.w;
  vColor=colorMode<.5?ramp(max(0.,metric)):speedRamp(sqrt(max(0.,metric)));
  vAlpha=(a.w>=0.&&b.w>=0.&&abs(a.x-b.x)<8.&&abs(a.y-b.y)<8.&&b.z>=a.z)?trailAlpha:0.;
  gl_Position=projectionMatrix*modelViewMatrix*vec4(sphere(loc),1.);
}`;
const trailFragment=`
precision highp float;in vec3 vColor;in float vAlpha;out vec4 color;
void main(){color=vec4(vColor,vAlpha);}`;
const headVertex=`
precision highp float;precision highp sampler2D;
in vec3 position;
uniform sampler2D state;uniform mat4 modelViewMatrix;uniform mat4 projectionMatrix;
uniform float colorMode;uniform float pointSize;uniform float headAlpha;
out vec3 vColor;out float vAlpha;
vec3 sphere(vec2 loc){float lat=radians(loc.y),lon=radians(loc.x);return vec3(cos(lat)*sin(lon),sin(lat),cos(lat)*cos(lon))*${R+0.016};}
vec3 ramp(float t){
  vec3 cold=vec3(.03,.16,.59),cyan=vec3(0.,.67,.79),green=vec3(.15,.81,.47),gold=vec3(.86,.88,.11),hot=vec3(.94,.18,.05);
  if(t<.35)return mix(cold,cyan,t/.35);
  if(t<.55)return mix(cyan,green,(t-.35)/.20);
  if(t<.72)return mix(green,gold,(t-.55)/.17);
  return mix(gold,hot,(t-.72)/.28);
}
vec3 speedRamp(float t){
  vec3 deep=vec3(.06,.19,.46),blue=vec3(.20,.43,.69),pale=vec3(.63,.79,.87),white=vec3(.97,.99,.97);
  if(t<.34)return mix(deep,blue,t/.34);
  if(t<.72)return mix(blue,pale,(t-.34)/.38);
  return mix(pale,white,(t-.72)/.28);
}
void main(){
  int width=textureSize(state,0).x;ivec2 p=ivec2(gl_VertexID%width,gl_VertexID/width);
  vec4 s=texelFetch(state,p,0);
  vec3 base=colorMode<.5?ramp(max(0.,s.w)):speedRamp(sqrt(max(0.,s.w)));
  vColor=mix(base,vec3(.38,.82,.96),.45);
  vAlpha=s.w>=0.?headAlpha:0.;
  gl_Position=projectionMatrix*modelViewMatrix*vec4(sphere(s.xy),1.);
  gl_PointSize=pointSize;
}`;
const headFragment=`
precision highp float;in vec3 vColor;in float vAlpha;out vec4 color;
void main(){float a=(1.-smoothstep(.1,.5,length(gl_PointCoord-.5)))*vAlpha;if(a<=0.)discard;color=vec4(vColor,a);}`;
const surfaceVertex=`
out vec2 vUv;
void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`;
const surfaceFragment=`
precision highp float;precision highp sampler2D;
in vec2 vUv;out vec4 outColor;
uniform float brightness;uniform float colorMode;
${fieldFunctions}
vec4 visualOne(sampler2D tex,vec2 loc){
  vec2 q=vec2((mod(loc.x+360.,360.)-grid.x)/gridStep.x,(loc.y-grid.y)/gridStep.y);
  if(q.y<0.||q.y>float(textureSize(tex,0).y-1))return vec4(0.);
  q.x=mod(q.x+float(textureSize(tex,0).x),float(textureSize(tex,0).x));
  ivec2 p=ivec2(floor(q));vec2 t=fract(q);
  vec4 a=cell(tex,p),b=cell(tex,p+ivec2(1,0)),c=cell(tex,p+ivec2(0,1)),d=cell(tex,p+ivec2(1,1));
  vec4 weights=vec4((1.-t.x)*(1.-t.y),t.x*(1.-t.y),(1.-t.x)*t.y,t.x*t.y)*vec4(a.a,b.a,c.a,d.a);
  float valid=dot(weights,vec4(1.));
  vec3 local=(a.rgb*weights.x+b.rgb*weights.y+c.rgb*weights.z+d.rgb*weights.w)/max(valid,.0001);
  if(valid>.999)return vec4(local,1.);
  // OSCAR's coarse land mask leaves square holes beside the finer land overlay.
  // Extrapolate nearby ocean color for display only; particle advection still
  // uses the original validity mask in sampleOne().
  vec3 coastal=vec3(0.);float coastalWeight=0.;
  for(int dy=-5;dy<=5;dy++)for(int dx=-5;dx<=5;dx++){
    ivec2 probe=p+ivec2(dx,dy);
    if(probe.y<0||probe.y>=textureSize(tex,0).y)continue;
    vec4 neighbor=cell(tex,probe);
    vec2 delta=vec2(probe)-q;
    float weight=neighbor.a/(1.+dot(delta,delta));
    coastal+=neighbor.rgb*weight;coastalWeight+=weight;
  }
  // Some source masks stop several degrees before the actual shoreline.
  // Search outward only for those gaps, keeping the common path inexpensive.
  if(coastalWeight<.001){
    for(int radius=6;radius<=24;radius++){
      for(int dy=-1;dy<=1;dy++)for(int dx=-1;dx<=1;dx++){
        if(dx==0&&dy==0)continue;
        ivec2 probe=p+ivec2(dx,dy)*radius;
        if(probe.y<0||probe.y>=textureSize(tex,0).y)continue;
        vec4 neighbor=cell(tex,probe);
        float weight=neighbor.a/(1.+float(dx*dx+dy*dy));
        coastal+=neighbor.rgb*weight;coastalWeight+=weight;
      }
      if(coastalWeight>.001)break;
    }
  }
  if(coastalWeight<.001)return valid>.001?vec4(local,1.):vec4(0.);
  return vec4(mix(coastal/coastalWeight,local,smoothstep(.2,1.,valid)),1.);
}
vec4 visualField(vec2 loc){
  vec4 a=visualOne(field0,loc),b=visualOne(field1,loc);
  if(a.a<.5)return b;if(b.a<.5)return a;
  return mix(a,b,blend);
}
float grain(vec3 p){return fract(sin(dot(floor(p),vec3(127.1,311.7,74.7)))*43758.5453);}
void main(){
  // The globe UVs are shifted a quarter turn from the geographic grid.
  float q=mod(vUv.x+.25,1.);
  vec2 loc=vec2(mod(q*360.+180.,360.),vUv.y*180.-90.);
  vec4 f=visualField(loc);
  if(f.a<.5){outColor=vec4(.003,.012,.025,1.);return;}
  float speed=length(f.xy),speedTone=clamp(sqrt(speed/1.5),0.,1.);
  vec3 blue=mix(vec3(.006,.027,.075),vec3(.09,.24,.43),speedTone);
  blue=mix(blue,vec3(.48,.66,.77),smoothstep(.65,1.,speedTone)*.5);
  float temperature=clamp((f.z+2.)/32.,0.,1.);
  vec3 warm=mix(vec3(.007,.045,.18),vec3(.03,.36,.43),smoothstep(.1,.55,temperature));
  warm=mix(warm,vec3(.65,.34,.08),smoothstep(.5,.9,temperature));
  vec3 base=mix(warm,blue,step(.5,colorMode));
  // Short line-integral convolution follows the locally sampled current velocity.
  // Geographic noise is only visual ink; current direction and intensity are data.
  vec2 direction=vec2(f.x/max(.16,cos(radians(loc.y))),f.y);
  float detail=1.-smoothstep(.10,.48,max(fwidth(vUv.x)*360.,fwidth(vUv.y)*180.));
  if(length(direction)>.001&&detail>0.){
    direction=normalize(direction);
    float kernel=0.,total=0.,cosLat=max(.16,cos(radians(loc.y)));
    for(int i=-8;i<=8;i++){
      float k=1.-abs(float(i))/9.;
      vec2 point=loc+direction*float(i)*.075;
      // Embed longitude on a circle so the ink joins seamlessly at 0/360 degrees.
      float angle=radians(point.x);
      vec3 ink=vec3(cos(angle)*2062.648*cosLat,sin(angle)*2062.648*cosLat,point.y*36.)+vec3(.31,.37,.23);
      total+=grain(ink)*k;kernel+=k;
    }
    float streak=(total/kernel-.5)*3.2;
    base+=vec3(.30,.47,.56)*max(0.,streak)*detail*speedTone;
    base-=vec3(.018,.047,.075)*max(0.,-streak)*detail*speedTone;
  }
  outColor=linearToOutputTexel(vec4(clamp(base*brightness,0.,1.),1.));
}`;

function seeded(i:number){let x=Math.imul(i^0x9e3779b9,0x85ebca6b);x^=x>>>13;x=Math.imul(x,0xc2b2ae35);x^=x>>>16;return (x>>>0)/4294967296;}

function paceTileGeometry(row:number,col:number):THREE.BufferGeometry{
  const segments=48,positions:number[]=[],uvs:number[]=[],indices:number[]=[];
  for(let y=0;y<=segments;y++)for(let x=0;x<=segments;x++){
    const lon=(-180+(col+x/segments)*90)*Math.PI/180,lat=(90-(row+y/segments)*90)*Math.PI/180;
    const cos=Math.cos(lat),radius=R+.008;
    positions.push(radius*cos*Math.sin(lon),radius*Math.sin(lat),radius*cos*Math.cos(lon));
    uvs.push(x/segments,1-y/segments);
  }
  for(let y=0;y<segments;y++)for(let x=0;x<segments;x++){
    const a=y*(segments+1)+x,b=a+1,c=a+segments+1,d=c+1;
    indices.push(a,c,b,b,c,d);
  }
  const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uvs,2));geometry.setIndex(indices);geometry.computeVertexNormals();return geometry;
}

function landTexture(geo:any):THREE.CanvasTexture {
  const canvas=document.createElement('canvas');canvas.width=2048;canvas.height=1024;
  const ctx=canvas.getContext('2d')!;
  ctx.fillStyle='#061d2c';ctx.fillRect(0,0,2048,1024);
  ctx.strokeStyle='rgba(105,160,177,.12)';ctx.lineWidth=1;
  for(let lat=-60;lat<=60;lat+=30){const y=(90-lat)/180*1024;ctx.beginPath();ctx.moveTo(0,y);ctx.lineTo(2048,y);ctx.stroke();}
  for(let lon=0;lon<360;lon+=30){const x=lon/360*2048;ctx.beginPath();ctx.moveTo(x,0);ctx.lineTo(x,1024);ctx.stroke();}
  const drawRing=(ring:number[][])=>{
    ctx.beginPath();let last=NaN;
    for(const [lon,lat] of ring){const x=((lon+360)%360)/360*2048,y=(90-lat)/180*1024;
      if(!Number.isFinite(last)||Math.abs(x-last)>1024)ctx.moveTo(x,y);else ctx.lineTo(x,y);last=x;
    }
    ctx.closePath();ctx.fill();ctx.stroke();
  };
  ctx.fillStyle='#172c36';ctx.strokeStyle='#72919a';ctx.lineWidth=1.1;
  for(const feature of geo.features){const g=feature.geometry;
    if(g.type==='Polygon')g.coordinates.forEach(drawRing);
    if(g.type==='MultiPolygon')g.coordinates.forEach((poly:number[][][])=>poly.forEach(drawRing));
  }
  const tex=new THREE.CanvasTexture(canvas);tex.colorSpace=THREE.SRGBColorSpace;tex.wrapS=THREE.RepeatWrapping;tex.offset.x=-.25;return tex;
}

export type SceneOptions={density:number;trailLength:number;trailHours?:number;colorMode:'temperature'|'speed';speed:number;playing:boolean;loop?:boolean;autoOrbit:boolean;orbitDirection?:1|-1;orbitSpeed?:number;surfaceBrightness?:number;traceBrightness?:number};
export class OceanScene {
  renderer:THREE.WebGLRenderer;scene=new THREE.Scene();camera:THREE.PerspectiveCamera;
  globe:THREE.Group; options:SceneOptions={density:65536,trailLength:10,colorMode:'temperature',speed:2,playing:false,autoOrbit:false};
  private sphere:THREE.Mesh;private baseMaterial:THREE.Material;private surfaceMaterial:THREE.ShaderMaterial;
  private paceMaterial:THREE.ShaderMaterial;private paceSphere:THREE.Mesh;private paceBlendWindow?:[number,number];
  private paceNative=new THREE.Group();private paceNativeTextures:THREE.Texture[]=[];
  private clock=new THREE.Clock();private raf=0;private simClock=0;private lastTimeNotification=0;private exportStepClock=0;private exportAccumulator=0;private cache?:SnapshotCache;private manifest?:Manifest;
  private field0?:THREE.DataTexture;private field1?:THREE.DataTexture;private fieldPair='';private surfaceModeLoaded='';private loading=false;
  private prefetchGeneration=0;private loopPrefetched=false;
  private stateTargets:THREE.WebGLRenderTarget[]=[];private histories:THREE.WebGLRenderTarget[]=[];private head=0;
  private quad:THREE.Mesh;private passScene=new THREE.Scene();private passCamera=new THREE.Camera();private simMaterial:THREE.RawShaderMaterial;private copyMaterial:THREE.RawShaderMaterial;
  private trails:THREE.LineSegments[]=[];private heads?:THREE.Points;private historySegments=24;private side=0;private tick=0;private accumulator=0;private historySeconds=0;private pendingStepSeconds=0;
  private showGlobe=false;
  private disposed=false;private observer:ResizeObserver;private eventController=new AbortController();private landMap?:THREE.Texture;private landOverlay?:THREE.Mesh;
  private pointers=new Map<number,{x:number,y:number}>();private pointerStarts=new Map<number,{x:number,y:number}>();private yaw=-.8;private pitch=.32;private distance=9;
  private targetYaw=-.8;private targetPitch=.32;private targetDistance=9;
  onTime?:(time:number,buffering:boolean)=>void;
  onPlaybackEnd?:()=>void;
  onPick?:(lon:number,lat:number)=>void;
  constructor(private canvas:HTMLCanvasElement){
    this.renderer=new THREE.WebGLRenderer({canvas,antialias:true,preserveDrawingBuffer:true,powerPreference:'high-performance'});
    this.renderer.setPixelRatio(Math.min(devicePixelRatio,2));this.renderer.outputColorSpace=THREE.SRGBColorSpace;
    this.renderer.setClearColor('#040a12');
    this.camera=new THREE.PerspectiveCamera(38,1,.1,100);
    this.globe=new THREE.Group();this.scene.add(this.globe);
    const sphere=new THREE.Mesh(new THREE.SphereGeometry(R,96,64),new THREE.MeshBasicMaterial({color:'#082a39'}));this.sphere=sphere;this.baseMaterial=sphere.material;this.globe.add(sphere);
    this.surfaceMaterial=new THREE.ShaderMaterial({glslVersion:THREE.GLSL3,
      uniforms:{...this.uniforms(),brightness:{value:1},colorMode:{value:1}},
      vertexShader:surfaceVertex,fragmentShader:surfaceFragment});
    this.paceMaterial=new THREE.ShaderMaterial({transparent:true,depthWrite:false,uniforms:{map0:{value:null},map1:{value:null},blend:{value:0},opacity:{value:0}},
      vertexShader:'varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader:'uniform sampler2D map0;uniform sampler2D map1;uniform float blend;uniform float opacity;varying vec2 vUv;void main(){vec2 q=vec2(mod(vUv.x+.25,1.),vUv.y);vec4 a=texture2D(map0,q),b=texture2D(map1,q);float wa=(1.-blend)*a.a,wb=blend*b.a,total=wa+wb;vec3 color=total>0.?((a.rgb*wa+b.rgb*wb)/total):vec3(0.);gl_FragColor=vec4(color,total*opacity);\n#include <colorspace_fragment>\n}' });
    this.paceSphere=new THREE.Mesh(new THREE.SphereGeometry(R+.007,128,96),this.paceMaterial);this.paceSphere.visible=false;this.paceSphere.renderOrder=1;this.globe.add(this.paceSphere);
    this.paceNative.visible=false;this.globe.add(this.paceNative);
    for(let row=0;row<2;row++)for(let col=0;col<4;col++){
      const tile=new THREE.Mesh(paceTileGeometry(row,col),new THREE.MeshBasicMaterial({transparent:true,depthWrite:false,side:THREE.DoubleSide,opacity:.62}));
      tile.renderOrder=1;tile.frustumCulled=false;this.paceNative.add(tile);
    }
    const aura=new THREE.Mesh(new THREE.SphereGeometry(R*1.035,64,48),new THREE.ShaderMaterial({transparent:true,side:THREE.BackSide,depthWrite:false,
      vertexShader:'varying vec3 n;varying vec3 v;void main(){n=normalize(normalMatrix*normal);vec4 p=modelViewMatrix*vec4(position,1.);v=normalize(-p.xyz);gl_Position=projectionMatrix*p;}',
      fragmentShader:'varying vec3 n;varying vec3 v;void main(){float a=pow(1.-abs(dot(n,v)),3.);gl_FragColor=vec4(.10,.65,.83,a*.26);}' }));this.globe.add(aura);
    const quadGeometry=new THREE.PlaneGeometry(2,2);
    this.simMaterial=new THREE.RawShaderMaterial({glslVersion:THREE.GLSL3,vertexShader:simVertex,fragmentShader:simFragment,uniforms:this.uniforms(),blending:THREE.NoBlending});
    this.copyMaterial=new THREE.RawShaderMaterial({glslVersion:THREE.GLSL3,vertexShader:simVertex,fragmentShader:copyFragment,uniforms:{state:{value:null}},blending:THREE.NoBlending});
    this.quad=new THREE.Mesh(quadGeometry,this.simMaterial);this.passScene.add(this.quad);
    this.attachControls();this.resize();this.observer=new ResizeObserver(()=>this.resize());this.observer.observe(canvas);
    const deviceMemory=(navigator as Navigator & {deviceMemory?:number}).deviceMemory??8;
    const maxTextureSize=this.renderer.capabilities.maxTextureSize;
    const ultraRes=maxTextureSize>=16384&&deviceMemory>=8&&innerWidth>=1000;
    const highRes=maxTextureSize>=8192&&deviceMemory>=4&&innerWidth>=700;
    const landFiles=[...(ultraRes?['land-blue-marble-16384.webp']:[]),...(highRes?['land-blue-marble-8192.webp']:[]),'land-blue-marble-4096.webp','land-detail.png'];
    const loader=new THREE.TextureLoader();
    const loadLand=async()=>{
      for(const file of landFiles){
        try{
          const texture=await loader.loadAsync(`${import.meta.env.BASE_URL}${file}`);
          if(this.disposed){texture.dispose();return;}
          texture.colorSpace=THREE.SRGBColorSpace;texture.wrapS=THREE.RepeatWrapping;texture.offset.x=.25;
          texture.anisotropy=Math.min(8,this.renderer.capabilities.getMaxAnisotropy());
          this.landMap=texture;
          const overlay=new THREE.Mesh(new THREE.SphereGeometry(R+.010,192,128),new THREE.MeshBasicMaterial({map:texture,transparent:true,depthWrite:false,alphaTest:.02,side:THREE.FrontSide}));
          overlay.renderOrder=1.5;this.landOverlay=overlay;this.globe.add(overlay);
          return;
        }catch{}
      }
      const response=await fetch(`${import.meta.env.BASE_URL}land.geojson`);
      if(!response.ok)throw Error(`Land fallback failed (${response.status})`);
      const geo=await response.json();if(this.disposed)return;
      this.landMap=landTexture(geo);(sphere.material as THREE.MeshBasicMaterial).map=this.landMap;
      (sphere.material as THREE.MeshBasicMaterial).color.set('#ffffff');(sphere.material as THREE.MeshBasicMaterial).needsUpdate=true;
    };
    loadLand().catch(e=>{if(!this.disposed)console.error(e)});
    this.animate();
  }
  private uniforms(){return {state:{value:null},field0:{value:null},field1:{value:null},blend:{value:0},grid:{value:new THREE.Vector4()},gridStep:{value:new THREE.Vector2()},periodicLon:{value:1},seedBounds:{value:new THREE.Vector4(0,-80,360,80)},dt:{value:0},tick:{value:0},maxAge:{value:86400*8},colorMode:{value:0}};}
  setData(manifest:Manifest){this.prefetchGeneration++;this.loopPrefetched=false;this.manifest=manifest;this.cache=new SnapshotCache(manifest);this.simClock=new Date(manifest.snapshots[0].time).valueOf();this.exportStepClock=this.simClock;this.exportAccumulator=0;this.pendingStepSeconds=0;this.fieldPair='';this.surfaceModeLoaded='';this.resetParticles();}
  setTime(time:number){this.prefetchGeneration++;this.loopPrefetched=false;this.simClock=time;this.exportStepClock=time;this.exportAccumulator=0;this.pendingStepSeconds=0;this.fieldPair='';this.tick=0;this.resetParticles();this.onTime?.(this.simClock,this.loading);}
  setOptions(value:Partial<SceneOptions>){const oldDensity=this.options.density,oldTrailHours=this.options.trailHours,oldColorMode=this.options.colorMode;this.options={...this.options,...value};this.surfaceMaterial.uniforms.brightness.value=this.options.surfaceBrightness??1;this.surfaceMaterial.uniforms.colorMode.value=this.options.colorMode==='speed'?1:0;if(oldDensity!==this.options.density||oldColorMode!==this.options.colorMode)this.resetParticles(!!this.field0&&!this.loading);else if(oldTrailHours!==this.options.trailHours){
    // Keep the existing particle state and history. New samples gradually
    // replace the old spacing without a full-scene flash.
    if(oldTrailHours&&this.options.trailHours)this.historySeconds*=this.options.trailHours/oldTrailHours;
    else this.clearHistory();
  }}
  setDisplayMode(showGlobe:boolean){this.showGlobe=showGlobe;}
  setPaceLayer(map0:THREE.Texture,map1:THREE.Texture,blend:number,opacity:number){
    this.paceBlendWindow=undefined;
    this.paceMaterial.uniforms.map0.value=map0;this.paceMaterial.uniforms.map1.value=map1;
    this.paceMaterial.uniforms.blend.value=blend;this.paceMaterial.uniforms.opacity.value=opacity;
    this.paceSphere.visible=opacity>0&&!this.paceNative.visible;
  }
  setPaceTransition(start:number,end:number){this.paceBlendWindow=[start,end];this.updatePaceTransition()}
  getPaceBlend(){return this.paceMaterial.uniforms.blend.value as number}
  private updatePaceTransition(){if(!this.paceBlendWindow)return;const [start,end]=this.paceBlendWindow;
    const x=Math.max(0,Math.min(1,(this.simClock-start)/(end-start)));this.paceMaterial.uniforms.blend.value=x*x*(3-2*x);}
  setPaceOpacity(opacity:number){this.paceMaterial.uniforms.opacity.value=opacity;
    this.paceSphere.visible=opacity>0&&!!this.paceMaterial.uniforms.map0.value&&!this.paceNative.visible;this.setPaceNativeOpacity(opacity)}
  setPaceBlend(blend:number,opacity:number){this.paceMaterial.uniforms.blend.value=blend;this.paceMaterial.uniforms.opacity.value=opacity;this.paceSphere.visible=opacity>0&&!!this.paceMaterial.uniforms.map0.value&&!this.paceNative.visible;this.setPaceNativeOpacity(opacity);}
  setPaceNativeTiles(canvases:HTMLCanvasElement[],opacity:number){
    if(canvases.length!==8)throw Error('Expected eight native PACE tiles');
    this.clearPaceNative();
    this.paceNativeTextures=canvases.map(canvas=>{const texture=new THREE.CanvasTexture(canvas);texture.colorSpace=THREE.SRGBColorSpace;texture.minFilter=THREE.LinearFilter;texture.magFilter=THREE.LinearFilter;return texture});
    for(let i=0;i<8;i++){const material=(this.paceNative.children[i] as THREE.Mesh).material as THREE.MeshBasicMaterial;material.map=this.paceNativeTextures[i];material.opacity=opacity;material.needsUpdate=true}
    this.paceNative.visible=true;this.paceSphere.visible=false;
  }
  setPaceNativeOpacity(opacity:number){for(const child of this.paceNative.children)((child as THREE.Mesh).material as THREE.MeshBasicMaterial).opacity=opacity;}
  clearPaceNative(){this.paceNative.visible=false;this.paceNativeTextures.forEach(t=>t.dispose());this.paceNativeTextures=[];
    for(const child of this.paceNative.children){const material=(child as THREE.Mesh).material as THREE.MeshBasicMaterial;material.map=null;material.needsUpdate=true}
    this.paceSphere.visible=this.paceMaterial.uniforms.opacity.value>0&&!!this.paceMaterial.uniforms.map0.value;
  }
  clearPaceLayer(){
    this.paceBlendWindow=undefined;this.clearPaceNative();this.paceSphere.visible=false;
    this.paceMaterial.uniforms.map0.value=null;this.paceMaterial.uniforms.map1.value=null;
    this.paceMaterial.uniforms.opacity.value=0;
  }
  preset(name:string){const p:Record<string,[number,number,number]>={gulf:[-42,32,9.2],kuroshio:[150,32,9.2],agulhas:[29,-36,9.2],pacific:[-150,0,9.5],southern:[20,-52,10],global:[-35,15,11]};const [lon,lat,dist]=p[name]||p.gulf;const desired=lon*Math.PI/180;this.targetYaw=this.yaw+Math.atan2(Math.sin(desired-this.yaw),Math.cos(desired-this.yaw));this.targetPitch=lat*Math.PI/180;this.targetDistance=dist;}
  resetView(){this.preset('gulf');}
  private target(side:number){return new THREE.WebGLRenderTarget(side,side,{type:THREE.FloatType,format:THREE.RGBAFormat,magFilter:THREE.NearestFilter,minFilter:THREE.NearestFilter,depthBuffer:false,stencilBuffer:false});}
  private resetParticles(warm=false){
    if(!this.manifest)return;
    this.side=Math.ceil(Math.sqrt(this.options.density));
    this.historySegments=this.options.density>262144?8:this.options.density>65536?12:24;
    this.stateTargets.forEach(t=>t.dispose());this.histories.forEach(t=>t.dispose());const oldGeometry=this.trails[0]?.geometry;this.trails.forEach(t=>{this.globe.remove(t);(t.material as THREE.Material).dispose();});oldGeometry?.dispose();
    if(this.heads){this.globe.remove(this.heads);this.heads.geometry.dispose();(this.heads.material as THREE.Material).dispose();this.heads=undefined}
    this.stateTargets=[this.target(this.side),this.target(this.side)];this.histories=Array.from({length:this.historySegments+1},()=>this.target(this.side));this.trails=[];this.head=0;this.tick=0;this.historySeconds=0;
    const initial=new Float32Array(this.side*this.side*4),g=this.manifest.grid!;
    const periodic=g.width*g.dlon>359;
    for(let i=0;i<this.side*this.side;i++){initial[i*4]=periodic?seeded(i+3)*360:g.lon0+seeded(i+3)*(g.width-1)*g.dlon;initial[i*4+1]=periodic?Math.asin(seeded(i+17)*1.96-.98)*180/Math.PI:g.lat0+seeded(i+17)*(g.height-1)*g.dlat;initial[i*4+2]=seeded(i+31)*86400*8;initial[i*4+3]=-1;}
    const seed=new THREE.DataTexture(initial,this.side,this.side,THREE.RGBAFormat,THREE.FloatType);seed.needsUpdate=true;
    this.copyMaterial.uniforms.state.value=seed;this.pass(this.copyMaterial,this.stateTargets[0]);seed.dispose();
    this.clearHistory();
    const geom=new THREE.InstancedBufferGeometry();geom.setAttribute('position',new THREE.BufferAttribute(new Float32Array(6),3));geom.instanceCount=this.options.density>=1000000?this.options.density:Math.min(this.options.density,MAX_TRAIL_PARTICLES);
    for(let i=0;i<this.historySegments;i++){
      const material=new THREE.RawShaderMaterial({glslVersion:THREE.GLSL3,vertexShader:trailVertex,fragmentShader:trailFragment,
        uniforms:{older:{value:null},newer:{value:null},trailAlpha:{value:0},colorMode:{value:0}},
        transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,side:THREE.DoubleSide});
      const line=new THREE.LineSegments(geom,material);line.frustumCulled=false;line.renderOrder=2;this.globe.add(line);this.trails.push(line);
    }
    const headGeometry=new THREE.BufferGeometry();headGeometry.setAttribute('position',new THREE.BufferAttribute(new Float32Array(this.options.density*3),3));
    const headMaterial=new THREE.RawShaderMaterial({glslVersion:THREE.GLSL3,vertexShader:headVertex,fragmentShader:headFragment,
      uniforms:{state:{value:this.stateTargets[0].texture},colorMode:{value:this.options.colorMode==='temperature'?0:1},pointSize:{value:Math.min(devicePixelRatio,2)*2.4},headAlpha:{value:Math.min(innerWidth<700?.18:.4,.24*Math.sqrt(65536/this.options.density))}},
      transparent:true,depthWrite:false,blending:THREE.AdditiveBlending});
    this.heads=new THREE.Points(headGeometry,headMaterial);this.heads.frustumCulled=false;this.heads.renderOrder=3;this.globe.add(this.heads);
    if(warm)for(let i=0;i<this.historySegments;i++)this.step(this.options.trailHours?this.options.trailHours*3600/this.historySegments:21600);
  }
  private clearHistory(){if(!this.histories.length)return;this.copyMaterial.uniforms.state.value=this.stateTargets[0].texture;for(const h of this.histories)this.pass(this.copyMaterial,h);this.head=0;this.historySeconds=0;}
  private pass(material:THREE.RawShaderMaterial,target:THREE.WebGLRenderTarget){const prev=this.quad.material;this.quad.material=material;this.renderer.setRenderTarget(target); // Pass materials use NoBlending so alpha retains particle validity.
    this.renderer.render(this.passScene,this.passCamera);this.renderer.setRenderTarget(null);this.quad.material=prev;}
  private activatePair(a:number,b:number,field0:THREE.DataTexture,field1:THREE.DataTexture){
    if(!this.manifest||!this.cache||this.disposed)return;
    const key=`${a}:${b}`,mode=this.options.colorMode;
    this.field0=field0;this.field1=field1;this.fieldPair=key;this.surfaceModeLoaded=mode;
    this.updateFieldUniforms(this.surfaceMaterial.uniforms);
    this.sphere.material=this.surfaceMaterial;
    if(this.tick===0)for(let i=0;i<this.historySegments;i++)this.step(this.options.trailHours?this.options.trailHours*3600/this.historySegments:21600);
    if(this.pendingStepSeconds>0){this.step(this.pendingStepSeconds);this.pendingStepSeconds=0;}
    const cache=this.cache,limit=Math.min(b+4,this.manifest.snapshots.length-1),generation=++this.prefetchGeneration;
    void (async()=>{for(let next=b+1;next<=limit;next++){
      if(this.disposed||this.cache!==cache||generation!==this.prefetchGeneration)return;
      try{await cache.get(next)}catch{return}
    }})();
  }
  private async loadPair(){if(!this.manifest||!this.cache||this.loading)return;
    const [a,b]=timePair(this.manifest,this.simClock),key=`${a}:${b}`,mode=this.options.colorMode;if(key===this.fieldPair&&mode===this.surfaceModeLoaded)return;
    const ready0=this.cache.peek(a),ready1=this.cache.peek(b);
    if(ready0&&ready1){this.activatePair(a,b,ready0,ready1);return;}
    this.loading=true;this.onTime?.(this.simClock,true);
    try{const [field0,field1]=await Promise.all([this.cache.get(a),this.cache.get(b)]);
      if(this.manifest&&`${timePair(this.manifest,this.simClock).slice(0,2).join(':')}`===key&&this.options.colorMode===mode)
        this.activatePair(a,b,field0,field1);
    }
    catch(e){if(!this.disposed){console.error(e);this.options.playing=false;}}finally{this.loading=false;if(!this.disposed)this.onTime?.(this.simClock,false);}
  }
  private updateFieldUniforms(uniforms:Record<string,{value:any}>){if(!this.manifest?.grid)return;const g=this.manifest.grid;uniforms.field0.value=this.field0;uniforms.field1.value=this.field1;uniforms.grid.value.set(g.lon0,g.lat0,g.width,g.height);uniforms.gridStep.value.set(g.dlon,g.dlat);uniforms.periodicLon.value=g.width*g.dlon>359?1:0;uniforms.seedBounds.value.set(g.lon0,g.lat0,g.lon0+(g.width-1)*g.dlon,g.lat0+(g.height-1)*g.dlat);uniforms.blend.value=timePair(this.manifest,this.simClock)[2];}
  private advanceState(seconds:number){this.updateFieldUniforms(this.simMaterial.uniforms);this.simMaterial.uniforms.state.value=this.stateTargets[0].texture;this.simMaterial.uniforms.dt.value=seconds;this.simMaterial.uniforms.tick.value=++this.tick;this.simMaterial.uniforms.colorMode.value=this.options.colorMode==='temperature'?0:1;this.pass(this.simMaterial,this.stateTargets[1]);this.stateTargets.reverse();}
  private saveHistory(){this.head=(this.head+1)%this.histories.length;this.copyMaterial.uniforms.state.value=this.stateTargets[0].texture;this.pass(this.copyMaterial,this.histories[this.head]);}
  private step(seconds:number){
    if(!this.field0||!this.field1)return;
    if(!this.options.trailHours){this.advanceState(seconds);this.saveHistory();return;}
    const interval=this.options.trailHours*3600/this.historySegments;
    let remaining=seconds;
    while(remaining>1e-4){
      const dt=Math.min(remaining,interval-this.historySeconds,this.historySegments<24?21600:7200);
      this.advanceState(dt);remaining-=dt;this.historySeconds+=dt;
      if(this.historySeconds>=interval-1e-4){this.saveHistory();this.historySeconds=0;}
    }
  }
  async advanceFixed(seconds:number,orbitSeconds=0){
    if(!this.manifest)return;
    const end=new Date(this.manifest.snapshots.at(-1)!.time).valueOf(),target=this.simClock+seconds*1000;
    if(target>end)throw Error('Frame sequence exceeds the available model period');
    this.exportAccumulator+=seconds;
    while(this.exportAccumulator>=300){
      this.exportStepClock+=300000;this.simClock=this.exportStepClock;
      while(this.loading)await new Promise(r=>setTimeout(r,10));
      await this.loadPair();this.step(300);this.exportAccumulator-=300;
    }
    this.simClock=target;this.targetYaw+=orbitSeconds*.045;this.onTime?.(this.simClock,false);
  }
  captureReady(){return !!this.manifest&&!this.loading&&!!this.field0&&!!this.field1;}
  availableSeconds(){return this.manifest ? (new Date(this.manifest.snapshots.at(-1)!.time).valueOf()-this.simClock)/1000 : 0;}
  private animate=()=>{this.raf=requestAnimationFrame(this.animate);const elapsed=Math.min(this.clock.getDelta(),.1);
    if(this.options.autoOrbit&&this.pointers.size===0)this.targetYaw+=elapsed*(this.options.orbitSpeed??.045)*(this.options.orbitDirection??1);
    this.loadPair();
    if(this.options.playing&&this.manifest&&!this.loading&&this.field0&&this.field1){
      const times=modelTimes(this.manifest),end=times.at(-1)!;
      if(this.options.loop&&this.cache&&!this.loopPrefetched&&end-this.simClock<=4*86400_000){
        this.loopPrefetched=true;
        void Promise.all([this.cache.get(0),this.cache.get(1)]).catch(()=>{this.loopPrefetched=false});
      }
      const seconds=elapsed*this.options.speed*86400;
      if(this.simClock+seconds*1000>=end){
        if(this.options.loop){
          // Keep particle positions and trails through the date wrap. Reallocating
          // every render target here caused a visible flash in dense scenes.
          this.prefetchGeneration++;this.simClock=times[0];this.exportStepClock=this.simClock;
          this.pendingStepSeconds=0;this.fieldPair='';this.loopPrefetched=false;this.loadPair();
          this.onTime?.(this.simClock,this.loading);
        }
        else{this.simClock=end;this.options.playing=false;this.onPlaybackEnd?.();}
      }
      else{
        const next=this.simClock+seconds*1000;
        const [a,b]=timePair(this.manifest,next);
        if(`${a}:${b}`!==this.fieldPair){
          const before=Math.max(0,Math.min(seconds,(times[a]-this.simClock)/1000));
          if(before>0)this.step(before);
          this.pendingStepSeconds=seconds-before;
          this.simClock=next;
          const ready0=this.cache?.peek(a),ready1=this.cache?.peek(b);
          if(ready0&&ready1)this.activatePair(a,b,ready0,ready1);
          else this.loadPair();
        }
        else{this.simClock=next;this.step(seconds);}
      }
      if(performance.now()-this.lastTimeNotification>=100){this.lastTimeNotification=performance.now();this.onTime?.(this.simClock,false);}
    }
    if(!this.showGlobe)return;
    const ease=1-Math.exp(-elapsed*3);
    this.yaw+=(this.targetYaw-this.yaw)*ease;this.pitch+=(this.targetPitch-this.pitch)*ease;this.distance+=(this.targetDistance-this.distance)*ease;
    if(Math.abs(this.yaw)>Math.PI*4){const turns=Math.trunc(this.yaw/(Math.PI*2));this.yaw-=turns*Math.PI*2;this.targetYaw-=turns*Math.PI*2;}
    const cp=Math.cos(this.pitch);this.camera.position.set(this.distance*cp*Math.sin(this.yaw),this.distance*Math.sin(this.pitch),this.distance*cp*Math.cos(this.yaw));this.camera.lookAt(0,0,0);
    const zoomFraction=THREE.MathUtils.clamp((11-this.distance)/7.5,0,1);
    const traceGain=THREE.MathUtils.clamp((this.options.traceBrightness??1)*(1+1.2*zoomFraction),.25,3.5);
    for(let i=0;i<this.trails.length;i++){
      const line=this.trails[i],u=(line.material as THREE.RawShaderMaterial).uniforms;
      if(this.options.trailHours){u.newer.value=i===0?this.stateTargets[0].texture:this.histories[(this.head-i+1+this.histories.length)%this.histories.length].texture;u.older.value=this.histories[(this.head-i+this.histories.length)%this.histories.length].texture;}
      else{u.newer.value=this.histories[(this.head-i+this.histories.length)%this.histories.length].texture;u.older.value=this.histories[(this.head-i-1+this.histories.length)%this.histories.length].texture;}
      const visibleSegments=Math.min(this.options.trailLength,this.historySegments);
      const densityOpacity=this.options.density>=1000000?Math.sqrt(MAX_TRAIL_PARTICLES/this.options.density):1;
      // A segment shifts to the next history slot at each sampling boundary.
      // Fade by its fractional age so that shift does not change its opacity.
      const phase=this.options.trailHours?this.historySeconds/(this.options.trailHours*3600/this.historySegments):0;
      u.trailAlpha.value=i<visibleSegments&&this.field0?Math.min(.95,Math.pow(Math.max(0,1-(i+phase)/Math.max(1,visibleSegments)),1.4)*.68*densityOpacity*traceGain):0;
      u.colorMode.value=this.options.colorMode==='temperature'?0:1;
      line.visible=!!this.field0&&i<this.options.trailLength;
    }
    if(this.heads){const material=this.heads.material as THREE.RawShaderMaterial;material.uniforms.state.value=this.stateTargets[0].texture;material.uniforms.colorMode.value=this.options.colorMode==='temperature'?0:1;const baseHeadAlpha=Math.min(innerWidth<700?.18:.4,.24*Math.sqrt(65536/this.options.density));material.uniforms.headAlpha.value=Math.min(.95,baseHeadAlpha*traceGain);this.heads.visible=!!this.field0;}
    if(this.sphere.material===this.surfaceMaterial&&this.manifest)this.surfaceMaterial.uniforms.blend.value=timePair(this.manifest,this.simClock)[2];
    this.updatePaceTransition();
    this.renderer.render(this.scene,this.camera);
  };
  private attachControls(){const c=this.canvas;
    c.addEventListener('pointerdown',e=>{const point={x:e.clientX,y:e.clientY};this.pointers.set(e.pointerId,point);this.pointerStarts.set(e.pointerId,point);c.setPointerCapture(e.pointerId)},{signal:this.eventController.signal});
    const release=(e:PointerEvent)=>{const start=this.pointerStarts.get(e.pointerId);this.pointers.delete(e.pointerId);this.pointerStarts.delete(e.pointerId);
      if(e.type==='pointerup'&&start&&Math.hypot(start.x-e.clientX,start.y-e.clientY)<5&&this.onPick){
        const rect=c.getBoundingClientRect(),pointer=new THREE.Vector2((e.clientX-rect.left)/rect.width*2-1,1-(e.clientY-rect.top)/rect.height*2);
        const ray=new THREE.Raycaster();ray.setFromCamera(pointer,this.camera);const hit=ray.intersectObject(this.sphere)[0];
        if(hit){const p=hit.point.normalize();this.onPick(Math.atan2(p.x,p.z)*180/Math.PI,Math.asin(p.y)*180/Math.PI)}
      }
    };
    c.addEventListener('pointerup',release,{signal:this.eventController.signal});c.addEventListener('pointercancel',release,{signal:this.eventController.signal});
    c.addEventListener('pointermove',e=>{
      const old=this.pointers.get(e.pointerId);if(!old)return;
      if(this.pointers.size===1){this.targetYaw-=(e.clientX-old.x)*.006;this.targetPitch=Math.max(-1.35,Math.min(1.35,this.targetPitch+(e.clientY-old.y)*.006));}
      else if(this.pointers.size===2){
        const other=[...this.pointers].find(([id])=>id!==e.pointerId)![1];
        const before=Math.hypot(old.x-other.x,old.y-other.y),after=Math.hypot(e.clientX-other.x,e.clientY-other.y);
        if(before>0&&after>0)this.targetDistance=Math.max(3.5,Math.min(13,this.targetDistance*before/after));
      }
      this.pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
    },{signal:this.eventController.signal});
    c.addEventListener('wheel',e=>{e.preventDefault();this.targetDistance=Math.max(3.5,Math.min(13,this.targetDistance*Math.exp(e.deltaY*.001)));},{passive:false,signal:this.eventController.signal});}
  private resize(){const w=this.canvas.clientWidth,h=this.canvas.clientHeight;if(!w||!h)return;this.renderer.setSize(w,h,false);this.camera.aspect=w/h;this.camera.updateProjectionMatrix();}
  screenshot(showOverlay=true){
    const w=this.canvas.clientWidth,h=this.canvas.clientHeight,old=this.renderer.getPixelRatio();
    const ratio=Math.max(old,Math.min(old*2,4096/Math.max(w,h),this.renderer.capabilities.maxTextureSize/Math.max(w,h)));
    this.renderer.setPixelRatio(ratio);this.renderer.setSize(w,h,false);this.renderer.render(this.scene,this.camera);
    const image=document.createElement('canvas');image.width=this.canvas.width;image.height=this.canvas.height;
    const ctx=image.getContext('2d')!;ctx.drawImage(this.canvas,0,0);
    this.renderer.setPixelRatio(old);this.renderer.setSize(w,h,false);this.renderer.render(this.scene,this.camera);
    if(showOverlay&&this.manifest){
      const scale=image.width/1920;
      ctx.fillStyle='#e8f7fa';ctx.font=`${Math.max(18,42*scale)}px Space Grotesk, sans-serif`;
      const date=new Intl.DateTimeFormat('en-US',{year:'numeric',month:'long',day:'numeric',timeZone:'UTC'}).format(new Date(this.simClock));
      ctx.fillText(date,40*scale,98*scale);
      const bar=ctx.createLinearGradient(image.width-310*scale,0,image.width-40*scale,0);
      if(this.options.colorMode==='speed'){bar.addColorStop(0,'#0b235b');bar.addColorStop(.5,'#528bc8');bar.addColorStop(1,'#f8fbf8')}
      else{bar.addColorStop(0,'#0e41b5');bar.addColorStop(.33,'#21d1ed');bar.addColorStop(.68,'#ffe05c');bar.addColorStop(1,'#ef3728')}
      ctx.fillStyle=bar;ctx.fillRect(image.width-310*scale,66*scale,270*scale,6*scale);
      ctx.fillStyle='#b4cbd1';ctx.font=`${Math.max(12,18*scale)}px DM Sans, sans-serif`;
      ctx.fillText(this.options.colorMode==='temperature'?'−2 °C                   14 °C                   30+ °C':'0 m/s                   0.75 m/s                   1.5+ m/s',image.width-310*scale,98*scale);
      ctx.fillText('ECCO2 · MODEL ESTIMATE CONSTRAINED BY OBSERVATIONS',40*scale,image.height-28*scale);
    }
    const a=document.createElement('a');a.download='ocean-currents.png';a.href=image.toDataURL('image/png');document.body.appendChild(a);a.click();a.remove();
    return {width:image.width,height:image.height};
  }
  dispose(){
    this.disposed=true;cancelAnimationFrame(this.raf);this.observer.disconnect();this.eventController.abort();this.cache?.dispose();
    this.stateTargets.forEach(t=>t.dispose());this.histories.forEach(t=>t.dispose());
    const geometry=this.trails[0]?.geometry;this.trails.forEach(line=>(line.material as THREE.Material).dispose());geometry?.dispose();
    this.heads?.geometry.dispose();if(this.heads)(this.heads.material as THREE.Material).dispose();
    this.clearPaceNative();for(const child of this.paceNative.children){(child as THREE.Mesh).geometry.dispose();((child as THREE.Mesh).material as THREE.Material).dispose()}
    this.landMap?.dispose();this.sphere.geometry.dispose();this.baseMaterial.dispose();this.surfaceMaterial.dispose();
    for(const child of this.globe.children){if(child instanceof THREE.Mesh&&child!==this.sphere){child.geometry.dispose();(child.material as THREE.Material).dispose()}}
    this.quad.geometry.dispose();this.simMaterial.dispose();this.copyMaterial.dispose();this.renderer.dispose();
  }
}
