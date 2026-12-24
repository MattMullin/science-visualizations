import {osprey,nearest,downloadGrid,polycam} from './regional.js'
import {levels} from './levels.js'
import * as T from './vendor/three.module.min.js'
import {MeshoptDecoder as D} from './vendor/decode.js'

async function geometry(name){
  const micro=name==='centimetre'||name==='osprey'
  const res=name==='osprey'?await fetch('osprey/centimetre.bin'):micro?await fetch('nightingale/centimetre.bin'):await fetch('data/'+name+'.bin')
  if(!res.ok)throw Error('Unable to load '+name)
  const buffer=await res.arrayBuffer()
  const [nv,ni,end,scale]=new Uint32Array(buffer,0,4)
  const v=new Int16Array(nv*4), i=new Uint32Array(micro?6000000:ni)
  await D.ready
  D.decodeVertexBuffer(new Uint8Array(v.buffer),nv,8,new Uint8Array(buffer,16,end))
  if(micro){
    if(nv!==1002001||ni!==0||scale!==20)throw Error('Unexpected SPO grid dimensions')
    for(let y=0,k=0;y<1000;y++)for(let j=y*1001;j<y*1001+1000;j++){
      i[k++]=j;i[k++]=j+1001;i[k++]=j+1
      i[k++]=j+1;i[k++]=j+1001;i[k++]=j+1002
    }
  }else D.decodeIndexBuffer(new Uint8Array(i.buffer),ni,4,new Uint8Array(buffer,16+end))
  const xyz=new Float32Array(nv*3)
  for(let k=0;k<nv;k++)for(let j=0;j<3;j++)xyz[k*3+j]=v[k*4+j]*(.01/scale)
  const g=new T.BufferGeometry()
  g.setIndex(new T.BufferAttribute(i,1))
  g.setAttribute('position',new T.BufferAttribute(xyz,3))
  if(micro){
    const uv=new Float32Array(nv*2)
    for(let j=0;j<nv;j++){
      uv[2*j]=((j%1001)*3+.5)/3001
      uv[2*j+1]=(Math.floor(j/1001)*3+.5)/3001
    }
    g.setAttribute('uv',new T.BufferAttribute(uv,2))
  }
  g.computeVertexNormals()
  g.computeBoundingSphere()
  return g
}

