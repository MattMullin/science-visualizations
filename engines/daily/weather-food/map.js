const ink = '#1d2725', paper = '#f5f2e9'
const red = ['#f2e7c7','#f2d898','#efbd6f','#ea9955','#d97043','#be4d36','#94322c','#641f26']
const green = ['#852b2c','#c45c38','#e69a53','#f3d596','#d3d7ad','#99b491','#668e7b','#345f58']
const blue = ['#a03b2b','#d87a42','#efb769','#efdcad','#bed5c6','#90b7ac','#578984','#2e6063']
export const scales = {
  heat: ['Days at or above 35°C · 7 days', [1,2,3,4,5,6,7], red, ['0','1','2','3','4','5','6','7']],
  rain: ['Rainfall · mm in 7 days', [1,5,10,20,30,50,75], blue, ['<1','1+','5+','10+','20+','30+','50+','75+']],
  wet: ['Root-zone saturation · 7-day mean (%)', [20,30,40,50,60,70,80], green, ['<20','20+','30+','40+','50+','60+','70+','80+']],
  drought: ['U.S. Drought Monitor · D0 dry to D4 exceptional', [0,1,2,3,4], [red[0],...red.slice(2,6),red[7]], ['None','D0','D1','D2','D3','D4']],
  good: ['Corn rated good or excellent · %', [10,20,30,40,50,60,70], green, ['<10','10+','20+','30+','40+','50+','60+','70+']],
  yield: ['Corn grain yield · bushels per harvested acre', [50,75,100,125,150,175,200], green, ['<50','50+','75+','100+','125+','150+','175+','200+']]
}

