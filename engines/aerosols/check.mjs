// Exercise the built site, including reading gzip bytes without Vite's middleware.
import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {gunzipSync} from 'node:zlib';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {preview} from 'vite';

const root=fileURLToPath(new URL('../../dist/aerosols/',import.meta.url));
for(let i=0;i<360;i++){
  const bytes=gunzipSync(readFileSync(root+'fields/'+String(i).padStart(3,'0')+'.bin.gz'));
  assert.equal(bytes.length,1152*721*4);
}
const server=await preview({root:fileURLToPath(new URL('.',import.meta.url)),configFile:false,
  build:{outDir:root},preview:{host:'127.0.0.1'}});
let browser;
try{
  browser=await chromium.launch({channel:'chrome',args:['--enable-unsafe-swiftshader']});
  const p=await browser.newPage({viewport:{width:1366,height:800},reducedMotion:'reduce'});
  const errors=[];
  p.on('pageerror',e=>errors.push(e.message));
  p.on('console',msg=>{if(msg.type()==='error')errors.push(msg.text())});
  const go=id=>p.locator('#'+id).click();
  const seek=t=>p.locator('#scrub').evaluate((input,t)=>{
    input.value=t;
    input.dispatchEvent(new Event('input'));
  },t);
  const waitForTime=time=>p.waitForFunction(s=>document.querySelector('#time').textContent===s,time);
  await p.goto(process.env.AEROSOL_TEST_URL||server.resolvedUrls.local[0]);
  await p.waitForSelector('#status',{state:'hidden'});
  await go('map');
  await p.mouse.click(766,386);
  await p.waitForSelector('#pin',{state:'visible'});
  // Independently checked against the full GEOS-FP 01:30 NetCDF file.
  assert.deepEqual(await p.locator('.reading').allTextContents(),['0.035','0.016','0.019','0.042']);
  await go('layers button:nth-child(2)');
  assert.equal(await p.locator('#layers button').nth(1).getAttribute('aria-pressed'),'false');
  await go('resetLayers');
  await go('home');
  await seek(359);
  await waitForTime('22:30 UTC');
  assert.equal(await p.locator('#date').textContent(),'14 Sep 2024');
  await seek(114.5);
  await waitForTime('09:00 UTC');
  await go('globe');
  await go('play');
  await p.waitForFunction(()=>Number(document.querySelector('#scrub').value)>115);
  await go('play');
  await go('info');
  await go('close');
  await p.setViewportSize({width:390,height:844});
  await go('film');
  await p.waitForFunction(()=>document.querySelector('#time').textContent==='NASA SVS');
  await p.waitForFunction(()=>{
    const c=document.getElementById('world'), gl=c.getContext('webgl2');
    const bytes=new Uint8Array(80*80*4);
    gl.readPixels(160,400,80,80,gl.RGBA,gl.UNSIGNED_BYTE,bytes);
    return bytes.some((v,i)=>i%4!==3&&v>30);
  });
  await go('play');
  await p.waitForFunction(()=>document.querySelector('#date').textContent.startsWith('0:01'));
  await go('data');
  await p.waitForFunction(()=>document.querySelector('#time').textContent.endsWith('UTC'));
  assert.deepEqual(errors,[]);
  console.log('Verified 360 grids, point values, layers, dates, playback, mobile film and return to data.');
}finally{
  await browser?.close();
  server.httpServer.close();
}
