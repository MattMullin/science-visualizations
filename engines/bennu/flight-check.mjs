import {launch} from './browser.mjs'
import {pathToFileURL} from 'node:url'
import assert from 'node:assert/strict'
export async function openFlight(b,w,h,mobile=false,web=false,clean=true){
 const p=await b.newPage({viewport:{width:w,height:h},hasTouch:mobile,isMobile:mobile})
 p.on('pageerror',e=>console.log('ERROR',e))
 p.on('console',m=>{if(m.type()==='error'||m.type()==='warning')console.log(m.text().slice(0,1400))})
 const url=web?(process.env.BENNU_FLIGHT_URL||'http://127.0.0.1:8731/flight/'):pathToFileURL('OSIRIS-REx.html').href
 await p.goto(url+'?pause'+(clean?'&clean':''))
 await p.waitForFunction(()=>!!window.flight,null,{timeout:18000})
 return p
}
if(process.argv[1].endsWith('flight-check.mjs')){
 const {mkdirSync}=await import('node:fs');mkdirSync('review',{recursive:true})
 const b=await launch()
 try{
  const p=await openFlight(b,1100,620)
  for(const t of [0,5,9,12.3,16,20,23.5]){
   await p.evaluate(t=>flight.frame(t),t)
   await p.screenshot({path:'review/pass'+t+'.png'})
  }
  await p.keyboard.press('h')
  await p.click('[data-mode=ship]');await p.click('#rays')
  assert(!(await p.evaluate(()=>flight.state().overlay)))
  await p.click('#rays');await p.click('#play');await p.waitForTimeout(300)
  await p.click('#play')
  await p.screenshot({path:'review/flight-ui.png'})
  await p.click('[data-mode=deck]');await p.click('#actual')
  const before=await p.evaluate(()=>[flight.state(),performance.now()])
  await p.waitForTimeout(1200)
  const after=await p.evaluate(()=>[flight.state(),performance.now()])
  assert(after[0].realtime&&after[0].mode==='deck')
  const drift=Math.abs((after[0].stamp-before[0].stamp)-(after[1]-before[1])*.001)
  assert(drift<.25,'Real time drift '+drift)
  console.log('real time check',drift)
  await p.click('[data-mode=film]')
  assert(!(await p.evaluate(()=>flight.state().realtime)))
  await p.close()
  const phone=await openFlight(b,390,844,true,true,false)
  await phone.screenshot({path:'review/flight-mobile.png'})
  await phone.tap('[data-mode=cloud]')
  await phone.screenshot({path:'review/flight-mobile-cloud.png'})
  assert.equal(await phone.evaluate(()=>flight.state().mode),'cloud')
  for(const [width,height] of [[320,568],[390,844],[844,390]]){
   await phone.setViewportSize({width,height});await phone.waitForTimeout(150)
   const fit=await phone.evaluate(()=>[...document.querySelectorAll('button:not(dialog button),input')].every(el=>{
    const r=el.getBoundingClientRect();return r.left>=0&&r.right<=innerWidth&&r.bottom<=innerHeight
   }))
   assert(fit,'controls outside viewport '+width)
  }
  console.log('mobile control checks passed')
 }finally{await b.close()}
}
