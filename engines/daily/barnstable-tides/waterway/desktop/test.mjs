import {chromium} from 'playwright'
import {pathToFileURL} from 'node:url'
import {strict as assert} from 'node:assert'
const chrome=await chromium.launch({channel:'chrome',args:['--ignore-gpu-blocklist','--enable-gpu']})
const errors=[]
try{
 const p=await chrome.newPage({viewport:{width:2560,height:1440},timezoneId:'America/New_York'})
 p.on('pageerror',e=>{console.error(e);errors.push(e.message)})
 p.on('console',m=>{if(m.type()==='error')console.error(m.text())})
 await p.context().setOffline(true)
 await p.clock.setFixedTime(new Date('2029-03-31T11:09Z'))
 await p.goto(pathToFileURL('../../Barnstable Desktop/Tides.html').href)
 const inspect=async()=>{
   await p.waitForFunction(()=>document.body.dataset.ready==='true',null,{timeout:10000})
   const info=await p.locator('body').evaluate(b=>({...b.dataset,error:document.querySelector('canvas').getContext('webgl2').getError()}))
   console.log(info);assert.equal(info.error,0);return info
 }
 const first=await inspect()
 assert.equal(await p.innerText('#digits'),'7:09')
 assert.equal(await p.innerText('#period'),'AM')
 assert.match(await p.innerText('#date'),/Mar 31 · EDT/)
 assert.equal(first.view,'all');assert.equal(first.navd,'-2.3440');assert.equal(first.level,'4')
 assert.equal(await p.innerText('#place'),'Barnstable Harbor')
 await p.screenshot({path:'../proof/full-wall-low.jpg',quality:91})
 await p.clock.setFixedTime(new Date('2029-03-31T17:03Z'))
 await p.evaluate(()=>wall.sync())
 const high=await inspect()
 assert.equal(await p.innerText('#digits'),'1:03')
 assert.equal(await p.innerText('#period'),'PM')
 assert.ok(+high.navd>1)
 await p.screenshot({path:'../proof/full-wall-high.jpg',quality:91})
 await p.evaluate(()=>{wall.motion(false);wall.labels(false)})
 assert.ok(await p.locator('aside').isHidden())
 assert.ok(await p.locator('#clock').isHidden())
 for(const scene of ['basin','neck','creeks','millway','shoal','scorton','all']){
   await p.evaluate(s=>wall.scene(s),scene)
   await p.waitForTimeout(500)
   assert.equal((await inspect()).view,scene)
 }
 await p.evaluate(()=>wall.labels(true))
 await p.clock.setFixedTime(new Date('2026-12-24T04:59:59.600Z'))
 await p.evaluate(()=>wall.sync())
 assert.equal(await p.innerText('#digits'),'11:59')
 assert.match(await p.innerText('#date'),/Dec 23 · EST/)
 await p.clock.setFixedTime(new Date('2026-12-24T05:00:00.000Z'))
 await p.waitForFunction(()=>document.getElementById('digits').textContent==='12:00',null,{timeout:2500})
 assert.equal(await p.innerText('#period'),'AM')
 assert.match(await p.innerText('#date'),/Dec 24 · EST/)
 assert.deepEqual(errors,[])
}finally{await chrome.close()}
