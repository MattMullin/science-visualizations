import {chromium} from 'playwright'
import {mkdirSync} from 'node:fs'
import assert from 'node:assert/strict'
const b=await chromium.launch({channel:'chrome'});
const dir=process.argv.includes('live')?'production':'review'
const base=dir==='production'?'https://mattmullin.space/daily/sandwich/':new URL('./',import.meta.url).href
mkdirSync(dir,{recursive:true})
try{
 for(const [width,height] of [[1440,900],[390,844],[320,640],[844,390]]){
 const mobile=width!==1440,p=await b.newPage({viewport:{width,height},isMobile:mobile,hasTouch:mobile,acceptDownloads:true})
 const errors=[];p.on('pageerror',e=>{console.log(e.message.slice(0,140));errors.push(e.message)})
 p.setDefaultNavigationTimeout(120000);
 await p.goto(base+(dir==='production'?'index.html':'sandwich.html'));await p.evaluate(()=>ready);
 const state=async()=>await p.evaluate(()=>demo.state());
 const hit=async s=>mobile?await p.tap(s):await p.click(s)
 const screenshot=async label=>p.screenshot({path:dir+'/'+width+'-'+label+'.jpg',quality:92})
 await screenshot('start');const start=await state()
 await hit('#tour');await p.waitForTimeout(330);
 await hit('#aerial');await p.waitForTimeout(600);let partial=await state();
 assert(partial.spinning&&partial.split>0&&partial.split<1);assert.equal(partial.base,start.base)
 await p.waitForTimeout(1050);let photo=await state();assert.equal(photo.split,1);assert.notDeepEqual(photo.pos,partial.pos)
 await hit('#lidar');await p.waitForTimeout(1640);assert.equal((await state()).split,0);
 await hit('#tour');
 if(mobile){
 const c=await p.context().newCDPSession(p)
 for(const [type,pts] of [['touchStart',[[130,height*.4]]],['touchMove',[[192,height*.4+22]]],['touchEnd',[]]])await c.send('Input.dispatchTouchEvent',{type,touchPoints:pts.map(([x,y],id)=>({x,y,id}))})
 }else{
 await p.mouse.move(650,420);await p.mouse.down();await p.mouse.move(855,475,{steps:4});await p.mouse.up()
 }
 const end=await state();assert(end.spinning&&end.playing);assert.equal(end.base,start.base);assert.equal(end.zoom,start.zoom)
 await hit('#tour');await hit('#reset');
 if(!mobile){
 await p.mouse.move(715,417);await p.mouse.wheel(0,-450);await p.waitForFunction(()=>demo.state().zoom>1.1);
 await p.keyboard.down('Shift');await p.mouse.down();await p.mouse.move(610,490);await p.mouse.up();await p.keyboard.up('Shift');
 }
 const initial=await state();await hit('#exports');await screenshot('dialog')
 if(width===1440||width===390){
 for(const kind of (mobile?['relief']:['relief','photo',...(process.argv.includes('clip')?['clip']:[])])){
 const download=p.waitForEvent('download',{timeout:120000});await hit('[data-kind='+kind+']');
 const file=await download;await file.saveAs(dir+'/'+width+'-'+file.suggestedFilename());console.log(file.suggestedFilename())
 }
 }
 await hit('#closeExport');const after=await state();
 for(const key of ['pos','base','aim','factor','zoom','split'])assert.deepEqual(after[key],initial[key])
 assert.equal(after.error,0);assert.deepEqual(errors,[]);console.log('passed',width)
 await p.close()
 }
}finally{await b.close()}
