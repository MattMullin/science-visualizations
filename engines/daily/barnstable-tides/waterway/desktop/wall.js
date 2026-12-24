const flowMode=false
// Fade only the outer survey limits toward the clear color. Use the first
// and last measured cell of each overview column, leaving interior holes alone.
function initEdge(){
 const n=2560,north=new Float32Array(n).fill(7168),south=new Float32Array(n)
 for(const t of store.values()){
   for(let j=0;j<t.height;j++)for(let i=0;i<t.width;i++){
     if(t.values[j*t.width+i]===-32768)continue
     const x=t.x/8+i,y=t.y+(j+.5)*8
     north[x]=Math.min(north[x],y)
     south[x]=Math.max(south[x],y)
   }
 }
 const edge=new Float32Array(2*n)
 for(let i=0;i<n;i++){
   let a=0,b=0,s=0
   for(let j=Math.max(0,i-60);j<=Math.min(n-1,i+60);j++){
     const w=Math.exp(-((j-i)*(j-i))/1100)
     a+=north[j]*w;b+=south[j]*w;s+=w
   }
   edge[2*i]=a/s;edge[2*i+1]=b/s
 }
 gl.activeTexture(gl.TEXTURE5)
 gl.bindTexture(gl.TEXTURE_2D,gl.createTexture())
 for(const flag of [gl.TEXTURE_MIN_FILTER,gl.TEXTURE_MAG_FILTER])gl.texParameteri(gl.TEXTURE_2D,flag,gl.NEAREST)
 gl.texImage2D(gl.TEXTURE_2D,0,gl.RG32F,n,1,0,gl.RG,gl.FLOAT,edge)
 gl.uniform1i(loc('edgeRows'),5)
 gl.activeTexture(gl.TEXTURE0)
}
function edgeShader(source){
 return source.replace('void main(){','void renderTide(){')+`
 uniform sampler2D edgeRows;
 uniform int wideView;
 void main(){
   renderTide();
   if(wideView==1){
     float x=clamp(world.x/8.-.5,0.,2558.999);
     vec2 limitsY=mix(texelFetch(edgeRows,ivec2(int(x),0),0).rg,texelFetch(edgeRows,ivec2(int(x)+1,0),0).rg,fract(x));
     float fade=smoothstep(0.,640.,world.y-limitsY.x)*smoothstep(-60.,580.,limitsY.y-world.y);
     color.rgb=mix(vec3(.018,.051,.089),color.rgb,fade);
   }
 }`
}
let animate=true,started=false
// Resolve the current system time zone whenever the clock refreshes, including
// after sleep or travel. Prediction timestamps remain absolute instants.
function wallTime(t){
 const parts=new Intl.DateTimeFormat('en-US',{hour:'numeric',minute:'2-digit',timeZoneName:'short'}).formatToParts(t)
 const part=k=>parts.find(p=>p.type===k)?.value||''
 return {digits:part('hour')+':'+part('minute'),period:part('dayPeriod'),zone:part('timeZoneName')}
}
let clockTimer
function displayClock(){
 clearTimeout(clockTimer)
 const now=Date.now(),time=wallTime(now)
 $('digits').textContent=time.digits
 $('period').textContent=time.period
 $('date').textContent=new Intl.DateTimeFormat('en-US',{weekday:'long',month:'short',day:'numeric'}).format(now)+' · '+time.zone
 $('localNow').dateTime=new Date(now).toISOString()
 clockTimer=setTimeout(displayClock,60000-now%60000+30)
}
function updateTide(){
 const t=viewTime=Date.now()
 let hit=levelAt(t)
 if(!hit){choose(t);network=false;hit=levelAt(t)}
 tideAvailable=!!hit
 document.body.dataset.source=hit?(network?'noaa':'saved'):'none'
 $('unit').hidden=!hit
 $('height').textContent=hit?feet(hit.m):'—'
 const turn=hit&&wallTime(hit.next.t)
 $('next').textContent=hit?(hit.rising?'Rising · High ':'Falling · Low ')+turn.digits+' '+turn.period+' '+turn.zone:'Prediction unavailable'
 $('ref').textContent=hit?'Beach Point · NOAA '+(network?'prediction':'saved prediction'):'Check network connection'
 plane=hit?hit.m+offset:0
 document.body.dataset.navd=hit?plane.toFixed(4):''
 previousHigh=(events.findLast(e=>e.type==='H'&&e.t<=t)?.v??-9)+offset
 const a=Array.from({length:145},(_,i)=>levelAt(t+(i-36)*5*minute)?.m)
 const svg=document.querySelector('svg')
 svg.style.display=a.every(Number.isFinite)?'block':'none'
 if(a.every(Number.isFinite)){
  const lo=Math.min(...a),span=Math.max(.1,Math.max(...a)-lo)
  const points=a.map((m,i)=>[3+i*280/144,35-28*(m-lo)/span])
  $('line').setAttribute('d','M'+points.slice(0,37).join(' L'))
  $('future').setAttribute('d','M'+points.slice(36).join(' L'))
  $('dot').setAttribute('cx',points[36][0])
  $('dot').setAttribute('cy',points[36][1])
 }
 draw()
}
function beginClock(){
 displayClock()
 choose(Date.now());updateTide();refresh()
 const tick=()=>{
   if(document.hidden)return
   displayClock()
   updateTide()
   if(Math.abs(Date.now()-lastUpdate)>(network?hour:5*minute))refresh()
 }
 setInterval(tick,15000)
 document.addEventListener('visibilitychange',tick)
 addEventListener('online',refresh)
 addEventListener('resize',()=>selectScene(views[heading][0]))
 setInterval(()=>{
   if(document.body.dataset.ready==='true'&&!started){
     started=true
     window.chrome?.webview?.postMessage('ready')
   }
   if(animate&&!document.hidden&&!matchMedia('(prefers-reduced-motion:reduce)').matches&&!working.size)draw()
 },220)
 window.wall={scene:selectScene,labels:show=>document.body.classList.toggle('quiet',!show),motion:value=>{animate=value},sync:tick}
}
canvas.addEventListener('webglcontextlost',()=>location.reload())
start().catch(fail)
})()
