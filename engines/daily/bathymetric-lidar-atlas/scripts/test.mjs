import {chromium} from 'playwright'
import {strict as assert} from 'node:assert'
import {writeFile,mkdir} from 'node:fs/promises'
import {pathToFileURL} from 'node:url'
const slug='bathymetric-lidar-atlas'
const root=process.argv[2]||'http://127.0.0.1:5276/index.html'
const embedded=root.includes('/projects/')
const file=root==='file'
const dir='cache/tests-'+(file?'file':embedded?'project':'web')
await mkdir(dir,{recursive:true})
const browser=await chromium.launch({channel:process.env.CHROME_CHANNEL||'chrome',args:['--enable-gpu','--ignore-gpu-blocklist','--enable-unsafe-swiftshader']})
let errors=[],results=[],hostWarnings=[]
try{
for(const [width,height] of [[1440,900],[390,844]]){
 const mobile=width===390
 const page=await browser.newPage({viewport:{width,height},isMobile:mobile,hasTouch:mobile,deviceScaleFactor:mobile?2:1})
 page.on('pageerror',e=>errors.push(e.message))
 page.on('console',msg=>{if(msg.type()==='error'){const url=msg.location().url; (embedded&&url.endsWith('/favicon.ico')?hostWarnings:errors).push(url+' '+msg.text())}})
 page.on('response',res=>{if(res.status()>=400)errors.push(res.url()+' '+res.status())})
 await page.goto(file?pathToFileURL('Bathymetric LiDAR Atlas.html').href:root,{waitUntil:'domcontentloaded',timeout:100000})
 if(embedded){
   assert.match(await page.locator('a[data-open-viewer]').getAttribute('href'),/daily\/bathymetric-lidar-atlas\/index.html/)
   assert.match(await page.getByText('Source on GitHub').first().getAttribute('href'),/tree\/[a-f0-9]{40}\/engines\/daily\/bathymetric-lidar-atlas/)
 }
 const target=embedded?page.frameLocator('iframe[title="Bathymetric LiDAR Atlas"]'):page
 const sel=s=>target.locator(s)
 const click=async loc=>mobile?loc.tap():loc.click()
 const ready=async(id,mode=0)=>sel('body[data-scene="'+id+'"][data-mode="'+mode+'"]').waitFor({state:'attached',timeout:25000})
 const tick=()=>sel('canvas').evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r(1)))))
 const sample=()=>sel('canvas').evaluate(canvas=>{
   const g=canvas.getContext('webgl2'),a=new Uint8Array(canvas.width*canvas.height*4)
   g.readPixels(0,0,canvas.width,canvas.height,g.RGBA,g.UNSIGNED_BYTE,a)
   let cnt=0,h=0
   for(let i=0;i<a.length;i+=788){if(a[i+1]>30)cnt++;h=(h*31+a[i+1])>>>0}
   return [cnt,h,g.getError()]
 })
 await ready('dry')
 assert.equal(await sel('nav button').count(),5)
 let counts=[]
 for(let [i,id] of ['dry','looe','maui','bear','vineyard','nantucket'].entries()){
   if(i)await click(i===5?sel('#modes button').nth(1):sel('nav button').nth(i))
   await ready(id)
   await tick()
   const [pixels,hash,err]=await sample()
   assert.ok(pixels>300,id+' missing terrain')
   assert.equal(err,0)
   const snap=async suffix=>page.screenshot({path:dir+'/'+width+'-'+id+suffix+'.jpg',quality:86})
   await snap('')
   await click(sel('#info'))
   assert.ok(await sel('#details a').count()>=4)
   assert.match(await sel('#details').textContent(),/Not for navigation/)
   await click(sel('#info'))
   const opacity=sel('#opacity')
   await opacity.focus()
   await page.keyboard.press('Home')
   await tick()
   assert.equal(await opacity.inputValue(),'0')
   assert.notEqual((await sample())[1],hash)
   await click(sel('#north'));await tick()
   assert.match(await sel('#north svg').getAttribute('style'),/rotate\(0deg\)/)
   await click(sel('#vertical'));await tick()
   assert.match(await sel('#vertical').textContent(),/4×/)
   await click(sel('#plus'));await tick()
   await click(sel('#reset'));await tick()
   assert.equal(await opacity.inputValue(),'68')
   const restored=await sample();console.log('reset',pixels,hash,restored);await snap('-reset');assert.ok(Math.abs(restored[0]-pixels)<10)
   if(i===1){
     await click(sel('#modes button').nth(1));await ready(id,1)
     assert.notEqual((await sample())[1],hash)
     await click(sel('#modes button').nth(2));await ready(id,2)
     assert.ok(await opacity.isDisabled())
     assert.match(await sel('#quantity').textContent(),/0.212/)
     await snap('-change')
     await click(sel('#modes button').nth(0));await ready(id,0)
   }
   if(!i){
     const box=await sel('canvas').boundingBox()
     const x=box.x+box.width*.52,y=box.y+box.height*.45
     if(mobile)await page.touchscreen.tap(x,y)
     else await page.mouse.move(x,y)
     await sel('#pick').waitFor({state:'visible',timeout:4000})
     assert.match(await sel('#pick').textContent(),/NAVD88/)
     for(const action of ['orbit','pan']){
       if(action==='pan')await click(sel('#pan'))
       await page.mouse.move(x,y);await page.mouse.down();await page.mouse.move(x-55,y+31,{steps:4});await page.mouse.up();await tick()
       assert.notEqual((await sample())[1],hash)
       await click(sel('#reset'));await tick()
     }
     await click(sel('#fade'))
     await tick()
     await sel('#value').getByText('0%',{exact:true}).waitFor({timeout:6000})
   }
   counts.push({id,pixels,hash})
   console.log(width,id,pixels)
 }
 if(embedded){
   await click(page.locator('a[data-open-viewer]'))
   await page.waitForURL('**/daily/'+slug+'/index.html*')
   await page.locator('body[data-scene="dry"]').waitFor({state:'attached'})
 }
 results.push({width,height,counts})
 await page.close()
}
}finally{
 console.log(errors)
 await writeFile(dir+'/result.json',JSON.stringify({root,results,errors,hostWarnings},null,2))
 await browser.close()
}
assert.deepEqual(errors,[])