const vertexShader=`
varying vec3 P,N;
varying vec2 gridUV;
void main(){
  P=position; N=normal; gridUV=uv;
  gl_Position=projectionMatrix * modelViewMatrix * vec4(P,1.);
}`
const fragmentShader=`
uniform sampler2D relief,photoMap;
uniform bool usePhoto,regional;
uniform vec4 photoWindow;
uniform highp sampler2DShadow depths;
uniform vec3 sun,viewDir;
uniform mat4 lightMatrix;
uniform float pixel,extent;
uniform bool localTile,elevation;
uniform vec3 tileOrigin;
uniform float referenceRadius;
uniform vec2 heightRange;
uniform vec3 ramp[11];
vec3 elevationColor(float height){
  float v=10.*clamp((height-heightRange.x)/(heightRange.y-heightRange.x),0.,1.);
  int j=min(int(v),9);
  return mix(ramp[j],ramp[j+1],v-float(j));
}
varying vec3 P,N;
varying vec2 gridUV;

float visibility(vec3 p,vec3 normal){
  vec3 a=(lightMatrix*vec4(p+normal*pixel*1.6,1.)).xyz*.5+.5;
  float lit=0.;
  for(int i=-1;i<=1;i++)for(int j=-1;j<=1;j++){
    lit+=texture(depths,vec3(a.xy+vec2(float(i),float(j))*pixel/(extent*1.26666667),a.z-pixel/1100.));
  }
  return lit/9.;
}
void main(){
  vec3 base=normalize(N),n=base;
  float cavity=1.;
  if(!localTile){
  vec3 radial=normalize(P);
  vec2 uv=vec2(atan(P.y,P.x)*.159154943+.5,asin(clamp(radial.z,-1.,1.))*.318309886+.5);
  vec2 dx=dFdx(uv),dy=dFdy(uv);
  dx.x-=floor(dx.x+.5); dy.x-=floor(dy.x+.5);
  vec3 mapped=textureGrad(relief,uv,dx,dy).xyz*2.-1.;
  float detail=smoothstep(.03,.52,dot(base,radial))*smoothstep(.0,.48,dot(base,mapped));
  n=normalize(mix(base,normalize(mapped),.91*detail));
  cavity=mix(.81,clamp(length(mapped)*1.11,.35,1.),detail);
  }
  float mu=clamp(dot(n,sun),0.,1.);
  float facing=clamp(dot(n,viewDir),0.,1.);
  float light=visibility(P,base);
  float diffuse=mix(mu,mu/(.54+.77*facing),.42);
  vec3 direct=vec3(1.,.966,.906)*.93*diffuse*light;
  vec3 bounce=vec3(.013,.017,.024)*(.39+.61*max(0.,dot(n,normalize(viewDir-.75*sun))));
  vec3 color=(direct+bounce)*cavity*cavity;
  vec3 display=pow(color,vec3(.48));
  if(elevation){
    float height=length(localTile?P+tileOrigin:P)-referenceRadius;
    // Retain the palette on the night side. Broad fill reveals slope detail.
    float fill=max(0.,dot(n,normalize(viewDir-.44*sun)));
    float shade=(.60+.27*fill+.41*mu*light)*mix(.72,1.,cavity);
    display=elevationColor(height)*shade;
  }
  if(usePhoto && !elevation){
    vec2 q=gridUV;
    if(regional){
      vec3 unitPos=normalize(P+tileOrigin);
      vec2 ll=vec2(atan(unitPos.y,unitPos.x)*.159154943,.5-asin(clamp(unitPos.z,-1.,1.))*.318309886);
      vec2 d=ll-photoWindow.xy;
      d.x-=floor(d.x+.5);
      q=d*photoWindow.zw+.5;
    }
    float value=texture2D(photoMap,q).r;
    if(regional){
      float edge=max(abs(q.x-.5),abs(q.y-.5));
      // Black in the mosaic is usually shadow. Do not replace it with sunlit rock.
      float visible=1.-smoothstep(.475,.5,edge);
      if(abs(normalize(P+tileOrigin).z)>.987)visible*=smoothstep(.001,.045,value);
      display=mix(display,vec3(.025+value*.975),visible);
    }else{
      display=mix(display,vec3(value),smoothstep(.015,.06,value));
    }
  }
  gl_FragColor=vec4(display,1.);
}`

// Meshopt orders neighbouring faces together. One bounds check per block
// keeps the single marker sightline cheap, including on the 2M-face tile.
function terrainQueries(g,offset,point={lon:41.8,lat:55.9}){
  const pos=g.attributes.position, idx=g.index.array, blocks=[], step=384*3
  const a=new T.Vector3(),b=a.clone(),c=a.clone(),hit=a.clone()
  for(let i=0;i<idx.length;i+=step){
    const box=new T.Box3(), end=Math.min(idx.length,i+step)
    for(let j=i;j<end;j++)box.expandByPoint(a.fromBufferAttribute(pos,idx[j]))
    blocks.push({box,i,end})
  }
  function first(ray,any=false){
    let best=Infinity
    for(const {box,i,end} of blocks){
      if(!ray.intersectsBox(box))continue
      for(let j=i;j<end;j+=3){
        a.fromBufferAttribute(pos,idx[j])
        b.fromBufferAttribute(pos,idx[j+1])
        c.fromBufferAttribute(pos,idx[j+2])
        if(ray.intersectTriangle(a,b,c,false,hit)){
          if(any)return true
          best=Math.min(best,ray.origin.distanceToSquared(hit))
        }
      }
    }
    return any?false:Number.isFinite(best)?ray.at(Math.sqrt(best),new T.Vector3()):null
  }
  // Mission coordinates rounded to a tenth of a degree, east positive.
  const lon=point.lon*Math.PI/180,lat=point.lat*Math.PI/180
  const out=new T.Vector3(Math.cos(lat)*Math.cos(lon),Math.cos(lat)*Math.sin(lon),Math.sin(lat))
  const origin=out.clone().multiplyScalar(400).sub(offset)
  const site=first(new T.Ray(origin,out.clone().negate()))
  if(!site)throw Error('Sampling coordinates outside mesh')
  const sight=new T.Ray()
  return {site,visible(dir){
    if(out.dot(dir)<=0)return false
    sight.origin.copy(site).addScaledVector(dir,.003)
    sight.direction.copy(dir)
    return !first(sight,true)
  }}
}

