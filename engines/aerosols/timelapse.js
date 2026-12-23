// Three long timeline sweeps and two globe drags, synchronized to 45 days.
export function tour({view,layout,pause,setSpin}){
  const $=s=>document.querySelector(s);
  const style=document.createElement('style');
  style.textContent=`
    *{transition:none!important}
    nav,#projection,#full,#info,#mode,#hint,#speed,.reading,.caption,#play{display:none}
    #brand{transform:scale(1.15);transform-origin:left}
    #brand small{font-size:13px;letter-spacing:.15em}
    aside{top:auto;bottom:17%;border:none;background:transparent;box-shadow:none;transform:none;padding:0;width:auto}
    #layers button{font-size:21px;font-weight:500;padding:0;min-height:40px;gap:16px}
    .swatch{width:14px;height:14px}
    footer{bottom:3%;gap:24px}
    #clock{min-width:205px}
    #date{font-size:33px;font-weight:600}
    #time,#labels{font-size:16px}
    #track{height:58px}
    #ticks{mask:repeating-linear-gradient(90deg,black 0 2px,transparent 2px calc(100% / 180)) left bottom/100% 40% no-repeat,repeating-linear-gradient(90deg,black 0 2px,transparent 2px calc(100% / 45)) left bottom/100% 80% no-repeat}
    #scrub::-webkit-slider-thumb{width:6px;height:40px}
    #cursor,#halo{position:fixed;pointer-events:none;z-index:5;left:0;top:0}
    #cursor{filter:drop-shadow(0 2px 4px black);transform-origin:2px 2px}
    #halo{width:46px;height:46px;border-radius:50%;border:2px solid #98ffef;background:#76efdc33;box-shadow:0 0 12px #79ffea44}
  `;
  document.head.append(style);
  document.body.insertAdjacentHTML('beforeend',`<div id="halo"></div>
    <svg id="cursor" width="28" height="36" viewBox="0 0 25 32">
    <path d="M2 2L3 26L9 20L14 30L19 27.6L14 18L23 17Z" fill="white" stroke="#0a111b" stroke-width="1.7" stroke-linejoin="round"/></svg>`);
  const cursor=$('#cursor'),halo=$('#halo'),slider=$('#scrub').getBoundingClientRect();
  const rad=Math.PI/180, clamp=x=>Math.min(1,Math.max(0,x));
  const smooth=x=>x*x*x*(10-15*x+6*x*x);
  const mix=(p,q,f)=>p.map((a,i)=>a+(q[i]-a)*f);
  const sweeps=[[.65,6.7],[9.35,15.05],[17.8,23.45]];
  const pans=[[7.25,8.8,71,-21],[15.65,17.25,73,10]];
  // Ramp speed for 300 ms at both ends of each drag.
  const integral=x=>x<=0?0:x>=.3?x-.15:x*x/.6;
  const extra=(359-24*5)/sweeps.reduce((n,[a,b])=>n+b-a-.3,0);
  pause(false);setSpin(true);
  return t=>{
    const ramp=(a,b)=>smooth(clamp((t-a)/(b-a)));
    const elapsed=sweeps.reduce((n,[a,b])=>n+integral(t-a)-integral(t-b+.3),0);
    view.t=Math.min(359,5*t+elapsed*extra);
    const drag1=ramp(...pans[0]),drag2=ramp(...pans[1]);
    view.lon=(-62+9*t+71*drag1+73*drag2)*rad;
    view.lat=(9+6*ramp(0,6.7)-21*drag1+28*ramp(8.8,15.1)+10*drag2-23*ramp(17.25,24))*rad;
    layout();
    view.y=innerHeight*.44;
    view.r=innerHeight*(.412+.017*Math.sin(t/24*Math.PI)**2);
    const thumb=[slider.left+3+(slider.width-6)*view.t/359,slider.top+slider.height/2];
    let pos=thumb;
    for(let i=0;i<pans.length;i++){
      const [start,end,dx,dy]=pans[i],leave=sweeps[i][1],back=sweeps[i+1][0];
      if(t<leave||t>back)continue;
      const p=[view.x+dx*rad*view.r/2,view.y-dy*rad*view.r/2];
      const q=[view.x-dx*rad*view.r/2,view.y+dy*rad*view.r/2];
      if(t<start)pos=mix(thumb,p,ramp(leave,start));
      else if(t>end)pos=mix(q,thumb,ramp(end,back));
      else pos=mix(p,q,ramp(start,end));
    }
    const pressure=Math.max(...[...sweeps,...pans].map(([a,b])=>ramp(a-.09,a)*(1-ramp(b,b+.1))));
    const [x,y]=pos;
    cursor.style.opacity=ramp(.05,.5)*(1-ramp(23.5,23.95));
    cursor.style.transform='translate('+(x-2)+'px,'+(y-2)+'px) scale('+(1-.12*pressure)+')';
    halo.style.opacity=pressure;
    halo.style.transform='translate('+(x-23)+'px,'+(y-23)+'px) scale('+(1.45-.45*pressure)+')';
  };
}
