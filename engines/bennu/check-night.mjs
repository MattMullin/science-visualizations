import {launch,url} from './browser.mjs'
import assert from 'node:assert/strict'
import fs from 'node:fs'
const b=await launch()
fs.mkdirSync('review',{recursive:true})
try{
 for(const mobile of [true,false]){
 const w=mobile?390:1440,h=mobile?844:900,errors=[]
 const p=await b.newPage({viewport:{width:w,height:h},deviceScaleFactor:mobile?2:1,hasTouch:mobile,isMobile:mobile})
 p.setDefaultTimeout(45000)
 p.on('pageerror',e=>{console.log(e);errors.push(e.message)})
 p.on('response',r=>{if(r.status()>=400){console.log(r.status(),r.url());errors.push(r.status())}})
 p.on('console',m=>{if(m.type()==='error')console.log(m.text().slice(0,550))})
 const shot=async name=>{await p.waitForTimeout(270);await p.screenshot({path:'review/'+name+(mobile?'-m':'-d')+'.jpg',scale:'css',quality:91})}
 const tap=id=>mobile?p.tap(id):p.click(id)
 const wait=fn=>p.waitForFunction(fn)
 const state=()=>p.evaluate(()=>bennu.state())
 await p.goto(url)
 await wait(()=>window.bennu)
 await tap('#siteLabel');await tap('#caption button')
 await wait(()=>bennu.state().tile&&bennu.state().full)
 await tap('#cm')
 await wait(()=>bennu.state().micro&&bennu.state().photo)
 await p.waitForTimeout(660)
 await shot('photo')
 console.log(w,await state())
 await tap('#plus');await tap('#plus')
 await shot('pebbles')
 await tap('#light')
 await wait(()=>!bennu.state().photo)
 await shot('relight')
 await tap('#elevation')
 await p.mouse.click(w/2,h/2)
 await wait(()=>document.querySelector('#reading').textContent.includes('55.9° N'))
 console.log(await p.innerText('#reading'))
 await tap('#imagery')
 await tap('#compare')
 await wait(()=>document.querySelector('#beforePhoto').naturalWidth===815&&document.querySelector('#afterPhoto').naturalWidth===815)
 await shot('wipe')
 const r=await p.locator('#pair').boundingBox()
 if(mobile)await p.touchscreen.tap(r.x+.25*r.width,r.y+.55*r.height)
 else{await p.mouse.move(w/2,r.y+120);await p.mouse.down();await p.mouse.move(r.x+.25*r.width,r.y+120);await p.mouse.up()}
 assert(Math.abs(Number(await p.locator('#pair').getAttribute('aria-valuenow'))-25)<1.5)
 await tap('#allBefore');assert.equal(await p.getAttribute('#pair','aria-valuenow'),'100')
 await tap('#allAfter');assert.equal(await p.getAttribute('#pair','aria-valuenow'),'0')
 await tap('#contactMode')
 await wait(()=>document.querySelector('video').currentTime>.3)
 await shot('contact')
 await tap('#return3D')
 await wait(()=>!document.querySelector('#archive').open&&document.querySelector('video').paused)
 assert((await state()).micro)
 await tap('#grid');await wait(()=>bennu.state().full&&!bennu.state().micro)
 for(let k=0;k<4;k++){await tap('#plus');if((await state()).micro)break}
 await wait(()=>bennu.state().micro)
 await tap('#reset')
 await wait(()=>bennu.state().span>680)
 if(!mobile){
   await p.waitForTimeout(1700)
   for(let i=0;i<17;i++){
    const stateNow=await state()
    if(stateNow.micro)break
    const target=await p.locator('#sample .target').boundingBox()
    assert(target,'Marker lost during scroll')
    await p.mouse.move(target.x+9,target.y+9)
    await p.mouse.wheel(0,-245)
    await p.waitForTimeout(170)
    await p.waitForSelector('#loading',{state:'hidden'})
   }
   assert((await state()).micro,'Scroll did not reach 1 cm')
 }
 assert.deepEqual(errors,[])
 if(!url.startsWith('file:')){
   await p.goto(url+'?nightingale&cm')
   await wait(()=>window.bennu?.state().micro)
   await p.goto(url+'?compare')
   await wait(()=>document.querySelector('#archive').open&&document.querySelector('#beforePhoto').naturalWidth===815)
 }
 console.log(w,'passed')
 await p.close()
 }
}finally{await b.close()}
