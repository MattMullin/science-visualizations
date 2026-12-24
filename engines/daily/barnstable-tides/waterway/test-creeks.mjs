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
  await p.goto(pathToFileURL(file).href+'#creeks',{timeout:60000})
  const snap=async name=>{
    await p.waitForTimeout(850)
    await p.locator('body[data-ready=true]').waitFor({state:'attached'})
    const state=await p.locator('body').evaluate(b=>({...b.dataset,error:document.querySelector('canvas').getContext('webgl2').getError()}))
    assert.equal(state.error,0)
    tests.push({name,width,...state})
    await p.screenshot({path:'proof/creeks-'+width+'-'+name+'.jpg',quality:93})
    return state
  }
  await snap('start')
  await p.locator('#turns button').filter({hasText:'Low'}).first().click()
  const low=await snap('low')
  assert.equal(low.view,'creeks')
  if(width===1440){
    await p.mouse.move(690,315)
    await p.waitForTimeout(120)
    assert.match(await p.innerText('#pick'),/Bed unknown/)
  }
  await p.click('#info')
  await p.click('#channels')
  await p.click('#info')
  assert.ok(!await p.isChecked('#channels'))
  await snap('without')
  if(width===1440){
    await p.mouse.move(690,315)
    assert.match(await p.innerText('#pick'),/No survey value/)
  }
  await p.click('#info');await p.click('#channels');await p.click('#info')
  await p.click('#openFlow')
  await p.selectOption('#reach','8')
  const replay=await snap('replay')
  assert.equal(replay.tide,'replay')
  await p.click('#stopFlow')
  await p.locator('#turns button').filter({hasText:'High'}).first().click()
  await snap('high')
  await p.close()
 }
}finally{await browser.close();writeFileSync('proof/creeks-tests.json',JSON.stringify({tests,errors},null,2));console.log(tests.length,errors)}
assert.deepEqual(errors,[])
