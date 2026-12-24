import {launch,url,view} from './browser.mjs'
import {mkdir} from 'node:fs/promises'
import assert from 'node:assert/strict'
const browser=await launch()
await mkdir('review',{recursive:true})
try{
 for(const phone of [false,true]){
   const w=phone?390:1220,h=phone?844:788
   const p=await view(browser,w,h,phone)
   const state=()=>p.evaluate(()=>window.bennu.state())
   const shot=async label=>{
     await p.waitForTimeout(350)
     await p.screenshot({path:'review/'+label+(phone?'-mobile':'')+'.jpg',quality:87,scale:'css'})
   }
   const wait=async key=>{
     try{await p.waitForFunction(k=>window.bennu.state()[k]||document.querySelector('#loading').textContent.includes('unavailable'),key,{timeout:55000})}
     catch(e){console.log(await state());throw e}
     assert.ok((await state())[key],key+' failed')
   }
   p.on('response',r=>{if(r.url().includes('/terrain/'))console.log(r.status(),r.url())})
   await shot('both')
   await p.click('#backupLabel',{timeout:4000})
   await wait('osprey')
   await shot('osprey')
   assert.equal(await p.isVisible('#compare'),false)
   await p.click('#light')
   assert.equal((await state()).photo,false)
   await shot('osprey-lit')
   await p.click('#elevation')
   await p.mouse.click(w/2,h/2)
   console.log('Osprey',await p.textContent('#reading'))
   assert.match(await p.textContent('#reading'),/88.6° E/)
   await p.click('#elevation')
   await p.click('#reset')
   await p.waitForTimeout(2000)
   await p.click('#places')
   await p.click('#here')
   await wait('region')
   await shot('regional')
   await p.click('#imagery')
   await wait('photo')
   await shot('regional-photo')
   await p.click('#elevation')
   await p.mouse.click(w/2,h/2)
   console.log('Center',await p.textContent('#reading'))
   assert.match(await p.textContent('#reading'),/93.0° E/)
   await p.mouse.move(w/2,h/2);await p.mouse.down();await p.mouse.move(w*.68,h*.61,{steps:4});await p.mouse.up()
   assert.ok(Math.abs((await state()).lon-93)>5)
   await shot('regional-height')
   await p.click('#back')
   await p.click('#places');await p.click('#toCm')
   await wait('micro')
   assert.ok(!(await state()).osprey&&!(await state()).region)
   await p.waitForSelector('#compare')
   await p.goto(url+'?osprey')
   await p.waitForFunction(()=>window.bennu?.state().osprey)
   await p.close()
   console.log(w,'passed')
 }
 assert.equal((await fetch(new URL('/bennu/terrain/invalid',url))).status,404)
}finally{await browser.close()}
