import { chromium } from 'playwright'
import { strict as assert } from 'node:assert'
import {writeFileSync,createReadStream,mkdirSync,statSync} from 'node:fs'
import {createServer} from 'node:http'
import {resolve,sep,extname} from 'node:path'
const local=!process.env.TIDES_URL
const dir=resolve(process.env.TIDES_SITE||'../site')
const server=createServer((req,res)=>{
 const path=resolve(dir,req.url.split('?')[0].slice(1))
 if(!path.startsWith(dir+sep)){res.writeHead(403).end();return}
 try{
  const size=statSync(path).size
  const type={'.jpg':'image/jpeg','.html':'text/html; charset=utf-8','.mp4':'video/mp4'}[extname(path)]||'application/octet-stream'
  let [start,end]=req.headers.range?.replace('bytes=','').split('-').map(Number)||[0,size-1]
  end=end||size-1
  if(req.headers.range)res.setHeader('Content-Range','bytes '+start+'-'+end+'/'+size)
  res.writeHead(req.headers.range?206:200,{'Content-Length':end-start+1,'Content-Type':type,'Accept-Ranges':'bytes'})
  createReadStream(path,{start,end}).pipe(res)
 }catch{res.writeHead(404).end()}
})
if(local)await new Promise(r=>server.listen(0,'127.0.0.1',r))
const root=local?'http://127.0.0.1:'+server.address().port+'/':process.env.TIDES_URL
const prefix='proof/'+(local?'local':'public')+'-web-'
mkdirSync('proof',{recursive:true})
const browser=await chromium.launch({channel:'chrome',args:['--enable-gpu','--ignore-gpu-blocklist']})
const tests=[],errors=[]
try{
 for(const width of [1440,390]){
  const p=await browser.newPage({viewport:{width,height:width===390?844:900},hasTouch:width===390,isMobile:width===390})
  p.setDefaultTimeout(30000)
  p.on('pageerror',e=>{errors.push(e.message);console.error(e.message)})
  p.on('response',r=>{if(r.url().startsWith(root)&&r.status()>=400){errors.push(r.url());console.error(r.url(),r.status())}})
  const inspect=async (name,id)=>{
   await p.waitForTimeout(940)
   await p.locator('body[data-ready=true][data-view="'+id+'"]').waitFor({state:'attached'})
   const state=await p.evaluate(()=>({...document.body.dataset,err:document.querySelector('canvas').getContext('webgl2').getError()}))
   assert.equal(state.err,0)
   tests.push({name,width,...state});console.log(name,width,state.view,state.level,state.source)
   if(['now','clock','low'].includes(name))await p.screenshot({path:prefix+width+'-'+name+'.jpg',quality:90})
   return state
  }
  await p.goto(root+'index.html')
  assert.equal((await inspect('now','scorton')).level,'1')
  await p.locator('#turns button').filter({hasText:'Low'}).first().click()
  const low=await inspect('low','scorton')
  assert.equal(low.tide,'preview')
  await p.locator('#turns button').filter({hasText:'High'}).first().click()
  assert.ok(Number((await inspect('high','scorton')).navd)>Number(low.navd)+1)
  await p.click('#now');await p.selectOption('#reach','0');await inspect('full','all')
  await p.selectOption('#reach','8');await inspect('marsh','creeks')
  await p.click('#openFlow');await p.waitForSelector('body[data-tide=replay]')
  await inspect('replay','shoal')
  await p.click('#stopFlow');await p.click('#info')
  await p.locator('a[href="clock.html"]').click()
  assert.equal((await inspect('clock','all')).level,'4')
  assert.equal(await p.innerText('#place'),'Barnstable Harbor')
  assert.ok((await p.innerText('#digits')).includes(':'))
  await p.click('#back')
  await inspect('back','scorton')
  if(!process.argv.includes('--no-movie')){
   await p.click('.watch')
   assert.equal(await p.innerText('h1'),'Barnstable Harbor')
   assert.equal(await p.locator('video').getAttribute('src'),'barnstable-harbor-4k.mp4')
   await p.waitForFunction(()=>{const v=document.querySelector('video');return v&&v.currentTime>.25})
   const video=await p.locator('video').evaluate(v=>[v.videoWidth,v.videoHeight,v.duration])
   assert.deepEqual(video,[3840,2160,30]);tests.push({width,video})
   await p.screenshot({path:prefix+width+'-video.jpg',quality:90})
   await p.locator('a[href="scorton.html"]').click()
   await p.waitForFunction(()=>document.querySelector('video')?.currentTime>.2)
   assert.equal(await p.innerText('h1'),'Scorton Creek')
   assert.equal(await p.locator('video').getAttribute('src'),'scorton-creek-4k.mp4')
   await p.locator('nav a').click()
   await inspect('from-film','scorton')
  }
  await p.close()
 }
 assert.deepEqual(errors,[])
}finally{await browser.close();server.close();writeFileSync(prefix+'tests.json',JSON.stringify({tests,errors},null,2))}
