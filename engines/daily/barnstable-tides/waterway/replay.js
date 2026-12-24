// Experimental depth-averaged simulation, separate from live station mode.
const flowMeta=JSON.parse(packaged('flow-index'))
let flowMode=false,flowTex,flowCode,flowIndex=60,frameRequest=0,flowTimer,flowView
const frames=new Map()
const flowSeries=[['seaPoint','Bay',2,'#8af5e7',7],['harborPoint','Harbor',3,'#9abbff',6],['creekPoint','Bass Hole',4,'#ffce83',5]]
const flowClock=i=>shortTime(Date.parse(flowMeta.start)+i*300000)
function flowStage(i,j){
 if(!flowCode)return null
 const k=Math.floor((j+.5)*level/16)*1280+Math.floor((i+.5)*level/16)
 return flowCode[k]?(flowCode[k]-126)*.02:null
}
function initReplay(){
 gl.activeTexture(gl.TEXTURE3);flowTex=gl.createTexture()
 gl.bindTexture(gl.TEXTURE_2D,flowTex)
 for(const flag of [gl.TEXTURE_MIN_FILTER,gl.TEXTURE_MAG_FILTER])gl.texParameteri(gl.TEXTURE_2D,flag,gl.NEAREST)
 gl.texImage2D(gl.TEXTURE_2D,0,gl.R8,1280,448,0,gl.RED,gl.UNSIGNED_BYTE,null)
 gl.uniform1i(loc('flowMap'),3)
 gl.activeTexture(gl.TEXTURE0)
}
function unpackFlow(i){
 if(!frames.has(i)){
  if(frames.size>=14)frames.delete(frames.keys().next().value)
  frames.set(i,(async()=>{
   const data=packaged('flow'+i)
   const bytes=Uint8Array.fromBase64?Uint8Array.fromBase64(data):Uint8Array.from(atob(data),c=>c.charCodeAt(0))
   const raw=await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()
   if(raw.byteLength!==1280*448)throw Error('Incomplete flow grid')
   return new Uint8Array(raw)
  })())
 }
 return frames.get(i)
}
function renderFlowChart(){
 const w=$('graphFlow').clientWidth,h=$('graphFlow').clientHeight
 if(!w)return
 const y=z=>5+(h-29)*(2.2-z)/4.6
 let chart=''
 for(let j=0;j<=24;j+=w<540?6:3){
  const x=w*j/24
  chart+='<path stroke="#ffffff20" d="M'+x+' 2V'+(h-20)+'"/><text x="'+x+'" y="'+(h-4)+'" fill="#cfe1ec" font-size="11" text-anchor="'+(j===0?'start':j===24?'end':'middle')+'">'+axisTime.format(Date.parse(flowMeta.start)+hour*j)+'</text>'
 }
 chart+='<path stroke="#ffffff50" stroke-dasharray="4 4" d="M0 '+y(0)+'H'+w+'"/>'
 for(const [id,title,col,color] of flowSeries){
   const line=flowMeta.data.map((r,i)=>(i?'L':'M')+(i*w/288).toFixed(1)+' '+y(r[col]).toFixed(2)).join(' ')
   chart+='<path d="'+line+'" stroke="'+color+'" stroke-width="2"/>'
 }
 $('flowLines').setAttribute('viewBox','0 0 '+w+' '+h)
 $('flowLines').innerHTML=chart
}
async function selectFlow(i){
 const handle=++frameRequest
 const data=await unpackFlow(i)
 if(handle!==frameRequest||!flowMode)return
 flowIndex=i;flowCode=data
 const row=flowMeta.data[i]
 gl.activeTexture(gl.TEXTURE3);gl.bindTexture(gl.TEXTURE_2D,flowTex)
 gl.texSubImage2D(gl.TEXTURE_2D,0,0,0,1280,448,gl.RED,gl.UNSIGNED_BYTE,data)
 gl.activeTexture(gl.TEXTURE0)
 plane=row[2];tideAvailable=true
 const clock=flowClock(i),local=i<288?'Dec 24':'Dec 25'
 document.body.dataset.source='hydro'
 document.body.dataset.tide='replay'
 document.body.dataset.flow=i
 delete document.body.dataset.navd
 document.body.classList.toggle('lowWater',plane<.3)
 $('clockFlow').textContent=clock
 $('flowTime').value=i;$('flowTime').setAttribute('aria-valuetext',clock+' EST')
 $('flowCursor').style.left=(100*i/288)+'%'
 $('tag').textContent='Experimental flow · '+local+', 2026'
 $('height').textContent=feet(row[3])
 $('unit').textContent='ft NAVD88'
 $('trend').textContent='Main harbor · '+clock+' EST'
 $('stamp').textContent='Bass Hole '+feet(row[4])+' ft   ·   Bay '+feet(row[2])+' ft'
 $('feed').textContent='16 m simulation · Uncalibrated · ft NAVD88'
 $('method').textContent='This experiment has a 50-hour lead-in. Tap a color-coded name to view its area. The headline always follows the main harbor sample.'
 for(const [id,title,col] of flowSeries)$(id).querySelector('span').textContent=feet(row[col])+' ft'
 draw()
}
function pauseFlow(){
 clearInterval(flowTimer);flowTimer=null
 $('runFlow').textContent='▶';$('runFlow').setAttribute('aria-label','Play simulation')
}
function enterFlow(){
 if(flowMode||!v)return
 pause();stop();flowView={...v,heading};flowMode=true
 document.body.classList.add('flowing')
 go(7,false);renderFlowChart();selectFlow(60)
}
$('runFlow').onclick=()=>{
 if(flowTimer){pauseFlow();return}
 $('runFlow').textContent='Ⅱ';$('runFlow').setAttribute('aria-label','Pause simulation')
 flowTimer=setInterval(()=>{if(!document.hidden)selectFlow((flowIndex+1)%289)},120)
}
$('flowTime').oninput=e=>{pauseFlow();selectFlow(+e.target.value)}
$('openFlow').onclick=enterFlow
$('stopFlow').onclick=()=>{
 pauseFlow();flowMode=false;frameRequest++;flowCode=null
 document.body.classList.remove('flowing');delete document.body.dataset.flow
 go(flowView.heading,false);v=flowView;nowTide()
}
for(const [id,title,col,color,target] of flowSeries){
 $(id).style.color=color;$(id).onclick=()=>go(target)
}
window.addEventListener('resize',()=>{if(flowMode)renderFlowChart()})
