// Input polygons are EPSG:3857. Use one pixel grid for XYZ, GeoTIFF, and vector clipping.
const half=Math.PI*6378137;
const service="https://elevation.nationalmap.gov/arcgis/rest/services/3DEPElevation/ImageServer/exportImage";
const images="https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer/tile";
export function layout(t){
 let l=Infinity,r=-Infinity,b=Infinity,u=-Infinity;
 const geo=t.rings.map(a=>{
  let x=0,y=0;
  return a.map(([dx,dy])=>{
   x+=dx;y+=dy;l=Math.min(l,x/10);r=Math.max(r,x/10);u=Math.max(u,y/10);b=Math.min(b,y/10);return [x/10,y/10]
  })
 });
 const span=Math.max(r-l,u-b);
 const z=Math.min(16,Math.floor(Math.log2(2*half*2020/(256*span))));
 const d=2*half/(256*2**z),cell=d/Math.cosh((b+u)/2/6378137);
 const W=Math.ceil(((r-l)/d+24)/128)*128,H=Math.ceil(((u-b)/d+24)/128)*128;
 const X=Math.round((half+(l+r)/2)/d-W/2),Y=Math.round((half-(b+u)/2)/d-H/2);
 const west=X*d-half,north=half-Y*d;
 const rings=geo.map(a=>a.map(([x,y])=>[(x-west)/d,(north-y)/d]));
 const bbox=[west,north-H*d,west+W*d,north];
 const url=service+'?bbox='+bbox.join(',')+'&bboxSR=3857&imageSR=3857&size='+W+','+H+'&format=tiff&pixelType=F32&f=image';
 return {W,H,X,Y,z,rings,cell,bbox,d,url}
}
function canvas(w,h){
 const c=document.createElement('canvas');c.width=w;c.height=h;return c.getContext('2d',{willReadFrequently:true})
}
function clip(L){
 const p=new Path2D();
 for(const ring of L.rings){ring.forEach(([x,y],i)=>i?p.lineTo(x,y):p.moveTo(x,y));p.closePath()}
 return p
}
export function outline(c,L){
 c.width=L.W;c.height=L.H;const ctx=c.getContext('2d'),path=clip(L);
 ctx.fillStyle='#15363e';ctx.strokeStyle='#99e6ce';ctx.lineWidth=Math.max(L.W,L.H)/430;
 ctx.fill(path,'evenodd');ctx.stroke(path)
}
async function request(url,signal,read){
 let error;
 for(let i=0;i<3;i++){
  signal.throwIfAborted();
  try{
   const r=await fetch(url,{signal:AbortSignal.any([signal,AbortSignal.timeout(70000)]),credentials:'omit'});
   if(!r.ok)throw Error('USGS returned '+r.status);
   return await read(r)
  }catch(e){error=e;if(i<2)await new Promise(r=>setTimeout(r,600*(i+1)))}
 }
 throw Error((url.startsWith(images)?'Aerial imagery':'Elevation')+' unavailable. '+error.message)
}
// Fail closed on a changed TIFF format or grid. Missing blocks remain missing.
function floatTIFF(buffer,{W,H,bbox,d}){
 const v=new DataView(buffer),s=p=>v.getUint16(p,true),i=p=>v.getUint32(p,true);
 const check=(ok)=>{if(!ok)throw Error('Unexpected USGS elevation grid')};
 check(s(0)===18761&&s(2)===42);
 const header=i(4),tags={};
 for(let k=0;k<s(header);k++){
  const p=header+2+k*12,type=s(p+2),n=i(p+4),len=({3:2,4:4,12:8})[type];
  if(!len)continue;
  const a=n*len<=4?p+8:i(p+8);
  tags[s(p)]=Array.from({length:n},(_,j)=> type===3?s(a+2*j):type===4?i(a+4*j):v.getFloat64(a+j*8,true))
 }
 const tag=n=>tags[n]?.[0];
 check(tag(256)===W&&tag(257)===H&&tag(258)===32&&tag(259)===1&&tag(339)===3&&tag(277)===1);
 const [dx,dy]=tags[33550], [px,py,,x,y]=tags[33922];
 check(Math.abs(x-px*dx-bbox[0])<d*.05&&Math.abs(y+py*dy-bbox[3])<d*.05&&Math.abs(dx-d)*W<d*.05&&Math.abs(dy-d)*H<d*.05);
 const w=tag(322)||W,h=tag(323)||tag(278)||H,offsets=tags[324]||tags[273],counts=tags[325]||tags[279];
 const pixels=new Float32Array(W*H).fill(NaN);
 let q=0;
 for(let top=0;top<H;top+=h)for(let left=0;left<W;left+=w,q++){
  const o=offsets[q];if(o===0&&counts[q]===0)continue;
  check(o>0&&counts[q]>=4*w*Math.min(h,H-top));
  for(let a=0;a<h&&top+a<H;a++)for(let b=0;b<w&&left+b<W;b++){
   const height=v.getFloat32(o+4*(a*w+b),true);
   if(height>=-100&&height<=1200)pixels[(top+a)*W+left+b]=height
  }
 }
 return pixels
}
async function photo(L,mask,signal,report){
 const {X,Y,z,W,H}=L,ctx=canvas(W,H),jobs=[];
 for(let y=Y>>8;y*256<Y+H;y++)for(let x=X>>8;x*256<X+W;x++){
  const left=x*256-X,top=y*256-Y;
  let needed=false;
  for(let j=Math.max(0,top-3);j<Math.min(H,top+259)&&!needed;j++)
   for(let i=Math.max(0,left-3);i<Math.min(W,left+259);i++)if(mask[(j*W+i)*4+3]){needed=true;break}
  if(needed)jobs.push([left,top,images+'/'+z+'/'+y+'/'+x])
 }
 const urls=jobs.map(j=>j[2]);let n=0;
 async function worker(){
  while(jobs.length){
   const [x,y,url]=jobs.pop();
   const bitmap=await request(url,signal,async r=>{
    const im=await createImageBitmap(await r.blob());
    if(im.width!==256||im.height!==256)throw Error('Unexpected tile size');return im
   });
   ctx.drawImage(bitmap,x,y);bitmap.close();report(++n,urls.length)
  }
 }
 await Promise.all(Array.from({length:6},worker));
 const p=clip(L);ctx.globalCompositeOperation='destination-in';ctx.fill(p,'evenodd');
 return {image:ctx.canvas.toDataURL('image/jpeg',.94),urls}
}
async function pack(array){
 const stream=new Blob([array]).stream().pipeThrough(new CompressionStream('gzip'));
 const blob=await new Response(stream).blob();
 return new Promise((ok,no)=>{const f=new FileReader();f.onload=()=>ok(f.result.split(',')[1]);f.onerror=no;f.readAsDataURL(blob)})
}
export async function generate(t,index,L,signal,report){
 const {W,H,cell}=L,N=W*H;
 const ctx=canvas(W,H);ctx.fill(clip(L),'evenodd');
 const mask=ctx.getImageData(0,0,W,H).data;
 let done=false,progress='';
 const [grid,pic]=await Promise.all([
  request(L.url,signal,async r=>floatTIFF(await r.arrayBuffer(),L)).then(g=>{done=true;report('Elevation ready. '+progress);return g}),
  photo(L,mask,signal,(n,m)=>{progress='Aerial tiles '+n+' / '+m;report((done?'Elevation ready. ':'Loading elevation… ')+progress)})
 ]);
 signal.throwIfAborted();report('Fitting terrain to the town line…');
 let min=Infinity,max=-Infinity,valid=0,total=0;
 const codes=new Uint16Array(N);
 for(let i=0;i<N;i++)if(mask[4*i+3]>=128){
  total++;if(Number.isFinite(grid[i])){min=Math.min(min,grid[i]);max=Math.max(max,grid[i]);valid++}
 }
 if(valid<total*.75||valid===0)throw Error('USGS coverage is incomplete for this town.');
 const origin=Math.floor(min)-1,step=Math.max(.01,(max-origin+1)/16380),baseY=min;
 // Set a robust colour range. Keep actual extreme samples in the geometry and probe.
 const samples=new Float32Array(valid);
 for(let i=0,k=0;i<N;i++)if(mask[4*i+3]>=128&&Number.isFinite(grid[i]))samples[k++]=grid[i];
 samples.sort();
 const lo=samples[Math.floor(valid*.002)]/.3048,hi=samples[Math.floor(valid*.998)]/.3048;
 const interval=[5,10,15,20,25,30,40,50,60,75,80,100,125,150,175,200,250,300,400,500,600,750].find(q=>(Math.floor((lo>-10&&lo<0?0:lo)/q)+6)*q>=hi)||1000;
 const low=Math.floor((lo>-10&&lo<0?0:lo)/interval)*interval;
 for(let i=0;i<N;i++)if(mask[4*i+3]>=128&&Number.isFinite(grid[i]))codes[i]=Math.round((grid[i]-origin)/step);
 // Extend edge samples into invisible texels for shading only. Bit 15 excludes them from rendering and probes.
 const stride=Math.max(2,Math.ceil(Math.max(W,H)/430));
 for(let a=0;a<stride*2+2;a++){
  const old=codes.slice();
  for(let i=W;i<N-W;i++)if(!old[i]){
   const v=old[i-1]||old[i+1]||old[i-W]||old[i+W];if(v)codes[i]=v|32768
  }
 }
 const xy=[],rings=[],idx=[];
 for(const ring of L.rings){
  const start=xy.length/2;
  for(let i=0;i<ring.length;i++){
   const [x,y]=ring[i],[u,v]=ring[(i+1)%ring.length],k=Math.ceil(Math.hypot(x-u,y-v)/1.5);
   for(let j=0;j<k;j++)xy.push(x+(u-x)*j/k,y+(v-y)*j/k)
  }
  if(xy.length>2*start)rings.push([start,xy.length/2-start])
 }
 const ids=new Int32Array(N).fill(-1);
 for(let y=0;y<H;y+=stride)for(let x=0;x<W;x+=stride){
  const p=y*W+x;
  if(!codes[p])continue;
  const n=ids[p]=xy.length/2;xy.push(x+.5,y+.5);
  if(!x||!y)continue;
  const a=ids[p-stride*W-stride],b=ids[p-stride*W],c=ids[p-stride];
  if(a>=0&&b>=0&&c>=0)idx.push(a,c,b);
  if(b>=0&&c>=0)idx.push(b,c,n)
 }
 const bytes=new Uint8Array(2*N);
 for(let i=0;i<N;i++){
  if(!codes[i])codes[i]=32769;
  const diff=codes[i]-(i%W?codes[i-1]:0);
  bytes[i]=diff;bytes[N+i]=diff>>8
 }
 const [dem,coords,indices]=await Promise.all([pack(bytes),pack(new Float32Array(xy)),pack(new Uint32Array(idx))]);
 const width=Math.max(W,H)*cell;
 const start=Math.max(1,Math.min(4,Math.floor(.075*width/Math.max(1,max-min))));
 const data={W,H,step,origin,cell,low,interval,depth:width*.000006,baseY,start,dem,idx:indices,xy:coords,rings,town:t.id};
 const meta={municipality:t.name,county:t.county,state:'Massachusetts',id:t.id,created:new Date().toISOString(),boundary:index.source,boundary_sha256:index.sha256,geometry:'TOWNSSURVEY_POLYM, simplified at 1 projected metre in EPSG:3857',elevation:L.url,description:'USGS 3DEP multi-resolution elevation (metres), displayed in feet. Survey dates and resolution vary.',optical:'USDA, USGS The National Map: Orthoimagery. Dates vary. Adjusted contrast and colour.',tiles:pic.urls,crs:3857,bounds:L.bbox,approximate_ground_sample_m:cell,mesh_stride:stride,min_m:min,max_m:max,colour_limits_ft:[low,low+6*interval],valid_pixels:valid,town_pixels:total};
 return {data,meta,image:pic.image}
}
