// Local-only viewer with the same 5 cm endpoint as the published map.
import {createServer} from 'node:http'
import {readFile} from 'node:fs/promises'
import {extname,resolve,sep} from 'node:path'
import {GET} from './terrain.mjs'
const root=resolve('site')
const mime={'.js':'text/javascript','.json':'application/json','.css':'text/css','.html':'text/html; charset=utf-8','.webp':'image/webp','.jpg':'image/jpeg','.mp4':'video/mp4','.png':'image/png'}
const server=createServer(async(req,res)=>{
 try{
   const path=new URL(req.url,'http://localhost').pathname
   if(path.startsWith('/bennu/terrain/')){
     const r=await GET(req,{params:{id:path.slice('/bennu/terrain/'.length)}})
     res.writeHead(r.status,Object.fromEntries(r.headers))
     res.end(Buffer.from(await r.arrayBuffer()))
     return
   }
   if(path==='/'||path==='/bennu'){
     res.writeHead(302,{Location:'/bennu/'+new URL(req.url,'http://localhost').search})
     res.end()
     return
   }
   if(!path.startsWith('/bennu/'))throw Error()
   const file=resolve(root,path.slice('/bennu/'.length)+(path.endsWith('/')?'index.html':''))
   if(!file.startsWith(root+sep))throw Error()
   const body=await readFile(file)
   res.writeHead(200,{'Content-Type':mime[extname(file)]||'application/octet-stream'})
   res.end(body)
 }catch{res.writeHead(404);res.end()}
})
server.listen(8731,'127.0.0.1',()=>console.log('http://127.0.0.1:8731/bennu/'))
