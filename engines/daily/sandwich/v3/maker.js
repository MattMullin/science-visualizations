import {layout,outline,generate} from './terrain.js';
const $=id=>document.getElementById(id),input=$('query'),list=$('list'),view=$('viewer');
const report=s=>$('msg').textContent=s;
const norm=s=>s.trim().toLowerCase().replace(/[, ]+(massachusetts|ma)$/,'').replace(/^(town|city) of /,'').replace(/[^a-z]/g,'');
let index,choices=[],selected=-1,ctrl,html,name,recording;
function close(){list.hidden=true;input.setAttribute('aria-expanded',false);input.removeAttribute('aria-activedescendant');selected=-1}
function preview(t){
 const sample=!t||t.name==='Sandwich';
 $('sample').hidden=!sample;$('outline').hidden=sample;
 if(!sample)outline($('outline'),layout(t));
 $('caption').textContent=sample?'Sandwich · MassGIS 2021 LiDAR':t.name+' · '+t.county+' County · MassGIS'
}
function pick(t){
 input.value=t.name;close();preview(t);report('USGS elevation and aerial imagery · Internet required')
}
function highlight(n){
 if(!choices.length)return;
 selected=(n+choices.length)%choices.length;
 [...list.children].forEach((el,i)=>el.setAttribute('aria-selected',i===selected));
 const el=list.children[selected];input.setAttribute('aria-activedescendant',el.id);el.scrollIntoView({block:'nearest'});preview(choices[selected])
}
function search(){
 if(!index||ctrl)return;
 const q=norm(input.value);
 choices=index.towns.filter(t=>norm(t.name).includes(q)).sort((a,b)=>norm(a.name).indexOf(q)-norm(b.name).indexOf(q));
 list.replaceChildren();
 choices.forEach((t,i)=>{
  const el=document.createElement('button');el.type='button';el.id='town'+i;el.tabIndex=-1;el.setAttribute('role','option');
  el.textContent=t.name;const county=document.createElement('span');county.textContent=t.county;el.append(county);
  el.onclick=()=>pick(t);list.append(el)
 });
 list.hidden=!choices.length;input.setAttribute('aria-expanded',!list.hidden);
 if(q&&choices.length)highlight(0);else{selected=-1;preview(null)}
 report(choices.length?'Choose a town or press Enter.':'No match. Search for a Massachusetts municipality.')
}
input.oninput=search;input.onfocus=()=>input.select();input.onclick=()=>{if(input.value==='Sandwich')input.select()};
input.onblur=()=>setTimeout(()=>{if(!$('place').contains(document.activeElement))close()},180);
input.onkeydown=e=>{
 if(e.key==='Escape'){e.preventDefault();close();return}
 if(['ArrowUp','ArrowDown'].includes(e.key)){
  e.preventDefault();if(list.hidden)search();
  highlight(selected+(e.key==='ArrowDown'?1:-1))
 }
 if(e.key==='Enter'&&selected>=0&&!list.hidden){e.preventDefault();pick(choices[selected]);$('build').requestSubmit()}
};
document.addEventListener('pointerdown',e=>{if(!$('place').contains(e.target))close()});
$('build').onsubmit=async e=>{
 e.preventDefault();if(ctrl){ctrl.abort();return}
 const q=norm(input.value);
 const town=index.towns.find(t=>norm(t.name)===q);
 if(!town){search();report('Choose a Massachusetts city or town from the list.');return}
 pick(town);name=town.name;ctrl=new AbortController();input.disabled=true;$('go').textContent='Cancel';report('Requesting terrain and imagery…');
 try{
  const {data,meta,image}=await generate(town,index,layout(town),ctrl.signal,report);
  ctrl.signal.throwIfAborted();
  const payload='window.GRID='+JSON.stringify(data)+';window.META='+JSON.stringify(meta)+';window.PHOTO="'+image+'"';
  const ticks=Array.from({length:7},(_,i)=>'<span>'+(i===0&&meta.min_m/.3048<data.low?'≤':i===6&&meta.max_m/.3048>data.low+6*data.interval?'≥':'')+(data.low+i*data.interval)+'</span>').join('');
  html=TEMPLATE.replaceAll('__NAME__',name).replace('__CELL__',data.cell.toFixed(1)).replace('__LABELS__',ticks).replace('__PAYLOAD__',()=>payload);
  const loaded=new Promise(resolve=>view.onload=resolve);
  $('result').hidden=false;$('search').hidden=true;
  view.srcdoc=html;await loaded;
  if(!view.contentWindow.ready)throw Error('Map failed to open.');
  await view.contentWindow.ready;
  report('Map ready. Choose another town to build again.')
 }catch(error){
  $('result').hidden=true;$('search').hidden=false;
  report(ctrl.signal.aborted?'Build cancelled.':error.message+' Try again in a current browser with internet access.');ctrl.abort()
 }finally{
  ctrl=null;input.disabled=false;$('go').textContent='Build my map'
 }
};
function save(blob,ext){
 const a=document.createElement('a');a.download=name+' MA.'+ext;a.href=URL.createObjectURL(blob);a.click();setTimeout(()=>URL.revokeObjectURL(a.href),60000)
}
$('back').onclick=()=>{
 $('result').hidden=true;view.removeAttribute('srcdoc');view.onload=null;html='';$('search').hidden=false;input.focus()
};
$('save').onclick=()=>save(new Blob([html],{type:'text/html;charset=utf-8'}),'html');
$('png').onclick=()=>view.contentDocument.querySelector('canvas').toBlob(b=>save(b,'png'));
const video=$('video');
const mime=window.MediaRecorder&&['video/mp4;codecs=avc1.420028','video/webm;codecs=vp9','video/webm','video/mp4'].find(t=>MediaRecorder.isTypeSupported(t));
video.hidden=!mime||!HTMLCanvasElement.prototype.captureStream;
video.onclick=()=>{
 if(recording){recording.cancel=true;recording.stop();return}
 const win=view.contentWindow,api=win.demo,cv=win.document.querySelector('canvas');
 const stream=cv.captureStream(30),parts=[];
 let raf,rec;
 const finish=()=>{
  cancelAnimationFrame(raf);stream.getTracks().forEach(t=>t.stop());
  recording=null;video.textContent='Save clip';$('back').disabled=false;view.inert=false;api.view(0)
 };
 try{
  rec=new MediaRecorder(stream,{mimeType:mime,videoBitsPerSecond:12000000});
  rec.ondataavailable=e=>{if(e.data.size)parts.push(e.data)};
  rec.onerror=()=>{rec.cancel=true;video.textContent='Capture failed'};
  rec.onstop=()=>{
   if(!rec.cancel&&parts.length)save(new Blob(parts,{type:rec.mimeType}),mime.includes('mp4')?'mp4':'webm');
   finish()
  };
  $('back').disabled=true;view.inert=true;recording=rec;api.view(0);api.frame(0);rec.start();
  const start=performance.now();
  function tick(now){
   if(rec.state==='inactive')return;
   const t=Math.min(19,(now-start)/1000);api.frame(t);video.textContent='Cancel '+Math.ceil(19-t)+'s';
   if(t<19)raf=requestAnimationFrame(tick);else rec.stop()
  }
  raf=requestAnimationFrame(tick)
 }catch{finish();video.textContent='Clip unavailable';video.disabled=true}
};
async function init(){
 const bytes=Uint8Array.from(atob(INDEX),c=>c.charCodeAt(0));
 index=await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).json();
 if(!window.CompressionStream||!AbortSignal.any||!document.createElement('canvas').getContext('webgl2'))throw Error();
 pick(index.towns.find(t=>t.name==='Sandwich'));$('go').disabled=false
}
init().catch(()=>report('Please use a current browser with WebGL 2 and compression support.'));
