import { createAtlas, nearestCell, scales, cellLabel } from './map.js'

const $ = id=>document.getElementById(id)
const text = (id,value)=>$(id).textContent=value
const labels = {heat:'Heat', rain:'Rainfall', wet:'Soil wetness', drought:'Drought', good:'Crop condition', yield:'Corn yield', price:'Farm price'}
const layers = {weather:['heat','rain','wet','drought'], land:['good','yield'], markets:['price']}
const states = {'17':'Illinois','19':'Iowa'}
const isGrid = metric=>['heat','rain','wet'].includes(metric)
const years = [{date:'2011'},{date:'2012'}]
const fmt = (v, digits=1)=>v==null?'—':v.toFixed(digits)
function human(date){
  if(date.length===4)return date
  const month = date.length===7
  return new Date(date+(month?'-01':'')+'T00:00:00Z').toLocaleDateString('en-US',{day:month?undefined:'numeric',month:month?'long':'short', year:'numeric',timeZone:'UTC'})
}
async function init(){
  const files=['weather','land','markets','counties','context','drought']
  const data = window.localData ?? Object.fromEntries(await Promise.all(files.map(async name=>{
    const res=await fetch(`data/${name}.json`)
    if(!res.ok)throw Error(`Could not read ${name}.json (${res.status}).`)
    return [name,await res.json()]
  })))
  const {weather,land,drought,markets,counties}=data
  const county = id=>counties.features.find(f=>f.id===id)
  const state={act:'weather',metric:'heat',index:0,date:'',fips:'17167'}
  state.cell=nearestCell(weather,d3.geoCentroid(county(state.fips)))
  window.storyData=data
  window.storyState=state
  const atlas=createAtlas(data,(fips,cell)=>{
    Object.assign(state,{fips,cell})
    update()
  },seek)
  let series=[], timer=null, weekly=7, monthly=7, year=1
  function reading(frame){
    const {fips,cell,metric}=state
    const id=fips.slice(0,2), place=county(fips).properties.name+' County, '+(id==='17'?'IL':'IA')
    let scope, value, unit='', caption, compare, source
    if(isGrid(metric)){
      const v=frame[metric][cell], n=frame[metric+'Normal']?.[cell]
      scope='Grid cell · '+cellLabel(weather,cell)
      value=metric==='wet'?fmt(v==null?null:v*100):fmt(v,metric==='heat'?0:1)
      unit=metric==='heat'?(v===1?'day':'days'):metric==='wet'?'%':'mm'
      caption={
        heat:'with a daily high of at least 35°C (95°F) this week.',
        rain:'of rain fell in this grid cell over the past seven days.',
        wet:'of root-zone saturation, averaged over seven days.'
      }[metric]
      const normal=metric==='wet'?fmt(n*100)+'%':fmt(n)+(metric==='heat'?' days':' mm')
      compare=n==null?'The 1981–2010 average is unavailable for this cell.':`The same week averaged ${normal} in 1981–2010.`
      source='NASA POWER · MERRA-2'
    } else if(metric==='drought'){
      scope=place; value=fmt(frame.severe[fips],Number.isInteger(frame.severe[fips])?0:1);unit='%'
      caption='of the county was in severe drought or worse (D2–D4).'
      compare=`Across ${states[id]}, ${fmt(frame.severe[id])}% of the state met that threshold.`
      source='U.S. Drought Monitor'
    } else if(metric==='good'){
      scope=states[id]+' · Corn condition';value=fmt(frame.good[id],0);unit='%'
      caption='of the corn crop was rated good or excellent.'
      const us=frame.good.US
      compare=(us==null?'':`The U.S. rating was ${us}%. `)+(frame.published?'Reported '+human(frame.published)+'.':'')
      source='USDA NASS · Crop Progress'
    } else if(metric==='yield'){
      const annual=land.annual[fips]
      const now=annual?.[frame.date], other=frame.date==='2012'?'2011':'2012'
      scope=place;value=fmt(now?.yield);unit='bu/ac'
      caption=`of corn grain per harvested acre in ${frame.date}.`
      if(now?.yield!=null)caption=now.acres==null?'of corn grain per harvested acre.':`of corn grain across ${now.acres.toLocaleString('en-US')} harvested acres.`
      compare=annual?.[other]?.yield==null?`${other} yield unavailable.`:`In ${other}, the county averaged ${fmt(annual[other].yield)} bu/ac.`
      source='USDA NASS · Annual estimates'
    } else {
      scope='U.S. corn · '+human(frame.date);value=fmt(frame.price,2)
      caption='per bushel received by U.S. farmers, on average.'
      compare=`Marketing-year averages rose from $${fmt(markets.annual['2011'].price,2)} in 2011/12 to $${fmt(markets.annual['2012'].price,2)} in 2012/13.`
      source='USDA ERS · Revised series'
    }
    if(value==='—') {
      unit='';caption='No published value is available here for this date.'
    }
    text('scope',scope)
    $('reading').innerHTML=(metric==='price'&&value!=='—'?'<span class="currency">$</span>':'')+value+`<span class="unit">${unit}</span>`
    text('caption',caption);text('compare',compare);text('source',source)
    $('map').setAttribute('aria-label',`${labels[metric]} in Iowa and Illinois. ${scope}, ${value} ${unit} ${caption} ${compare}`)
  }
  function timeline(){
    const max=series.length-1
    const {metric}=state
    text('frequency',metric==='yield'?'Harvest year':metric==='price'?'Month':metric==='drought'?'As of':'Week ending')
    $('time').max=max
    $('marks').replaceChildren()
    const short=window.innerWidth<610
    series.forEach(({date},i)=>{
      const mark=document.createElement('span')
      mark.style.left=100*i/max+'%'
      let label=''
      if(metric==='yield')label=date
      else if(metric==='price'){
        if(i%(short?6:3)===0)label=human(date).slice(0,3)+' ’'+date.slice(2,4)
      } else if(i===0||series[i-1].date.slice(0,7)!==date.slice(0,7))label=human(date).slice(0,3)
      if(i===0 && short && series.length>2 && series[1].date.slice(0,7)!==date.slice(0,7) && metric==='drought')label=''
      if(label){
        const tick=document.createElement('b');tick.textContent=label;mark.append(tick)
      }
      $('marks').append(mark)
    })
  }
  function update(){
    const {metric,index}=state
    const frame=series[index]
    state.date=frame.date
    if(metric==='price')monthly=index
    else if(metric==='yield')year=index
    else weekly=index
    reading(frame)
    atlas.draw(state,frame)
    $('time').value=index
    $('time').setAttribute('aria-valuetext',human(frame.date))
    $('scrub').style.setProperty('--fraction',100*index/(series.length-1)+'%')
    Array.from($('marks').children).forEach((el,i)=>el.classList.toggle('past',i<=index))
    $('date').dateTime=frame.date;text('date',human(frame.date))
    $('prev').disabled=index<=0;$('next').disabled=index>=series.length-1
    document.dispatchEvent(new CustomEvent('storychange',{detail:{...state}}))
  }
  function showFrame(act,index,metric=layers[act][0]){
    stop()
    if(!layers[act]?.includes(metric))throw Error('Unknown layer')
    series=metric==='price'?markets.frames:metric==='yield'?years:metric==='drought'?drought.frames:metric==='good'?land.frames:weather.frames
    const chosen=index??(metric==='price'?monthly:metric==='yield'?year:weekly)
    const changed=!state.date||metric!==state.metric
    Object.assign(state,{act,metric,index:Math.max(0,Math.min(series.length-1,chosen))})
    if(changed){
      $('story').dataset.metric=metric
      for(const button of $('acts').children)button.setAttribute('aria-pressed',button.dataset.act===act)
      $('layers').replaceChildren()
      $('market-chart').hidden=act!=='markets'
      if(act!=='markets'){
        layers[act].forEach(layer=>{
          const b=document.createElement('button')
          b.textContent=labels[layer];b.setAttribute('aria-pressed',layer===metric)
          b.onclick=e=>{
            showFrame(act,undefined,layer)
            if(e.detail===0)$('layers').querySelector('[aria-pressed=true]').focus()
          }
          $('layers').append(b)
        })
        const [title,,palette,values]=scales[metric]
        const bars=values.map((v,i)=>`<span><i style="background:${palette[i]}"></i>${v}</span>`).join('')
        const missing=metric==='yield'?'<span class="na"><i></i>N/A</span>':''
        $('legend').innerHTML=`<div>${title}</div><div class="scale">${bars}${missing}</div>`
      }
      $('map-zone').style.visibility=act==='markets'?'hidden':'visible'
      timeline()
      if(act!=='markets')atlas.layout()
    }
    update()
  }
  function seek(i){
    stop()
    state.index=Math.max(0,Math.min(series.length-1,i))
    update()
  }
  function controls(playing){
    const name=playing?'Pause':'Play'
    $('play-icon').setAttribute('d',playing?'M7 5h3v14H7zM14 5h3v14h-3z':'M7 4l13 8-13 8z')
    $('play').setAttribute('aria-label',name)
    $('play').title=name+' (Space)'
  }
  function stop(){
    clearInterval(timer);timer=null;controls(false)
  }
  function toggle(){
    if(timer!==null)return stop()
    if(state.index===series.length-1){state.index=0;update()}
    controls(true)
    timer=setInterval(()=>{
      state.index++;update()
      if(state.index===series.length-1)stop()
    },state.metric==='yield'?1800:900)
  }
  for(const button of $('acts').children)button.onclick=()=>showFrame(button.dataset.act)
  $('source').onclick=()=>$('evidence').click()
  for(const id of ['ask','evidence'])$(id).addEventListener('click',stop)
  $('time').oninput=event=>seek(+event.target.value)
  $('play').onclick=toggle
  $('prev').onclick=()=>seek(state.index-1)
  $('next').onclick=()=>seek(state.index+1)
  $('fullscreen').hidden=!document.fullscreenEnabled
  $('fullscreen').onclick=async ()=>{
    if(document.fullscreenElement)await document.exitFullscreen()
    else await document.documentElement.requestFullscreen()
  }
  document.addEventListener('fullscreenchange',()=>{
    const title=document.fullscreenElement?'Exit fullscreen':'Fullscreen'
    $('fullscreen').title=title+' (F)';$('fullscreen').setAttribute('aria-label',title)
  })
  document.addEventListener('keydown',event=>{
    if(event.altKey||event.ctrlKey||event.metaKey||event.target.closest('dialog,textarea,select,[contenteditable],input:not(#time)')||document.querySelector('dialog[open]'))return
    if(event.key===' '&&!event.target.closest('button'))toggle()
    else if(event.key==='ArrowLeft')seek(state.index-1)
    else if(event.key==='ArrowRight')seek(state.index+1)
    else if(event.key==='Home')seek(0)
    else if(event.key==='End')seek(series.length-1)
    else if(event.key.toLowerCase()==='f')$('fullscreen').click()
    else return
    event.preventDefault()
  })
  new ResizeObserver(()=>{
    if(state.metric!=='price')atlas.layout()
    timeline();update()
  }).observe($('atlas'))
  const start=weather.frames.findIndex(d=>d.date==='2012-07-22')
  showFrame('weather',start>=0?start:7)
  $('loading').hidden=true
  window.showFrame=showFrame
  document.dispatchEvent(new CustomEvent('storyready',{detail:data}))
}
init().catch(error=>{
  text('loading','Could not load the local data. Serve this folder over HTTP and reload. '+error.message)
  console.error(error)
})
