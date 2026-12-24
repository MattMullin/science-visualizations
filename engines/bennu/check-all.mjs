import {createServer} from 'node:http'
import {readFile} from 'node:fs/promises'
import {extname,resolve,sep} from 'node:path'
import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
const types={'.mp4':'video/mp4','.webp':'image/webp','.png':'image/png','.html':'text/html','.css':'text/css','.js':'text/javascript','.json':'application/json','.jpg':'image/jpeg'}
const root=resolve('site')
const server=createServer(async(req,res)=>{
  try{
    const path=new URL(req.url,'http://localhost').pathname
    const file=resolve(root,'.'+path+(path.endsWith('/')?'index.html':''))
    if(!file.startsWith(root+sep))throw Error('Unknown path')
    const body=await readFile(file)
    res.writeHead(200,{'content-type':types[extname(file)]||'application/octet-stream'})
    res.end(body)
  }catch{res.writeHead(404);res.end()}
})
await new Promise(r=>server.listen(0,'127.0.0.1',r))
const url='http://127.0.0.1:'+server.address().port+'/'
const env={...process.env,BENNU_URL:url,BENNU_FLIGHT_URL:url+'flight/'}
try{
  for(const script of ['check.mjs','check-elevation.mjs','check-night.mjs','offline.mjs','flight-build.mjs','flight-check.mjs']){
    console.log(script)
    const result=await promisify(execFile)(process.execPath,[script],{env,windowsHide:true})
    console.log(result.stdout.slice(-460))
  }
}finally{server.close()}
