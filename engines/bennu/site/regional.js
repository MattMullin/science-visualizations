import {catalog} from './catalog.js'
export const osprey={lat:11.622318,lon:88.630783,origin:[6.073360797017813,254.09600138664246,52.276499569416046]}
const rad=Math.PI/180
function normal(lat,lon){
 return [Math.cos(lat*rad)*Math.cos(lon*rad),Math.cos(lat*rad)*Math.sin(lon*rad),Math.sin(lat*rad)]
}
export function distance(a,b){
 const A=normal(a.lat,a.lon),B=normal(b.lat,b.lon)
 return 245*Math.hypot(A[0]-B[0],A[1]-B[1],A[2]-B[2])
}
const entries=catalog.map(id=>({id,lat:Number(id.slice(1,5))*(id[5]==='s'?-.01:.01),lon:Number(id.slice(6))*.01}))
export function nearest(point){
 return entries.map(tile=>({tile,d:distance(point,tile)})).sort((a,b)=>a.d-b.d).slice(0,3).map(x=>x.tile)
}
export async function downloadGrid(key,signal){
 const res=await fetch('/bennu/terrain/'+key.id,{signal})
 if(!res.ok||!res.body)throw Error('OLA archive unavailable')
 const buf=await new Response(res.body.pipeThrough(new DecompressionStream('deflate'))).arrayBuffer()
 const count=1002001
 if(buf.byteLength!==12+count*6)throw Error('Invalid grid')
 const origin=Array.from(new Int32Array(buf,0,3),v=>v/500)
 const delta=new Int16Array(buf,12)
 const xyz=new Float32Array(count*3)
 for(let a=0;a<3;a++){
   let x=0
   for(let j=0;j<count;j++){
     x+=delta[a*count+j]
     xyz[3*j+a]=x/500
   }
 }
 if(Math.abs(Math.hypot(...origin)-245)>70)throw Error('Invalid grid origin')
 return {xyz,origin}
}
// Assemble only the 102.4 m equatorial window surrounding this view.
// Source rows run north to south. Wrap the date line without adding fake polar pixels.
export async function polycam(point){
 const size=2048,w=31417,h=15709,t=1964
 const x0=Math.floor((point.lon%360+360)%360/360*w)-size/2
 const y0=Math.floor((90-point.lat)/180*h)-size/2
 const canvas=document.createElement('canvas');canvas.width=canvas.height=size
 const c=canvas.getContext('2d'),pending=[]
 c.fillStyle='black';c.fillRect(0,0,size,size)
 for(const wrap of [-w,0,w])for(let j=0;j<8;j++)for(let i=0;i<16;i++){
   const x=wrap+i*t-x0,y=j*t-y0
   if(x>=size||x+t<=0||y>=size||y+t<=0)continue
   const img=new Image()
   img.src='atlas/'+(j*16+i)+'.webp'
   pending.push(img.decode().then(()=>{
      const width=Math.min(t,w-i*t),height=Math.min(t,h-j*t)
      c.drawImage(img,0,0,width,height,x,y,width,height)
   }))
 }
 await Promise.all(pending)
 return {canvas,window:[(x0+size/2)/w,(y0+size/2)/h,w/size,h/size]}
}
