(()=>{
 const output=document.createElement('canvas')
 output.width=innerWidth;output.height=innerHeight
 const scale=output.width/1920
 const c=output.getContext('2d',{alpha:false})
 c.scale(scale,scale)
 const ice='#96e9fe',white='#f5fafc',sub='#b8c9d7'
 const fade=(a,b,x)=>Math.min(1,Math.max(0,(x-a)/(b-a)))
 function text(line,x,y,sz,color=white,weight=500,tracking=0,side='left'){
  c.textAlign=side;c.font=weight+' '+sz+'px "Segoe UI", Arial, sans-serif';c.letterSpacing=tracking+'px'
  c.fillStyle=color;c.shadowColor='#000b';c.shadowBlur=7*scale;c.fillText(line,x,y);c.shadowBlur=0
 }
 window.capture=seconds=>{
  const t=seconds<3.5?seconds*2.5/3.5:seconds-1
  let canvas,clock,file
  if(window.flight){window.flight.frame(t-.8);canvas=document.querySelector('canvas')}
  else [canvas,clock,file]=window.survey.frame(t)
  c.globalAlpha=1;c.imageSmoothingQuality='high'
  if(canvas.width<output.width||canvas.height<output.height)throw Error('Source was too small for capture')
  c.drawImage(canvas,0,0,1920,1080)
  if(t<2.5){
    text('BENNU',72,952,47,white,600,5)
    text('Laser altimetry',73,997,33,ice)
  }else if(t<5.5){
    text('OSIRIS-REx',72,952,42,white,600)
    text('Laser path illustrated',73,997,33,ice)
  }else{
   if(t<25.8){
    c.globalAlpha=fade(25.8,25.0,t)
    const day=file.slice(6,8)+(file[5]==='7'?' JUL':' AUG')+' 2019'
    const number=String(Math.min(892,Math.floor(clock)+1)).padStart(3,'0')
    text(day,72,948,34,ice,600,2)
    text('Scan '+number+' / 892',70,1000,44,white,600)
    text(t<8?'Sampled laser returns':'Reconstructed coverage',1848,999,33,sub,500,0,'right')
   }
   if(t>25.8){
    c.globalAlpha=fade(25.8,26.6,t)*fade(35.3,34,t)
    text('Radial elevation',71,950,40,white,600)
    text('Zero at 244.6 m radius',72,997,32,sub)
    const gradient=c.createLinearGradient(0,809,0,533)
    window.survey.levels.palette.forEach((v,i)=>gradient.addColorStop(i/10,v))
    c.fillStyle=gradient;c.fillRect(1710,533,15,276)
    for(const m of [-32,-16,0,16,32,48]){
     const y=809-276*(m+32)/80
     c.fillStyle='#e3f3ff';c.fillRect(1725,y,8,1)
     text((m>0?'+':m<0?'−':'')+Math.abs(m)+' m',1746,y+10,31,white,500)
    }
    c.globalAlpha=fade(36,37.1,t)*fade(39.8,39,t)
    text('Bennu',71,950,40,white,600)
    text('PolyCam imagery  /  OLA terrain',72,997,32,sub)
    c.globalAlpha=fade(29.6,30.4,t)*fade(39.8,39,t)
    text('NASA  /  University of Arizona',1848,968,22,sub,500,0,'right')
    text('CSA  /  York University  /  MDA',1848,1000,22,sub,500,0,'right')
   }
  }
  return output.toDataURL('image/jpeg',.988)
 }
})()
