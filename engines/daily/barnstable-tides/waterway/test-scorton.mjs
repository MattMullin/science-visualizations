import {chromium} from 'playwright'
import {strict as assert} from 'node:assert'
import {pathToFileURL} from 'node:url'
import {writeFileSync} from 'node:fs'
const browser=await chromium.launch({channel:'chrome',args:['--enable-gpu','--ignore-gpu-blocklist']})
const tests=[],errors=[]
try{
 for(const width of [1440,390]){
  const p=await browser.newPage({viewport:{width,height:width===390?844:900},isMobile:width===390,hasTouch:width===390})
  p.setDefaultTimeout(9000)
  p.on('pageerror',e=>{console.log(e.message);errors.push(e.message)})
  p.on('console',m=>{if(m.type()==='error'){errors.push(m.text());console.error(m.text())}})
  const file=process.argv.includes('--full')?'../Barnstable Tides.html':'../Barnstable Tides - Compact.html'
  await p.context().setOffline(true)
  await p.clock.setFixedTime(new Date('2029-03-31T11:08:00Z'))
  await p.goto(pathToFileURL(file).href+'#scorton',{timeout:60000})
  const snap=async name=>{
    await p.waitForTimeout(850)
    await p.locator('body[data-ready=true]').waitFor({state:'attached'})
    const state=await p.locator('body').evaluate(b=>({...b.dataset,error:document.querySelector('canvas').getContext('webgl2').getError()}))
    assert.equal(state.error,0)
    tests.push({name,width,...state})
    await p.screenshot({path:'proof/scorton-'+(process.argv.includes('--full')?'full-':'')+width+'-'+name+'.jpg',quality:93})
    return state
  }
  await snap('start')
  await p.locator('#turns button').filter({hasText:'Low'}).first().click()
  const low=await snap('low')
  assert.equal(low.view,'scorton')
  assert.equal(low.navd,'-2.3440')
  assert.equal(await p.inputValue('#reach'),'9')
  assert.equal(await p.isChecked('#channels'),true)
  await p.click('#info')
  await p.click('#channels')
  await p.click('#info')
  assert.ok(!await p.isChecked('#channels'))
  await snap('without')
  await p.click('#info');await p.click('#channels');await p.click('#info')
  await p.locator('#turns button').filter({hasText:'High'}).first().click()
  const high=await snap('high')
  assert.ok(+high.navd>0)
  await p.click('#openFlow')
  await p.selectOption('#reach','9')
  const replay=await snap('replay')
  assert.equal(replay.tide,'replay')
  assert.equal(replay.view,'scorton')
  await p.click('#stopFlow')
  await p.close()
 }
}finally{await browser.close();writeFileSync(process.argv.includes('--full')?'proof/scorton-full-tests.json':'proof/scorton-tests.json',JSON.stringify({tests,errors},null,2));console.log(tests.length,errors)}
assert.deepEqual(errors,[])
