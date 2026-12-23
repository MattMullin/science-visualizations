import * as T from 'three'
import {RoundedBoxGeometry} from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
// GLB +X port, +Z forward, -Y nadir. EFU-6 is the third aft site from Kibo.
export const mount = new T.Vector3(16.81868,-1.907,14.44)
export function payload(scene){
 const body=new T.Group(); body.position.copy(mount);scene.add(body)
 const mat=(color,m=.2,r=.5)=>new T.MeshStandardMaterial({color,metalness:m,roughness:r})
 const foil=mat(0xffb44c,.35,.29),white=mat(0xe1e1da,.08,.69),silver=mat(0xa9b3c1,.54,.36),dark=mat(0x121820),rim=mat(0x51585e,.51,.35),mirror=mat(0x779bb9,.46,.16)
 // Shallow wrinkles on the blanket with a seeded multiscale bump field.
 let seed=821;const rand=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296)
 const cv=document.createElement('canvas');cv.width=cv.height=512;const ctx=cv.getContext('2d')
 ctx.fillStyle='#888';ctx.fillRect(0,0,512,512)
 for(let i=0;i<2700;i++){
  const x=rand()*512,y=rand()*512
  ctx.fillStyle=rand()>.5?'#ffffff15':'#00000015';ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x+rand()*70-35,y+rand()*70-35);ctx.lineTo(x+rand()*20,y+rand()*20);ctx.fill()
 }
 for(const m of [foil,white]){m.bumpMap=new T.CanvasTexture(cv);m.bumpScale=m===foil?.012:.004}
 function add(g,m,x,y,z){const o=new T.Mesh(g,m);o.position.set(x,y,z);body.add(o);o.castShadow=o.receiveShadow=true;return o}
 const box=(x,y,z,w,h,d,m,b=.003)=>add(b?new RoundedBoxGeometry(w,h,d,2,b):new T.BoxGeometry(w,h,d),m,x,y,z)
 const cyl=(x,y,z,r,h,m)=>add(new T.CylinderGeometry(r,r,h,64),m,x,y,z)
 const ring=(x,y,z,r,t,m)=>{const o=add(new T.TorusGeometry(r,t,10,80),m,x,y,z);o.rotation.x=Math.PI/2;return o}
 box(0,0,0,1.13,1.24,2.02,foil,.04)
 for(const side of [-1,1]){
  for(let i=0;i<3;i++)box(side*.565,.014,(i-1)*.658,.034,1.189,.65,white,.014)
  for(let i=0;i<9;i++)for(const h of [-.53,.55])box(side*.585,h,(i-4)*.216,.014,.038,.08,silver)
  box(side*.561,-.594,0,.055,.044,1.99,silver)
  box(side*.466,-.635,.53,.12,.048,.8,white)
  for(let i=0;i<6;i++)cyl(side*.476,-.665,.24+i*.12,.012,.008,rim)
 }
 box(0,.625,0,1.115,.04,1.992,white,.018)
 box(0,0,-1.01,1.116,1.205,.04,white,.019)
 for(let i=0;i<3;i++)box(0,-.604+i*.596,-1.035,1.07,.012,.009,silver)
 for(const x of [-.54,.54])box(x,0,-1.034,.016,1.17,.01,silver)
 cyl(0,.66,.415,.235,.053,silver);cyl(0,.73,.415,.044,.12,rim)
 for(let i=0;i<3;i++){let o=box(0,.766,.415,.3,.018,.018,silver);o.rotation.y=i*Math.PI/3}
 for(const side of [-1,1]){
  box(side*.328,.674,-.63,.21,.11,.248,silver)
  box(side*.328,.735,-.63,.18,.015,.215,dark)
 }
 cyl(0,0,1.07,.385,.16,rim).rotation.x=Math.PI/2
 const z=-.342
 cyl(0,-.652,z,.49,.061,silver);cyl(0,-.688,z,.459,.038,dark)
 ring(0,-.725,z,.444,.023,foil);ring(0,-.748,z,.412,.012,silver)
 cyl(0,-.714,z,.4,.012,mirror)
 for(const r of [.16,.26,.35,.392])ring(0,-.725,z,r,.004,rim)
 for(let i=0;i<3;i++){
  const a=i*Math.PI*2/3
  box(.21*Math.cos(a),-.777,z-.21*Math.sin(a),.431,.041,.017,silver).rotation.y=a
 }
 cyl(0,-.798,z,.106,.15,rim);cyl(0,-.884,z,.087,.024,foil);cyl(0,-.897,z,.063,.01,dark)
 for(let i=0;i<24;i++){let a=i*Math.PI/12;cyl(.478*Math.cos(a),-.691,z+.478*Math.sin(a),.008,.022,rim)}
 const ports=[[-.417,-.79],[.417,-.79],[-.23,.407],[.23,.407]]
 for(const [x,p] of ports){
  cyl(x,-.694,p,.108,.143,silver);ring(x,-.76,p,.09,.012,foil)
  cyl(x,-.776,p,.077,.042,dark);cyl(x,-.8,p,.056,.012,mirror)
 }
 for(let j=0;j<7;j++)box(0,-.656,.668+j*.044,.62,.034,.024,silver)
 return ports.map(([x,p])=>mount.clone().add(new T.Vector3(x,-.81,p)))
}