export function cellLabel({lat,lon}, i) {
  return `${lat[Math.floor(i / lon.length)]}°N  ${Math.abs(lon[i % lon.length])}°W`
}
export function nearestCell({lat,lon}, [x,y]) {
  return d3.leastIndex(lat, v=>Math.abs(v-y))*lon.length + d3.leastIndex(lon, v=>Math.abs(v-x))
}
export function createAtlas(data, select, seek) {
  const {counties, context, weather, markets, land} = data
  const field = d3.select('#map'), plot = d3.select('#plot')
  const states = context.features.filter(f=>['17','19'].includes(f.id))
  const area = {type:'FeatureCollection',features:states}
  const {lat,lon} = weather
  const grid = lat.flatMap((y,r)=>lon.map((x,c)=>{
    const w = (lon[1]-lon[0])/2, h = (lat[1]-lat[0])/2
    return {type:'Feature', id:r*lon.length+c, geometry:{type:'Polygon',coordinates:[
      [[x-w,y-h],[x-w,y+h],[x+w,y+h],[x+w,y-h],[x-w,y-h]]
    ]}}
  }))
  const projection = d3.geoConicEqualArea().parallels([37,44]).rotate([91.5,0]).center([0,40.5])
  const path = d3.geoPath(projection)
  const mask = field.append('defs').append('clipPath').attr('id','focus').append('path')
  const background = field.append('g')
  const focus = field.append('g')
  const base = focus.append('path').attr('fill',paper)
  const cells = focus.append('g').attr('clip-path','url(#focus)')
  const outlines = focus.append('g').attr('pointer-events','none')
  const labels = focus.append('g').attr('pointer-events','none')
  const marker = focus.append('g').attr('pointer-events','none')
  const getBounds = selector => document.querySelector(selector).getBoundingClientRect()
  let last = '', width, height, xScale
  function layout() {
    const map = getBounds('#map'), box = getBounds('#viewport')
    width=map.width; height=map.height
    const left=box.left-map.left, top=box.top-map.top
    projection.fitExtent([[left,top],[left+box.width,top+box.height]],area)
    mask.attr('d',path(area)); base.attr('d',path(area))
    background.selectAll('*').remove()
    const graticule = d3.geoGraticule().extent([[-123,15],[-60,62]]).step([2,2])
    background.append('path').attr('d',path(graticule())).attr('fill','none').attr('stroke','#dad9cd').attr('stroke-width',.55)
    background.selectAll('.boundary').data(context.features).join('path').attr('class','boundary').attr('d',path)
      .attr('fill','none').attr('stroke','#cfcec2').attr('stroke-width',.95)
    outlines.selectAll('path').data(states).join('path').attr('d',path)
      .attr('fill','none').attr('stroke','#393628').attr('stroke-width',1.2).attr('stroke-linejoin','round')
    last=''
  }
  function pin([x,y], label, up=true) {
    const dot=marker.append('g').attr('transform',`translate(${x},${y})`)
    const mobile=width<790
    const w=label.length*(mobile?5.9:7)+16, h=mobile?21:25
    const dx=Math.min(width-9-w/2,Math.max(w/2+9,x))-x
    const dy=(up?-1:1)*(mobile?26:32)
    dot.append('path').attr('d',`M0 0L${dx} ${dy}`).attr('stroke',ink).attr('stroke-width',1.3)
    dot.append('circle').attr('r',mobile?4.8:6).attr('fill',ink).attr('stroke',paper).attr('stroke-width',2.5)
    dot.append('rect').attr('x',dx-w/2).attr('y',dy-h/2).attr('rx',h/2).attr('width',w).attr('height',h)
      .attr('fill',paper).attr('stroke',ink).attr('stroke-opacity',.55)
    dot.append('text').attr('x',dx).attr('y',dy).attr('class','pin-label').attr('text-anchor','middle').attr('dy','.34em').text(label)
    return {x:x+dx,y:y+dy,w,h,point:[x,y]}
  }
  function geography(event) {
    const point=projection.invert(d3.pointer(event,field.node()))
    const county=counties.features.find(c=>d3.geoContains(c,point))
    if(county) select(county.id, nearestCell(weather,point))
  }
  function draw(state, frame) {
    const {metric, index, fips, cell}=state
    const price=metric==='price'
    focus.attr('opacity',price?.08:1).attr('pointer-events',price?'none':null)
    background.attr('opacity',price?.18:.44)
    if(last!==metric) {
      cells.selectAll('*').remove(); labels.selectAll('*').remove()
      if(price) {base.attr('fill','none'); marker.selectAll('*').remove()}
      else {
        base.attr('fill',metric==='drought'?red[0]:'#e1e1d8')
        if(metric==='drought')cells.append('g').attr('class','zones').attr('pointer-events','none')
        const features=metric==='good'?states:['drought','yield'].includes(metric)?counties.features:grid
        cells.selectAll('.datum').data(features).join('path').attr('d',path).attr('class','datum')
          .attr('stroke',paper).attr('stroke-opacity',metric==='drought'?.23:.57).attr('stroke-width',.6)
          .on('click',geography).append('title')
      }
      last=metric
    }
    if(price)return priceChart(index)
    const [,thresholds,colors]=scales[metric]
    const color = d3.scaleThreshold().domain(thresholds).range(colors).unknown('#dfdfd5')
    const isGrid=['heat','wet','rain'].includes(metric)
    const value = id => {
      if (metric==='yield')return land.annual[id]?.[frame.date]?.yield
      if (metric==='drought')return frame.severe[id]
      if (metric==='good')return frame.good[id]
      const v=frame[metric][id]
      return v==null ? null : metric==='wet'?v*100:v
    }
    if(metric==='drought') {
      cells.select('.zones').selectAll('path').data(frame.features).join('path').attr('d',path)
        .attr('fill',d=>color(d.properties.dm))
    }
    const unit={heat:' days',rain:' mm',wet:'%',yield:' bu/ac',good:'%',drought:'% in D2+'}[metric]
    cells.selectAll('.datum').attr('fill',d=>metric==='drought'?'transparent':color(value(d.id)))
      .select('title').text(d=>{
        const v=value(d.id)
        const place=isGrid?cellLabel(weather,d.id):d.properties.name+(metric!=='good'?' County':'')
        return place+' · '+(v==null?'No data':+v.toFixed(1)+unit)
      })
    marker.selectAll('*').remove()
    let pinBox
    if (isGrid) {
      const center=path.centroid(grid[cell])
      const inside=d3.geoContains(area,projection.invert(center))
      const p=inside?center:path.centroid(counties.features.find(c=>c.id===fips))
      marker.append('path').attr('d',path(grid[cell])).attr('fill','none').attr('stroke',ink).attr('stroke-width',1.6).attr('clip-path','url(#focus)')
      pinBox=pin(p,cellLabel(weather,cell),p[1]>height*.35)
    } else if(metric!=='good') {
      const county=counties.features.find(c=>c.id===fips), p=path.centroid(county)
      marker.append('path').attr('d',path(county)).attr('fill','none').attr('stroke',ink).attr('stroke-width',1.7)
      pinBox=pin(p,county.properties.name+' Co.',p[1]>height*.35)
    }
    labels.selectAll('*').remove()
    for(const s of states) {
      const [x,cy]=path.centroid(s)
      let y=cy
      if(pinBox) {
        // Keep labels in their state and clear of the selected point.
        const dy=width<790?30:39
        const clear=t=>(Math.abs(pinBox.x-x)>pinBox.w/2+48||Math.abs(pinBox.y-t)>pinBox.h/2+13)
          &&(Math.abs(pinBox.point[0]-x)>49||Math.abs(pinBox.point[1]-t)>19)
          &&d3.geoContains(s,projection.invert([x,t]))
        y=[cy,cy-dy,cy+dy,cy-2*dy,cy+2*dy].find(clear)
        if(y==null)continue
      }
      const group=labels.append('g').attr('transform',`translate(${x},${y})`)
      const name=group.append('text').attr('class','place').attr('dy','.35em').text(s.properties.name)
      if(metric==='good'){
        const dark=d3.lab(color(value(s.id))).l<56
        const v=value(s.id)
        group.attr('fill',dark?paper:ink)
        name.attr('y',-14)
        group.append('text').attr('font-family','var(--serif)').attr('text-anchor','middle')
          .attr('font-size',width<790?24:38).attr('y',width<790?13:24).text(v==null?'—':v+'%')
        if(s.id===fips.slice(0,2))marker.append('path').attr('d',path(s)).attr('fill','none').attr('stroke',ink).attr('stroke-width',2.5)
      } else {
        const [lon,lat]=projection.invert([x,y])
        let tone
        if(isGrid)tone=color(value(nearestCell(weather,[lon,lat])))
        else if(metric==='yield')tone=color(value(counties.features.find(c=>d3.geoContains(c,[lon,lat]))?.id))
        else tone=color(frame.features.filter(c=>d3.geoContains(c,[lon,lat])).at(-1)?.properties.dm??-1)
        const dark=d3.lab(tone||paper).l<58
        name.attr('fill',dark?'#fffdf5':ink).attr('stroke',dark?'#472723':paper)
          .attr('paint-order','stroke').attr('stroke-linejoin','round').attr('stroke-opacity',dark?.46:.72).attr('stroke-width',2)
      }
    }
  }
  function priceChart(index) {
    const series=markets.frames
    const {width:w,height:h}=getBounds('#plot')
    const x=xScale=d3.scaleLinear().domain([0,series.length-1]).range([42,w-12])
    const y=d3.scaleLinear().domain(d3.extent(series,d=>d.price)).nice(5).range([h-28,10])
    plot.selectAll('*').remove()
    for(const tick of y.ticks(h<180?3:5)) {
      plot.append('line').attr('x1',40).attr('x2',w-12).attr('y1',y(tick)).attr('y2',y(tick)).attr('stroke','#cfcfc1')
      plot.append('text').attr('y',y(tick)).attr('dy','.35em').text('$'+tick.toFixed(2))
    }
    for(let i=0;i<series.length;i+=w<470?6:3) {
      const [yy,mm]=series[i].date.split('-')
      plot.append('text').attr('x',x(i)).attr('y',h-5).attr('text-anchor','middle')
        .text(({1:'Jan',4:'Apr',7:'Jul',10:'Oct'})[+mm]+' ’'+yy.slice(-2))
    }
    plot.append('path').datum(series).attr('d',d3.line().defined(d=>d.price!=null).x((_,i)=>x(i)).y(d=>y(d.price)))
      .attr('stroke','#597a61').attr('stroke-width',3).attr('stroke-linejoin','round').attr('fill','none')
    plot.append('line').attr('x1',x(index)).attr('x2',x(index)).attr('y1',5).attr('y2',h-27).attr('stroke',ink).attr('stroke-dasharray','3,4')
    plot.selectAll('circle').data(series).join('circle').attr('cx',(_,i)=>x(i)).attr('cy',d=>y(d.price))
      .attr('r',(d,i)=>d.price==null?0:i===index?7:3.5).attr('fill',(_,i)=>i===index?ink:'#597a61').attr('stroke',paper).attr('stroke-width',1.6)
  }
  plot.on('pointerdown pointermove',event=>{
    if(event.type==='pointermove'&&!event.buttons)return
    if(event.type==='pointerdown')plot.node().setPointerCapture(event.pointerId)
    seek(Math.round(xScale.invert(d3.pointer(event,plot.node())[0])))
  })
  return {layout,draw}
}
