// Render the real interface at 1920×1080, hold each distinct observation for its exact duration.
import {launch,load} from './browser.mjs'
import {spawnSync} from 'node:child_process'
import {writeFileSync,mkdirSync} from 'node:fs'
import ffmpeg from 'ffmpeg-static'
const browser=await launch()
const story=[
 ['heat',0,1.3],['heat',2,.5],['heat',3,.5],['heat',4,.6],['heat',5,1.1],['heat',6,.6],['heat',7,1.4],
 ['rain',7,1.4],['wet',7,1.4],['drought',7,.85],['drought',8,.65],['drought',10,1.1],
 ['good',0,1.15],['good',3,.65],['good',5,.7],['good',7,.65],['good',9,1.4],
 ['yield',0,1.45],['yield',1,1.85],
 ['price',5,1],['price',6,.8],['price',7,2.35]
]
let list='',last=''
mkdirSync('cache/stills',{recursive:true})
try{
 const page=await browser.newPage({viewport:{width:1536,height:864},deviceScaleFactor:1.25,reducedMotion:'reduce'})
 await load(page)
 for(const [key,index,duration] of story){
   await page.evaluate(([metric,index])=>{
     showFrame(metric==='price'?'markets':['yield','good'].includes(metric)?'land':'weather',index,metric)
   },[key,index])
   await page.evaluate(()=>document.fonts.ready)
   const shot=await page.screenshot({animations:'disabled'})
   last='stills/'+key+'-'+index+'.png'
   writeFileSync('cache/'+last,shot)
   if(key==='heat'&&index===7)writeFileSync('media/thumbnail.png',shot)
   list+="file '"+last+"'\nduration "+duration+"\n"
 }
}finally{await browser.close()}
writeFileSync('cache/frames.txt',list+"file '"+last+"'\n")
const result=spawnSync(ffmpeg,['-y','-hide_banner','-loglevel','warning','-f','concat','-safe','0','-i','cache/frames.txt','-vf','fps=30,format=yuv420p','-c:v','libx264','-crf','15','-preset','fast','-movflags','+faststart','-an','media/Weather-Food.mp4'],{stdio:'inherit'})
if(result.status!==0)throw Error('Video export failed')
console.log('Requested duration',story.reduce((a,b)=>a+b[2],0))
