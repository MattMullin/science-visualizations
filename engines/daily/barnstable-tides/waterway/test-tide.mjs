import { chromium } from 'playwright'
import {pathToFileURL} from 'node:url'
import {strict as assert} from 'node:assert'
import {writeFileSync} from 'node:fs'
const browser=await chromium.launch({channel:'chrome',args:['--enable-gpu','--ignore-gpu-blocklist']})
const errors=[],tests=[]
const lite=process.argv.includes('--lite'),offline=process.argv.includes('--offline')
try{
for(const width of [1440,390]){
 const height=width===390?844:900
 const p=await browser.newPage({viewport:{width,height},hasTouch:width===390,isMobile:width===390})
 p.on('pageerror',e=>{errors.push(e.message);console.error(e.message)})
 p.on('console',m=>{if(m.type()==='error'){errors.push(m.text());console.error(m.text())}})
 p.on('response',r=>{if(r.url().startsWith('https:'))console.log(r.status(),r.url().slice(0,100))})
 const ready=async id=>{
   const loc=p.locator('body[data-view="'+id+'"][data-ready=true]')
   await loc.waitFor({timeout:12000,state:'attached'})
   await p.waitForTimeout(240)
   await loc.waitFor({timeout:8000,state:'attached'})
 }
 const snap=async id=>{
   await p.screenshot({path:'proof/'+(offline?'offline-':lite?'compact-':'tide-')+width+'-'+id+'.jpg',quality:93})
   const status=await p.evaluate(()=>({source:document.body.dataset.source,view:document.body.dataset.view,navd:document.body.dataset.navd,mode:document.body.dataset.tide,display:document.querySelector('#height').textContent,time:document.querySelector('#stamp').textContent,method:document.querySelector('#method').textContent.slice(0,82),level:document.body.dataset.level,err:document.querySelector('canvas').getContext('webgl2').getError()}))
   tests.push({width,id,...status});console.log(width,id,JSON.stringify(status))
   assert.equal(status.err,0);if(lite)assert.ok(Number(status.level)>=4)
   assert.ok(Math.abs((Number(status.navd)+1.732)/.3048-Number(status.display))<.06)
   return status
 }
 if(offline)await p.context().setOffline(true)
 await p.goto(pathToFileURL(lite?'../Barnstable Tides - Compact.html':'../Barnstable Tides.html').href,{waitUntil:'load',timeout:60000})
 await ready('basin')
 const now=await snap('now')
 assert.equal(now.mode,'now')
 assert.equal(now.source,offline?'saved':'noaa')
 await p.locator('#time').focus()
 await p.keyboard.press('ArrowRight')
 assert.equal(await p.locator('body').getAttribute('data-tide'),'preview')
 await p.click('#now')
 await p.locator('#turns button').first().click()
 await p.waitForTimeout(300)
 const turn=await snap('turn')
 await p.locator('#turns button').first().click()
 await p.waitForTimeout(300)
 const other=await snap('other')
 assert.ok(Math.abs(turn.navd-other.navd)>1)
 await p.click('#play');await p.waitForTimeout(780);await p.click('#play')
 assert.equal(await p.locator('body').getAttribute('data-tide'),'preview')
 await p.click('#now')
 assert.equal(await p.locator('body').getAttribute('data-tide'),'now')
 await p.selectOption('#reach','0');await ready('all');await snap('all')
 await p.selectOption('#reach','4');await ready('neck')
 await p.click('#plus');await ready('neck')
 await snap('neck')
 await p.click('#info');await p.locator('#details').waitFor({state:'visible'})
 await p.click('#info');await p.click('#reset');await ready('basin')
 await p.close()
}
}finally{await browser.close();writeFileSync(offline?'proof/offline-tests.json':lite?'proof/compact-tests.json':'proof/tidal-tests.json',JSON.stringify({tests,errors},null,2))}
if(!process.argv.includes('--offline'))assert.deepEqual(errors,[])

