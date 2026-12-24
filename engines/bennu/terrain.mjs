// Mounted at /bennu/terrain/[id] in the website. Only the published catalog is reachable.
import {deflateSync} from 'node:zlib'
import {catalog} from './site/catalog.js'
export const runtime='nodejs'
export const dynamic='force-dynamic'
const root='https://sbnarchive.psi.edu/pds4/orex/orex.altimetry/data_derived_altimetry_lidar_tileset_models/global_tileset_models/OLAv21_05cm/Group_'
const count=1002001, size=4*count
async function range(url,start,len){
 const end=start+len-1
 const res=await fetch(url,{headers:{Range:'bytes='+start+'-'+end,'Accept-Encoding':'identity'},cache:'no-store',redirect:'error',signal:AbortSignal.timeout(22000)})
 if(res.status!==206||!res.headers.get('content-range')?.startsWith('bytes '+start+'-'+end+'/')){
   await res.body?.cancel()
   throw Error('Range not served: '+res.status)
 }
 const b=Buffer.from(await res.arrayBuffer())
 if(b.length!==len)throw Error('Incomplete range')
 return b
}
async function pack(id){
 const url=root+id[0]+'/l_00050mm_alt_dtm_'+id.slice(1)+'_v021.fits'
 const h=(await range(url,0,11520)).toString('ascii')
 const end=h.indexOf('END     ')
 if(end<0||!/BITPIX\s*=\s*-32/.test(h)||!['1','2'].every(k=>new RegExp('NAXIS'+k+'\\s*=\\s*1001').test(h))||!['X','Y','Z'].every((k,j)=>h.includes("PLANE"+(4+j)+"  = '"+k+" coordinate")))throw Error('Unexpected FITS format')
 const b=await range(url,Math.ceil((end+80)/2880)*2880+3*size,3*size)
 // Delta coding of metric XYZ at 2 mm steps. Retain every posted vertex.
 const out=Buffer.allocUnsafe(12+6*count)
 for(let a=0;a<3;a++){
   const start=a*size,origin=Math.round(b.readFloatBE(start+4*501000)*500000)
   out.writeInt32LE(origin,a*4)
   let prev=0
   for(let i=0;i<count;i++){
     const value=Math.round(b.readFloatBE(start+4*i)*500000)-origin
     if(!Number.isFinite(value)||Math.abs(value)>50000||Math.abs(value-prev)>32767)throw Error('Invalid coordinates')
     out.writeInt16LE(value-prev,12+2*(a*count+i));prev=value
   }
 }
 const result=deflateSync(out,{level:5})
 if(result.length>4350000)throw Error('Oversized archive response')
 return result
}
const pending=new Map()
export async function GET(request,{params}){
 const {id}=await params
 if(!catalog.includes(id))return new Response(null,{status:404})
 try{
   if(!pending.has(id))pending.set(id,pack(id).finally(()=>pending.delete(id)))
   return new Response(await pending.get(id),{headers:{'Content-Type':'application/octet-stream','Cache-Control':'public, max-age=604800, s-maxage=2592000, stale-while-revalidate=604800'}})
 }catch(e){
   console.warn('OLA tile',id,e.message)
   return new Response(null,{status:503,headers:{'Cache-Control':'no-store'}})
 }
}
