import {launch,view} from './browser.mjs'
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import ffmpeg from 'ffmpeg-static'
import fs from 'node:fs'
const b=await launch()
const fps=30,n=fps*16
try{
 const p=await view(b,1080,1080,false,'?clean&quality=detail')
 const encoder=spawn(process.env.FFMPEG||ffmpeg,['-y','-loglevel','error','-f','image2pipe','-vcodec','mjpeg','-framerate',String(fps),'-i','-','-an','-vf','scale=in_range=full:out_range=limited:in_color_matrix=bt601:out_color_matrix=bt709,format=yuv420p','-c:v','libx264','-preset','medium','-crf','16','-threads','6','-colorspace','bt709','-color_trc','bt709','-color_primaries','bt709','-movflags','+faststart','-metadata','title=Bennu | OSIRIS-REx Laser Altimeter','-metadata','artist=Matt Mullin | Daily Science Visualizations','-metadata','comment=OLA v21, NASA / University of Arizona / CSA / York University / MDA. NASA SVS model by Kel Elkins. Derived visualization.','Bennu.mp4'],{windowsHide:true,stdio:['pipe','inherit','inherit']})
 const done=once(encoder,'close')
 for(let i=0;i<n;i++){
   const url=await p.evaluate(t=>{
     window.bennu.frame(t)
     return document.querySelector('canvas').toDataURL('image/jpeg',.98)
   },i/(n-1))
   const data=Buffer.from(url.split(',')[1],'base64')
   if(i===0)fs.writeFileSync('Bennu.jpg',data)
   if(i%60===0)console.log(i,data.length)
   if(!encoder.stdin.write(data))await once(encoder.stdin,'drain')
 }
 encoder.stdin.end()
 if((await done)[0])throw Error('ffmpeg failed')
}finally{await b.close()}
