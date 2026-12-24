import {chromium} from 'playwright'
import {strict as assert} from 'node:assert'
import {pathToFileURL} from 'node:url'
import {writeFileSync} from 'node:fs'
// Browser-only API fixtures intercept all requests to the station endpoint.
// No credential or operational sensor observations are distributed.
const browser=await chromium.launch({channel:'chrome',args:['--enable-gpu','--ignore-gpu-blocklist']})
const tests=[],errors=[]
try{
 for(const width of [390,1440]){
  const p=await browser.newPage({viewport:{width,height:width===390?844:900},hasTouch:width===390,isMobile:width===390})
  p.on('pageerror',e=>errors.push(e.message))
  const txt=id=>p.locator('#'+id).innerText()
  const state=()=>p.locator('body').evaluate(b=>({...b.dataset}))
  const check=async(name,z,source)=>{
   const data=await state()
   assert.equal(data.source,source)
   if(z!==null)assert.ok(Math.abs(+data.navd-z)<.0001,JSON.stringify(data))
   tests.push({width,name,source:data.source,z:data.navd})
  }
  let fixture='pass',calls=0
  await p.route('https://dashboard.hohonu.io/api/**',async route=>{
    const req=route.request(),u=new URL(req.url())
    calls++
    assert.equal(req.headers().authorization,'fixture')
    assert.equal(u.searchParams.get('datum'),'NAVD88')
    assert.equal(u.searchParams.get('qc_level'),'2')
    assert.equal(u.searchParams.get('predictions'),'false')
    if(fixture==='denied')return route.fulfill({status:401,json:{detail:'Unauthorized'}})
    const row=(age,o,f='1,1,1,1,1,1')=>({t:new Date(Date.now()-60000*age).toISOString(),o,f})
    return route.fulfill({json:{meta:{station_id:'hohonu-41',datum:{unit:'m',label:fixture==='bad'?'MLLW':'NAVD88'}},data:{waterlevel:[row(0,null),row(1,1.4,'3,1,1,3,1,1'),row(2,fixture==='stale'?null:.75),row(17,-.1),row(-3,.52)]}}})
  })
  const target=width===390?'../Barnstable Tides - Compact.html':'../Barnstable Tides.html'
  await p.goto(pathToFileURL(target).href,{timeout:60000})
  await p.locator('body[data-ready=true][data-source=noaa]').waitFor({state:'attached',timeout:15000})
  await p.click('#pier')
  const snap=async id=>p.screenshot({path:'proof/gauge-'+width+'-'+id+'.jpg',quality:93})
  await snap('panel')
  assert.equal(await p.locator('#liveChart').getAttribute('href'),'https://dashboard.hohonu.io/chart/hohonu-41')
  await p.fill('#reading','32');await p.fill('#age','2');await p.click('#manual button')
  assert.match(await txt('manualError'),/Check/)
  await p.fill('#reading','8.4');await p.click('#manual button')
  await check('MLLW conversion',8.4*.3048-1.661,'manual')
  assert.equal(await txt('unit'),'ft NAVD88')
  assert.equal(await p.locator('#pierMark').count(),1)
  await snap('reading')
  await p.click('#turns button:first-child')
  await check('forecast preview',null,'noaa')
  await p.click('#now')
  await check('resume',.89932,'manual')
  await p.click('#pier')
  await p.selectOption('#datum','m');await p.fill('#reading','-0.618');await p.fill('#age','14');await p.click('#manual button')
  await check('NAVD88 direct',-.618,'manual')
  await p.evaluate(()=>{window.testClock=Date.now;const before=Date.now();Date.now=()=>before+120000;window.dispatchEvent(new Event('resize'))})
  await check('expired',null,'noaa')
  await p.evaluate(()=>{Date.now=window.testClock})
  await p.click('#pier');await p.click('#auto summary')
  for (fixture of ['bad','stale','denied','pass']){
    await p.fill('#auth','fixture');await p.click('#connect button')
    await p.waitForFunction(()=>!document.getElementById('gstatus').textContent.includes('Checking'))
    if(fixture==='denied')assert.match(await txt('gstatus'),/denied/)
    await check('mock '+fixture,fixture==='pass'?.75:null,fixture==='pass'?'hohonu':'noaa')
  }
  assert.equal(calls,4)
  assert.equal(await p.locator('#auth').inputValue(),'')
  await p.click('#disconnect')
  await check('disconnect',null,'noaa')
  await p.close()
 }
}finally{await browser.close();writeFileSync('proof/gauge-tests.json',JSON.stringify({tests,errors},null,2));console.log(tests.length,errors)}
assert.deepEqual(errors,[])
