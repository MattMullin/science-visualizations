const colors=['#1c3438','#ab401a','#14699e']
const tags=['Jan 09','Sep 09','Jun 10']
// Keep distances in horizontal survey metres, irrespective of camera or vertical scale.
export function matchCrest(series,step,xy95){
 const flank=Math.floor(25/step)
 function peaks(v,r){
  const z=v.map((_,i)=>{
   let sum=0
   for(let j=i-r;j<=i+r;j++)sum+=v[j]
   return sum/(2*r+1)
  })
  const out=[]
  for(let j=r+1;j<v.length-1-r;j++){
   if(!(z[j]>z[j-1]&&z[j]>=z[j+1]))continue
   const left=Math.min(...z.slice(Math.max(r,j-flank),j))
   const right=Math.min(...z.slice(j+1,Math.min(v.length-r,j+1+flank)))
   if(z[j]-Math.max(left,right)>=.7)out.push(j)
  }
  return out.sort((i,j)=>z[j]-z[i])
 }
 const first=peaks(series[0],2)[0]
 if(first===undefined)return
 function locate(r){
  const list=series.map(a=>peaks(a,r).filter(j=>Math.abs(j-first)*step<=20))
  if(list.some(x=>x.length!==1))return
  return list.map(a=>a[0])
 }
 const ids=locate(2),fine=locate(1),wide=locate(4)
 if(!ids||!fine||!wide)return
 let sensitivity=0
 for(const other of [fine,wide]){
  if(ids.some((v,i)=>Math.abs(v-other[i])*step>3))return
  for(let i=1;i<3;i++)sensitivity=Math.max(sensitivity,Math.abs(ids[i]-ids[0]-other[i]+other[0])*step)
 }
 return {ids,shift:(ids[2]-ids[0])*step,allow:Math.ceil(xy95+1+sensitivity)}
}
export function profile({$,sample,project,render,about,manifest,focus}){
 const chart=$('plot'),panel=$('profile'),instruction=$('instruction'),overlay=$('overlay')
 let points=[],series,walk=[],active=false,cursor=0,match,step,len,epoch=0
 function reset(show=true){
  active=show;points=[];walk=[];series=null;match=null
  document.body.classList.toggle('tracing',show)
  $('draw').setAttribute('aria-pressed',show)
  panel.hidden=!show;$('chartWrap').hidden=true
  instruction.textContent='Tap two points across a crest, from A to B.'
  $('scene').style.cursor=show?'crosshair':''
  overlay.innerHTML=''
 }
 $('draw').onclick=()=>reset(!active)
 $('close').onclick=()=>reset(false)
 $('redraw').onclick=()=>reset()
 $('example').onclick=()=>{
  reset();focus()
  add({x:-89.5,z:89.5});add({x:-9.5,z:89.5})
 }
 $('how').onclick=()=>about(true)
 function add(p){
  if(!p){instruction.textContent='Choose a point on the visible dunes.';return}
  if(!points.length){
   points.push(p);instruction.textContent='Now tap B on the other side of a crest.';paint(epoch);return
  }
  const a=points[0]
  len=Math.hypot(p.x-a.x,p.z-a.z)
  if(len<10){instruction.textContent='Choose B at least 10 m from A.';return}
  const n=Math.ceil(len)
  step=len/n
  walk=Array.from({length:n+1},(_,i)=>({x:a.x+(p.x-a.x)*i/n,z:a.z+(p.z-a.z)*i/n}))
  series=[0,1,2].map(t=>walk.map(q=>sample(q.x,q.z,t)))
  if(series[0].some(v=>!Number.isFinite(v))){
   walk=[];series=null;instruction.textContent='The line crosses a data gap. Choose a different B.';return
  }
  points.push(p)
  $('scene').style.cursor=''
  match=matchCrest(series,step,manifest.alignment.worstXY95_m)
  cursor=match?match.ids[0]:Math.floor(n/2)
  instruction.textContent=len.toFixed(1)+' m from A to B · Elevation in metres (NAVD88)'
  $('chartWrap').hidden=false
  if(match){
   const dist=match.ids.map(i=>(step*i).toFixed(1)).join(' → ')
   const shift=Math.abs(match.shift)>match.allow?Math.abs(match.shift).toFixed(1)+' m toward '+(match.shift>0?'B':'A'):'unresolved'
   $('match').textContent='Crest from A: '+dist+' m. Jan 2009 to Jun 2010 shift: '+shift+' (±'+match.allow+' m estimate).'
  }else $('match').textContent='No reliable crest match. Try a longer line across a single ridge.'
  draw();paint(epoch)
 }
 function paint(t){
  epoch=t
  if(!points.length)return
  const coords=q=>project(q.x,q.z,t)
  const mark=(q,label)=>{
   const [x,y,d]=coords(q)
   if(d>1||d< -1||!Number.isFinite(x))return ''
   return `<g transform="translate(${x} ${y})"><circle r="${label?11:5}" fill="#243033" stroke="white" stroke-width="2"/><text text-anchor="middle" fill="white" y="4" font-size="12">${label}</text></g>`
  }
  let svg=''
  if(walk.length){
   let visible=false,path=''
   for(const q of walk){
    const [x,y,d]=coords(q)
    if(d>1||d< -1){visible=false;continue}
    path+=(visible?'L':'M')+x+','+y
    visible=true
   }
   svg=`<path d="${path}" fill="none" stroke="white" stroke-width="4"/><path d="${path}" fill="none" stroke="#b7441f" stroke-width="2"/>`+mark(points[1],'B')+mark(walk[cursor],'')
  }
  overlay.innerHTML=svg+mark(points[0],'A')
 }
 function draw(){
  if(!series)return
  const w=chart.clientWidth,h=chart.clientHeight,c=chart.getContext('2d')
  chart.width=w*2;chart.height=h*2;c.scale(2,2)
  const lo=Math.floor(Math.min(...series.flat())),hi=Math.max(lo+1,Math.ceil(Math.max(...series.flat())))
  const x=i=>39+(w-58)*i/(walk.length-1),y=z=>h-22-(h-34)*(z-lo)/(hi-lo)
  c.font='11px Segoe UI, sans-serif'
  c.fillStyle='#424c4b'
  for(const z of [lo,(lo+hi)/2,hi]){
   c.fillText(z,1,y(z)+4);c.fillStyle='#d8d8d0';c.fillRect(38,y(z),w-54,1);c.fillStyle='#424c4b'
  }
  c.fillText('A',36,h-5);c.fillText('B',w-23,h-5)
  c.fillText((cursor*step).toFixed(1)+' m from A',w/2-30,h-5)
  c.fillRect(x(cursor),8,1,h-28)
  for(let j=0;j<3;j++){
   c.strokeStyle=c.fillStyle=colors[j];c.lineWidth=2;c.beginPath()
   series[j].forEach((z,i)=>c.lineTo(x(i),y(z)));c.stroke()
   if(match){const k=match.ids[j];c.beginPath();c.arc(x(k),y(series[j][k]),3,0,2*Math.PI);c.fill()}
  }
  const q=walk[cursor]
  $('readings').innerHTML=series.map((v,i)=>'<b style="color:'+colors[i]+'">'+tags[i]+' &nbsp;'+v[cursor].toFixed(2)+'</b>').join('')+
   '<span>UTM 13N &nbsp;'+(382500+q.x).toFixed(1)+' E &nbsp; '+(3633500-q.z).toFixed(1)+' N</span>'
 }
 chart.onpointermove=chart.onpointerdown=e=>{
  cursor=Math.min(walk.length-1,Math.max(0,Math.round((e.offsetX-39)*(walk.length-1)/(chart.clientWidth-58))))
  draw();paint(epoch)
 }
 return {add,paint,resize:draw,get drawing(){return active&&points.length<2}}
}
