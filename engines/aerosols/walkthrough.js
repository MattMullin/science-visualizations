// Deterministic walk through the GEOS viewer. UI layout, samples and layers
// are provided by the app. The cursor follows the same scripted camera moves.
export function tour({view,sample,layout,pause,setSpin}){
  const $=s=>document.querySelector(s);
  const style=document.createElement('style');
  style.textContent=`
    *{transition:none!important}
    #walk-pointer,#walk-pulse{position:fixed;pointer-events:none;z-index:5;left:0;top:0}
    #walk-pointer{filter:drop-shadow(0 2px 3px #000b);transform-origin:2px 2px}
    #walk-pulse{width:50px;height:50px;border-radius:50%;border:2px solid #92fdec}
    .walk-focus{background:#9dd5ff2a!important}
    #world{mask-image:linear-gradient(transparent 0%,black 9%,black 82%,#0002 91%,transparent 98%)}
    #brand,#clock,#labels{text-shadow:0 1px 6px black}
    #brand,#projection,aside,nav,footer{font-family:"Segoe UI",sans-serif}
    #brand{transform:scale(1.12);transform-origin:left center}
    aside{transform:translateY(-50%) scale(1.2);transform-origin:left}
    nav{transform:translateY(-50%) scale(1.12);transform-origin:right}
  `;
  document.head.append(style);
  document.body.insertAdjacentHTML('beforeend',`<div id="walk-pulse"></div>
    <svg id="walk-pointer" width="25" height="32" viewBox="0 0 25 32">
    <path d="M2 2L3 26L9 20L14 30L19 27.6L14 18L23 17Z" fill="white" stroke="#0a111b" stroke-width="1.7" stroke-linejoin="round"/></svg>`);
  const pointer=$('#walk-pointer'),pulse=$('#walk-pulse');
  const rad=Math.PI/180;
  const clamp=x=>Math.min(1,Math.max(0,x));
  const ease=x=>x*x*x*(10+x*(-15+6*x));
  const rect=s=>$(s).getBoundingClientRect();
  function center(s){
    const b=rect(s);
    return [b.x+b.width/2,b.y+b.height/2];
  }
  const {x,y,r}=view;
  const layer=i=>'#layers button:nth-child('+i+')';
  const eye=i=>center(layer(i)+' .reading');
  const slider=rect('#scrub');
  const seek=t=>[slider.left+slider.width*t/359,slider.top+slider.height/2];
  const a=[x+89,y-30],b=[x-80,y+30];
  const c=[x+225,y-50],d=[x+316,y+78],e=[x+310,y-100],g=[x+283,y-87];
  const drag=(from,deg,lat,z=1)=>[from[0]-deg*rad*r*z,from[1]+lat*rad*r*z];
  const stopA=drag(a,24,6),stopC=drag(c,43,-21,1.32),stopD=drag(d,111,30);
  const stopE=drag(e,84,-16),stopG=drag(g,70,-17);
  const pinLon=-30*rad,pinLat=20*rad;
  const pt=[x+1.32*r*Math.cos(pinLat)*Math.sin(pinLon+18*rad),
    y-1.32*r*(Math.cos(15*rad)*Math.sin(pinLat)-Math.sin(15*rad)*Math.cos(pinLat)*Math.cos(pinLon+18*rad))];
  const play=center('#play');
  const points=[
    [0,[1525,625]],[2.6,[1525,625]],[3.8,a],[4,a],[5.7,stopA],[6.2,[935,492]],[7.5,[935,492]],
    [8.45,eye(1)],[8.8,eye(1)],[9.22,eye(3)],[9.45,eye(3)],[9.87,eye(4)],[10.32,eye(4)],
    [11.34,pt],[11.95,pt],[12.88,play],[13.4,play],[14.85,center('#hint')],[15.2,center('#hint')],
    [15.85,[263,376]],[16.1,[263,376]],[16.85,play],[17.15,play],
    [18.25,c],[18.5,c],[20.6,stopC],[21.4,stopC],[22.5,[x+24,y]],[23.2,d],[23.4,d],[26.25,stopD],
    [26.95,seek(115)],[27,seek(115)],[29,seek(196)],[29.1,seek(196)],[29.95,play],[30.18,play],
    [31.4,[1025,480]],[32.35,[1025,480]],[33.25,eye(1)],[33.48,eye(1)],[33.9,eye(2)],[34.15,eye(2)],
    [34.65,eye(4)],[35,eye(4)],[36.4,[417,675]],[37.4,[417,675]],[38.15,[263,376]],[38.45,[263,376]],
    [39.35,[935,537]],[40.5,e],[40.7,e],[43.15,stopE],[43.95,seek(266)],[44,seek(266)],
    [46,seek(329)],[46.15,seek(329)],[46.95,play],[47.1,play],[48.1,g],[48.25,g],[50.45,stopG],
    [51.7,[1487,710]],[53,[1487,710]]
  ];
  const restores=[15.95,38.26];
  const events=[
    [8.55,layer(1)],[9.33,layer(3)],[9.98,layer(4)],
    [11.52,()=>sample(...pt)],[13,()=>pause(true)],[15,'#hint button'],
    [restores[0],'#resetLayers'],[17,()=>pause(false)],
    [27,()=>pause(true)],[30,()=>pause(false)],[33.35,layer(1)],[34,layer(2)],[34.8,layer(4)],
    [restores[1],'#resetLayers'],[44,()=>pause(true)],[47,()=>pause(false)]
  ];
  let event=0;
  pause(false);
  return sec=>{
    const ramp=(from,to)=>ease(clamp((sec-from)/(to-from)));
    const span=(a,b)=>Math.max(0,Math.min(sec,b)-a);
    const A=ramp(4,5.7), C=ramp(18.5,20.6),D=ramp(23.4,26.25),E=ramp(40.7,43.15),G=ramp(48.25,50.45);
    view.lon=(-62+5*span(0,4)+24*A+43*C+111*D+84*E+70*G)*rad;
    view.lat=(9+6*A-21*C+30*D-16*E-17*G)*rad;
    view.zoom=1+.32*(ramp(6.15,7.44)-ramp(21.35,22.55))+.29*(ramp(31.2,32.45)-ramp(39.15,40.45));
    view.t=Math.min(359,5*(span(0,13)+span(17,27)+span(30,44)+span(47,53))+81*ramp(27,29)+63*ramp(44,46));
    layout();setSpin(sec<4);
    while(event<events.length&&sec>=events[event][0]){
      const action=events[event++][1];
      if(typeof action==='string')$(action).click();else action();
    }
    const reset=$('#resetLayers');
    if(!reset.hidden){
      const pos=center('#resetLayers');
      for(const p of points) if((p[0]===15.85||p[0]===16.1||p[0]===38.15||p[0]===38.45))p[1]=pos;
    }
    const i=points.findIndex(p=>p[0]>sec);
    const [at,p]=points[i-1], [end,q]=points[i];
    const f=ease((sec-at)/(end-at));
    const px=p[0]+f*(q[0]-p[0]),py=p[1]+f*(q[1]-p[1]);
    const down=[[4,5.7],[18.5,20.6],[23.4,26.25],[27,29],[40.7,43.15],[44,46],[48.25,50.45]]
      .some(([a,b])=>sec>=a&&sec<b);
    const since=sec-(events[event-1]?.[0]??-1);
    pointer.style.opacity=ramp(2.3,2.9)*(1-ramp(51,51.7));
    pointer.style.transform='translate('+(px-2)+'px,'+(py-2)+'px) scale('+(down||since<.13?.84:1)+')';
    const k=clamp(since/.42);
    pulse.style.opacity=down?.8:1-k;
    pulse.style.transform='translate('+(px-25)+'px,'+(py-25)+'px) scale('+(down?.87:.25+1.05*k)+')';
    $('.walk-focus')?.classList.remove('walk-focus');
    const hover=document.elementFromPoint(px,py)?.closest('button');
    if(hover&&hover.id!=='play')hover.classList.add('walk-focus');
  };
}
