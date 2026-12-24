import {launch,view} from './browser.mjs'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {createHash} from 'node:crypto'
const meta=JSON.parse(fs.readFileSync('site/manifest.json'))
for(const [name,info] of Object.entries(meta.derived)){
 const bytes=fs.readFileSync('site/data/'+name+(info.triangles?'.bin':'.jpg'))
 assert.equal(createHash('sha256').update(bytes).digest('hex'),info.sha256)
}
fs.mkdirSync('review',{recursive:true})
const b=await launch(),report={chrome:b.version(),hashes:'passed'}
try{
 const p=await view(b,1440,900)
 const read=page=>page.evaluate(()=>bennu.state())
 const shot=(page,name)=>page.screenshot({path:'review/'+name+'.png',scale:'css'})
 const scale=async page=>{
   const [label,w,span,min]=await page.evaluate(()=>[parseFloat(document.querySelector('#scale span').innerText)*(document.querySelector('#scale span').innerText.includes('cm')?.01:1),document.querySelector('#scale div').getBoundingClientRect().width,bennu.state().span,Math.min(innerWidth,innerHeight)])
   assert(Math.abs(label-w*span/min)<.05)
   assert(await page.evaluate(()=>document.querySelector('#scale').getBoundingClientRect().right>innerWidth*.90))
 }
 assert.equal(await p.evaluate(()=>bennu.quality),'detail')
 await p.waitForSelector('#siteLabel')
 await shot(p,'desktop')
 await scale(p)
 const a=await read(p)
 await p.mouse.move(740,400);await p.mouse.down();await p.mouse.move(950,340,{steps:8});await p.mouse.up()
 assert(Math.abs((await read(p)).lon-a.lon)>20)
 await p.mouse.down({button:'right'});await p.mouse.move(886,390,{steps:3});await p.mouse.up({button:'right'})
 assert(Math.abs((await read(p)).x)>20)
 await p.mouse.wheel(0,-220);await p.waitForTimeout(200)
 assert((await read(p)).span<600)
 await scale(p)
 await p.click('#light');assert.equal((await read(p)).side,1)
 await p.click('#reset');await p.waitForTimeout(1950)
 assert(Math.abs((await read(p)).lon-93)<.001)
 await p.click('#info');await p.waitForSelector('dialog[open]');await p.keyboard.press('Escape')
 await p.click('#full');await p.waitForFunction(()=>document.fullscreenElement!==null)
 await p.keyboard.press('h')
 assert(!await p.isVisible('nav'))
 await p.keyboard.press('f');await p.waitForFunction(()=>!document.fullscreenElement)
 await p.mouse.click(600,450);assert(await p.isVisible('nav'))
 await p.click('#play');await p.waitForTimeout(500);await p.click('#play')
 const pause=await read(p);assert(pause.lon>93)
 await p.waitForTimeout(200);assert.deepEqual(pause,await read(p))
 await p.click('#play');await p.waitForTimeout(400);assert((await read(p)).lon>pause.lon)
 for(const [i,label] of ['Benben','Amihan','Nightingale'].entries()){
   await p.click('#places');await p.locator('[data-view]').nth(i).click()
   await p.waitForSelector('#caption:not([hidden])')
   assert((await p.innerText('#caption')).includes(label))
   assert.equal(await p.isVisible('#siteLabel'),i===2)
   await shot(p,label);await scale(p)
 }
 report.desktop='1440x900. Orbit, right-pan, wheel, scale, light, reset, info, fullscreen, clean, flyby/pause/resume, three places passed.'
 await p.click('#caption button')
 await p.waitForSelector('#tileCaption')
 assert((await read(p)).tile);await scale(p)
 await p.waitForTimeout(300);await shot(p,'closeup')
 await p.click('#light');await p.click('#plus');await p.keyboard.press('ArrowUp')
 await p.waitForTimeout(200);await scale(p)
 await p.click('#back');await p.waitForSelector('#caption:not([hidden])')
 assert(!(await read(p)).tile)
 report.local='Global to PDS close-up, relight, zoom, tilt, projected scale, return passed.'
 await p.close()
 const m=await view(b,390,844,true)
 assert.equal(await m.evaluate(()=>bennu.quality),'mobile')
 await shot(m,'mobile');await scale(m)
 const session=await m.context().newCDPSession(m)
 const touch=(type,coords)=>session.send('Input.dispatchTouchEvent',{type:'touch'+type,touchPoints:coords.map(([x,y],id)=>({x,y,id}))})
 await touch('Start',[[95,430]]);await touch('Move',[[160,410]]);await touch('End',[])
 assert(Math.abs((await read(m)).lon-93)>10)
 await touch('Start',[[145,415],[245,415]])
 await touch('Move',[[110,385],[285,385]])
 await touch('End',[])
 const pinch=await read(m);console.log('pinch',pinch)
 assert(pinch.span<520&&Math.abs(pinch.y)>10)
 await m.tap('#places');await m.locator('[data-view]').nth(2).tap()
 await m.waitForSelector('#caption:not([hidden])');await shot(m,'mobile-site')
 await m.tap('#places');await m.tap('#local')
 await m.waitForSelector('#tileCaption');await m.waitForTimeout(300)
 assert((await read(m)).tile);await scale(m);await shot(m,'mobile-closeup')
 await m.tap('#clean');await m.touchscreen.tap(202,420);assert(await m.isVisible('nav'))
 for(const [width,height] of [[320,568],[844,390],[390,844]]){
   await m.setViewportSize({width,height});await m.waitForTimeout(250)
   const box=await m.locator('nav').boundingBox()
   assert(box.x>=0&&box.x+box.width<=width&&box.y+box.height<=height)
   await scale(m)
 }
 report.touch='Chrome emulation 390x844 DPR 2. Touch orbit, pinch/pan, site, PDS close-up, clean tap passed. Resized to 320x568 and 844x390 for nav and scale checks.'
 report.pinchResult=pinch
 console.log(report)
 fs.writeFileSync('review/results.json',JSON.stringify(report,null,2))
}finally{await b.close()}
