const flowMode=false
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
