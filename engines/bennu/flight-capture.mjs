import {launch} from './browser.mjs'
import {openFlight} from './flight-check.mjs'
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import fs from 'node:fs'
import ffmpeg from 'ffmpeg-static'
const b=await launch(),fps=30,frames=24*fps
try{
 const p=await openFlight(b,1920,1080)
 const enc=spawn(ffmpeg,['-y','-loglevel','error','-f','image2pipe','-vcodec','mjpeg','-framerate',String(fps),'-i','-','-an','-vf','scale=in_range=full:out_range=limited:in_color_matrix=bt601:out_color_matrix=bt709,format=yuv420p','-c:v','libx264','-preset','fast','-crf','16','-threads','6','-colorspace','bt709','-color_trc','bt709','-color_primaries','bt709','-movflags','+faststart','-metadata','title=OSIRIS-REx | Scanning Bennu','-metadata','artist=Matt Mullin | Daily Science Visualizations','-metadata','comment=Reconstruction of OLA scan 04000, July 1 2019. NASA VTAD and SVS / University of Arizona / CSA / York University / MDA / PDS / NAIF. Time remapped. Beam illustrated.','OSIRIS-REx-clean.mp4'],{windowsHide:true,stdio:['pipe','inherit','inherit']})
 const done=once(enc,'close')
 for(let i=0;i<frames;i++){
   const u=await p.evaluate(t=>{window.flight.frame(t);return document.querySelector('canvas').toDataURL('image/jpeg',.986)},i/fps)
   const data=Buffer.from(u.split(',')[1],'base64')
   if(i===64)fs.writeFileSync('OSIRIS-REx.jpg',data)
   if(i%90===0)console.log(i,data.length)
   if(!enc.stdin.write(data))await once(enc.stdin,'drain')
 }
 enc.stdin.end()
 if((await done)[0])throw Error('ffmpeg failed')
}finally{await b.close()}
