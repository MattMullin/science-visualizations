import {chromium} from 'playwright';
import assert from 'node:assert/strict';
const b=await chromium.launch({channel:'chrome'});const errors=[];
try{
 for(let [w,h,mobile] of [[1400,860,false],[390,844,true],[320,620,true],[844,390,true]]){
 const p=await b.newPage({viewport:{width:w,height:h},hasTouch:mobile,isMobile:mobile});
 p.on('pageerror',e=>errors.push(e.message));p.on('request',r=>{if(r.url().startsWith('http'))errors.push(r.url())});
 await p.goto(new URL('sandwich.html',import.meta.url).href);
 await p.evaluate(()=>ready);p.setDefaultTimeout(6500);
 const state=()=>p.evaluate(()=>demo.state());
 const hit=s=>mobile?p.tap(s):p.click(s);
 const check=()=>p.evaluate(()=>[...document.querySelectorAll('footer button,footer input')].filter(e=>e.offsetWidth).every(el=>{const r=el.getBoundingClientRect();return r.x>=-1&&r.right<=innerWidth+1&&r.bottom<=innerHeight+1}));
 assert.ok(await check());
 for(let i of [2,1,0]){
  await hit('nav button:nth-child('+(i+1)+')');
  assert.equal((await state()).mode,i);
  if(!i||i===1){
   let x=w*.5,y=h*.49;
   if(mobile)await p.touchscreen.tap(x,y);else await p.mouse.click(x,y);
   let info=await state();console.log(w,i,info.sample,await p.textContent('#reading'));
   assert.ok(info.sample>0);
   assert.equal(parseFloat(await p.textContent('#reading')),Math.round(((info.sample&16383)/100-10)/.3048));
  }
 }
 await hit('#reset');await p.evaluate(()=>demo.compare(.44));
 const handle=await p.locator('#handle').boundingBox();
 const a=handle.x+handle.width/2,d=handle.y+handle.height/2;
 if(mobile){
 const c=await p.context().newCDPSession(p);
 for(const [type,touchPoints] of [['touchStart',[{x:a,y:d}]],['touchMove',[{x:a+55,y:d}]],['touchEnd',[]]])await c.send('Input.dispatchTouchEvent',{type,touchPoints})
 }else{await p.mouse.move(a,d);await p.mouse.down();await p.mouse.move(a+95,d);await p.mouse.up()}
 await p.waitForFunction(()=>demo.state().split>.47);
 if(mobile)await p.waitForTimeout(450); // Chrome suppresses taps immediately following a simulated fling.
 await hit('#aerial');await p.waitForFunction(()=>demo.state().split===1);
 await hit('#lidar');await p.waitForFunction(()=>demo.state().split===0);
 await p.locator('#mix').press('End');assert.equal((await state()).split,1);
 await p.locator('#height').press('End');assert.equal((await state()).factor,8);
 await hit('#tour');await p.waitForFunction(()=>demo.state().playing&&demo.state().factor>2);
 await hit('#tour');const paused=await state();assert.ok(!paused.playing);
 await hit('#tour');await p.waitForFunction(t=>demo.state().playhead>t,paused.playhead);
 await hit('#tour');
 for(const [t,height,coverage] of [[0,4,0],[3.5,4,0],[8,1,0],[10.3,1,.5],[12,1,1],[15.7,1,.5],[19,1,0]]){
  await p.evaluate(t=>demo.frame(t),t);const f=await state();
  if(t>=8)assert.ok(Math.hypot(f.pos[0],f.pos[2])<.0001&&f.overhead===1);
  assert.ok(Math.abs(f.factor-height)<.001&&Math.abs(f.split-coverage)<.001)
 }
 await hit('#reset');const initial=await state();
 if(mobile){
  const c=await p.context().newCDPSession(p);
  const touch=async(type,coords)=>c.send('Input.dispatchTouchEvent',{type,touchPoints:coords.map(([x,y],id)=>({x,y,id}))});
  const x=w/2,y=h/2;
  await touch('touchStart',[[x,y]]);await touch('touchMove',[[x+45,y+12]]);await touch('touchEnd',[]);
  assert.notDeepEqual((await state()).pos,initial.pos);
  await touch('touchStart',[[x-35,y],[x+35,y]]);await touch('touchMove',[[x-55,y+15],[x+65,y+15]]);await touch('touchEnd',[]);
  const s=await state();assert.ok(s.zoom>1.2);assert.notDeepEqual(s.aim,initial.aim)
 }else{
  await p.mouse.move(620,470);await p.mouse.down();await p.mouse.move(720,450);await p.mouse.up();assert.notDeepEqual((await state()).pos,initial.pos);
  await p.keyboard.down('Shift');await p.mouse.down();await p.mouse.move(630,490);await p.mouse.up();await p.keyboard.up('Shift');
  assert.notDeepEqual((await state()).aim,initial.aim);
  await p.mouse.wheel(0,-360);await p.waitForFunction(()=>demo.state().zoom>1.1);
  await hit('#fullscreen');await p.waitForFunction(()=>document.fullscreenElement!==null);await hit('#fullscreen');
 }
 await p.locator('#height').press('Home');assert.equal((await state()).factor,1);
 await hit('#reset');await hit('#spin');await p.waitForFunction(()=>document.querySelector('#spin').textContent==='Pause');await hit('#spin');
 await hit('#about');assert.ok(await p.isVisible('dialog'));await hit('#close');
 assert.equal((await state()).error,0);
 await p.close()
 }
 assert.deepEqual(errors,[]);console.log('Passed');
}finally{await b.close()}
