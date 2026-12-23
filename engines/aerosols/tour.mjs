// Render the native 4K UI and WebGL globe to a silent H.264 walkthrough.
import {createServer} from 'vite';
import {chromium} from 'playwright';
import ffmpeg from 'ffmpeg-static';
import {fileURLToPath} from 'node:url';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {mkdirSync,writeFileSync,renameSync} from 'node:fs';

const preview=process.argv.includes('--proof');
const fast=process.argv.includes('--timelapse');
const root=fileURLToPath(new URL('.',import.meta.url));
const out=fileURLToPath(new URL('../../output/aerosols/',import.meta.url));
const name=out+(fast?'aerosols-in-motion-4k':'GEOS Aerosols - Interactive Globe Tour - 4K');
const stills=out+(fast?'timelapse':'tour');
mkdirSync(stills,{recursive:true});
const vite=await createServer({root,configFile:false,server:{host:'127.0.0.1',port:5197,watch:null,hmr:false}});
await vite.listen();
let browser,proc;
try{
  browser=await chromium.launch({channel:'chrome',args:['--enable-unsafe-swiftshader']});
  const p=await browser.newPage({viewport:{width:1920,height:1080},deviceScaleFactor:2});
  p.on('console',m=>{if(m.type()==='error')console.error(m.text())});
  p.on('pageerror',e=>console.error(e));
  await p.goto(vite.resolvedUrls.local[0]+(fast?'?timelapse':'?walkthrough'));
  await p.waitForFunction(()=>typeof window.walkFrame==='function');
  const fps=30,frames=(fast?24:53)*fps;
  let finished;
  if(!preview){
    proc=spawn(ffmpeg,['-loglevel','error','-y','-f','image2pipe','-framerate',String(fps),'-c:v','mjpeg',
      '-i','pipe:0','-an','-vf','scale=in_range=pc:out_range=tv:in_color_matrix=bt601:out_color_matrix=bt709,format=yuv420p',
      '-c:v','h264_nvenc','-preset','p5','-rc','vbr','-cq','18','-b:v',fast?'22M':'25M','-maxrate',fast?'28M':'45M','-bufsize',fast?'40M':'80M',
      '-g','60','-colorspace','bt709','-color_trc','bt709','-color_primaries','bt709','-movflags','+faststart',
      name+'.partial.mp4'],{stdio:['pipe','ignore','inherit']});
    finished=once(proc,'close');
  }
  const proofs=(fast?[0,1.5,3,5,7,8,9,10,12,14,16,17,18,20,22,23.8]:[0,5,8.6,10.5,12,14,16,19,22,26,28,32,36,39,43,46,52]).map(t=>Math.round(t*fps));
  for(let i=0;i<frames;i++){
    if(preview&&!proofs.includes(i))continue;
    await p.evaluate(t=>window.walkFrame(t),i/fps);
    const jpg=await p.screenshot({type:'jpeg',quality:96,scale:'device',timeout:60000});
    if(preview||i%150===0||i===frames-1){
      writeFileSync(stills+'/'+String(i).padStart(4,'0')+'.jpg',jpg);
      console.log(i,frames,new Date().toISOString());
    }
    if(proc&&!proc.stdin.write(jpg))await once(proc.stdin,'drain');
  }
  if(proc){
    proc.stdin.end();
    const [code]=await finished;
    if(code!==0)throw Error('FFmpeg exit '+code);
    renameSync(name+'.partial.mp4',name+'.mp4');
  }
}finally{
  proc?.stdin.end();
  await browser?.close();
  await vite.close();
}
