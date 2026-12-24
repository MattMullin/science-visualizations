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
  await p.goto(pathToFileURL(file).href+(width===390?'#flow':'#all'),{timeout:60000})
  const snap=async name=>{
    await p.waitForTimeout(850)
    await p.locator('body[data-ready=true]').waitFor({state:'attached'})
    const state=await p.locator('body').evaluate(b=>({...b.dataset,error:document.querySelector('canvas').getContext('webgl2').getError()}))
    assert.equal(state.error,0)
    tests.push({name,width,...state})
    await p.screenshot({path:'proof/replay-'+width+'-'+name+'.jpg',quality:93})
    return state
  }
  if(width===1440)await p.click('#openFlow')
  const init=await snap('low')
  assert.equal(init.tide,'replay');assert.equal(init.flow,'60')
  assert.equal(await p.innerText('#height'),'-5.2')
  await p.click('#runFlow');await p.waitForTimeout(750);await p.click('#runFlow')
  assert.ok(Number((await snap('play')).flow)>60)
  await p.focus('#flowTime');await p.keyboard.press('Home')
  assert.equal((await snap('midnight')).flow,'0')
  await p.click('#creekPoint')
  assert.equal((await snap('bass')).view,'east')
  await p.click('#stopFlow')
  assert.equal((await snap('now')).tide,'now')
  await p.close()
 }
}finally{await browser.close();writeFileSync('proof/replay-tests.json',JSON.stringify({tests,errors},null,2));console.log(tests.length,errors)}
assert.deepEqual(errors,[])
