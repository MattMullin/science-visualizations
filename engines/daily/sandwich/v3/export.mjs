import {chromium} from 'playwright';
import ffmpeg from 'ffmpeg-static';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
import {resolve,basename} from 'node:path';
const input=resolve(process.argv[2]||'sandwich.html');
const movie=process.argv[3]||(process.argv[2]?basename(input,'.html')+' - 4K.mp4':'Sandwich - Nadir - 4K.mp4');
const b=await chromium.launch({channel:'chrome'});
try{
 const p=await b.newPage({viewport:{width:1920,height:1080},deviceScaleFactor:2});
 const errors=[];p.on('pageerror',e=>errors.push(e.message));
 await p.goto(pathToFileURL(input).href);await p.evaluate(()=>ready);
 await p.evaluate(()=>{document.body.classList.add('movie');demo.size();const c=document.querySelector("canvas");if(c.width!==3840||c.height!==2160)throw Error("Not 4K")});
 const enc=spawn(ffmpeg,['-hide_banner','-loglevel','error','-n','-f','image2pipe','-framerate','30','-vcodec','mjpeg','-i','pipe:0','-an','-c:v','libx264','-crf','16','-preset','fast','-pix_fmt','yuv420p','-movflags','+faststart',movie],{stdio:['pipe','ignore','inherit']});
 const done=once(enc,'close');let count=0;
 const fps=30;
 try{
  let jpg;for(let i=0;i<19*fps;i++){
   if(i<=234||(i>270&&i<=348)||(i>432&&i<=510)){
   await p.evaluate(t=>demo.frame(t),i/fps);
   jpg=await p.screenshot({type:'jpeg',quality:97});}
   if(!enc.stdin.write(jpg))await once(enc.stdin,'drain');
   count++;
   if(i%60===0)console.log(i,new Date().toISOString());
  }
 }finally{enc.stdin.end()}
 assert.equal((await done)[0],0);assert.deepEqual(errors,[]);console.log(count,count/fps)
}finally{await b.close()}
