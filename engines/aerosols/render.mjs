import {createServer} from 'vite';
import {chromium} from 'playwright';
import ffmpeg from 'ffmpeg-static';
import {fileURLToPath} from 'node:url';
import {spawn} from 'node:child_process';
import {existsSync, mkdirSync, writeFileSync} from 'node:fs';
import {once} from 'node:events';
import {setTimeout as delay} from 'node:timers/promises';

const args=new Set(process.argv.slice(2));
const map=args.has('--map');
const clean=map||args.has('--clean');
const root=fileURLToPath(new URL('.',import.meta.url));
const output=fileURLToPath(new URL('../../output/aerosols/',import.meta.url));
mkdirSync(output,{recursive:true});
const name=output+(map?'Aerosols-map':clean?'Aerosols-clean':'Aerosols');
const fps=30, count=60*fps;
const server=await createServer({root,configFile:false,server:{host:'127.0.0.1',port:5189,watch:null,hmr:false}});
await server.listen();
let browser,proc;
try {
  browser=await chromium.launch({channel:'chrome',args:['--enable-unsafe-swiftshader']});
  const page=await browser.newPage({viewport:{width:1920,height:map?960:1080}});
  // Vite indexes public files at startup. Include slices prepared during capture.
  await page.route(/\/fields\/\d{3}\.bin\.gz$/,route=>{
    const file=new URL(route.request().url()).pathname.split('/').pop();
    return route.fulfill({path:root+'public/fields/'+file,contentType:'application/octet-stream'});
  });
  page.on('pageerror',console.error);
  page.on('requestfailed',req=>console.warn(req.url(),req.failure()));
  await page.goto(server.resolvedUrls.local[0]+'?capture');
  await page.waitForFunction(()=>typeof window.renderAt==='function');
  proc=spawn(ffmpeg,['-loglevel','error','-y','-f','image2pipe','-framerate',String(fps),
    '-c:v','mjpeg','-i','pipe:0','-c:v','libx264','-threads','6','-crf','16',
    '-preset','fast','-pix_fmt','yuv420p','-movflags','+faststart',name+'.mp4'],
    {stdio:['pipe','ignore','inherit']});
  const exit=once(proc,'close');
  for(let f=0;f<count;f++){
    const u=f/(count-1),t=u*359;
    for(const k of [Math.floor(t),Math.min(359,Math.floor(t)+1)]){
      const file=root+'public/fields/'+String(k).padStart(3,'0')+'.bin.gz';
      if(!existsSync(file)){
        console.log('Waiting for',file);
        if(!args.has('--wait'))throw Error('Run prepare.py before rendering');
        for(let j=0;j<300&&!existsSync(file);j++) await delay(1000);
      }
    }
    const longitude=map?0:-66+360*u;
    const latitude=map?0:5+11*Math.sin(2*Math.PI*u);
    const jpg=Buffer.from(await page.evaluate(params=>window.renderAt(...params),
      [t,longitude,latitude,map?2/1.95:.91,map,clean]),'base64');
    if(f%150===0){
      console.log(f,'of',count,new Date().toISOString());
      writeFileSync(name+'-'+f+'.jpg',jpg);
    }
    if(!proc.stdin.write(jpg))await once(proc.stdin,'drain');
  }
  proc.stdin.end();
  const [code]=await exit;
  if(code!==0)throw Error('FFmpeg failed with exit code '+code);
  console.log('Saved',name+'.mp4');
}finally{
  proc?.stdin.end();
  await browser?.close();
  await server.close();
}
