// All arithmetic is performed here. Parsers and optional intent models select tools only.
const states = {'17':'Illinois','19':'Iowa',US:'United States'}
const short = {'17':'IL','19':'IA'}
const fmt = (v,digits=1)=>v.toLocaleString('en-US',{maximumFractionDigits:digits})
const money=v=>'$'+v.toFixed(2)
const yearName=y=>y+'/'+String(Number(y)+1).slice(-2)
const error=message=>({error:message})
const ok=(text,source,fields)=>({text,source,...fields})
const months='January February March April May June July August September October November December'.split(' ')
const unavailable='No published value in this extract. Missing and suppressed observations are left blank.'
export function queries({land,markets,drought,weather,counties}) {
  const catalog = new Map(counties.features.map(f=>[f.id,f.properties.name]))
  const scope = id=>states[id] || (catalog.has(id) ? catalog.get(id)+' County, '+short[id.slice(0,2)] : null)
  function annual(id,metric,y){
    const unit=metric==='yield'?'bu/acre':'harvested acres'
    if(!['yield','acres'].includes(metric)||!scope(id)||!['2011','2012'].includes(String(y)))return error('Use a 2011 or 2012 corn yield or harvested acreage record for Illinois or Iowa.')
    const value=id==='US'? (metric==='yield'?markets.release.yieldBuAc[y]:markets.annual[y].harvested*1e6):land.annual[id]?.[y]?.[metric]
    const source=id==='US'?(metric==='yield'?'nass':'ers'):'annual'
    return ok(scope(id)+' · '+y+' — '+(Number.isFinite(value)?fmt(value)+' '+unit+'.':unavailable),source,{value:value??null,unit,date:String(y),id,metric})
  }
  function compare(id,metric,a,b){
    const x=annual(id,metric,a),z=annual(id,metric,b)
    if(x.error||z.error)return x.error?x:z
    if(x.value==null||z.value==null)return ok(x.text+' '+z.text,x.source,{value:null})
    const diff=z.value-x.value, pct=x.value===0?null:100*diff/x.value
    return ok(scope(id)+' went from '+fmt(x.value)+' '+x.unit+' in '+a+' to '+fmt(z.value)+' in '+b+
      (pct===null?'.':pct===0?', unchanged.':', '+(pct<0?'down ':'up ')+fmt(Math.abs(pct))+'%.'),
      x.source,{id,metric,from:x,to:z,change:diff,percent:pct})
  }
  function price(month){
    const frame=markets.frames.find(f=>f.date===month)
    if(!frame)return error('Use a calendar month from January 2012 to August 2013.')
    return ok('In '+month+', U.S. farmers received '+(frame.price==null?'no published estimate':money(frame.price)+' per bushel of corn on average')+'.','ers',{value:frame.price,date:month,unit:'USD/bu'})
  }
  function drought_area(id,date){
    const f=drought.frames.find(f=>f.date===date)
    if(!f||!scope(id)||id==='US')return error('Choose an Illinois or Iowa county or state and a Tuesday from May 29 to August 28, 2012.')
    const v=f.severe[id]
    return ok(date+' · '+scope(id)+' — '+(v==null?unavailable:fmt(v,2)+'% of mapped area was in severe drought or worse (D2–D4). This is an approximate area share, including all land uses.'),'drought',{date,id,value:v,unit:'% mapped area',url:'https://droughtmonitor.unl.edu/Data/shapefiles_m/USDM_'+date.replaceAll('-','')+'_M.zip'})
  }
  function condition(id,date){
    const frame=land.frames.find(f=>f.date===date)
    if(!frame||!states[id])return error('Condition is published by state and for the U.S. survey group. Choose a Sunday from June 3 to September 2, 2012.')
    const v=frame.good[id]
    return ok(scope(id)+' · '+date+' — '+(v==null?unavailable:fmt(v)+'% of corn was rated good or excellent.')+' Report dated '+frame.published+'.','good',{id,date,value:v,unit:'% good + excellent',url:frame.url||frame.sourceUrl})
  }
  function cell_weather(i,date,key){
    const f=weather.frames.find(f=>f.date===date), unit={heat:'days ≥35 °C',rain:'mm rain',wet:'root-zone saturation fraction'}[key]
    if(!f||!unit||!Number.isInteger(i)||i<0||i>=weather.lon.length*weather.lat.length)return error('Select a map cell and a Sunday from June 3 to September 2, 2012.')
    const value=f[key]?.[i],normal=f[key+'Normal']?.[i],lat=weather.lat[Math.floor(i/weather.lon.length)],lon=weather.lon[i%weather.lon.length]
    return ok('Grid center '+lat+'° N, '+Math.abs(lon)+'° W · Seven days ending '+date+' — '+(value==null?unavailable:fmt(value,3)+' '+unit+'.'+(normal==null?'':' Same dates in 1981–2010 averaged '+fmt(normal,3)+'.')),'weather',{date,value,normal,lat,lon,unit})
  }
  const api={county_yield:(id,y)=>annual(id,'yield',y),annual,compare,price,drought_area,condition,cell_weather}
  function answer(question,selection={}) {
    const q=question.trim().toLowerCase().replaceAll('u.s.','us')
    if(/\b(predict|forecast|next|tomorrow|future|shortage)\b|\bwill\b(?! county)/.test(q))return error('This historical case cannot predict a shortage or next season’s price.')
    if(/\b(soybeans?|wheat|cotton|barley|gasoline|rice|oil|oats|sorghum)\b/.test(q))return error('This pilot covers corn for grain only.')
    const matchedYear=q.match(/\b(?:19|20)\d{2}\b/g)||[]
    if(matchedYear.some(y=>!['2011','2012','2013'].includes(y)))return error('This case covers 2011–12 harvests and monthly prices through August 2013.')
    const iso=q.match(/\b(20\d{2})-(\d\d)(?:-(\d\d))?\b/)
    const namedMonths=months.filter(name=>new RegExp('\\b('+name.slice(0,3)+'|'+name+')\\b','i').test(q))
    const m=months.indexOf(namedMonths[0])
    if(namedMonths.length>1||(q.match(/\b20\d\d-\d\d/g)||[]).length>1)return error('Choose one month at a time. The Markets chart shows the entire monthly series.')
    if(/\b(alabama|alaska|arizona|arkansas|california|colorado|connecticut|delaware|florida|georgia|hawaii|idaho|indiana|kansas|kentucky|louisiana|maine|maryland|massachusetts|michigan|minnesota|mississippi|missouri|montana|nebraska|nevada|new hampshire|new jersey|new mexico|new york|carolina|dakota|ohio|oklahoma|oregon|pennsylvania|rhode island|tennessee|texas|utah|vermont|virginia|washington|wisconsin|wyoming)\b(?! county)/.test(q))return error('This pilot covers Iowa and Illinois, with selected U.S. totals.')
    const y=matchedYear[0]||'2012'
    const mon=iso?iso[1]+'-'+iso[2]:m<0?null:y+'-'+String(m+1).padStart(2,'0')
    const day=m<0?null:q.match(new RegExp('\\b'+months[m].slice(0,3).toLowerCase()+'[a-z]*\\s+(\\d{1,2})(?:st|nd|rd|th)?\\b'))
    const date=iso?.[3]?iso[0]:day?mon+'-'+day[1].padStart(2,'0'):null
    let state=/\b(illinois|il)\b/.test(q)?'17':/\b(iowa|ia)\b/.test(q)?'19':/\b(us|national|usa|united states)\b/.test(q)?'US':null
    if(/\biowa county\b/.test(q))state='19'
    if(/\b(iowa|ia)\b/.test(q)&&/\b(illinois|il)\b/.test(q))return error('Choose one state at a time.')
    const code=q.match(/\b\d{5}\b/)?.[0]
    let candidates=[...catalog].filter(([id,name])=>(!state||id.startsWith(state))&&new RegExp('\\b'+name.toLowerCase()+'\\b').test(q)&&(!states[id.slice(0,2)].toLowerCase().includes(name.toLowerCase())||q.includes(name.toLowerCase()+' county')))
    if(code&&(!catalog.has(code)||(state&&!code.startsWith(state))))return error('FIPS does not match the selected geography.')
    if(!code&&candidates.length>1)return error('Several counties match. Include a state or five-digit county FIPS.')
    if(!code&&!candidates.length&&/\bcounty\b/.test(q)&&!/\b(selected|this) county\b/.test(q))return error('County not found. Try a five-digit Illinois or Iowa county FIPS.')
    const id=code||candidates[0]?.[0]||state||(/\b(selected|this) county\b/.test(q)?selection.fips:null)
    if(/\b(why|cause[ds]?|attribution|expected)\b/.test(q)&&/\b(heat|drought|yield|corn|prices?)\b/.test(q))
      return ok('USDA ERS estimated heat and drought cut 2012 U.S. corn yield by over 40 bu/acre relative to expected yield. A year-to-year comparison also reflects trend, acreage mix and irrigation. Inventories, exports and demand for feed and fuel affect prices.','attribution',{})
    if(/\b(stock|stocks|inventories|inventory)\b/.test(q)){
      if(id&&id!=='US')return error('Stocks in this case are national only.')
      if(/ending|year.end|season.end/.test(q)){
        const a=markets.annual[y]
        if(!a)return error('Choose marketing year 2011/12 or 2012/13.')
        return ok('U.S. ending stocks for '+yearName(y)+' were '+fmt(a.ending,3)+' million bushels at the end of August '+(+y+1)+'.','ers',{value:a.ending,unit:'million bu'})
      }
      if((mon&&mon!=='2012-12')||(date&&date!=='2012-12-01')||y!=='2012')return error('Ask for December 1, 2012 stocks or marketing-year ending stocks.')
      return ok('On December 1, 2012, U.S. corn stocks totaled '+markets.release.stocksBillionBuDec1+' billion bushels, down '+Math.abs(markets.release.stocksChangePct)+'% year over year.','nass',{date:'2012-12-01'})
    }
    if(/\b(price|prices|paid|cost|bushel price|worth)\b/.test(q)){
      if((id&&id!=='US')||/futures|retail|county|local/.test(q))return error('Prices are U.S. farm averages only. Try “Corn price in July 2012”.')
      if(date||/\b(daily|weekly|hourly)\b/.test(q))return error('Prices are monthly. Try a month without a day.')
      if(mon)return price(mon)
      if(y==='2013')return error('Specify a month from January through August 2013.')
      const a=markets.annual
      return ok('U.S. marketing-year prices averaged '+money(a['2011'].price)+'/bu in 2011/12 and '+money(a['2012'].price)+'/bu in 2012/13. Each season runs September through August.','ers',{})
    }
    if(/\b(production|produced)\b/.test(q))return (id&&id!=='US')||y!=='2012'?error('This release covers 2012 U.S. production.'):ok('USDA reported '+markets.release.productionBillionBu+' billion bushels of U.S. corn in 2012, down '+Math.abs(markets.release.productionChangePct)+'% from 2011.','nass',{})
    if(/\b(yields?|harvest|acreage|acres|harvested)\b/.test(q)){
      if(mon||/\b(weekly|monthly|planted)\b/.test(q))return error('Choose an annual yield or harvested area for 2011 or 2012.')
      if(!id&&!/\b(corn|compare|yield|yields|acreage|harvest)\b/.test(q))return error('Specify a county or state.')
      if(!id&&/\b(in|for|of)\s+[a-z]+/.test(q)&&!/\b(in|for|of) (the )?(us|corn)\b/.test(q))return error('Choose Illinois, Iowa, a county in either state or the U.S.')
      const metric=/acres|acreage/.test(q)?'acres':'yield'
      if(matchedYear.includes('2013'))return error('Choose harvest year 2011 or 2012.')
      return /\b(compare|decline|change|drop|difference|fell|fall|dropped)\b/.test(q)||matchedYear.length!==1?compare(id||'US',metric,2011,2012):annual(id||'US',metric,y)
    }
    if(!date&&(mon||matchedYear.length))return error('For weekly observations, give an exact date such as August 5, 2012.')
    const idx=selection.act==='markets'?9:Math.min(selection.index??9,land.frames.length-1)
    if(/\b(condition|good|excellent|rated|ratings?)\b/.test(q))return condition(id||'US',date||land.frames[idx].date)
    if(/\b(drought|d2|severe)\b/.test(q))return drought_area(id||selection.fips||'17',date||drought.frames[idx].date)
    if(/\b(heat|hot|rain|rainfall|wetness|soil|precipitation)\b/.test(q)){
      if(id)return error('Weather uses native grid cells. Select a cell on the map, then ask about heat, rain or soil wetness.')
      return cell_weather(selection.cell,date||weather.frames[idx].date,/rain|precip/.test(q)?'rain':/wet|soil/.test(q)?'wet':'heat')
    }
    return error('No matching record. Try one of the questions below or specify a county FIPS, metric and year.')
  }
  return {...api,answer}
}
