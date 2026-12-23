'use strict';
const $=s=>document.querySelector(s), canvas=$('canvas'),ctx=canvas.getContext('2d'),map=$('#map'),images={};
let w,h,d,scale,x,y,zoom=1,cx=85,cy=55,split=.4,az=315,mode='sun',labels=true,playing=false,ready=false;
const clamp=(a,b,c)=>Math.max(b,Math.min(c,a));
const ease=t=>{t=clamp(t,0,1);return t*t*(3-2*t)};
function size(){
 w=map.clientWidth;h=map.clientHeight;d=Math.min(2,devicePixelRatio);
 canvas.width=Math.round(w*d);canvas.height=Math.round(h*d);ctx.setTransform(d,0,0,d,0,0);
 draw();
}
function tile(key,alpha=1){
 ctx.globalAlpha=alpha;ctx.drawImage(images[key],x,y,170*scale,110*scale);ctx.globalAlpha=1;
}
function text(t,a,b,font='600 13px Segoe UI, sans-serif',center=false){
 ctx.save();ctx.font=font;ctx.textBaseline='middle';ctx.textAlign=center?'center':'left';
 ctx.shadowColor='#07120f';ctx.shadowBlur=5;ctx.lineWidth=3;ctx.strokeStyle='#1019169c';ctx.strokeText(t,a,b);ctx.fillStyle='#fffef1';ctx.fillText(t,a,b);ctx.restore();
}
function mark(t,m,n,dx,dy,f){
 const a=x+m*scale,b=y+n*scale;
 if(a<split*w+10||a>w-8||b<15||b>h-15)return;
 const fs=w<600?12:Math.round(clamp(w/90,13,21));
 ctx.save();ctx.font='500 '+fs+'px Segoe UI, sans-serif';
 const len=ctx.measureText(t).width+22;
 let l=clamp(a+dx*fs-len/2,Math.max(split*w+4,6),w-len-6),top=b+dy*fs-16;
 if(l+len>w||top<60||top>h-60||Math.abs(a-split*w)<22){ctx.restore();return}
 ctx.globalAlpha=f;ctx.strokeStyle='#fffde9';ctx.lineWidth=1.4;ctx.shadowColor='#0009';ctx.shadowBlur=3;
 ctx.beginPath();ctx.moveTo(a,b);ctx.lineTo(l+len/2,top+16);ctx.stroke();
 ctx.fillStyle='#fffde9';ctx.beginPath();ctx.arc(a,b,3.5,0,Math.PI*2);ctx.fill();
 ctx.fillStyle='#0d1918eb';ctx.beginPath();ctx.roundRect(l,top,len,32,3);ctx.fill();ctx.shadowBlur=0;ctx.fillStyle='#fffce8';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText(t,l+len/2,top+16);ctx.restore();
}
function draw(movie=false,t=0){
 if(!ready)return;
 scale=Math.max(w/170,h/110)*zoom;
 cx=clamp(cx,w/scale/2,170-w/scale/2);cy=clamp(cy,h/scale/2,110-h/scale/2);
 x=w/2-cx*scale;y=h/2-cy*scale;
 if(split<1){
  if(mode==='sun'){
   let k=az*32/360,j=Math.floor(k);
   tile('sun'+j%32);tile('sun'+((j+1)%32),k-j);
  }else tile(mode)
 }
 if(split>0){
  ctx.save();ctx.beginPath();ctx.rect(0,0,w*split,h);ctx.clip();tile('forest');ctx.restore();
 }
 if(split>0&&split<1){
  ctx.fillStyle='#fffef0';ctx.fillRect(w*split-1,0,2,h);
 }
 if(labels){
  const a=movie?ease((t-8.4)/1.1):1;
  mark(w<620?'Summit · interpolated':'Pyramid · interpolated summit',93,35,6,-3.8,a);
  mark('Plaza Dzunun',88,67,7,3.3,a);
  if(w>610)mark('Plaza Icim',51,59,-5,3.4,a);
 }
 const length=[1,2,5,10,20,50].filter(m=>m*scale<=w*.2&&m*scale<=185).pop()||1;
 const margin=movie?45:Math.max(16,w*.023);
 ctx.save();ctx.translate(margin,h-margin);ctx.fillStyle='#fffdec';ctx.shadowBlur=4;ctx.shadowColor='#000';
 ctx.fillRect(0,-3,length*scale,3);ctx.fillRect(0,-8,2,8);ctx.fillRect(length*scale-2,-8,2,8);
 text(length+' m',0,-20,movie?'18px Consolas':'13px Consolas');
 ctx.restore();
 if(movie){
  ctx.fillStyle='#0c1918eb';ctx.fillRect(42,40,404,93);
  ctx.fillStyle='#f4f4e9';ctx.font='34px Georgia';ctx.fillText('Yaxché  /  Kiuic, Yucatán',62,83);
  ctx.fillStyle='#d7ed96';ctx.font='16px Consolas';ctx.fillText('MAYA  /  NASA G-LiHT  /  2013  /  1 m',62,113);
  if(t<1.9||t>3.6)text(t<1.9?'CANOPY HEIGHT':'GROUND RELIEF',w-225,h-55,'600 20px Segoe UI');
  return;
 }
 if(mode==='support'&&split<1){
  const top=w<520?h-86:h-48;
  ctx.fillStyle='#101817ed';ctx.fillRect(w/2-96,top,192,32);
  ctx.font='600 12px Segoe UI';ctx.fillStyle='#84dad4';ctx.fillText('\u25CF Ground hit',w/2-84,top+21);
  ctx.fillStyle='#ffab5d';ctx.fillText('\u25CF No hit',w/2+20,top+21)
 }
 text('↑ N',w-margin-24,h-margin-9,'bold 15px Segoe UI');
 $('#handle').style.left=clamp(split*w,18,w-18)+'px';$('#handle').hidden=playing;
 $('#swipe').value=split*100;
 $('#home').textContent=Number(zoom.toFixed(1))+'×';
 $('#angle').value=Math.round(az)+'°';$('#lamp').value=az;
}
let paused=0,elapsed=0,animation;
function stop(){
 cancelAnimationFrame(animation);paused=0;
 playing=false;$('#play span').textContent='Play reveal';$('#play path').setAttribute('d','M6 4l14 8-14 8Z');
}
function frame(t,movie=true){
 split=1-ease((t-1.7)/6.2);az=315+80*ease((t-8)/5.8);az%=360;
 if(movie){zoom=1+.075*ease((t-8)/6);cx=85;cy=55;mode='sun';labels=true}
 draw(movie,t);
}
function play(){
 if(playing){stop();paused=elapsed;$('#play span').textContent='Resume';draw();return}
 playing=true;$('#play span').textContent='Pause';$('#play path').setAttribute('d','M5 4h4v16H5zM15 4h4v16h-4z');
 mode=$('#mode').value='sun';$('#lamp').disabled=false;zoom=1;cx=85;cy=55;
 const start=performance.now()-paused*1000;
 function tick(now){if(!playing)return;let t=(now-start)/1000;elapsed=t;frame(t,false);if(t>=14){stop();draw()}else animation=requestAnimationFrame(tick)}
 animation=requestAnimationFrame(tick);
}
function setZoom(to,a=w/2,b=h/2){
 stop();const old=zoom;zoom=clamp(to,1,4);cx+=(a-w/2)*(1-old/zoom)/scale;cy+=(b-h/2)*(1-old/zoom)/scale;draw()
}
let drag=null;
map.onpointerdown=e=>{
 if(e.target!==canvas)return;stop();map.setPointerCapture(e.pointerId);
 drag={x:e.clientX,y:e.clientY,cx,cy,swipe:Math.abs(e.clientX-w*split)<30};map.style.cursor='grabbing'
};
map.onpointermove=e=>{
 if(!drag){map.style.cursor=Math.abs(e.clientX-w*split)<30?'ew-resize':'grab';return}
 if(drag.swipe)split=clamp(e.clientX/w,0,1);
 else{cx=drag.cx-(e.clientX-drag.x)/scale;cy=drag.cy-(e.clientY-drag.y)/scale}
 draw();
};
map.onlostpointercapture=()=>{drag=null};
map.onwheel=e=>{e.preventDefault();setZoom(zoom*Math.exp(-e.deltaY*.001),e.clientX,e.clientY-map.offsetTop)};
$('#more').onclick=()=>setZoom(zoom*1.25);$('#less').onclick=()=>setZoom(zoom/1.25);
$('#home').onclick=()=>{stop();zoom=1;cx=85;cy=55;split=.4;az=315;mode=$('#mode').value='sun';$('#lamp').disabled=false;draw()};
$('#swipe').oninput=e=>{stop();split=e.target.value/100;draw()};
$('#earth').onclick=()=>{stop();split=0;draw()};
$('#trees').onclick=()=>{stop();split=1;draw()};
$('#lamp').oninput=e=>{stop();az=+e.target.value;if(split===1)split=0;draw()};
$('#mode').onchange=e=>{stop();mode=e.target.value;$('#lamp').disabled=mode!=='sun';if(split===1||mode==='support')split=0;draw()};
$('#names').onclick=e=>{labels=!labels;e.currentTarget.setAttribute('aria-pressed',labels);draw()};
$('#info').onclick=()=>{stop();draw();$('dialog').showModal()};
$('#full').onclick=()=>document.fullscreenElement?document.exitFullscreen():document.documentElement.requestFullscreen();
$('#play').onclick=play;
window.addEventListener('resize',size);
window.frame=frame;
window.loaded=Promise.all(['forest','relief','sky','support',...Array.from({length:32},(_,i)=>'sun'+i)].map(k=>{
 const img=images[k]=new Image();img.src=window.embedded?.[k]||'data/'+k+'.jpg';return img.decode()
})).then(()=>{ready=true;$('#status').hidden=true;size()}).catch(e=>{$('#status').textContent='Survey images unavailable. Keep the data folder beside index.html.';throw e});
