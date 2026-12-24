// Compare a frozen NOAA low-water prediction with the nearest Sentinel-2 pass.
let compare=false,previousHigh=-9,backView,split=.48
const referenceLow=.195+offset
async function initFlats(){
 for(const [i,id,mime] of [[1,'flats-mask.png','png'],[2,'august.jpg','jpeg']]){
   const im=new Image()
   im.src='data:image/'+mime+';base64,'+packaged(id)
   await im.decode()
   gl.activeTexture(gl.TEXTURE0+i)
   gl.bindTexture(gl.TEXTURE_2D,gl.createTexture())
   gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR)
   gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR)
   gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE)
   gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE)
   gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,im)
   gl.uniform1i(loc(i===1?'wetFlats':'satellite'),i)
   gl.activeTexture(gl.TEXTURE0)
 }
}
function displayCheck(){
 document.body.classList.add('lowWater')
 plane=referenceLow;previousHigh=2.877+offset;tideAvailable=true
 document.body.dataset.source='comparison'
 document.body.dataset.navd=plane.toFixed(4)
 document.body.dataset.tide='historical'
 $('tag').textContent='Beach Point · Predicted low'
 $('height').textContent=feet(.195)
 $('unit').textContent='ft MLLW'
 $('trend').textContent='August 16, 2025 · 11:47 AM EDT'
 $('stamp').textContent='Satellite pass at 11:41 AM EDT'
 $('feed').textContent='Modified Copernicus Sentinel data (2025, 2026)'
 $('method').textContent='The satellite image was acquired about five minutes before the predicted low. The model uses the published NOAA low of 0.195 m MLLW. Water level at the instant of the image is unknown.'
 draw()
}
$('check').onclick=()=>{
 if(!v)return
 pause();stop();backView={...v,heading};compare=true
 document.body.classList.add('comparing')
 go(7,false);displayCheck()
}
$('return').onclick=()=>{
 compare=false;document.body.classList.remove('comparing')
 go(backView.heading,false);v=backView;nowTide()
}
$('swipe').oninput=()=>{
 split=Number($('swipe').value)/100
 document.body.style.setProperty('--divide',split*100+'%')
 draw()
}
function inspectWet(i,j,z){
 if(!tideAvailable)return ''
 if(flowMode){
   const stage=flowStage(i,j)
   return stage===null?'Dry or unresolved':stage>z?'Flow surface '+stage.toFixed(2)+' m':'Above flow surface'
 }
 const tile=store.get(level+'-'+Math.floor(i/512)+'-'+Math.floor(j/512))
 const gate=tile?.gate?.[(j%512)*tile.width+(i%512)]||0
 const sill=gate/10-2.5
 if(gate&&plane<sill){
   if(gate<255&&previousHigh>=sill&&z<sill-.10)return 'Possible pool'
   if(z<plane)return 'Connection uncertain'
 }
 if(z<plane)return 'Model water'
 if(z<1.4)return 'Tidal zone · may stay wet'
 return ''
}
