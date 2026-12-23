import {clamp,mix,ease} from './world.js'
const tau=Math.PI*2,amber='#ffcc84',ice='#c3d5de'
export function overlay(ctx,t,shot,{project:P,ports,mount},film,hover){
 const W=ctx.canvas.width,H=ctx.canvas.height,m=W/H<.9
 const U=m?W/390:Math.min(W/1440,H/810),X=m?21*U:W*.052
 const c=ctx,white='#f7fafc'
 const text=(str,x,y,size=16,color=white,bold=400,align='left',tracking=0)=>{
  c.font=bold+' '+size*U+'px "Segoe UI",Arial,sans-serif';c.letterSpacing=tracking*U+'px'
  c.textAlign=align;c.fillStyle=color;c.fillText(str,x,y)
 }
 function path(points,col,width=1,close=false){
  c.beginPath();points.forEach(([x,y],i)=>i?c.lineTo(x,y):c.moveTo(x,y));if(close)c.closePath()
  c.strokeStyle=col;c.lineWidth=width*U;c.stroke()
 }
 function dot([x,y],r,color){c.beginPath();c.arc(x,y,r*U,0,tau);c.fillStyle=color;c.fill()}
 function pulse(a,b,scale=1){
  if(a[2]>1||b[2]>1||a[2]<-1||b[2]<-1)return
  for(const [w,color] of [[16,'#ffb0540c'],[7,'#ffb05430'],[2.7,'#ffab4a99'],[1.1,'#fff4ce']])path([a,b],color,w*scale)
  dot(b,2*scale,'#fff5df')
 }
 const alpha=(a,fn)=>{if(a<=0)return;c.save();c.globalAlpha*=a;fn();c.restore()}
 const shade=(y0,y1,amount)=>{let g=c.createLinearGradient(0,y0,0,y1);g.addColorStop(0,'rgba(1,5,10,'+amount+')');g.addColorStop(1,'rgba(1,5,10,0)');c.fillStyle=g;c.fillRect(0,y0,W,y1-y0)}
 c.save();c.lineCap='round';c.lineJoin='round'
 if(t<10){
  alpha(ease(5.48,5.94,t)*(1-ease(6.95,7.34,t)),()=>{
   const pt=P(mount.x,mount.y-.75,mount.z-.3)
   const x=m?X:W*.78,y=m?H*.21:H*.28
   c.shadowColor='#000';c.shadowBlur=8*U;path([pt,[x-14*U,y+22*U],[x+34*U,y+22*U]],'#e6ebf29e')
   dot(pt,4,amber);text('GEDI',x,y,22,white,600,'left',2);text('Kibō   /   EFU-6',x,y+48*U,15,ice)
  })
  if(t>=7)for(let j=0;j<4;j++){
   let v=ports[j],k=(t-7)*2.35
   let coord=d=>P(v.x+d*(j-1.5)*.055,v.y-d,v.z-.09*d)
   for(let i=0;i<k;i++){
    let d=(k-i)**2*5;pulse(coord(Math.max(0,d-.42-.42*d)),coord(d),1.4)
   }
  }
 }
 if(t>=10&&t<16){
  const phase=(t-10)*5.3,zoom=ease(12.7,16,t)
  for(let j=0;j<8;j++){
   let x=(j-3.5)*600
   for(let i=-18;i<=32;i++){
    let age=phase-2*i-j%2
    if(age<0)continue
    const z=60*(i-14)+j%2*30
    let p=P(x,0,z)
    if(p[2]>1||p[2]<-1||p[0]<-20||p[0]>W+20)continue
    let radius=Math.max(1.9,Math.abs(P(x+12.5,0,z)[0]-p[0])/U)
    if(age>=1){
     alpha(clamp(1.06-age*.014),()=>{
      if(i===13&&j===1){c.beginPath();c.arc(p[0],p[1],radius*U+7*U,0,tau);c.strokeStyle=white;c.lineWidth=1.3*U;c.stroke()}dot(p,radius+3,'#ffb95019');dot(p,radius,age<3?'#fff9c9':amber)
     })
    }else{
     let ray=u=>P(mix(-1500*zoom,x,.36+.64*u),1450*(1-u),z+510*(1-u))
     pulse(ray(Math.max(0,age-.42)),ray(age),1.5)
    }
   }
  }
  alpha(ease(10,10.5,t)*(1-ease(13.1,14.1,t)),()=>{
   let l=P(-2100,0,315),r=P(2100,0,315)
   path([l,r],'#dfecef99')
   for(let q of [l,r])path([[q[0],q[1]-6*U],[q[0],q[1]+6*U]],white)
   text('4.2 km',(l[0]+r[0])/2,(l[1]+r[1])/2+31*U,16,white,500,'center')
  })
 }
 if(t>=16){
  const circle=y=>Array.from({length:121},(_,i)=>P(12.5*Math.sin(i*tau/120),y,12.5*Math.cos(i*tau/120)))
  alpha(ease(16,17,t)*(1-ease(25,28,t)),()=>{
   path(circle(0),amber,1.4)
   const level=mix(76,-5,clamp((t-16.6)/3.3));if(level>0){
    path(circle(level),'#fff2c4',1.5);c.fillStyle='#ffc97321';c.fill()
   }
   if(t>20){
    let y=mix(47,-6,clamp((t-20)/6.5))
    path(circle(y),amber,1.1);c.fillStyle='#ffc15718';c.fill()
    for(let j=0;j<12;j++){
     let a=j*2.4,r=3+8*(j%4)/4,f=(t*1.1+j*.438)%1
     let spot=h=>P(Math.cos(a)*r,h,Math.sin(a)*r)
     alpha(.61*(1-f),()=>pulse(spot(y+f*26),spot(y+f*26+1.3),.8))
    }
   }
  })
 }
 shade(H,H*.62,.86);shade(0,H*.18,.36)
 const Y=film?H*.87:H-(m?167:126)*U
 function title(head,sub,note,a=1){alpha(a,()=>{
  text(head,X,Y,m?24:37,white,500)
  text(sub,X,Y+31*U,m?13:18,ice,400)
  if(note)text(note,X,Y+56*U,m?11.5:14,'#b7c6cc')
 })}
 if(t<4.8)title('A laser above the forest','International Space Station',null,ease(.3,1,t)*(1-ease(3.3,4.6,t)))
 else if(t<7.2)title('Global Ecosystem'+(m?'':' Dynamics Investigation'),m?'Dynamics Investigation   ·   Reconstructed exterior':'Reconstructed exterior   /   Japanese Experiment Module',null,ease(4.9,5.5,t)*(1-ease(6.8,7.2,t)))
 else if(t<10)title('Three infrared lasers','One beam splits in two. Four pulses leave GEDI.',m?'1,064 nm   ·   Amber light added for visibility':'1,064 nm   /   242 pulses per second per laser   /   Invisible light shown in amber',ease(7.2,7.62,t))
 else if(t<16)title('Four beams, eight tracks',m?'Each beam alternates between two tracks.':'Each beam alternates between two tracks, 600 m apart.',m?'≈60 m along track   ·   Schematic, time slowed':'≈60 m between shots on each track   /   Schematic paths, compressed distances and slowed pulses',ease(10,10.48,t)*(1-ease(15.3,16,t)))
 else if(t<20.5)title('One 25 m footprint','Big Sur, California   /   USGS 3DEP airborne lidar','2018 survey   ·   GEDI measured this site in 2019',ease(16,16.6,t)*(1-ease(20,20.5,t)))
 else if(t<27){
  const late=t>=23.55
  title(late?'Lower returns arrive later':'The canopy reflects first',late?'Light scatters from lower branches and terrain.':'Only a fraction of the light reaches the telescope.',m?'Illustrated echoes   ·   2018 airborne lidar':'Illustrated scattering   /   2018 airborne lidar, colored by height',ease(20.5,21,t)*(1-ease(23.16,23.55,t))+ease(23.55,24,t)*(1-ease(26.1,27,t)))
 }
 let plot=null
 if(t>=26.4){
  const a=ease(26.4,28,t),l=m?W*.56:W*.59,r=W-X,top=H*(m?.26:.225),bottom=m?H-252*U:H*.74
  const {geo:g,l2,rx}=shot
  let h0=g.elevation_bin0-l2.elev_lowestmode,h1=g.elevation_lastbin-l2.elev_lowestmode
  let vmax=Math.ceil(Math.max(...rx)/10)*10,vmin=Math.floor(Math.min(...rx)/10)*10
  let y=h=>mix(top,bottom,(h0-h)/(h0-h1)),x=v=>mix(l,r,(v-vmin)/(vmax-vmin))
  let index=clamp((t-27.2)/5.5)*(rx.length-1)
  let cursor=hover===null?Math.floor(index):Math.round(clamp((hover-top)/(bottom-top))*(rx.length-1))
  let cy=mix(top,bottom,cursor/(rx.length-1)),ch=mix(h0,h1,cursor/(rx.length-1))
  plot={top,bottom,left:l,right:r}
  alpha(a,()=>{
   const label=m?11.7:15
   text('Return waveform',l,top-52*U,m?18:29,white,500)
   text('L1B   /   ADC counts',l,top-26*U,m?12:16,ice)
   text('Height (m)',l-14*U,top-26*U,label,ice,400,'right')
   for(let h=-60;h<=100;h+=20){
    if(h<h1||h>h0)continue
    path([[l,y(h)],[r,y(h)]],h===0?'#ffd89c88':'#e5eff823')
    text(h,l-12*U,y(h)+4*U,label,h===0?amber:ice,400,'right')
   }
   for(let v of [vmin,(vmax+vmin)/2,vmax]){
    path([[x(v),top],[x(v),bottom]],'#e5eff826')
    text(v,x(v),bottom+20*U,label,ice,400,'center')
   }
   let pts=rx.slice(0,Math.floor(index)+1).map((v,i)=>[x(v),mix(top,bottom,i/(rx.length-1))])
   path(pts,'#ffc37230',4.5);path(pts,'#ffd491',m?1.05:1.6)
   if(t<32.7||hover!==null){
    path([[l,cy],[r,cy]],'#ffffff88');dot([x(rx[cursor]),cy],3.6,white)
    if(!m&&hover===null){text(cursor+' ns',X,H*.382,26,amber,500);text('since sample 0',X,H*.417,15,ice);text(ch.toFixed(1)+' m',X,H*.489,26,white,500);text('relative height',X,H*.524,15,ice)}
    if(hover!==null)text(cursor+' ns   ·   '+rx[cursor].toFixed(1)+' ADC   ·   '+ch.toFixed(1)+' m',r,bottom+43*U,label,white,500,'right')
   }
   alpha(ease(31.2,32.5,t),()=>{
    const h=shot.rh98
    c.setLineDash([4*U,5*U]);path([[l,y(h)],[r,y(h)]],'#acd9e9a6');c.setLineDash([])
    text('RH98  '+h.toFixed(1)+' m',r,y(h)-7*U,label,'#bceaff',500,'right')
    text('Lowest mode',r,y(0)+16*U,label,amber,500,'right')
   })
   const up=m?H*.119:H*.183
   text('BIG SUR     /     30 JUL 2019',X,up,m?11:14,amber,600,'left',1.6)
   text('Shot '+shot.shot,X,up+29*U,m?15:21,white,500)
   text(shot.beam+'    ·    '+shot.utc.slice(11,23)+' UTC',X,up+53*U,m?12:15,ice)
   if(!m){text('Airborne survey',X,H*.72,17,white,500)}
   text('USGS 3DEP   /   2018',X,m?top+18*U:H*.755,m?10:14,ice)
   if(t<32.7)title('Delay reveals height',m?'1 ns ≈ 15 cm of range   ·   cΔt / 2':'Each nanosecond of delay adds about 15 cm of range.    cΔt / 2',m?'Earlier returns at top   ·   Later at bottom':'From top to bottom   /   Earlier to later returns   /   ≈2.77 ms round trip',1-ease(32.16,32.7,t))
   else title('RH98   '+shot.rh98.toFixed(1)+' m',m?'98% of return energy lies below this height.':'98% of the return energy lies below this height relative to the lowest mode.',m?'NASA GEDI   ·   L1B + L2A V003':'NASA GEDI   /   Corrected L1B samples and L2A metrics   /   V003',ease(32.7,33.2,t))
  })
 }
 for(const cut of [10,16])alpha(.94*(1-ease(0,.33,Math.abs(t-cut))),()=>{c.fillStyle='#04090d';c.fillRect(0,0,W,H)})
 c.restore();return plot
}
