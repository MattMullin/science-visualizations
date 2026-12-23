import {launch,load,serve,file} from './browser.mjs'
import assert from 'node:assert/strict'
import fs from 'node:fs'
const browser=await launch(),server=await serve()
const report={errors:[],screens:[],answers:[]}
try{
 for(const [width,height,url] of [[1440,900,server.url],[390,844,file],[1280,720,file]]){
  const page=await browser.newPage({viewport:{width,height},reducedMotion:'reduce',isMobile:width===390,hasTouch:width===390})
  page.on('pageerror',e=>report.errors.push(e.message))
  page.on('console',m=>{if(m.type()==='error')report.errors.push(m.text())})
  if(url===file)await page.context().setOffline(true)
  await load(page,url)
  async function capture(metric){
    await page.waitForTimeout(80)
    const name='qa/'+width+'-'+metric+'.png'
    report.screens.push(name)
    await page.screenshot({path:name})
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width)
    assert.equal(await page.evaluate(()=>document.documentElement.scrollHeight),height)
  }
  await capture('home')
  await page.keyboard.press('ArrowRight')
  assert.equal(await page.evaluate(()=>storyState.index),8)
  await page.keyboard.press('Home')
  await page.keyboard.press('Space')
  await page.waitForTimeout(1050)
  await page.keyboard.press('Space')
  assert.equal(await page.evaluate(()=>storyState.index),1)
  if(width===1440){
   await page.keyboard.press('f')
   await page.waitForFunction(()=>!!document.fullscreenElement,null,{timeout:2000})
   await page.keyboard.press('f')
  }
  for(const [act,key,idx] of [['weather','heat',5],['weather','rain',9],['weather','wet',9],['weather','drought',10],['land','good',9],['land','yield',1],['markets','price',7]]){
    await page.click('[data-act='+act+']')
    if(key!=='price')await page.locator('#layers button').nth(({heat:0,rain:1,wet:2,drought:3,good:0,yield:1})[key]).click()
    await page.locator('#time').evaluate((t,i)=>{t.value=i;t.dispatchEvent(new Event('input'))},idx)
    assert.equal(await page.evaluate(()=>storyState.metric),key)
    await capture(key)
    await page.click('#evidence')
    const summary=await page.locator('#drawer .inside p').nth(1).innerText()
    assert.ok(!/undefined|NaN|Choose |Select a|Use a/.test(summary),summary)
    await page.keyboard.press('Escape')
  }
  await page.click('[data-act=weather]')
  await page.click('#ask')
  for(const b of await page.locator('.suggestion').all()){
    await b.click()
    const answer=await page.locator('#answer').innerText()
    if(width===1440)report.answers.push(answer)
    assert.ok(await page.locator('#answer a').count(),answer)
  }
  await page.fill('#question','What was the price in August 2012?')
  await page.press('#question','Enter')
  assert.ok(await page.locator('#drawer').isVisible())
  assert.match(await page.locator('#answer').innerText(),/7\.63/)
  await capture('ask')
  await page.keyboard.press('Escape')
  const checks=await page.evaluate(()=>{
    const a=q=>foodTools.answer(q,storyState)
    return [a('Will County yield in 2012'),a('marketing year price'),a('price in December 2013'),a('Iowa corn price June 2012'),a('predict 2020'),a('Illinois condition 2012-08-05'),a('What was Iowa yield in 2012?'),a('Compare U.S. yield in 2011 and 2012'),a('drought in Iowa 2012-08-07'),a('Yield in 17167 2012')]
  })
  assert.ok(!checks[0].error && checks[1].text.includes('6.89'))
  assert.ok(checks.slice(2,5).every(c=>c.error))
  assert.equal(checks[5].value,4);assert.equal(checks[6].value,137)
  assert.equal(checks[7].percent.toFixed(1),'-16.2')
  assert.equal(checks[8].value,100);assert.ok(checks[9].value>0)
  const extra=await page.evaluate(()=>[
    foodTools.county_yield('17031',2012).value,
    foodTools.drought_area('17','2012-08-07').value,
    ...['July corn price in Nebraska','weekly price in July 2012','price from July to August 2012','Iowa yield in 2010','Iowa condition on 2012-08-06'].map(q=>!!foodTools.answer(q).error)
  ])
  assert.deepEqual(extra,[null,94.11,true,true,true,true,true])
  await page.close()
  console.log(width,'passed')
 }
 assert.deepEqual(report.errors,[])
}finally{
 fs.writeFileSync('qa/test.json',JSON.stringify(report,null,2))
 console.log(report.errors)
 await browser.close();server.close()
}
