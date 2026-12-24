import { chromium } from 'playwright'
import {pathToFileURL} from 'node:url'
import assert from 'node:assert/strict'
import {mkdirSync,writeFileSync} from 'node:fs'
mkdirSync('proof',{recursive:true})
const b=await chromium.launch({channel:'chrome',args:['--enable-gpu','--ignore-gpu-blocklist']})
const errors=[],tests=[]
try{
for(const width of [1440,390]){
 const height=width===390?844:900
 const p=await b.newPage({viewport:{width,height},hasTouch:width===390,isMobile:width===390})
 p.on('pageerror',e=>{errors.push(e.message);console.error(e.message)})
 p.on('console',m=>{if(m.type()==='error'){errors.push(m.text());console.error(m.text())}})
 const target=pathToFileURL('../Barnstable Harbor - Full Waterway.html').href
 const start=Date.now()
 await p.goto(target,{waitUntil:'commit',timeout:80000})
 const ready=async id=>{
   await p.locator('body[data-view="'+id+'"][data-ready=true]').waitFor({timeout:30000,state:'attached'})
   await p.waitForTimeout(220)
   await p.locator('body[data-view="'+id+'"][data-ready=true]').waitFor({timeout:30000,state:'attached'})
 }
 const snap=async id=>{
   await p.screenshot({path:'proof/'+width+'-'+id+'.jpg',quality:91})
   const [level,err,valid]=await p.evaluate(()=>{
     let c=document.querySelector('canvas'),g=c.getContext('webgl2'),a=new Uint8Array(c.width*c.height*4)
     g.readPixels(0,0,c.width,c.height,g.RGBA,g.UNSIGNED_BYTE,a)
     let count=0
     for(let i=1;i<a.length;i+=400)if(a[i]>30)count++
     return [document.body.dataset.level,g.getError(),count]
   })
   console.log({width,id,level,err,valid,ms:Date.now()-start})
   assert.equal(err,0);assert.ok(valid>160)
   tests.push({width,id,level,valid})
 }
 await ready('all');await snap('all')
 await p.waitForLoadState('load',{timeout:60000})
 const click=async loc=>width===390?loc.tap():loc.click()
 for(const [i,id] of ['marsh','flats','millway','neck','east'].entries()){
   await click(p.locator('nav button').nth(i+1));await ready(id);await snap(id)
 }
 await click(p.locator('#plus'));await ready('east')
 await click(p.locator('#plus'));await ready('east')
 await snap('detail')
 assert.equal(await p.locator('body').getAttribute('data-level'),'1')
 await click(p.locator('#home'));await ready('all')
 await click(p.locator('#north'));await click(p.locator('#vertical'))
 await click(p.locator('#fade'));await p.getByText('0%',{exact:true}).waitFor({timeout:7000})
 await click(p.locator('#reset'));await ready('all')
 await click(p.locator('#info'));assert.match(await p.locator('#details').innerText(),/135/)
 await click(p.locator('#info'))
 await click(p.locator('nav button').nth(4));await ready('neck')
 await p.mouse.move(width/2,height*.46);await p.mouse.down();await p.mouse.move(width*.35,height*.46,{steps:8});await p.mouse.up()
 await click(p.locator('#orbit'))
 await p.mouse.move(width/2,height*.46);await p.mouse.down();await p.mouse.move(width*.6,height*.55,{steps:8});await p.mouse.up()
 await ready('neck');await p.mouse.move(width*.54,height*.42)
 console.log(await p.locator('#pick').textContent())
 await p.close()
}
}finally{await b.close();writeFileSync('proof/tests.json',JSON.stringify({tests,errors},null,2))}
assert.deepEqual(errors,[])
