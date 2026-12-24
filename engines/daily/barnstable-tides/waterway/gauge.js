// Town Pier and Beach Point have different local tidal datums.
// Never mix the two MLLW heights. The shared physical reference is NAVD88.
const pierDialog=$('gauge')
let obs=null,apiKey='',pollGeneration=0,pending=false,lastPoll=0,gaugeNote=''
function fresh(s,now=Date.now()){
 return s&&s.t<=now&&now-s.t<15*minute&&Number.isFinite(s.z)&&Math.abs(s.z)<=2.5
}
function ageText(s){
 const age=Math.floor((Date.now()-s.t)/minute)
 return age<1?'just now':age+' min ago'
}
function renderGauge(){
 if(obs&&!fresh(obs)){obs=null;gaugeNote='Reading expired. Now uses predictions.'}
 $('pierLabel').textContent=obs?'Town Pier · '+ageText(obs):apiKey?'Pier · '+(pending?'Checking…':'No fresh data'):'Town Pier gauge'
 $('pier').classList.toggle('active',!!obs)
 $('gstatus').textContent=[obs?(obs.manual?'Entered':'Observed')+' · '+obs.z.toFixed(2)+' m NAVD88 · '+ageText(obs):'',gaugeNote].filter(Boolean).join(' · ')||'Now uses the Beach Point prediction.'
 $('disconnect').hidden=!apiKey&&!obs
}
function resetGauge(){
 pollGeneration++;pending=false;apiKey='';obs=null;gaugeNote='';lastPoll=0
 $('auth').value='';$('manualError').textContent=''
}
function openGauge(){
 closeInfo();pause();renderGauge();pierDialog.showModal()
}
$('pier').onclick=openGauge
$('dismiss').onclick=()=>pierDialog.close()
pierDialog.onclose=()=>{$('auth').value=''}
pierDialog.onkeydown=e=>e.stopPropagation()
$('disconnect').onclick=()=>{resetGauge();nowTide();pierDialog.close()}
$('manual').onsubmit=e=>{
 e.preventDefault()
 const level=$('reading').valueAsNumber,age=$('age').valueAsNumber,d=$('datum').value
 const pier=manifest.pier
 const z=d==='m'?level:level*.3048+(d==='ml'?pier.MLLW_m_sensor-pier.NAVD88_m_sensor:0)
 if(!Number.isInteger(age)||age<0||age>=15||!Number.isFinite(z)||Math.abs(z)>2.5){
   $('manualError').textContent='Check the reading and reference. The map covers −2.5 to +2.5 m NAVD88 and readings under 15 minutes old.'
   return
 }
 resetGauge()
 obs={z,t:Math.floor(Date.now()/minute-age)*minute,manual:true}
 $('age').value='';$('reading').value=''
 nowTide();pierDialog.close()
}
function readPier(data,now){
 const meta=data?.meta,datum=meta?.datum,rows=data?.data?.waterlevel
 if(meta?.station_id!=='hohonu-41'||datum?.label!=='NAVD88'||datum?.unit!=='m'||!Array.isArray(rows))return {error:'Unexpected station, units or datum. Reading ignored.'}
 let latest
 for(const r of rows){
   if(!r||typeof r.t!=='string'||!/(Z|[+-]\d\d:\d\d)$/.test(r.t)||!Number.isFinite(r.o)||String(r.f).split(',')[0]!=='1')continue
   const t=Date.parse(r.t)
   if(t<=now&&now-t<15*minute&&(!latest||t>latest.t))latest={t,z:r.o,manual:false}
 }
 if(!latest)return {error:'No recent quality-checked observation.'}
 if(!fresh(latest,now))return {error:'Pier level outside the mapped range. Reading ignored.',outside:true}
 return {sample:latest}
}
async function pollPier(force=false){
 if(!apiKey||pending||document.hidden||(!force&&Date.now()-lastPoll<120000))return
 const gen=pollGeneration,now=Date.now()
 pending=true;lastPoll=now;gaugeNote='Checking Town Pier…';renderGauge()
 const fmt=t=>new Date(t).toISOString().slice(0,16).replace('T',' ')
 const q=new URLSearchParams({from:fmt(now-30*minute),to:fmt(now),datum:'NAVD88',units:'metric',qc_level:'2',flags:'true',predictions:'false',observations:'true'})
 try{
   const r=await fetch('https://dashboard.hohonu.io/api/v1/stations/hohonu-41/waterlevel?'+q,{headers:{Authorization:apiKey},credentials:'omit',cache:'no-store',redirect:'error',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(14000)})
   if(gen!==pollGeneration)return
   if(!r.ok){
     if([400,401,403,404,429].includes(r.status))apiKey=''
     gaugeNote=([401,403].includes(r.status)?'Station access denied. Check the key and permissions.':'Hohonu returned '+r.status+'.')+(!apiKey?' Updates stopped.':'')
   }else{
     const result=readPier(await r.json(),Date.now())
     if(gen!==pollGeneration)return
     if(result.outside)obs=null
     if(result.sample&&(!obs||result.sample.t>=obs.t))obs=result.sample
     gaugeNote=result.error||'Automatic updates on.'
   }
 }catch{
   if(gen!==pollGeneration)return
   gaugeNote='Could not reach Hohonu. Retrying in two minutes.'
 }
 if(gen!==pollGeneration)return
 pending=false;updateTide()
}
$('connect').onsubmit=e=>{
 e.preventDefault()
 const key=$('auth').value.trim()
 if(!key)return
 resetGauge();apiKey=key;nowTide();pollPier(true)
}
function startGauge(){
 setInterval(()=>pollPier(),15000)
 document.addEventListener('visibilitychange',()=>{if(!document.hidden){updateTide();pollPier()}})
 addEventListener('online',()=>pollPier())
}
function showObservation(s){
 const model=levelAt(s.t)
 plane=s.z;tideAvailable=true
 $('tag').textContent='Town Pier · '+(s.manual?'Entered reading':'Observed')
 $('height').textContent=feet(s.z)
 $('unit').textContent='ft NAVD88'
 const delta=model?s.z-(model.m+offset):null
 $('trend').textContent=delta===null?s.z.toFixed(2)+' m NAVD88':Math.abs(delta)<.01524?'Near Beach Point prediction':feet(Math.abs(delta))+' ft '+(delta>0?'above':'below')+' Beach Point estimate'
 $('stamp').textContent=shortTime(s.t)+' '+zone(s.t)+' · '+ageText(s)+' · '+s.z.toFixed(2)+' m NAVD88'
 document.body.dataset.source=s.manual?'manual':'hohonu'
 document.body.dataset.navd=plane.toFixed(4)
 $('now').setAttribute('aria-pressed','true')
 $('feed').textContent='● Pier reading  ·  NOAA curve & turns in ft MLLW'
}
