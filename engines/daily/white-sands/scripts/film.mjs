import {open} from './browser.mjs'
import {spawn} from 'node:child_process'
import {matchCrest} from '../profile.js'
import {readFileSync,writeFileSync} from 'node:fs'
import {once} from 'node:events'
import ffmpeg from 'ffmpeg-static'
const data=readFileSync('data/elevation.bin')
const line=[0,1,2].map(t=>Array.from({length:81},(_,i)=>1210+.01*data.readInt16LE(2*(t*1e6+410410+i))))
const {ids}=matchCrest(line,1,JSON.parse(readFileSync('data/manifest.json')).alignment.worstXY95_m)
const {browser,page}=await open(1920,1080)
const proof=process.argv.includes('--proof')
const rate=30
const ff=proof?null:spawn(ffmpeg,['-y','-hide_banner','-loglevel','error','-f','image2pipe','-framerate',String(rate),'-vcodec','mjpeg','-i','-','-an','-c:v','libx264','-crf','16','-preset','medium','-pix_fmt','yuv420p','-movflags','+faststart','-metadata','title=The Moving Desert | White Sands LiDAR','-metadata','comment=NCALM / NSF, Gary Kocurek via OpenTopography. CC BY 4.0. Cropped, aligned and shaded. doi:10.5069/G9Q23X5P, 10.5069/G9ZK5DMD, 10.5069/G97D2S2D','moving-desert.mp4'],{stdio:['pipe','inherit','inherit']})
await page.evaluate(()=>{
 document.body.classList.add('clean')
 window.dispatchEvent(new Event('resize'))
 window.film=document.createElement('canvas');film.width=1920;film.height=1080
})
let last,buffer
for(const f of proof?[0,119,120,195,270,345]:Array.from({length:480},(_,i)=>i)){
 const key=f<120?f:Math.floor((f-120)/75)+120
 if(key!==last){
 const frame=await page.evaluate(({f,ids})=>{
  const ctx=film.getContext('2d'),primary='#202924',rust='#b7441f'
  const title=f<120,delta=f>=345,stage=Math.min(2,Math.floor((f-120)/75))
  const k=f/120
  const pose=title?{x:55-40*k,z:40-14*k,yaw:36-9*k,pitch:12.1,d:378-54*k}:{x:-48,z:94,yaw:23,pitch:24,d:137}
  dunes.shot(pose,title?0:stage,delta)
  ctx.drawImage(document.querySelector('#scene'),0,0)
  function text(str,x,y,font,color=primary,ls=0){
   ctx.fillStyle=color;ctx.font=font;ctx.letterSpacing=ls+'px';ctx.fillText(str,x,y)
  }
  if(title){
   text('WHITE SANDS    /    NEW MEXICO',80,76,'bold 24px Segoe UI',rust,4)
   text('The Moving Desert',74,193,'116px Georgia',primary,-5)
   text('Three airborne LiDAR surveys of gypsum dunes',80,251,'32px Segoe UI')
  }else{
   ctx.fillStyle='#f8f7f2';ctx.fillRect(0,0,1920,145)
   text(delta?'HEIGHT CHANGE    /    JAN 2009 – JUN 2010':'WHITE SANDS    /    FIXED VIEW',62,52,'bold 22px Segoe UI',rust,3)
   text(delta?'Where the surface rose and fell':['24 January 2009','26 September 2009','6 June 2010'][stage],58,117,'58px Georgia',primary,-2)
   if(delta){
    text('●  Lower',1120,86,'bold 30px Segoe UI','#1c5b81')
    text('●  Higher',1310,86,'bold 30px Segoe UI',rust)
    text('Only changes > 0.60 m',1516,86,'28px Segoe UI')
   }else text('SURVEY    0'+(stage+1)+'    /    03',1512,86,'bold 26px Segoe UI',primary,3)
  }
  if(!title&&!delta){
   const along=m=>dunes.project(m-89.5,89.5,stage)
   const [x,y]=along(ids[stage])
   ctx.beginPath()
   for(let m=0;m<=80;m++){const [a,b]=along(m);ctx.lineTo(a,b)}
   ctx.lineWidth=6;ctx.strokeStyle='#ffffffcc';ctx.stroke()
   ctx.lineWidth=3;ctx.strokeStyle=primary;ctx.stroke()
   ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x,y-83);ctx.stroke()
   ctx.fillStyle=primary;ctx.beginPath();ctx.roundRect(x-152,y-138,304,56,7);ctx.fill()
   text('Crest on this profile',x-123,y-101,'bold 26px Segoe UI','#fff')
   ctx.beginPath();ctx.arc(x,y,13,0,2*Math.PI);ctx.fillStyle=rust;ctx.fill()
   ctx.strokeStyle='#fff';ctx.lineWidth=5;ctx.stroke()
  }
  ctx.fillStyle='rgba(248,247,242,.94)';ctx.fillRect(0,1014,1920,66)
  text('NCALM  /  NSF     ·     G. Kocurek via OpenTopography     ·     CC BY 4.0',60,1057,'23px Segoe UI')
  text((title?'24 JAN 2009     /     ':'')+'4× VERTICAL SCALE',title?1340:1570,1057,'bold 21px Segoe UI',primary,2)
  return film.toDataURL('image/jpeg',.965).split(',')[1]
 },{f,ids})
 buffer=Buffer.from(frame,'base64');last=key
 }
 if(f===0)writeFileSync('thumbnail.jpg',buffer)
 if(proof)writeFileSync('cache/film'+f+'.jpg',buffer)
 else if(!ff.stdin.write(buffer))await once(ff.stdin,'drain')
 if(f%60===0)console.log(f)
}
if(ff){ff.stdin.end();const [code]=await once(ff,'exit');if(code)throw Error('FFmpeg '+code)}
await browser.close()
