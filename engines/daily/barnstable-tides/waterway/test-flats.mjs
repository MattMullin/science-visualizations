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
  await p.goto(pathToFileURL(file).href+'#all',{timeout:60000})
  const snap=async name=>{
    await p.waitForTimeout(850)
    await p.locator('body[data-ready=true]').waitFor({state:'attached'})
    const state=await p.locator('body').evaluate(b=>({...b.dataset,error:document.querySelector('canvas').getContext('webgl2').getError()}))
    assert.equal(state.error,0)
    tests.push({name,width,...state})
    await p.screenshot({path:'proof/flats-'+width+'-'+name+'.jpg',quality:93})
    return state
  }
  await p.locator('#turns button').filter({hasText:'Low'}).first().click()
  assert.equal((await snap('low')).tide,'preview')
  await p.click('#check')
  const check=await snap('check')
  assert.equal(check.view,'shoal');assert.equal(check.source,'comparison');assert.equal(check.navd,'-1.5370')
  await p.focus('#swipe');await p.keyboard.press('End');await snap('sat')
  await p.keyboard.press('Home');await snap('model')
  assert.equal(await p.locator('#swipe').inputValue(),'0')
  await p.click('#return')
  const current=await snap('return')
  assert.equal(current.tide,'now');assert.equal(current.view,'all')
  await p.close()
 }
}finally{await browser.close();writeFileSync('proof/flats-tests.json',JSON.stringify({tests,errors},null,2));console.log(tests.length,errors)}
assert.deepEqual(errors,[])
