import {chromium} from 'playwright'
import {createServer} from 'node:http'
import {existsSync,readFileSync,writeFileSync,mkdirSync} from 'node:fs'
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import assert from 'node:assert/strict'
import ffmpeg from 'ffmpeg-static'
const mode=process.argv[2]||'preview'
const server=createServer((req,res)=>{
 const p=new URL(req.url,'http://localhost').pathname
 const f='web'+(p==='/'?'/index.html':p)
 if(!existsSync(f)||!/^web\/[a-z0-9./-]+$/i.test(f)){res.writeHead(404).end();return}
 res.setHeader('Content-Type',({js:'text/javascript',html:'text/html',json:'application/json',jpg:'image/jpeg'})[f.split('.').pop()]||'application/octet-stream');res.end(readFileSync(f))
})
server.listen(0,'127.0.0.1');await once(server,'listening')
const url=process.env.VIEWER_URL||'http://127.0.0.1:'+server.address().port+'/'
const browser=await chromium.launch({channel:existsSync(chromium.executablePath())?undefined:'chrome',args:['--ignore-gpu-blocklist','--enable-gpu','--use-angle=d3d11','--disable-background-timer-throttling','--enable-unsafe-swiftshader']})
mkdirSync('cache',{recursive:true})
const errors=[]
async function open(width,height,capture=false){
 const page=await browser.newPage({viewport:{width,height},hasTouch:width===390,isMobile:width===390})
 page.on('pageerror',e=>{console.error(e);errors.push(e.message)})
 page.on('console',m=>{if(m.type()==='error'){console.error(m.text());errors.push(m.text())}})
 await page.goto(url+(capture?'?film':''));await page.waitForFunction(()=>window.frameAt,null,{timeout:60000})
 console.log(width,await page.evaluate(()=>{let gl=document.querySelector('canvas').getContext('webgl2');return gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL)}))
 return page
}
const frame=(page,t)=>page.evaluate(t=>{window.frameAt(t);return document.querySelector('#hud').toDataURL('image/jpeg',.967).split(',')[1]},t).then(v=>Buffer.from(v,'base64'))
try{
 if(mode==='film'||mode==='bench'){
  const p=await open(3840,2160,true)
  const enc=spawn(process.env.FFMPEG||ffmpeg,['-y','-loglevel','error','-f','image2pipe','-framerate','30','-c:v','mjpeg','-i','pipe:0','-vf','scale=in_range=full:out_range=tv:out_color_matrix=bt709,format=yuv420p','-c:v','libx264','-preset','veryfast','-crf','15','-threads','10','-colorspace','bt709','-color_primaries','bt709','-color_trc','bt709','-movflags','+faststart',mode==='film'?'GEDI-Big-Sur-4K.mp4':'cache/bench.mp4'],{stdio:['pipe','inherit','inherit']})
  const start=Date.now()
  for(let i=0;i<(mode==='film'?1110:18);i++){
   const buf=await frame(p,mode==='film'?i/30:i*2)
   if(i===3)writeFileSync('thumbnail.jpg',buf)
   if(!enc.stdin.write(buf))await once(enc.stdin,'drain')
   if(i%60===0)console.log(i,Math.round((Date.now()-start)/1000))
  }
  enc.stdin.end();assert.equal((await once(enc,'exit'))[0],0);console.log('complete',Date.now()-start)
 }else if(mode==='test'){
  for(const width of [1440,390]){
   const page=await open(width,width===390?844:900)
   const state=()=>page.evaluate(()=>window.state()),click=selector=>page.locator(selector)[width===390?'tap':'click']()
   await click('#play');assert.equal((await state()).playing,false)
   for(let [i,v] of [0,7.5,17,35].entries()){
    await click('nav button:nth-child('+(i+1)+')');assert.equal((await state()).t,v)
    await page.screenshot({path:'cache/'+width+'-'+i+'.png'})
    await page.mouse.move(width*.4,320);await page.mouse.down();await page.mouse.move(width*.46,355,{steps:4});await page.mouse.up()
    await page.mouse.wheel(0,-60);await page.waitForTimeout(110)
    const n=(await state()).nav;assert.ok(n.zoom<1&&n.yaw!==0)
    await click('#reset');assert.equal((await state()).nav.zoom,1)
   }
   await page.mouse.click(width*.75,360);await page.screenshot({path:'cache/'+width+'-probe.png'})
   for(let k of [1,2,0]){await page.selectOption('#shot',String(k));assert.equal((await state()).shot,k)}
   await click('#sources');assert.ok(await page.locator('dialog').isVisible());await click('#close')
   await page.selectOption('#speed','2');await page.locator('#seek').click({position:{x:25,y:10}});assert.ok((await state()).t<5)
   await click('#full');await page.waitForTimeout(200);assert.ok(await page.evaluate(()=>!!document.fullscreenElement));await click('#full')
   await click('#play');await page.waitForTimeout(350);assert.ok((await state()).playing);await page.close()
   console.log(width,'passed')
  }
 }else{
  let p=await open(1280,720,true)
  for(let t of [0,.8,2,3,4,4.8,5.5,6.5,7.5,8.5,9,9.6,10.6,12.5,14.5,15.5,16.5,18,20,22,24.5,26,29,31,35])writeFileSync('cache/s'+t+'.jpg',await frame(p,t))
 }
 assert.deepEqual(errors,[])
}finally{await browser.close();server.close()}
