// JPEG luma planes hold four independent log-encoded fields, never RGB composites.
// Keep an always-resident scrub timeline and a moving window of finer textures.
const surfaces = new Map(), motion = new Map(), sent = new Set();
let at=0, paused=false, version=0, running=false, detailTimer, mode='auto', active=true;
const nativeSent=new Set(), pending=new Map();
let windowSize=24;
async function pack(name){
  for(let attempt=0;attempt<3;attempt++){
    try{
      const signal=AbortSignal.timeout?.(18000);
      const r=await fetch('./v1/'+name+'.bin',{signal});
      if(!r.ok) throw Error('HTTP '+r.status);
      const bytes=await r.arrayBuffer(), data=new DataView(bytes), frames=[];
      for(let pos=0;pos<bytes.byteLength;){
        const id=data.getUint16(pos,true), n=data.getUint32(pos+2,true);
        frames.push([id,new Uint8Array(bytes,pos+6,n)]);
        pos+=6+n;
      }
      return frames;
    }catch(error){
      if(attempt===2) throw error;
      await new Promise(resolve=>setTimeout(resolve,400*(attempt+1)));
    }
  }
}
// Some WebKit builds expose bitmap decoding but no canvas in a worker.
const decoding=new Map();
let serial=0;
function decodeOnPage(bytes){
  const key=++serial;
  return new Promise((resolve,reject)=>{
    decoding.set(key,{resolve,reject});
    const jpeg=bytes.slice();
    postMessage({type:'decode',key,jpeg},[jpeg.buffer]);
  });
}
async function decode(bytes){
  if(typeof OffscreenCanvas==='undefined'||typeof createImageBitmap==='undefined'){
    const {pixels,w,height}=await decodeOnPage(bytes);
    return unpack(pixels,w,height);
  }
  const image=await createImageBitmap(new Blob([bytes],{type:'image/jpeg'}));
  const w=image.width, h=w*5/8+1, plane=w*image.height/4;
  if(!surfaces.has(w)){
    surfaces.set(w,new OffscreenCanvas(w,image.height).getContext('2d',{willReadFrequently:true}));
  }
  const ctx=surfaces.get(w);
  ctx.drawImage(image,0,0);
  image.close();
  const pixels=ctx.getImageData(0,0,w,plane*4/w).data;
  return unpack(pixels,w,plane*4/w);
}
function unpack(pixels,w,height){
  const h=w*5/8+1, plane=w*height/4;
  const grid=new Uint8Array(w*h*4);
  for(let i=0;i<grid.length;i+=4){
    grid[i]=pixels[i]; grid[i+1]=pixels[i+plane*4];
    grid[i+2]=pixels[i+plane*8]; grid[i+3]=pixels[i+plane*12];
  }
  return {w,h,grid};
}
function send(frames,type){
  postMessage({frames,type},frames.map(f=>f.grid.buffer));
}
async function base(name){
  const frames=[];
  for(const [id,bytes] of await pack(name)) frames.push({id,...await decode(bytes)});
  send(frames,'base');
}
function near(id){return (id-at+360)%360<windowSize||(at-id+360)%360<=4}
async function fill(){
  if(running||!active||mode==='lite')return;
  running=true;
  try{
    for(;;){
      for(const id of sent) if(!near(id))sent.delete(id);
      let id;
      for(let j=0;j<windowSize;j++){
        const i=(at+j)%360;
        if(motion.has(i)&&!sent.has(i)){id=i;break}
      }
      if(id===undefined)break;
      const frame=await decode(motion.get(id));
      if(near(id)){
        send([{id,...frame}],'motion');
        sent.add(id);
      }
    }
  }finally{running=false}
}
async function detail(token){
  try{
    const ids=at===359?[at]:[at,at+1];
    const frames=await Promise.all(ids.map(async id=>{
      const [[,bytes]]=await pack('detail-'+id);
      return {id,...await decode(bytes)};
    }));
    if(token===version)send(frames,'detail');
  }catch{ /* The in-memory grids still work offline. */ }
}
// Limit native streaming to a sliding window. A missed deadline leaves
// the lower-resolution timeline available to the renderer.
function nativeWindow(){
  if(mode!=='native'||paused||!active)return;
  const ahead=i=>(i-at+360)%360;
  for(const id of nativeSent)if(ahead(id)>=12)nativeSent.delete(id);
  for(let j=0;j<12&&pending.size<3;j++){
    const id=(at+j)%360;
    if(nativeSent.has(id)||pending.has(id))continue;
    const job=pack('detail-'+id).then(async ([[,bytes]])=>{
      if(ahead(id)>=12||mode!=='native')return;
      const frame=await decode(bytes);
      if(ahead(id)<12&&mode==='native'){
        send([{id,...frame}],'native');
        nativeSent.add(id);
      }
    }).catch(()=>{nativeSent.add(id)}).finally(()=>{
      pending.delete(id);
      nativeWindow();
    });
    pending.set(id,job);
  }
}

const batches=new Set(Array.from({length:12},(_,i)=>i));
let loaders=0, ready=false;
function take(todo){
  let group=Math.floor(at/30);
  while(!todo.has(group))group=(group+1)%12;
  todo.delete(group);
  return group;
}
async function loadMotion(){
  if(!ready||loaders>=2||mode==='lite'||!active)return;
  loaders++;
  try{
    while(batches.size&&mode!=='lite'&&active){
      const group=take(batches);
      try{
        for(const [id,bytes] of await pack('motion-'+group))motion.set(id,bytes);
        await fill();
      }catch{postMessage({type:'partial'})}
    }
  }finally{loaders--}
}
async function timeline(){
  const initial=pack('base-0').catch(()=>null);
  try{await base('start')}catch{postMessage({type:'failed'});return}
  const early=await initial;
  if(early){
    const frames=[];
    for(const [id,bytes] of early)frames.push({id,...await decode(bytes)});
    send(frames,'base');
  }
  ready=true;
  loadMotion();
  const todo=new Set(Array.from({length:12},(_,i)=>i));
  if(early)todo.delete(0);
  async function next(){
    while(todo.size){
      try{await base('base-'+take(todo))}catch{postMessage({type:'partial'})}
    }
  }
  await Promise.all([next(),next()]);
  loadMotion();
}
onmessage=({data})=>{
  if(data.key){
    const job=decoding.get(data.key);
    decoding.delete(data.key);
    if(data.pixels)job.resolve(data);
    else job.reject(Error('Texture decode failed'));
    return;
  }
  if(data.init){
    windowSize=data.windowSize;
    mode=data.mode;
    timeline();return;
  }
  if(data.mode){
    mode=data.mode;
    if(mode!=='native')nativeSent.clear();
    if(mode==='lite')sent.clear();
  }
  if('active' in data)active=data.active;
  if('at' in data){
    at=data.at;paused=data.paused;
    clearTimeout(detailTimer);
    version++;
    if(paused)detailTimer=setTimeout(()=>detail(version),220);
  }
  loadMotion();
  fill();
  nativeWindow();
};
