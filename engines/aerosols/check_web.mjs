// Run against the portfolio app URL. Measure changes presented to the timeline
// on animation frames, independently of the display's refresh rate.
import {chromium} from 'playwright';
import assert from 'node:assert/strict';

const url=process.argv[2]||'https://mattmullin.space/aerosols/explore.html';
const browser=await chromium.launch({channel:'chrome',args:['--enable-unsafe-swiftshader']});
try {
  const page=await browser.newPage({viewport:{width:1440,height:900},reducedMotion:'no-preference'});
  const cdp=await page.context().newCDPSession(page);
  await cdp.send('Network.enable');
  await cdp.send('Network.emulateNetworkConditions',{
    offline:false,latency:55,downloadThroughput:2500000,uploadThroughput:1000000
  });
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('response',r=>{if(r.status()>=400)errors.push(r.url())});
  const start=Date.now();
  await page.goto(url);
  await page.locator('#status').waitFor({state:'hidden'});
  console.log('Startup (ms)',Date.now()-start);
  const stats=await page.evaluate(async()=>{
    const slider=document.getElementById('scrub');
    const start=performance.now(), gaps=[];
    let last=start,v=+slider.value,wraps=0;
    await new Promise(resolve=>{
      function update(t){
        const next=+slider.value;
        if(v!==next){
          if(next<v)wraps++;
          gaps.push(t-last);last=t;v=next;
        }
        if(t-start<26000)requestAnimationFrame(update);
        else resolve();
      }
      requestAnimationFrame(update);
    });
    gaps.push(performance.now()-last);
    gaps.sort((a,b)=>a-b);
    return {wraps,updates:gaps.length-1,p95:gaps[Math.floor(gaps.length*.95)],
      max:gaps.at(-1),gapsOver100:gaps.filter(g=>g>100).length,
      rotation:document.querySelector('#spin').getAttribute('aria-pressed')};
  });
  console.log(stats);
  assert.equal(stats.wraps,1);
  assert.equal(stats.rotation,'true');
  assert.deepEqual(errors,[]);
  await page.context().setOffline(true);
  await page.locator('#play').click();
  for(const t of [359,12,242,0]){
    await page.locator('#scrub').evaluate((e,n)=>{
      e.value=n;e.dispatchEvent(new Event('input'));
    },t);
    const label=new Date(Date.UTC(2024,7,1,1+3*t,30)).toUTCString().slice(5,16);
    await page.waitForFunction(d=>document.getElementById('date').textContent===d,label);
  }
  console.log('Offline scrubbing passed');
}finally{await browser.close()}