export async function createSurface(canvas,mobile){
  const gl=new T.WebGLRenderer({canvas,antialias:true,alpha:false,powerPreference:'high-performance'})
  gl.setClearColor(0x07090c)
  const [geo,texture]=await Promise.all([geometry(mobile?'mobile':'detail'),
    new T.TextureLoader().loadAsync(mobile?'data/small.jpg':'data/relief.jpg')])
  texture.wrapS=T.RepeatWrapping
  texture.anisotropy=Math.min(4,gl.capabilities.getMaxAnisotropy())
  const scene=new T.Scene(),cam=new T.OrthographicCamera(-1,1,1,-1,100,1500)
  const lamp=new T.OrthographicCamera(-300,300,300,-300,100,800)
  const size=Math.min(gl.capabilities.maxTextureSize,mobile?1536:3072)
  const target=new T.WebGLRenderTarget(size,size,{depthTexture:new T.DepthTexture(size,size)})
  target.depthTexture.compareFunction=T.LessEqualCompare
  target.depthTexture.magFilter=target.depthTexture.minFilter=T.LinearFilter
  const depthMat=new T.MeshDepthMaterial({side:T.DoubleSide})
  depthMat.colorWrite=false
  const sun=new T.Vector3(),dir=new T.Vector3(),lightMatrix=new T.Matrix4()
  const tileOrigin=new T.Vector3(...levels.origin)
  const uniforms={
    regional:{value:false},photoWindow:{value:new T.Vector4()},photoMap:{value:texture},usePhoto:{value:false},elevation:{value:false},tileOrigin:{value:tileOrigin},referenceRadius:{value:levels.radius},
    heightRange:{value:new T.Vector2(...levels.globalRange)},
    ramp:{value:levels.palette.map(hex=>new T.Color(hex).convertLinearToSRGB())},
    localTile:{value:false},extent:{value:600},sun:{value:sun},viewDir:{value:dir},relief:{value:texture},
    depths:{value:target.depthTexture},pixel:{value:600/size},lightMatrix:{value:lightMatrix}}
  const rock=new T.Mesh(geo,new T.ShaderMaterial({vertexShader,fragmentShader,uniforms}))
  scene.add(rock)
  const east=new T.Vector3(),north=new T.Vector3(),last=new T.Vector3()
  const rad=Math.PI/180
  const globe={geometry:geo,query:terrainQueries(geo,new T.Vector3())}
  const backup=terrainQueries(geo,new T.Vector3(),osprey)
  let current=globe
  const tiles={},pending={}
  let region=null
  async function loadRegion(point,signal){
    for(const key of nearest(point)){
      if(signal.aborted)return
      const {xyz,origin}=await downloadGrid(key,signal)
      if(signal.aborted)return
      const idx=new Uint32Array(6000000)
      for(let y=0,k=0;y<1000;y++)for(let j=y*1001;j<y*1001+1000;j++){
        idx[k++]=j;idx[k++]=j+1001;idx[k++]=j+1
        idx[k++]=j+1;idx[k++]=j+1001;idx[k++]=j+1002
      }
      const g=new T.BufferGeometry()
      g.setIndex(new T.BufferAttribute(idx,1))
      g.setAttribute('position',new T.BufferAttribute(xyz,3))
      const offset=new T.Vector3(...origin)
      let query
      try{query=terrainQueries(g,offset,point)}catch{g.dispose();continue}
      g.computeVertexNormals()
      g.computeBoundingSphere()
      region?.geometry.dispose();region?.photo?.dispose()
      region={geometry:g,query,offset}
      const level=query.site.clone().add(offset).length()-levels.radius
      return {id:key.id,range:[Math.floor(level)-7,Math.floor(level)+8]}
    }
    throw Error('No terrain intersection')
  }
  async function loadImage(point){
    if(region?.photo)return
    const target=region
    const layer=await polycam(point)
    if(region!==target)return
    const tex=new T.CanvasTexture(layer.canvas)
    tex.flipY=false;tex.anisotropy=Math.min(4,gl.capabilities.getMaxAnisotropy())
    target.photo=tex
    uniforms.photoWindow.value.fromArray(layer.window)
  }
  async function loadTile(full=false,micro=false,other=false){
    const name=other?'osprey':micro?'centimetre':full?'full':mobile?'compact':'local'
    if(!pending[name])pending[name]=Promise.all([geometry(name),other?new T.TextureLoader().loadAsync('osprey/polycam.webp'):micro?new T.TextureLoader().loadAsync('nightingale/polycam.webp'):null]).then(([g,photo])=>{
      if(photo){
        photo.flipY=false
        photo.anisotropy=Math.min(4,gl.capabilities.getMaxAnisotropy())
        photo.needsUpdate=true
      }
      const offset=new T.Vector3(...(other?osprey.origin:levels.origin))
      tiles[name]={geometry:g,query:terrainQueries(g,offset,other?osprey:undefined),offset,photo}
    }).catch(err=>{delete pending[name];throw err})
    await pending[name]
  }
  function marker(other=false){
    const query=other?backup:current.query
    const p=query.site.clone().project(cam)
    if(Math.abs(p.x)>1 || Math.abs(p.y)>1 || !query.visible(dir))return null
    return {x:(1+p.x)*canvas.clientWidth/2,y:(1-p.y)*canvas.clientHeight/2}
  }
  function draw(s,w,h,unit){
    uniforms.elevation.value=!!s.elevation
    uniforms.usePhoto.value=!!((s.micro||s.region)&&s.photo)
    uniforms.regional.value=!!s.region
    uniforms.heightRange.value.fromArray(s.range|| (s.micro?[-26,-21]:s.tile?levels.tileRange:levels.globalRange))
    const next=s.region?region:s.tile?tiles[s.osprey?'osprey':s.micro?'centimetre':s.full?'full':mobile?'compact':'local']:globe
    uniforms.photoMap.value=next.photo||texture
    if(current!==next){
      if(next.offset)tileOrigin.copy(next.offset)
      current=next
      rock.geometry=current.geometry
      uniforms.localTile.value=!!s.tile
      const radius=s.micro?12:s.tile?65:300
      uniforms.extent.value=2*radius
      uniforms.pixel.value=2*radius/size
      lamp.left=lamp.bottom=-radius;lamp.right=lamp.top=radius
      lamp.updateProjectionMatrix()
      last.set(0,0,0)
    }
    const W=Math.round(w*Math.min(devicePixelRatio,mobile?1.8:2)),H=Math.round(h*Math.min(devicePixelRatio,mobile?1.8:2))
    if(canvas.width!==W||canvas.height!==H)gl.setSize(W,H,false)
    const a=s.lon*rad,b=s.lat*rad
    dir.set(Math.cos(b)*Math.cos(a),Math.cos(b)*Math.sin(a),Math.sin(b))
    east.set(-Math.sin(a),Math.cos(a),0)
    north.crossVectors(dir,east)
    cam.position.copy(dir).multiplyScalar(800)
    cam.up.copy(north)
    if(s.tile){
      cam.position.add(current.query.site)
      cam.lookAt(current.query.site)
    }else cam.lookAt(0,0,0)
    cam.left=s.x-w*unit/2;cam.right=s.x+w*unit/2
    cam.bottom=s.y-h*unit/2;cam.top=s.y+h*unit/2
    cam.updateProjectionMatrix()
    sun.copy(dir).multiplyScalar(.42).addScaledVector(east,s.side*.85).addScaledVector(north,.52).normalize()
    if(last.distanceToSquared(sun)>1e-12){
      lamp.position.copy(sun).multiplyScalar(450)
      lamp.up.set(0,0,1);lamp.lookAt(0,0,0)
      scene.overrideMaterial=depthMat
      gl.setRenderTarget(target);gl.render(scene,lamp)
      lightMatrix.multiplyMatrices(lamp.projectionMatrix,lamp.matrixWorldInverse)
      gl.setRenderTarget(null);scene.overrideMaterial=null
      last.copy(sun)
    }
    gl.render(scene,cam)
  }
  // Only pick on deliberate taps, avoiding per-frame intersection tests.
  const ray=new T.Raycaster()
  function sample(x,y){
    ray.setFromCamera(new T.Vector2(x*2/canvas.clientWidth-1,1-y*2/canvas.clientHeight),cam)
    const hit=ray.intersectObject(rock,false)[0]
    if(!hit)return null
    const p=hit.point
    if(uniforms.localTile.value)p.add(tileOrigin)
    const radius=p.length()
    return {height:radius-levels.radius,radius,lat:Math.asin(p.z/radius)/rad,lon:(Math.atan2(p.y,p.x)/rad+360)%360}
  }
  return {draw,loadTile,loadRegion,loadImage,sample,marker}
}
