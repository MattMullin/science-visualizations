// The subordinate station publishes only high/low predictions. Interpolate each
// local interval using the shape of the associated Boston reference interval.
const hour=3600000, minute=60000, offset=-1.732
const localTime=new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',hour:'numeric',minute:'2-digit'})
const localDate=new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',weekday:'short',month:'short',day:'numeric'})
const axisTime=new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',hour:'numeric'})
const shortTime=t=>localTime.format(t).replace(/\s+/g,' ')
const feet=m=>(m/.3048).toFixed(1).replace('-0.0','0.0')
const zone=t=>new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',timeZoneName:'short'}).formatToParts(t).find(p=>p.type==='timeZoneName').value
const utc=t=>new Date(t).toISOString().slice(0,10).replaceAll('-','')
const parseRow=r=>({t:Date.parse(r.t.replace(' ','T')+'Z'),v:Number(r.v),type:r.type})
const cached=JSON.parse(packaged('predictions')).predictions.map(parseRow)
const between=(x,a,b)=>Math.min(b,Math.max(a,x))
function valid(rows,hi){
 return rows.length>6&&rows.every((r,i)=>Number.isFinite(r.t)&&Number.isFinite(r.v)&&r.v>-3&&r.v<7&&(!hi||['H','L'].includes(r.type))&&(!i||(hi?(r.type!==rows[i-1].type&&r.t-rows[i-1].t>3*hour&&r.t-rows[i-1].t<10*hour):r.t-rows[i-1].t===6*minute)))
}
let events=[],ref=[],origin,viewTime=Date.now(),follow=true,playing=false,playId=0,lastChart='',lastUpdate=0,network=false
function atRef(t){
 if(!ref.length)return NaN
 const k=(t-ref[0].t)/(6*minute),i=Math.floor(k)
 if(i<0||i>=ref.length-1)return NaN
 return ref[i].v+(k-i)*(ref[i+1].v-ref[i].v)
}
function levelAt(t){
 const j=events.findIndex(s=>s.t>t)
 if(j<=0)return null
 const a=events[j-1],b=events[j],f=(t-a.t)/(b.t-a.t)
 const ta=a.t-(a.type==='H'?11:30)*minute,tb=b.t-(b.type==='H'?11:30)*minute
 const v1=atRef(ta),v2=atRef(tb),mid=atRef(ta+(tb-ta)*f)
 const ratio=(mid-v1)/(v2-v1)
 const shaped=Number.isFinite(ratio)&&Math.abs(v2-v1)>1&&Math.abs(v1-a.v)<.1&&Math.abs(v2-b.v)<.1
 const k=shaped?between(ratio,0,1):(1-Math.cos(Math.PI*f))/2
 return {m:a.v+k*(b.v-a.v),rising:b.type==='H',next:b,shaped}
}
function choose(t){
 const days=cached.filter(a=>Math.abs(a.t-t)<4*24*hour)
 events=valid(days,true)?days:[]
}
async function refresh(){
 if(navigator.onLine===false){network=false;lastUpdate=Date.now();updateTide();return}
 const now=Date.now()
 const make=async(station,interval)=>{
   const params=new URLSearchParams({application:'BarnstableTide',station,product:'predictions',datum:'MLLW',time_zone:'gmt',units:'metric',interval,format:'json',begin_date:utc(now-2*24*hour),end_date:utc(now+3*24*hour)})
   const r=await fetch('https://api.tidesandcurrents.noaa.gov/api/prod/datagetter?'+params,{signal:AbortSignal.timeout(13000)})
   if(!r.ok)throw Error('NOAA temporarily unavailable')
   const rows=(await r.json()).predictions.map(parseRow)
   if(!valid(rows,interval==='hilo')||rows[0].t>now-14*hour||rows.at(-1).t<now+34*hour)throw Error('Incomplete NOAA interval')
   return rows
 }
 const responses=await Promise.allSettled([make('8447335','hilo'),make('8443970','6')])
 network=responses[0].status==='fulfilled'
 if(network)events=responses[0].value
 else if(!levelAt(now+26*hour))choose(now)
 ref=responses[1].status==='fulfilled'?responses[1].value:[]
 lastUpdate=Date.now()
 lastChart=''
 updateTide()
}
function chart(result){
 const box=$('plot'),w=box.clientWidth,h=box.clientHeight,svg=$('chart')
 if(!w)return
 const xObs=obs?w*(obs.t-origin)/(24*hour):-1
 const point=xObs>=0&&xObs<=w?obs.z-offset:null
 const key=[w,h,origin,ref.length,events[0]?.t,point,xObs].join(',')
 if(key!==lastChart){
   lastChart=key
   const values=Array.from({length:361},(_,i)=>levelAt(origin+4*minute*i)?.m)
   if(values.some(a=>!Number.isFinite(a))){svg.innerHTML='';return}
   const top=Math.max(...values,point??-Infinity)+.24,base=Math.min(...values,point??Infinity)-.16
   const y=z=>6+(h-32)*(top-z)/(top-base)
   chart.y=y
   const line=values.map((m,i)=>(i?'L':'M')+(w*i/360).toFixed(2)+' '+y(m).toFixed(2)).join(' ')
   let s='<defs><linearGradient id="fill" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#4ce5e4" stop-opacity=".40"/><stop offset="1" stop-color="#3fa1d9" stop-opacity=".03"/></linearGradient></defs>'
   if(base<0)s+='<path stroke="#ecffff42" stroke-dasharray="4 5" d="M0 '+y(0)+'H'+w+'"/>'
   for(let i=0;i<=24;i+=w<540?6:3){
     const x=i*w/24
     s+='<path stroke="#ffffff20" d="M'+x+' 5V'+(h-21)+'"/><text font-size="11" fill="#cedfe5" text-anchor="'+(i===0?'start':i===24?'end':'middle')+'" x="'+x+'" y="'+(h-5)+'">'+axisTime.format(origin+i*hour)+'</text>'
   }
   s+='<path fill="url(#fill)" d="'+line+' L'+w+' '+(h-21)+' L0 '+(h-21)+'Z"/><path d="'+line+'" stroke="#86f4e6" stroke-width="2.4"/>'
   for(const e of events){
     const x=w*(e.t-origin)/(24*hour)
     if(x>0&&x<w)s+='<circle cx="'+x+'" cy="'+y(e.v)+'" r="3" fill="#071e2b" stroke="#8af5eb" stroke-width="1.6"/>'
   }
   if(point!==null)s+='<circle id="pierMark" cx="'+xObs+'" cy="'+y(point)+'" r="5" fill="#ffd28b" stroke="#162331" stroke-width="1.5"/>'
   svg.setAttribute('viewBox','0 0 '+w+' '+h)
   svg.innerHTML=s
 }
 $('cursor').style.left=(viewTime-origin)/(24*hour)*100+'%'
 if(chart.y)$('cursor').firstElementChild.style.top=(chart.y(result.m)-4)+'px'
}
function jump(t){
 pause();follow=false
 if(t<origin||t>origin+24*hour)origin=Math.floor(t/hour)*hour-6*hour
 viewTime=t;updateTide()
}
function updateTide(){
 renderGauge()
 if(flowMode)return
 if(compare){displayCheck();return}
 document.body.classList.remove('lowWater')
 $('unit').textContent='ft MLLW'
 document.body.dataset.tide=follow?'now':'preview'
 if(follow){
   viewTime=Date.now()
   origin=Math.floor(viewTime/hour)*hour-6*hour
 }
 const result=levelAt(viewTime)
 previousHigh=(events.findLast(e=>e.type==='H'&&e.t<=viewTime)?.v??-9)+offset
 if(!result){
    $('height').textContent='—';$('trend').textContent='Prediction unavailable'
    $('stamp').textContent='Connect to NOAA and try Now again.'
    $('feed').textContent='No current prediction'
    $('chart').innerHTML='';$('cursor').hidden=true;$('turns').replaceChildren();$('turns').dataset.next=''
    $('time').disabled=$('play').disabled=true
    tideAvailable=false;plane=0;lastChart='';document.body.dataset.source='none';delete document.body.dataset.navd
    if(obs&&follow){showObservation(obs);$('feed').textContent='Town Pier · NOAA prediction unavailable'}
    draw();return
 }
 tideAvailable=true
 $('time').disabled=$('play').disabled=false;$('cursor').hidden=false
 plane=result.m+offset
 $('tag').textContent='Beach Point · '+(follow?'Estimated tide now':'Tide preview')
 $('height').textContent=feet(result.m)
 $('trend').textContent=(result.rising?'↗ Rising':'↘ Falling')+' · '+(result.next.type==='H'?'High':'Low')+' in '+Math.floor((result.next.t-viewTime)/hour)+'h '+Math.floor((result.next.t-viewTime)%hour/minute)+'m'
 $('stamp').textContent=localDate.format(viewTime)+' · '+shortTime(viewTime)+' '+zone(viewTime)
 const near=events.find(e=>Math.abs(viewTime-e.t)<minute/2)
 if(near)$('trend').textContent=(near.type==='H'?'High tide':'Low tide')+' · '+shortTime(near.t)
 $('chosen').textContent=(follow?'':localDate.format(viewTime)+' · ')+shortTime(viewTime)
 $('now').setAttribute('aria-pressed',follow)
 $('time').value=Math.round((viewTime-origin)/minute)
 $('time').setAttribute('aria-valuetext',shortTime(viewTime)+', '+feet(result.m)+' feet above MLLW')
 const next=events.filter(e=>e.t>viewTime).slice(0,2)
 if($('turns').dataset.next!==String(next[0]?.t)){
   $('turns').dataset.next=String(next[0]?.t)
   $('turns').replaceChildren(...next.map(e=>{
     const b=document.createElement('button'),name=e.type==='H'?'High':'Low'
     b.innerHTML='<em>'+name+'</em> <b>'+shortTime(e.t)+'</b> '+feet(e.v)+' ft'
     b.title='Preview '+localDate.format(e.t)+' at '+shortTime(e.t)
     b.onclick=()=>jump(e.t)
     return b
   }))
 }
 $('feed').textContent=network?'NOAA · Beach Point prediction':'NOAA · Saved predictions'
 $('method').textContent=(network?'Beach Point predictions refreshed '+shortTime(lastUpdate)+' '+zone(lastUpdate)+'. ':'Using saved NOAA Beach Point highs and lows (2025–2029). ')+(result.shaped?'The shape between events follows six-minute predictions for Boston, the NOAA reference station. Each half cycle is aligned to Beach Point’s times and heights.':'Between highs and lows a smooth half-cosine curve estimates the height.')
 chart(result)
 document.body.dataset.source=network?'noaa':'saved'
 document.body.dataset.navd=plane.toFixed(4)
 if(obs&&follow)showObservation(obs)
 document.body.classList.toggle('lowWater',plane<.3)
 $('cursor').firstElementChild.hidden=!!obs&&follow
 if(obs&&!follow)$('feed').textContent='● Pier reading  ·  NOAA preview in ft MLLW'
 draw()
}
function pause(){
 cancelAnimationFrame(playId);playing=false
 $('play').textContent='▶';$('play').setAttribute('aria-label','Play 24 hours')
}
function nowTide(){
 pause();follow=true;updateTide()
 if(!lastUpdate||Date.now()-lastUpdate>3600000||(!network&&Date.now()-lastUpdate>60000))refresh()
}
$('now').onclick=nowTide
$('time').oninput=e=>jump(origin+Number(e.target.value)*minute)
$('play').onclick=()=>{
 if(playing){pause();return}
 follow=false;playing=true
 $('play').textContent='Ⅱ';$('play').setAttribute('aria-label','Pause tide playback')
 const start=performance.now()
 function frame(t){
   if(!playing)return
   viewTime=origin+Math.min(1,Math.max(0,(t-start)/30000))*24*hour
   updateTide()
   if(t-start<30000)playId=requestAnimationFrame(frame)
   else pause()
 }
 playId=requestAnimationFrame(frame)
}
function beginTides(){
 choose(Date.now());nowTide();startGauge()
 setInterval(()=>{if(!document.hidden&&(follow||obs))updateTide()},15000)
 setInterval(()=>{if(!document.hidden)refresh()},3600000)
 addEventListener('online',refresh)
 document.addEventListener('visibilitychange',()=>{
   if(!document.hidden&&follow){
      if(!levelAt(Date.now()))choose(Date.now())
      updateTide()
      if(Date.now()-lastUpdate>3600000)refresh()
   }
 })
 addEventListener('resize',updateTide)
}

