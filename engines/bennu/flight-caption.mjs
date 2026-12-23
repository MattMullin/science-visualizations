import {execFileSync} from 'node:child_process'
import ffmpeg from 'ffmpeg-static'
execFileSync(ffmpeg,['-hide_banner','-loglevel','error','-y','-i','OSIRIS-REx-clean.mp4','-vf','ass=flight-titles.ass','-c:v','libx264','-pix_fmt','yuv420p','-threads','6','-preset','fast','-crf','16','-movflags','+faststart','OSIRIS-REx.mp4'],{windowsHide:true,stdio:'inherit'})
for(const s of [3,10,15,19,23.9])execFileSync(ffmpeg,['-loglevel','error','-y','-ss',String(s),'-i','OSIRIS-REx.mp4','-vf','scale=960:-1','-frames:v','1','review/clip'+s+'.png'],{windowsHide:true})
