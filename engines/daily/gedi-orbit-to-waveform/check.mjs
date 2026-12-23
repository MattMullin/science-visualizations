import {spawnSync} from 'node:child_process'
import ffmpeg from 'ffmpeg-static'
import {createHash} from 'node:crypto'
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs'
import assert from 'node:assert/strict'
const path='GEDI-Big-Sur-4K.mp4',exe=process.env.FFMPEG||ffmpeg
mkdirSync('cache',{recursive:true})
function run(args){
 let r=spawnSync(exe,['-y','-xerror','-nostdin','-hide_banner','-i',path,...args],{encoding:'utf8',maxBuffer:8000000})
 if(r.status!==0)throw Error(r.stderr)
 return r.stderr
}
let log=run(['-map','0:v:0','-f','null','-'])
assert.match(log,/Video: h264.*3840x2160.*30 fps/)
assert.match(log,/Duration: 00:00:37.00/)
assert.match(log,/frame=\s*1110\b/)
writeFileSync('cache/decode.log',log)
const at=[6,47,100,138,192,228,269,287,360,472,543,665,736,872,975,1070]
run(['-vf','select='+at.map(n=>'eq(n\\,'+n+')').join('+')+',scale=640:360,tile=4x4','-frames:v','1','-q:v','2','cache/decoded.jpg'])
const data=readFileSync(path)
const report={path,frames:1110,seconds:37,format:'3840x2160 30 fps AVC / H.264',bytes:data.length,sha256:createHash('sha256').update(data).digest('hex'),md5:createHash('md5').update(data).digest('hex'),inspectedFrames:at}
writeFileSync('verification.json',JSON.stringify(report,null,2))
console.log(report)
