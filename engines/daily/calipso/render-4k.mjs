import {chromium} from 'playwright'
import {pathToFileURL} from 'node:url'
import {mkdirSync,writeFileSync,existsSync} from 'node:fs'
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import ffmpeg from 'ffmpeg-static'
import assert from 'node:assert/strict'
const mode=process.argv[2]||'preview'
const laser=mode.startsWith('laser')
const url=pathToFileURL(process.cwd()+'/index.html').href
mkdirSync('qa',{recursive:true})
const browser=await chromium.launch({...(existsSync(chromium.executablePath())?{executablePath:chromium.executablePath()}:{channel:'chrome'}),args:['--enable-unsafe-swiftshader','--disable-background-timer-throttling']})
const errors=[]
async function open(width,height,capture,mobile=false){
 const page=await browser.newPage({viewport:{width,height},hasTouch:mobile,isMobile:mobile})
 page.on('pageerror',e=>{console.log(e);errors.push(e.message)})
 page.on('console',m=>{if(m.type()==='error'){errors.push(m.text());console.log(m.text())}})
 await page.goto(url+(capture?(laser?'?capture&laser':'?capture'):''))
 await page.waitForFunction(()=>window.frameAt!==undefined,null,{timeout:20000})
 return page
}
try{
if(mode==='test'){
 for(const [width,height,mobile] of [[1440,900,false],[390,844,true],[320,640,true]]){
  const page=await open(width,height,false,mobile)
  const state=()=>page.evaluate(()=>window.inspectState())
  await page.click('#play')
  assert.equal((await state()).playing,false)
  await page.evaluate(()=>window.frameAt(18))
  const snap=async name=>page.screenshot({path:'qa/'+width+name+'.png'})
  await snap('final')
  assert.deepEqual((await state()).counts,[11385,0,18200])
  const pick=async i=>{
   const [x,y]=await page.evaluate(i=>window.cellCenter(i,41),i)
   if(mobile)await page.touchscreen.tap(x,y)
   else await page.mouse.click(x,y)
  }
  await pick(284)
  const response=(await state()).selected
  assert.equal(response.key,'aerosol')
  assert(Math.abs(response.r[0]-284)<=1&&Math.abs(response.r[1]-41)<=1)
  await pick(72)
  assert.equal((await state()).selected.key,'clear')
  await snap('picked')
  await pick(118)
  assert.equal((await state()).selected,null)
  const click=async id=>{await page.locator('#'+id)[mobile?'tap':'click']();await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))))}
  await click('cloud');assert.deepEqual((await state()).counts,[11385,113,18200])
  await click('strict');await click('aerosol')
  assert.deepEqual((await state()).counts,[0,113,18200])
  await click('aerosol')
  await click('clear');assert.deepEqual((await state()).counts,[11385,113,0])
  await click('clear');await click('signal');await snap('signal')
  assert.deepEqual((await state()).counts,[0,0,0])
  await page.evaluate(()=>window.frameAt(2));await snap('signalclose')
  await page.evaluate(()=>window.frameAt(18));await click('signal')
  await click('help');await snap('help');await click('help')
  await page.mouse.move(width/2,height/2);await page.mouse.down();await page.mouse.move(width*.64,height*.51,{steps:5});await page.mouse.up()
  await page.mouse.wheel(0,-120)
  await page.keyboard.down('Shift');await page.mouse.down();await page.mouse.move(width*.5,height*.45,{steps:4});await page.mouse.up();await page.keyboard.up('Shift')
  assert((await state()).manual)
  await click('camera');assert(!(await state()).manual)
  await page.locator('#seek').click({position:{x:15,y:18}});assert((await state()).t<12)
  await click('play');assert((await state()).playing)
  await page.evaluate(()=>window.frameAt(2));await snap('start')
  console.log(width,'passed')
  await page.close()
 }
}else{
 const video=mode==='video'||mode==='laser-video'
 const page=await open(video?3072:648,video?3840:810,true)
 if(video) assert(await page.evaluate(()=>window.avenirLoaded),'Avenir is required for the 4K master')
 const frame=async t=>Buffer.from(await page.evaluate(t=>window.captureFrame(t),t),'base64')
 if(!video){
  for(const t of (laser?[0,1,2,3,4,5,6,7,9,11,12,13,14,16,18]:[0,3,6,8,10,13,16,18]))writeFileSync((laser?'qa/new':'qa/p')+t+'.jpg',await frame(t))
 }else{
  const fps=60
  const enc=spawn(ffmpeg,['-hide_banner','-loglevel','error','-y','-f','image2pipe','-framerate',String(fps),'-vcodec','mjpeg','-i','-','-c:v','libx264','-threads','5','-preset','fast','-crf','15','-pix_fmt','yuv420p','-movflags','+faststart','CALIPSO-10Hz-4K.mp4'],{stdio:['pipe','ignore','inherit']})
  for(let n=0;n<18*fps;n++){
   const img=await frame(n/fps)
   if(!enc.stdin.write(img))await once(enc.stdin,'drain')
   if(n%60===0)console.log('frame',n,new Date().toISOString())
  }
  enc.stdin.end();assert.equal((await once(enc,'exit'))[0],0)
 }
}
assert.deepEqual(errors,[])
}finally{await browser.close()}
