import {launch,view,url} from './browser.mjs'
import assert from 'node:assert/strict'
import fs from 'node:fs'
const b=await launch()
const result=[]
try{
 for(const mobile of [false,true]){
   const w=mobile?390:1440,h=mobile?844:900
   const page=await view(b,w,h,mobile,url.startsWith('file:')?'':'?elevation')
   const name=mobile?'phone-map':'desktop-map'
   const state=()=>page.evaluate(()=>window.bennu.state())
   const tap=async()=>{if(mobile)await page.touchscreen.tap(w/2,h/2);else await page.mouse.click(w/2,h/2)}
   const shot=async n=>page.screenshot({path:'review/'+name+n+'.png',scale:'css'})
   const reading=()=>page.innerText('#reading')
   assert((await state()).elevation)
   await tap()
   await page.waitForSelector('#pin',{state:'visible',timeout:4000})
   const general=await reading()
   console.log(name,general)
   await shot('')
   await page.click('#elevation')
   assert(!(await state()).elevation)
   await page.keyboard.press('e')
   assert((await state()).elevation)
   await page.click('#places');await page.click('#local')
   await page.waitForSelector('#tileCaption');await page.waitForTimeout(450)
   await tap()
   const local=await reading()
   console.log(name,local)
   const height=parseFloat(local.replace('≈ ','').replace('−','-'))
   assert(Math.abs(height+24.6)<.5)
   assert(local.includes('55.9° N')&&local.includes('41.8° E'))
   await shot('-close')
   await page.click('#grid')
   await page.waitForFunction(()=>bennu.state().full)
   await page.waitForSelector('#siteLabel')
   await tap()
   assert.match(await reading(),/55\.9° N +41\.8° E/)
   await page.click('#grid')
   await page.waitForFunction(()=>!bennu.state().full)
   await page.click('#back');await page.waitForSelector('#caption:not([hidden])')
   await tap()
   const region=await reading()
   console.log(name,region)
   assert(Math.abs(parseFloat(region.replace('≈ ','').replace('−','-'))-height)<1)
   await page.click('#clean');assert(!await page.isVisible('#legend'))
   await tap();await page.waitForSelector('#legend')
   for(const [width,height] of (mobile?[[320,568],[375,667],[844,390]]:[[1024,768],[1280,720]])){
      await page.setViewportSize({width,height});await page.waitForTimeout(200)
      const boxes=await page.evaluate(()=>['header','.top','nav','#legend','#scale','.zoom'].map(id=>document.querySelector(id).getBoundingClientRect().toJSON()))
      for(const [i,box] of boxes.entries()){
        assert(box.left>=0&&box.right<=width&&box.top>=0&&box.bottom<=height,JSON.stringify(box))
        for(const box2 of boxes.slice(i+1))assert(box.right<=box2.left||box2.right<=box.left||box.bottom<=box2.top||box2.bottom<=box.top,JSON.stringify([width,box,box2]))
      }
   }
   result.push({name,general,local,region})
   await page.close()
 }
 fs.writeFileSync('review/elevation-checks.json',JSON.stringify(result,null,2))
}finally{await b.close()}
