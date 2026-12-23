import {queries} from './queries.js'
const $=id=>document.getElementById(id)
const panel=document.createElement('dialog')
panel.id='drawer'
panel.setAttribute('aria-labelledby','panel-title')
panel.innerHTML='<header><h2 id="panel-title"></h2><button aria-label="Close" type="button">×</button></header><div class="inside"></div>'
document.body.append(panel)
const content=panel.querySelector('.inside')
panel.querySelector('button').onclick=()=>panel.close()
panel.addEventListener('click',event=>{
  const r=panel.getBoundingClientRect()
  if(event.target===panel && (event.clientX<r.left||event.clientY<r.top))panel.close()
})
function node(parent,tag,text,cls){
  const el=document.createElement(tag)
  if(text)el.textContent=text
  if(cls)el.className=cls
  parent.append(el)
  return el
}
function link(parent,title,url){
  const el=node(parent,'a',title+' ↗')
  el.href=url;el.target='_blank';el.rel='noopener noreferrer'
}
function install(){
  const data=window.storyData
  const api=window.foodTools=queries(data)
  const sources={
    weather:['NASA POWER · MERRA-2','https://registry.opendata.aws/nasa-power/','Each rectangle is a 0.5° × 0.625° reanalysis cell. Local solar days end on the Sunday shown. We count daily 2 m highs ≥35°C, sum corrected precipitation in mm and average root-zone wetness, a fraction of saturation displayed as a percentage. Each comparison uses the same seven calendar dates in 1981–2010. A cell can span several counties.'],
    drought:['U.S. Drought Monitor',data.drought.source.url,'Adapted from U.S. Drought Monitor data. Credit to the National Drought Mitigation Center at the University of Nebraska–Lincoln, USDA, NOAA and NASA. D0 means abnormally dry. D1 through D4 mean moderate, severe, extreme and exceptional drought. D2+ shares use equal-area intersections with mapped boundaries. State estimates agree with published figures within 0.02 percentage points. Climate inputs overlap with the weather layer.'],
    good:['NASS · Crop Progress','https://esmis.nal.usda.gov/publication/crop-progress','Sunday ratings combine good and excellent. The U.S. figure covers 18 selected states weighted by prior-year planted acreage. Publication normally followed on Monday. The final report here came out Tuesday, September 4.'],
    annual:['NASS · Corn for grain','https://huggingface.co/datasets/Project-AgML/usda_nass_crop_statistics/tree/0773bd22d8507b0029e4ed27e4e05faa3c2fbad2','Annual survey records via the AgML snapshot of USDA Quick Stats. Yield is bushels per harvested acre. Acreage is harvested grain area. Blank observations remain missing. County colors represent entire reporting areas, including land without corn.'],
    nass:['NASS · January 11, 2013',data.markets.release.url,'The annual summary put 2012 U.S. yield at 123.4 bu/acre, down from 147.2 in 2011. Production fell 13% to 10.8 billion bushels. On July 29, 24% was rated good or excellent versus 62% a year earlier. December 1 stocks were 8.03 billion bushels, down 17%.'],
    ers:['ERS · Feed Grains Yearbook',data.markets.source.url,'Table 9 shows monthly U.S. prices received by farmers in nominal dollars per bushel. Table 1 gives September–August averages of $6.22 for 2011/12 and $6.89 for 2012/13. Revised 2012 yield is 123.1 bu/acre. Table 4 puts 2012/13 ending stocks at 821 million bushels, measured at the end of August 2013.'],
    attribution:['ERS · Weather effects','https://www.ers.usda.gov/data-products/charts-of-note/76883','ERS estimated a weather loss of over 40 bu/acre relative to expected U.S. yield. Year-over-year changes also reflect trend, harvested acreage mix and irrigation. Trade, feed and fuel demand can move prices. This historical comparison cannot forecast shortages.'],
    geometry:['Census boundaries','https://github.com/topojson/us-atlas','2018 Census cartographic boundaries via US Atlas, 1:10 million. The map covers 99 Iowa and 102 Illinois counties. Drought area uses the Albers equal-area projection for the contiguous U.S. (EPSG:5070).']
  }
  function open(title){
    $('panel-title').textContent=title
    content.replaceChildren()
    panel.showModal()
    panel.scrollTop=0
  }
  $('evidence').onclick=()=>{
    open('Evidence & methods')
    const {metric,date,index,cell,fips}=window.storyState
    const first=({good:'good',yield:'annual',price:'ers',drought:'drought'})[metric]||'weather'
    node(content,'p','Iowa & Illinois   /   '+date,'overline').style.marginTop='0'
    const selected=first==='weather'?api.cell_weather(cell,date,metric):first==='annual'?api.annual(fips,'yield',date):first==='good'?api.condition(fips.slice(0,2),date):first==='ers'?api.price(date):api.drought_area(fips,date)
    node(content,'p',selected.text||selected.error)
    for(const k of new Set([first,...Object.keys(sources)])){
      const [name,url,info]=sources[k]
      const a=node(content,'article')
      node(a,'h3',name)
      node(a,'p',info)
      link(a,'Source',url)
      if(k===first&&selected.url)link(a,'Selected release',selected.url)
      if(k==='annual')link(a,'Quick Stats','https://www.nass.usda.gov/Quick_Stats/')
      if(k==='weather')link(a,'Zarr metadata','https://nasa-power.s3.us-west-2.amazonaws.com/merra2/temporal/power_merra2_daily_temporal_lst.zarr/.zmetadata')
      if(k==='ers')link(a,'Season averages','https://www.ers.usda.gov/amber-waves/2014/november/higher-corn-returns-changes-corn-farm-dynamics')
    }
    const meta=node(content,'div')
    node(meta,'p','Data lineage','overline')
    node(meta,'p','Release dates, retrieval times, units and source files are recorded in the local manifest.')
    const file=node(meta,'a','Download manifest ↓')
    file.download='weather-food-manifest.json'
    file.href=window.localManifest?'data:application/json;charset=utf-8,'+encodeURIComponent(JSON.stringify(window.localManifest,null,2)):'data/manifest.json'
  }
  $('ask').onclick=()=>{
    open('Ask the data')
    const label=node(content,'label','Search the local records by date, county or state. Answers come directly from the data tables.')
    label.htmlFor='question'
    const form=node(content,'form')
    const field=node(form,'input')
    field.placeholder='Try “Iowa yield in 2012”'
    field.id='question';field.maxLength=180;field.required=true;field.autocomplete='off'
    const submit=node(form,'button','↑')
    submit.setAttribute('aria-label','Look up')
    const out=node(content,'div')
    out.id='answer';out.setAttribute('role','status')
    const ask=()=>{
      const result=api.answer(field.value,window.storyState)
      out.replaceChildren()
      node(out,'p',result.text||result.error)
      if(result.source){
        const [name,url]=sources[result.source]
        link(out,name,result.url||url)
        if(result.source==='annual')link(out,'USDA Quick Stats','https://www.nass.usda.gov/Quick_Stats/')
      }
      panel.scrollTop=0
    }
    form.onsubmit=e=>{e.preventDefault();ask()}
    node(content,'div','Try a question','overline')
    for(const q of ['Compare Sangamon County yields in 2011 and 2012','How much of Iowa was in severe drought on August 7?','Rain for the week ending July 8, 2012','Illinois crop condition on August 5, 2012','What was the corn price in August 2012?','How much corn was in stocks on December 1, 2012?','Why did corn yields fall?']){
      const b=node(content,'button',q,'suggestion')
      b.onclick=()=>{field.value=q;ask()}
    }
    node(content,'p','Local lookup · No AI service connected. Weekly dates default to 2012. Weather uses the selected grid cell.','hint')
    if(matchMedia('(min-width:651px)').matches)field.focus()
  }
}
if(window.storyData)install()
else document.addEventListener('storyready',install,{once:true})
