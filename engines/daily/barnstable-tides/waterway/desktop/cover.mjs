import {chromium} from 'playwright'
import {pathToFileURL} from 'node:url'
const b=await chromium.launch({channel:'chrome',args:['--enable-gpu','--ignore-gpu-blocklist']})
try{
 const p=await b.newPage({viewport:{width:1600,height:900},deviceScaleFactor:1})
 await p.context().setOffline(true)
 await p.clock.setFixedTime(new Date('2026-12-24T15:30Z'))
 const wide=!process.argv.includes('--scorton')
 await p.goto(pathToFileURL('../../Barnstable Desktop/Tides.html').href+(wide?'#all':'#scorton'))
 await p.waitForFunction(()=>document.body.dataset.ready==='true')
 await p.evaluate(()=>{wall.labels(false);wall.motion(false)})
 await p.screenshot({path:wide?'../harbor-cover.jpg':'../cover.jpg',quality:91})
}finally{await b.close()}
