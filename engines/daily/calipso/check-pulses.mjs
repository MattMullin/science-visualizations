import {chromium} from 'playwright'
import {pathToFileURL} from 'node:url'
import {existsSync} from 'node:fs'
import assert from 'node:assert/strict'
const browser=await chromium.launch(existsSync(chromium.executablePath())?{}:{channel:'chrome'})
try {
const page=await browser.newPage({viewport:{width:648,height:810}})
await page.goto(pathToFileURL(process.cwd()+'/index.html').href+'?capture&laser')
await page.waitForFunction(()=>window.frameAt!==undefined)
const results=await page.evaluate(()=>{
 const ctx=document.querySelector('#hud').getContext('2d')
 const labels=[],dots=[]
 const txt=ctx.fillText.bind(ctx),arc=ctx.arc.bind(ctx)
 ctx.fillText=(s,...rest)=>{labels.push(s);txt(s,...rest)}
 ctx.arc=(x,y,r,...rest)=>{dots.push([x,y,r]);arc(x,y,r,...rest)}
 const passes=[]
 for (const n of [0,...Array.from({length:61},(_,k)=>376+k),1079]){
  labels.length=dots.length=0
  window.frameAt(n/60)
  const point=dots.find(d=>Math.abs(d[2]-4*648/700)<.001)
  const packet=dots.find(d=>Math.abs(d[2]-3.6*648/700)<.001||Math.abs(d[2]-2.9*648/700)<.001)
  passes.push({n,title:labels[0],px:point?.[0],py:point?.[1],by:packet?.[1]})
 }
 return passes
})
console.table(results.slice(1,8))
assert.deepEqual([...new Set(results.map(q=>q.title))],['1.','2.','3.'])
const cycle=results.slice(1,-1)
for(let i=0;i<60;i++){
 const sign=i%6<3?1:-1
 assert(sign*(cycle[i+1].px-cycle[i].px)>160)
 assert(sign*(cycle[i+1].by-cycle[i].by)>80)
 assert(Math.abs(cycle[i].px-cycle[i%6].px)<.001)
 assert.equal(cycle[i].py,cycle[i%6].py)
}
assert.equal(cycle[0].px,cycle[60].px)
assert(cycle[1].py<cycle[4].py)
assert.equal(cycle.slice(1).filter((v,i)=>v.py>cycle[i].py).length,10)
console.log('Ten synchronized round trips in one second at 60 fps, all headings verified')
}finally{await browser.close()}
