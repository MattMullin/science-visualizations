import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {mkdirSync} from 'node:fs';
mkdirSync('qa',{recursive:true});
const b=await chromium.launch({channel:'chrome'});
try{
 for(const name of process.argv.slice(2)){
 const mobile=name==='Chelsea'||name==='Boston', tag='qa/'+name;
 const p=await b.newPage({viewport:mobile?{width:390,height:844}:{width:1400,height:860},hasTouch:mobile,isMobile:mobile,acceptDownloads:true});
 p.on('pageerror',e=>console.log('ERROR',e.message.slice(0,200)));
 p.on('console',m=>{if(m.type()==='error')console.log(m.text().slice(0,300))});
 p.on('requestfailed',r=>console.log('failed',r.url().slice(0,150),r.failure()));
 p.setDefaultNavigationTimeout(120000);
 await p.goto(process.env.LIVE?'https://mattmullin.space/daily/sandwich/make.html':new URL('Town Maker.html',import.meta.url).href);
 await p.waitForSelector('#go:enabled',{timeout:8000});
 await p.screenshot({path:tag+'start.jpg'});
 await p.fill('#query',name.slice(0,-1));await p.screenshot({path:tag+'match.jpg'});
 const opt=p.getByRole('option').filter({hasText:new RegExp('^'+name)});
 mobile?await opt.first().tap():await opt.first().click();
 assert.equal(await p.inputValue('#query'),name);
 mobile?await p.tap('#go'):await p.click('#go');
 await p.waitForFunction(()=>document.querySelector('#go').textContent==='Build my map',null,{timeout:246000});
 console.log(name,await p.innerText('#msg'));
 assert.ok(await p.isVisible('#viewer'));
 const frame=p.frames()[1];await frame.evaluate(()=>ready);
 console.log(await frame.evaluate(()=>[META.valid_pixels,META.town_pixels,META.min_m,META.max_m,META.approximate_ground_sample_m,demo.state()]));
 await p.screenshot({path:tag+'map.jpg',quality:94});
 await frame.evaluate(()=>demo.frame(8));await p.screenshot({path:tag+'opt.jpg',quality:94});
 await frame.evaluate(()=>demo.frame(16));await p.screenshot({path:tag+'nadir.jpg',quality:94});
 for(const id of ['save','relief',...(name==='Amherst'?['clip']:[])]){
 if(id!=='save'&&!await frame.isVisible('#exportPanel'))await frame.click('#exports')
 const [file]=await Promise.all([p.waitForEvent('download',{timeout:140000}),id==='save'?p.click('#save'):frame.click('[data-kind='+id+']')]);
 const href='qa/'+file.suggestedFilename();await file.saveAs(href);console.log(href);
 if(id==='save'){
 const offline=await b.newPage();await offline.route('http**/*',r=>r.abort());await offline.goto(new URL(href,import.meta.url).href);await offline.evaluate(()=>ready);
 assert.equal(await offline.evaluate(()=>META.municipality),name);assert.equal(await offline.evaluate(()=>demo.state().error),0);
 await offline.click('#tour');await offline.waitForTimeout(330);await offline.click('#tour');assert.ok(await offline.evaluate(()=>demo.state().playhead>0));
 await offline.close();
 }
 }
 await p.click('#back');await p.waitForSelector('#query');await p.close()
 }
}finally{await b.close()}
