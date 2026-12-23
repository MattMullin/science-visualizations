const white='#f6f5f0', muted='#d1dae1', mint='#a6ebcf'
const face=getComputedStyle(document.documentElement).getPropertyValue('--face')
const fonts=Promise.all(['400','700','italic'].map(style=>document.fonts.load(style+' 24px Study').catch(()=>[])))
 .then(loaded=>window.avenirLoaded=loaded.every(f=>f.length&&f[0].status==='loaded'))
function proj(q){
 const v=q.clone().project(camera)
 return [(v.x+1)*w/2,(1-v.y)*h/2,v.z]
}
function line(a,b,color,width=1,dash=[]){
 ctx.beginPath();ctx.strokeStyle=color;ctx.lineWidth=width*unit;ctx.setLineDash(dash.map(x=>x*unit))
 ctx.moveTo(...a.slice(0,2));ctx.lineTo(...b.slice(0,2));ctx.stroke();ctx.setLineDash([])
}
function dot(p,r,color){ctx.fillStyle=color;ctx.beginPath();ctx.arc(...p.slice(0,2),r*unit,0,Math.PI*2);ctx.fill()}
function label(str,x,y,size=16,color=white,align='left',weight=400,spacing=0,maxWidth=w*.91){
 ctx.save();ctx.font=weight+' '+size*unit+'px '+face
 ctx.textAlign=align;ctx.fillStyle=color;ctx.letterSpacing=spacing*unit+'px'
 ctx.fontKerning='normal'
 ctx.fillText(str,x,y,maxWidth)
 ctx.restore()
}
function fade(alpha,fn){if(alpha<=0)return;ctx.save();ctx.globalAlpha*=alpha;fn();ctx.restore()}
function utc(time){return new Date(time*1000).toISOString().slice(11,19)}
function glow(p,r,strength){
 ctx.save();ctx.globalAlpha*=strength
 const grad=ctx.createRadialGradient(p[0],p[1],0,p[0],p[1],r*unit)
 grad.addColorStop(0,'#d9fff6');grad.addColorStop(.13,'#65ffc9bb');grad.addColorStop(.36,'#37fe9966');grad.addColorStop(1,'#27e59a00')
 dot(p,r,grad);ctx.restore()
}
// Illustrative 10 Hz cadence shared by the beam and ranging diagram.
// At each turnaround, finish the incoming stroke before reversing direction.
const pulseHz=10
function pulseAt(t){
 const cycles=t*pulseHz+1/3
 const phase=cycles-Math.floor(cycles)
 const distance=1-Math.abs(2*phase-1)
 if(distance<1e-8)return {down:false,distance:0}
 if(distance>1-1e-8)return {down:true,distance:1}
 return {down:phase<.5,distance}
}
function laser(start,end,pulse){
 const {down,distance:k}=pulse
 const at=f=>[mix(start[0],end[0],f),mix(start[1],end[1],f)]
 ctx.save()
 ctx.globalCompositeOperation='lighter'
 // Keep a thin path between pulses. The broad, bright streak is the traveling packet.
 for(const [width,alpha] of [[26,.018],[14,.04],[7,.095],[3,.28]])
   line(start,end,'rgba(21,255,139,'+alpha+')',width)
 line(start,end,'#78ffbdad',1.15)
 const head=at(k),tail=at(sat(k+(down?-.36:.34)))
 ctx.lineCap='round'
 if(tail[1]!==head[1]||tail[0]!==head[0]){
   const streak=ctx.createLinearGradient(...tail,...head)
   streak.addColorStop(0,'#63ffc000')
   streak.addColorStop(.58,down?'#31ff95a8':'#86dfdf80')
   streak.addColorStop(1,down?'#caffdf':'#edffff')
   fade(.16,()=>line(tail,head,streak,down?13:9))
   line(tail,head,streak,down?4.8:3.4)
 }
 glow(head,down?26:21,.85)
 dot(head,down?3.6:2.9,white)
 const flare=.47+.23*Math.pow(k,3)
 glow(start,19,.43+.24*Math.pow(1-k,3));glow(end,42,flare)
 ctx.translate(end[0],end[1]);ctx.scale(4,.25)
 glow([0,0],23,flare)
 ctx.restore()
}
function draw(t,i,height){
 ctx.clearRect(0,0,w,h)
 const left=w*.063,top=Math.max(36,h*.079),foot=h-(capture?h*.067:(w<=850?137:111)),u=unit
 const s=interp(i,'p'),g=point(i,.28)
 const b=proj(g),a=proj(s.clone().add(V(0,-40,0)))
 const pulse=pulseAt(t),{down,distance:tof}=pulse
 const side=cinema?smooth(13.35,14.5,t):smooth(8,10.8,t)
 const time=mix(D.time[Math.floor(i)],D.time[Math.ceil(i)],i%1)
 $('utc').value=utc(time)+' UTC'
 $('seek').value=t
 const skyShade=ctx.createLinearGradient(0,0,0,h*.26)
 skyShade.addColorStop(0,'#0107119e');skyShade.addColorStop(1,'#01071100')
 ctx.fillStyle=skyShade;ctx.fillRect(0,0,w,h*.26)
 const shade=ctx.createLinearGradient(0,foot-163*u,0,h)
 shade.addColorStop(0,'#01071100');shade.addColorStop(.49,'#020711d1');shade.addColorStop(1,'#020711fc')
 ctx.fillStyle=shade;ctx.fillRect(0,foot-163*u,w,h)
 const visible=a[2]<1&&b[2]<1&&a[2]>-1&&b[2]>-1&&camera.position.clone().sub(g).dot(interp(i,'u'))>0
 if(visible&&!manual){
   const edge=proj(point(i,250)),weight=1-smooth(3.7,5.2,t)+smooth(10.8,12.2,t)
   const edgeX=b[0]+(edge[0]-b[0])*(a[1]-b[1])/(edge[1]-b[1])
   const start=[mix(a[0],edgeX,weight),a[1]]
   if(t>11.5){start[1]=mix(start[1],-h*.2,smooth(11.5,12.6,t))
     start[0]=mix(start[0],b[0]+(edge[0]-b[0])*(start[1]-b[1])/(edge[1]-b[1]),smooth(11.5,12.6,t))}
   fade(1-smooth(14.8,15.7,t),()=>laser(start,b,pulse))
 }
 const project=(j,h)=>proj(point(j,.12+h*height))
 const signalMode=enabled('signal'),dust=!signalMode&&enabled('aerosol'),clear=!signalMode&&enabled('clear')
 const width=w-2*left, compact=width/u<560
 const figSize=Math.min(32,width/u/15),small=compact?16:16.5
 const intro=1-smooth(3.6,4.5,t),middle=smooth(4.65,5.55,t)*(1-smooth(9.6,10.45,t)),last=smooth(12.7,13.7,t)
 function title(alpha,number,heading,sub){
   fade(alpha,()=>{
     const offset=figSize*1.23*u
     label(number+'.',left,top,figSize*.94,white,'left',700)
     label(heading,left+offset,top,figSize,white,'left',400,0,width-offset)
     if(!selected)label(sub,left+offset,top+30*u,small+1,muted,'left',400,0,width-offset)
   })
 }
 const shortTitle=compact||(!capture&&w/h<.7)
 title(intro,1,shortTitle?(signalMode?'Backscatter':dust?'Saharan dust':'Lidar profile'):(signalMode?'Lidar backscatter':dust?'Saharan dust profile':'Atmospheric profile'),
       shortTitle?'CALIOP, 23 June 2020':'CALIOP on CALIPSO, 23 June 2020')
 title(middle*smooth(5.45,6.05,t),2,'Lidar ranging','532 nm (green) and 1064 nm (infrared)')
 title(last,3,'North Atlantic to the Caribbean',
       (signalMode?'6,225 laser shots':'415 profiles')+' over 2,113 km, 06:45–06:50 UTC')
 if(!manual||camera.position.distanceTo(controls.target)<2300){
   fade(side,()=>{
     const base=project(-.5,0),peak=project(-.5,6)
     if(base[2]>1||peak[2]>1||base[2]<-1||peak[2]<-1)return
     const sign=project(N-1,0)[0]>base[0]?-1:1
     const pad=p=>[p[0]+sign*6*u,p[1]]
     line(pad(base),pad(peak),'#d6e0e7bd',1)
     const axisX=Math.max(10*u,Math.min(w-110*u,pad(peak)[0]-11*u))
     label('Altitude (km)',axisX,peak[1]-21*u,small,white)
     const dense=Math.abs(peak[1]-base[1])>155*u
     for(let j=0;j<=6;j++){
       const p=pad(project(-.5,j))
       line(p,[p[0]+sign*(j%2?4:7)*u,p[1]],'#e7e9eb',.95)
       if(dense||!(j%2))label(String(j),p[0]+sign*11*u,p[1]+5.5*u,small,white,sign===-1?'right':'left')
     }
     for(const z of [2,4]){
       ctx.save();ctx.beginPath()
       for(let j=0;j<N;j+=2)ctx.lineTo(...project(j,z).slice(0,2))
       ctx.strokeStyle='#f3f4f466';ctx.setLineDash([4*u,5*u]);ctx.lineWidth=.85*u;ctx.stroke();ctx.restore()
     }
     for(const lat of [30,26,22,18,14]){
       const j=sites.slice(O,O+N).findIndex(q=>q.a<=lat)
       const ix=j-1+(sites[O+j-1].a-lat)/(sites[O+j-1].a-sites[O+j].a)
       const p=project(ix,0)
       line(p,[p[0],p[1]+8*u],'#eef1f1be',1)
       label(lat+'° N',p[0],p[1]+28*u,small,white,'center')
     }
     if(!manual&&!selected&&!signalMode){
       fade(smooth(14.6,15.55,t),()=>{
         // The endpoints refer to actual retained cells, including under the strict QC filter.
         const note=(j,k,text,dir)=>{
           const p=project(j,D.z[k]),edge=project(207,6)
           const elbow=[p[0]+dir*25*u,edge[1]-30*u]
           const x=elbow[0]+dir*17*u
           line(p,elbow,'#ebefefe0',1)
           line(elbow,[x,elbow[1]],'#ebefefe0',1)
           dot(p,3.5,'#101621');dot(p,2.2,white)
           label(text,x,elbow[1]-10*u,small+1,white,'center')
         }
         if(clear)note(80,45,'No aerosol detected',1)
         if(dust)note(272,55,'Saharan dust',1)
       })
     }
   })
 }
 fade(middle,()=>{
   if(!manual&&visible&&a[1]>top+63*u&&a[0]<w*.78){
     label('≈688 km',a[0]+22*u,a[1]+29*u,small,white)
   }
   const span=Math.min(width/2,312*u),x=w/2-span,x2=w/2+span,y=foot-53*u
   const start=x+6*u,stop=x2-6*u
   function arrow(from,to,yy,c){
     const d=Math.sign(to-from)
     line([from,yy],[to,yy],c,1)
     for(const s of [-1,1])line([to,yy],[to-d*7*u,yy+s*3*u],c,1)
   }
   label('Emitted pulse',x,y-15*u,18,white)
   label('Backscattered light',x2,y-15*u,18,white,'right')
   arrow(start,stop,y,mint);arrow(stop,start,y+13*u,muted)
   const row=y+(down?0:13*u),px=mix(start,stop,tof),ink=down?mint:white
   const trail=mix(start,stop,sat(tof+(down?-.32:.32)))
   if(trail!==px){
     const g=ctx.createLinearGradient(trail,row,px,row)
     g.addColorStop(0,ink+'00');g.addColorStop(1,ink)
     line([trail,row],[px,row],g,3.3)
   }
   dot([px,row],4,ink)
   label('Range',x,y+52*u,19,white)
   label('R = c Δt / 2',x+66*u,y+52*u,21,white,'left','italic')
   label('c = speed of light,  Δt = round-trip time',x2,y+52*u,17,white,'right',400,0,span*2-195*u)
   label('Spacecraft, beam and timing are schematic.   Vertical scale ×60',w/2,y+80*u,small,muted,'center',400,0,width)
 })
 fade(1-smooth(4.12,4.74,t)+smooth(10.5,11.35,t),()=>{
   const x=left,len=Math.min(width*(signalMode?1:.62),432*u),y=foot-30*u
   if(dust||signalMode){
    label(signalMode?'Total attenuated backscatter at 532 nm (km⁻¹ sr⁻¹)':'Dust extinction at 532 nm (km⁻¹)',x,y-16*u,19,white,'left',400,0,signalMode?width:len+7*u)
    const bar=ctx.createLinearGradient(x,0,x+len,0)
    const pal=signalMode?betaColors:palette
    pal.forEach((c,k)=>bar.addColorStop(k/(pal.length-1),c))
    ctx.fillStyle=bar;ctx.fillRect(x,y,len,10*u)
    const ticks=signalMode?[0,.001,.005,.01,.05]:compact?[.02,.1,.5,1.25]:[.02,.05,.1,.2,.5,1.25]
    for(const n of ticks){
      const f=signalMode?Math.asinh(n/.001)/Math.asinh(50):level(n),pos=x+len*f
      line([pos,y+10*u],[pos,y+16*u],muted,.95)
      label((f===0?'≤':f===1&&signalMode?'≥':'')+n,pos,y+34*u,small-1,white,f===0?'left':f===1?'right':'center')
    }
   }
   if(!signalMode){
     const xx=dust?x+len+Math.min(width*.068,44*u):x
     const key=(yy,color,text,hatch)=>{
       ctx.fillStyle=color;ctx.fillRect(xx,yy-14*u,20*u,17*u)
       if(hatch){
         ctx.save();ctx.beginPath();ctx.rect(xx,yy-14*u,20*u,17*u);ctx.clip()
         for(let k=-12;k<27;k+=6)line([xx+k*u,yy+4*u],[xx+(k+18)*u,yy-14*u],'#699ca7',1)
         ctx.restore()
       }
       label(text,xx+29*u,yy,small,white,'left',400,0,w-left-xx-29*u)
     }
     if(clear)key(y+5*u,'#204554','No aerosol detected',true)
     if(enabled('cloud'))key(y+32*u,'#efffff','Cloud',false)
   }
   const note=signalMode?'All scatterers, ≈333 m × 30 m sampling.':t<5?'Beam width and pulse timing are schematic.':compact?'5 km × 60 m grid. Blank bins are excluded.':'5 km × 60 m grid. Gaps mark excluded or unclassified bins.'
   label(note+'   Vertical scale ×'+Math.round(height),x,foot+35*u,small-1,muted,'left',400,0,width)
 })
 fade(smooth(10.55,11.35,t)*(1-smooth(12.05,12.65,t)),()=>{
   label('Light from higher layers returns sooner.',left,top,24,white,'left',400,0,width*.84)
 })
 if(selected&&!info){
   const [j,k,v,err,q,cad,dust]=selected.r,loc=sites[O+j],p=proj(point(j,.12+D.z[k]*height))
   if(p[2]<1){ctx.strokeStyle=white;ctx.lineWidth=1.5;ctx.beginPath();ctx.arc(p[0],p[1],6*u,0,7);ctx.stroke()}
   const y=top+41*u
   if(selected.key==='clear')label('No aerosol detected   ·   '+D.z[k].toFixed(3)+' km',left,y,16,'#89deef')
   else label((selected.key==='cloud'?'CPro cloud':dust?'APro dust':'APro aerosol')+'   ·   '+D.z[k].toFixed(3)+' km   ·   '+v.toFixed(3)+' ± '+err.toFixed(3)+' km⁻¹',left,y,16)
   label(loc.a.toFixed(3)+'° N   '+(-loc.b).toFixed(3)+'° W   ·   '+utc(D.time[j])+' UTC'+(selected.key==='clear'?'': '   ·   QC '+q+'   CAD '+(selected.key==='cloud'?cad:-cad)),left,y+24*u,14,muted)
 }
 if(info){
   ctx.fillStyle='#020915';ctx.fillRect(0,0,w,h)
   const lines=[
    'CALIOP observations, 23 June 2020','',
    'Drag to orbit. Shift-drag or use two fingers to pan.',
    'Pinch or scroll to zoom. Tap a Level 2 cell to inspect.',
    'Space plays or pauses. The arrow keys step through profiles.','',
    'CALIOP timed backscattered light to find range.',
    'Dust colors show retrieved light loss per kilometre.',
    'Backscatter measures light returning to the detector.','',
    'NASA / CNES  ·  V5.00 historical processing',
    'L1B returns include air, aerosol, clouds and noise.',
    'L2 dust in warm colors, clear air in teal, clouds in white.',
    'Gaps include other aerosols or unreliable observations.',
    'QC 0–1 excludes reduced lidar ratios that may bias values high.',
    'Clear means no layer detected. Trace dust can go unseen.',
    '5 km × ~60 m is the reporting grid. Averaging varies.',
    'NASA Blue Marble relief and 2016 night lights give context.','',
    'Select Info again or press Escape to close.'
   ]
   const step=Math.min(Math.max(21,25*u),(foot-32)/lines.length)
   lines.forEach((s,n)=>label(s,left,step*(n+1.7),n?Math.max(16,12/u):20,n===0||n===10?white:muted,'left',n===0||n===10?700:400))
 }
}
function pause(){playing=false;$('play').textContent='▶';$('play').setAttribute('aria-label','Play');dirty=true}
function play(){
 if(playing)return pause()
 showInfo(false);selected=null
 if(t>=18){t=0;manual=false}
 playing=true;$('play').textContent='Ⅱ';$('play').setAttribute('aria-label','Pause')
}
function showInfo(v){info=v;$('help').setAttribute('aria-expanded',String(v));if(v)pause();dirty=true}
function seek(v){pause();showInfo(false);t=Math.max(-12,Math.min(18,v));selected=null}
$('play').onclick=play
$('camera').onclick=()=>{manual=false;dirty=true;selected=null;showInfo(false)}
$('help').onclick=()=>showInfo(!info)
$('seek').oninput=e=>seek(+e.target.value)
for(const k of ['cloud','aerosol','strict','clear','signal'])$(k).onclick=()=>{
 $(k).setAttribute('aria-pressed',String(!enabled(k)));selected=null;dirty=true;showInfo(false)
 for(const id of ['cloud','aerosol','strict','clear'])$(id).disabled=enabled('signal')
}
controls.addEventListener('start',()=>{pause();selected=null})
controls.addEventListener('change',()=>{manual=true;dirty=true})
let start
gl.addEventListener('pointerdown',e=>{start=[e.clientX,e.clientY]})
gl.addEventListener('pointerup',e=>{
 if(!start||Math.hypot(start[0]-e.clientX,start[1]-e.clientY)>6||info)return
 const ray=new T.Raycaster()
 ray.setFromCamera({x:e.clientX/w*2-1,y:1-2*e.clientY/h},camera)
 let best=Infinity
 selected=null
 // Intersect the actual triangles after applying the shader's vertical scale.
 const quad=[V(),V(),V(),V()],offset=V(),hit=V()
 for(const {mesh,records,key,material} of layers)if(mesh.visible){
   const {position,stretch}=mesh.geometry.attributes
   for(let n=0;n<mesh.geometry.drawRange.count/6;n++){
     if(records[n][4]>material.uniforms.limit.value)continue
     for(let k=0;k<4;k++){
       quad[k].fromBufferAttribute(position,4*n+k)
         .addScaledVector(offset.fromBufferAttribute(stretch,4*n+k),material.uniforms.height.value)
     }
     const [a,b,c,d]=quad
     if(ray.ray.intersectTriangle(a,c,b,false,hit)||ray.ray.intersectTriangle(b,c,d,false,hit)){
       const dist=hit.distanceTo(camera.position)
       if(dist>camera.near&&dist<best&&records[n][0]<=scan(t)){best=dist;selected={key,r:records[n]}}
     }
   }
 }
 dirty=true
})
addEventListener('keydown',e=>{
 if(e.key==='Escape'){selected=null;showInfo(false)}
 if(e.target.tagName==='BUTTON'&&e.code==='Space')return
 if(e.code==='Space'){e.preventDefault();play()}
 if(['ArrowLeft','ArrowRight'].includes(e.key)){
   e.preventDefault()
   const goal=Math.min(414,Math.round(scan(t)))+(e.key==='ArrowRight'?1:-1)
   let lo=-12,hi=18
   for(let n=0;n<30;n++){const mid=(lo+hi)/2;if(scan(mid)<goal)lo=mid;else hi=mid}
   seek(hi)
 }
})
let previous=0
function tick(stamp){
 if(playing){
   if(previous)t+=Math.min(.15,(stamp-previous)/1000)
   if(t>=18){t=18;pause()}
   dirty=true
 }
 previous=stamp
 if(dirty){shot(t);dirty=false}
 if(!capture)requestAnimationFrame(tick)
}
Promise.all([textures,fonts]).then(([[base,detail]])=>{
 for(const map of [base,detail])map.anisotropy=4
 ground.uniforms.base.value=base;ground.uniforms.detail.value=detail
 $('status').remove()
 window.frameAt=value=>{seek(value);manual=false;shot(t)}
 window.captureFrame=value=>{
   window.frameAt(value)
   const out=document.createElement('canvas');out.width=gl.width;out.height=gl.height
   const c=out.getContext('2d');c.drawImage(gl,0,0);c.drawImage(hud,0,0)
   return out.toDataURL('image/jpeg',.97).split(',')[1]
 }
 window.cellCenter=(i,j)=>proj(point(i,.12+D.z[j]*heightAt(t)))
 window.inspectState=()=>({t,playing,manual,selected,info,counts:layers.map(l=>l.mesh.visible?l.mesh.geometry.drawRange.count/6:0)})
 tick(0)
})
