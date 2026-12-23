import {open} from './browser.mjs'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {pathToFileURL} from 'node:url'
import {matchCrest} from '../profile.js'
const meta=JSON.parse(readFileSync('data/manifest.json'))
const data=readFileSync('data/elevation.bin')
const example=[0,1,2].map(t=>Array.from({length:81},(_,i)=>1210+.01*data.readInt16LE(2*(t*1e6+410410+i))))
assert.deepEqual(matchCrest(example,1,.42),{ids:[31,40,45],shift:14,allow:2})
assert.equal(matchCrest(example.map(v=>v.slice(0,10)),1,.42),undefined)
for(const mobile of [false,true]){
 const name=mobile?'mobile':'desktop'
 const {page,browser}=await open(mobile?390:1440,mobile?844:900)
 const errors=[]
 page.on('pageerror',e=>errors.push(e.message))
 page.setDefaultTimeout(6500)
 try{
 const click=sel=>mobile?page.tap(sel):page.click(sel)
 const point=(x,y)=>mobile?page.touchscreen.tap(x,y):page.mouse.click(x,y)
 const pose=()=>page.evaluate(()=>dunes.pose)
 const start=await pose()
 const samples=await page.evaluate(cells=>cells.map(p=>[0,1,2].map(t=>dunes.sample(p.e-382500,3633500-p.n,t))),meta.knownCells)
 assert.deepEqual(samples,meta.knownCells.map(p=>p.z))
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true)
 await page.screenshot({path:'cache/'+name+'-view.png'})
 for(const i of [2,3,1]){
  await click('#dates button:nth-child('+i+')')
  assert.deepEqual(await pose(),start)
  assert.equal(await page.evaluate(()=>dunes.mode[1]),i-1)
 }
 await click('#delta')
 await page.screenshot({path:'cache/'+name+'-change.png'})
 for(const i of [1,2,3]){
  await click('#dates button:nth-child('+i+')')
  assert.deepEqual(await pose(),start)
  assert.equal(await page.evaluate(()=>dunes.mode[2]),i-1)
 }
 await click('#swipe')
 const grip=await page.locator('#grip').boundingBox()
 await page.mouse.move(grip.x+22,grip.y+22);await page.mouse.down()
 await page.mouse.move(grip.x+94,grip.y+22,{steps:3});await page.mouse.up()
 assert.ok((await page.locator('#grip').boundingBox()).x>grip.x+60)
 await page.screenshot({path:'cache/'+name+'-swipe.png'})
 await click('#surface')
 await click('#plus');assert.ok((await pose()).d<start.d)
 await click('#minus')
 await page.mouse.move(190,340);await page.mouse.down();await page.mouse.move(260,390);await page.mouse.up()
 assert.notEqual((await pose()).yaw,start.yaw)
 await page.keyboard.down('Shift');await page.mouse.down();await page.mouse.move(200,345);await page.mouse.up();await page.keyboard.up('Shift')
 assert.notEqual((await pose()).x,start.x)
 await click('#home');assert.deepEqual(await pose(),start)
 await click('#draw');await click('#example')
 assert.match(await page.textContent('#match'),/14.0 m toward B/)
 await page.screenshot({path:'cache/'+name+'-profile.png'})
 await click('#redraw')
 const points=await page.evaluate(()=>[-89.5,-9.5].map(x=>dunes.project(x,89.5,2)))
 for(const [x,y] of points)await point(x,y)
 assert.ok(await page.isVisible('#chartWrap'),await page.textContent('#instruction'))
 assert.match(await page.textContent('#readings'),/UTM 13N/)
 await click('#how');assert.ok(await page.isVisible('#about'))
 await click('dialog button');await click('#close');await click('#home')
 await click('#full')
 await page.waitForFunction(()=>document.body.classList.contains('clean'))
 assert.ok(!await page.isVisible('footer'))
 await point(210,340)
 await page.waitForFunction(()=>!document.body.classList.contains('clean'))
 await page.context().setOffline(true)
 await page.goto(pathToFileURL('The Moving Desert.html').href)
 await page.waitForFunction(()=>window.dunes?.ready)
 await click('#delta');assert.ok(await page.isVisible('#legend'))
 assert.deepEqual(errors,[])
 console.log(name+' passed, including offline file')
 }finally{await browser.close()}
}
