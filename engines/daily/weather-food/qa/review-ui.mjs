import {launch,serve,load} from '../scripts/browser.mjs'
import fs from 'node:fs'
import assert from 'node:assert/strict'
const results=[],errors=[]
const browser=await launch(), server=await serve()
try{
for(const viewport of [{width:1366,height:768},{width:390,height:844}]){
  const {width}=viewport
  const p=await browser.newPage({viewport,reducedMotion:'reduce',hasTouch:width<500,isMobile:width<500})
  p.on('pageerror',e=>errors.push(String(e)))
  p.on('console',m=>{if(m.type()==='error')errors.push(m.text())})
  p.on('response',r=>{if(!r.ok())errors.push(r.status()+' '+r.url())})
  await load(p,server.url)
  const shot=async name=>p.screenshot({path:'qa/review-'+width+'-'+name+'.png',animations:'disabled'})
  await shot('initial')
  const range=()=>p.locator('#time').inputValue()
  const orig=Number(await range())
  await p.keyboard.press('ArrowLeft');assert.equal(Number(await range()),orig-1)
  await p.keyboard.press('Space');await p.waitForTimeout(1100);await p.keyboard.press('Space')
  assert.equal(Number(await range()),orig)
  const geo=[]
  for(const [act,layer] of [['weather','Heat'],['weather','Rainfall'],['weather','Soil wetness'],['weather','Drought'],['land','Crop condition'],['land','Corn yield'],['markets',null]]){
    await p.locator('[data-act="'+act+'"]').click()
    if(layer)await p.getByRole('button',{name:layer,exact:true}).click()
    await p.waitForTimeout(70)
    const scene=await p.evaluate(()=>{
      const bounds=id=>{
        const r=document.querySelector(id).getBoundingClientRect()
        return [r.x,r.y,r.width,r.height].map(Math.round)
      }
      return {...storyState,focus:bounds('#focus path'),stage:bounds('#stage'),readout:bounds('.reading'),map:bounds('#map'),scroll:[document.documentElement.scrollWidth,document.documentElement.scrollHeight],value:document.querySelector('#reading').innerText}
    })
    geo.push(scene)
    if(scene.scroll[0]>viewport.width||scene.scroll[1]>viewport.height)errors.push([layer,scene.scroll])
    if(['drought','good','yield','price'].includes(scene.metric))await shot(scene.metric)
    await p.locator('#evidence').click()
    const evidence=await p.locator('#drawer .inside p').nth(1).textContent()
    if(/Choose |Select a|Use a /.test(evidence))errors.push([layer,evidence])
    await p.keyboard.press('Escape')
  }
  await p.locator('#ask').click()
  const suggestions=await p.locator('#drawer .suggestion').all()
  const answers={}
  for(const b of suggestions){
    const q=await b.innerText()
    await b.click()
    answers[q]=await p.locator('#answer').innerText()
    if(!await p.locator('#answer a').count())errors.push(q+' > '+answers[q])
  }
  await shot('ask')
  results.push({viewport,geo,answers})
  await p.close()
}
} finally{
await browser.close()
server.close()
fs.writeFileSync('qa/review-ui.json',JSON.stringify({results,errors},null,2))
console.log({errors})
}
