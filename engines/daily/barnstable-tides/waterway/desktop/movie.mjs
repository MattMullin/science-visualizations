// From waterway/desktop, after build.py. Render the same WebGL map and DOM at native UHD.
import {chromium} from 'playwright'
import {readFileSync,writeFileSync,existsSync,mkdirSync} from 'node:fs'
import {strict as assert} from 'node:assert'
import {pathToFileURL} from 'node:url'
const wide=!process.argv.includes('--scorton')
const dir=wide?'../../cache/harbor-frames':'../../cache/tide-frames'
mkdirSync(dir,{recursive:true})
const source=readFileSync('../../Barnstable Desktop/Tides.html','utf8')
const refs=JSON.parse(readFileSync('../boston.json','utf8')).predictions
const start=Date.parse('2026-12-24T09:58:00Z'),end=Date.parse('2026-12-24T22:43:00Z')
const frames=900
const movie=source.replace('function beginClock(){',`function beginClock(){
   let frameTime=0,utc=${start}
   Date.now=()=>utc
   choose(utc)
   ref=${JSON.stringify(refs)}.map(parseRow)
   if(!valid(ref,false))throw Error('Bad reference interval')
   window.setFrame=async i=>{
     frameTime=i/30
     utc=${start}+i*${end-start}/${frames-1}
     displayClock()
     updateTide()
     $('ref').textContent='Beach Point · NOAA prediction · 2026'
     await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))
     if(!levelAt(utc)?.shaped||!tideAvailable||gl.getError())throw Error('Unverified frame '+i)
     return [utc,plane]
   }
   window.filmSeconds=()=>frameTime
   displayClock();updateTide()
   return
 `).replace('performance.now()/1700','(window.filmSeconds?.()||0)/1.7').replace('const dt=Math.min(.4,t-(creekUniforms.time??t))','const dt=1/30')
 .replace('</style>',`#clock{font-size:36px}aside{font-size:36px}#ref{font-size:.8em}#height{font-variant-numeric:tabular-nums} </style>`)
writeFileSync(dir+'/page.html',movie)
const browser=await chromium.launch({channel:'chrome',args:['--enable-gpu','--ignore-gpu-blocklist']})
try{
 const page=await browser.newPage({viewport:{width:3840,height:2160},deviceScaleFactor:1,timezoneId:'America/New_York',locale:'en-US',reducedMotion:'no-preference'})
 await page.context().setOffline(true)
 const errors=[]
 page.on('pageerror',e=>{errors.push(e.message);console.error(e)})
 await page.goto(pathToFileURL(dir+'/page.html').href+(wide?'#all':'#scorton'))
 await page.waitForFunction(()=>document.body.dataset.ready==='true'&&!!window.setFrame)
 await page.evaluate(()=>document.fonts.ready)
 assert.deepEqual(await page.evaluate(()=>[map.width,map.height,document.body.dataset.level,document.body.dataset.view]),[3840,2160,wide?'4':'1',wide?'all':'scorton'])
 const cdp=await page.context().newCDPSession(page)
 const record=[]
 const t=Date.now()
 for(let i=0;i<frames;i++){
    const file=dir+'/'+String(i).padStart(4,'0')+'.jpg'
    const data=await page.evaluate(n=>window.setFrame(n),i)
    record.push(data)
    assert.deepEqual(errors,[])
    if(!existsSync(file)){
     const {data:shot}=await cdp.send('Page.captureScreenshot',{format:'jpeg',quality:97,fromSurface:true,optimizeForSpeed:true})
     writeFileSync(file,Buffer.from(shot,'base64'))
    }
    if(i%30===0)console.log(i,((Date.now()-t)/1000).toFixed(1),data)
 }
 writeFileSync(dir+'/frames.json',JSON.stringify(record))
}finally{await browser.close()}
