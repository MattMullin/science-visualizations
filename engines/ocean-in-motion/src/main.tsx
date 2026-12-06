import React,{useEffect,useRef,useState} from 'react';
import {createRoot} from 'react-dom/client';
import {OceanScene} from '../../ocean-currents/src/scene';
import {gapAt,loadManifest,type Manifest} from '../../ocean-currents/src/data';
import {loadPace,PaceAtlas,type PaceView} from './pace';
import {NativePace,nativePaceAvailable} from './pace-native';
import type {Texture} from 'three';
import './style.css';

type CurrentDataset='ecco2'|'oscar';
type PaceSelection=PaceView|'reconstructed-step'|'off';
type OrbitMode='off'|'east'|'west';
const presets=[['global','Global ocean'],['gulf','Gulf Stream'],['kuroshio','Kuroshio Current'],['agulhas','Agulhas Current'],['southern','Southern Ocean']] as const;
const search=new URLSearchParams(location.search);
const initialDataset:CurrentDataset=search.get('dataset')==='ecco2'?'ecco2':'oscar';
const base=import.meta.env.BASE_URL;
const oscarBase=(import.meta.env.VITE_OSCAR_DATA_BASE_URL||`${base}data/oscar/`).replace(/\/?$/,'/');
const repoUrl=import.meta.env.VITE_PUBLIC_REPO_URL||'';
const number=(s:string|null,fallback:number)=>{const n=Number(s);return s!==null&&Number.isFinite(n)?n:fallback};
const date=(t:number)=>new Intl.DateTimeFormat('en-US',{year:'numeric',month:'short',day:'numeric',hour:'numeric',timeZone:'UTC',timeZoneName:'short'}).format(new Date(t));
const paceDate=(start:string,end:string)=>{const a=new Date(`${start}T12:00:00Z`),b=new Date(`${end}T12:00:00Z`);
  const first=new Intl.DateTimeFormat('en-US',{month:'short',day:'numeric',timeZone:'UTC'}).format(a);
  const last=a.getUTCMonth()===b.getUTCMonth()&&a.getUTCFullYear()===b.getUTCFullYear()?String(b.getUTCDate()):new Intl.DateTimeFormat('en-US',{month:'short',day:'numeric',timeZone:'UTC'}).format(b);
  return `${first}–${last}, ${b.getUTCFullYear()}`};
const download=(name:string,data:Blob)=>{const url=URL.createObjectURL(data),a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)};

function App(){
  const canvas=useRef<HTMLCanvasElement>(null);
  const ocean=useRef<OceanScene|null>(null);
  const paceAtlas=useRef<PaceAtlas|null>(null),paceRequest=useRef(0),paceScene=useRef<OceanScene|null>(null);
  const pacePair=useRef<{key:string;current:Texture;next?:Texture}|null>(null);
  const nativeLoader=useRef<NativePace|null>(null);if(!nativeLoader.current)nativeLoader.current=new NativePace();
  const recorder=useRef<MediaRecorder|null>(null),recorded=useRef<BlobPart[]>([]);
  const[region,setRegion]=useState(search.get('camera')||search.get('region')||'global');
  const[simSpeed,setSimSpeed]=useState([.25,1,2,4,7].includes(number(search.get('speed'),-1))?number(search.get('speed'),1):innerWidth<700?.25:1),[density,setDensity]=useState(()=>{
    const requested=number(search.get('particles'),0),mobile=innerWidth<700;
    return [4096,16384,32768,65536,262144,524288,1000000].includes(requested)&&(!mobile||requested<=65536)?requested:mobile?32768:262144;
  }),[trail,setTrail]=useState(48),[traceBrightness,setTraceBrightness]=useState(()=>Math.max(.5,Math.min(3,number(search.get('traces'),1)))),[loop,setLoop]=useState(true);
  const[orbit,setOrbit]=useState<OrbitMode>(search.get('orbit')==='east'?'east':search.get('orbit')==='west'?'west':'off');
  const[dataset,setDataset]=useState<CurrentDataset>(initialDataset),[eccoManifest,setEccoManifest]=useState<Manifest|null>(null),[oscarManifest,setOSCARManifest]=useState<Manifest|null>(null);
  const[fastManifest,setFastManifest]=useState<Manifest|null>(null),[fastUnavailable,setFastUnavailable]=useState(false);
  const sourceManifest=dataset==='oscar'?oscarManifest:eccoManifest;
  const fastRequested=dataset==='oscar'&&simSpeed>=4;
  const manifest=fastRequested&&!fastUnavailable?fastManifest:sourceManifest;
  const fastPreview=fastRequested&&!!fastManifest&&!fastUnavailable;
  const requestedModelTime=useRef<number|null>(Number.isFinite(new Date(search.get('date')||'').valueOf())?new Date(search.get('date')!).valueOf():null);
  const[playing,setPlaying]=useState(true);
  const[modelTime,setModelTime]=useState(0),[buffering,setBuffering]=useState(false);
  const[color,setColor]=useState<'speed'|'temperature'>('speed');
  const[sources,setSources]=useState(false),[settings,setSettings]=useState(false);
  const[presentation,setPresentation]=useState(false),[recording,setRecording]=useState(false);
  const[format,setFormat]=useState<'landscape'|'portrait'>('landscape'),[status,setStatus]=useState('');
  const[paceData,setPaceData]=useState<Awaited<ReturnType<typeof loadPace>>|null>(null);
  const[paceView,setPaceView]=useState<PaceSelection>(search.get('pace')==='observed'?'observed':search.get('pace')==='reconstructed-step'?'reconstructed-step':search.get('pace')==='off'?'off':'reconstructed');
  const[paceOpacity,setPaceOpacity]=useState(.62),[paceBuffering,setPaceBuffering]=useState(false);
  const paceOpacityRef=useRef(paceOpacity);paceOpacityRef.current=paceOpacity;
  const[paceNative,setPaceNative]=useState(false),[nativeLoading,setNativeLoading]=useState(false);
  const currentDay=dataset==='oscar'&&modelTime?new Date(modelTime).toISOString().slice(0,10):null;
  const pacePosition=currentDay&&paceData?paceData.manifest.frames.findIndex(frame=>frame.start<=currentDay&&currentDay<=frame.end):-1;
  const paceFrame=pacePosition>=0?paceData?.manifest.frames[pacePosition]:undefined;
  const nativeDate=paceFrame?.start;
  const paceSource:PaceView=paceView==='observed'?'observed':'reconstructed';

  useEffect(()=>{
    loadManifest().then(setEccoManifest).catch(e=>setStatus(`ECCO2 data unavailable: ${e}`));
    loadManifest(oscarBase).then(setOSCARManifest).catch(()=>{if(initialDataset==='oscar'){setDataset('ecco2');setStatus('NASA OSCAR currents have not been staged yet. Showing ECCO2.') }});
    loadManifest(`${oscarBase}fast/`).then(setFastManifest).catch(()=>setFastUnavailable(true));
    loadPace().then(setPaceData).catch(e=>setStatus(`PACE layer unavailable: ${e}`));},[]);
  useEffect(()=>{if(!paceData)return;const atlas=new PaceAtlas(paceData.manifest,paceData.reconstruction);paceAtlas.current=atlas;return()=>{atlas.dispose();paceAtlas.current=null}},[paceData]);

  useEffect(()=>{
    if(!canvas.current)return;
      const view=new OceanScene(canvas.current);ocean.current=view;view.setDisplayMode(true);view.preset(region);
      view.setOptions({density,trailLength:24,trailHours:trail,traceBrightness,colorMode:color,speed:simSpeed,playing,loop,autoOrbit:orbit!=='off',orbitDirection:orbit==='west'?-1:1,orbitSpeed:.016,surfaceBrightness:1});
      view.onTime=(t,b)=>{setModelTime(t);setBuffering(b)};view.onPlaybackEnd=()=>setPlaying(false);
      if(manifest?.status==='ready'&&manifest.snapshots.length){view.setData(manifest);const first=new Date(manifest.snapshots[0].time).valueOf(),last=new Date(manifest.snapshots.at(-1)!.time).valueOf();const requested=requestedModelTime.current??(modelTime||first);view.setTime(Math.max(first,Math.min(last,requested)));requestedModelTime.current=null}
      return()=>{view.dispose();ocean.current=null};
  // The renderer lifetime follows the manifest; options are updated below.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  },[manifest]);
  useEffect(()=>{ocean.current?.preset(region);},[region]);
  useEffect(()=>{ocean.current?.setOptions({density,trailLength:24,trailHours:trail,traceBrightness,colorMode:color,speed:simSpeed,playing,loop,autoOrbit:orbit!=='off',orbitDirection:orbit==='west'?-1:1,orbitSpeed:.016,surfaceBrightness:1});},[density,trail,traceBrightness,color,simSpeed,playing,loop,orbit]);
  useEffect(()=>{
    const view=ocean.current,atlas=paceAtlas.current;
    if(!view||!atlas||!paceData||dataset!=='oscar'||paceView==='off'||pacePosition<0){
      paceRequest.current++;pacePair.current=null;paceScene.current=null;view?.clearPaceLayer();setPaceBuffering(false);return;
    }
    if(paceScene.current!==view){paceScene.current=view;pacePair.current=null}
    const key=`${paceView}:${pacePosition}`;
    if(pacePair.current?.key===key)return;
    const request=++paceRequest.current,previous=pacePair.current;
    const next=paceView==='reconstructed'&&pacePosition+1<paceData.manifest.frames.length?pacePosition+1:-1;
    const activate=(current:Texture,following?:Texture)=>{
      if(request!==paceRequest.current||ocean.current!==view)return;
      const pair:{key:string;current:Texture;next?:Texture}={key,current,next:following};pacePair.current=pair;
      view.setPaceLayer(current,following||current,0,paceOpacityRef.current);
      if(following){
        const start=Date.parse(`${paceData.manifest.frames[pacePosition].start}T00:00:00Z`);
        const end=Date.parse(`${paceData.manifest.frames[next].start}T00:00:00Z`);
        view.setPaceTransition(start,end);
      }
      setPaceBuffering(false);
      const keep=next<0?[pacePosition]:[pacePosition,next,next+1];
      atlas.keepImages(keep,paceSource);
      if(next+1<paceData.manifest.frames.length&&next>=0)atlas.texture(next+1,paceSource).catch(()=>{});
    };
    const promoted=previous?.key===`${paceView}:${pacePosition-1}`?previous.next:undefined;
    if(promoted){
      if(next<0){activate(promoted);return}
      atlas.texture(next,paceSource).then(following=>activate(promoted,following)).catch(()=>activate(promoted));
      return;
    }
    setPaceBuffering(true);
    const current=atlas.texture(pacePosition,paceSource);
    const following=next<0?Promise.resolve(undefined):atlas.texture(next,paceSource).catch(()=>undefined);
    Promise.all([current,following]).then(([first,second])=>activate(first,second)).catch(e=>{
      if(request===paceRequest.current){setPaceBuffering(false);setStatus(`PACE layer failed: ${e}`)}
    });
  },[manifest,dataset,paceData,paceView,pacePosition]);
  useEffect(()=>{ocean.current?.setPaceOpacity(paceOpacity)},[paceOpacity]);
  useEffect(()=>{const view=ocean.current,atlas=paceAtlas.current;if(!view||!atlas||dataset!=='oscar'||pacePosition<0||paceView==='off')return;
    view.onPick=(lon,lat)=>{const index=pacePosition;
      const result=paceNative&&!nativeLoading&&nativeDate?nativeLoader.current!.sample(nativeDate,paceSource,lon,lat):paceView==='reconstructed'?atlas.sampleInterpolated(index,view.getPaceBlend(),lon,lat):atlas.sample(index,paceSource,lon,lat);
      result.then(sample=>
      setStatus(sample.nm===null?sample.source:`PACE AVW ${sample.nm.toFixed(1)} nm · ${sample.source} · ${lat.toFixed(1)}°, ${lon.toFixed(1)}°`)).catch(e=>setStatus(`PACE sample failed: ${e}`))};
    return()=>{if(ocean.current===view)view.onPick=undefined};
  },[manifest,dataset,paceData,paceView,pacePosition,paceNative,nativeLoading,nativeDate]);
  useEffect(()=>{
    const view=ocean.current;
    if(!view||!paceNative||!nativePaceAvailable||paceView==='off'||dataset!=='oscar'||!nativeDate){view?.clearPaceNative();setNativeLoading(false);return}
    const controller=new AbortController();setNativeLoading(true);
    nativeLoader.current!.frame(nativeDate,paceSource,controller.signal).then(canvases=>{
      if(controller.signal.aborted||ocean.current!==view)return;
      view.setPaceNativeTiles(canvases,paceOpacity);setNativeLoading(false);
    }).catch(e=>{if(!controller.signal.aborted){setNativeLoading(false);setStatus(`Native PACE detail unavailable: ${e}`)}});
    return()=>{controller.abort();view.clearPaceNative()};
  },[paceNative,nativeDate,paceView,dataset,manifest]);
  useEffect(()=>{ocean.current?.setPaceNativeOpacity(paceOpacity)},[paceOpacity]);
  useEffect(()=>{const q=new URLSearchParams();q.set('mode','data');q.set('region',region);q.set('camera',region);q.set('dataset',dataset);q.set('speed',String(simSpeed));q.set('particles',String(density));q.set('traces',String(traceBrightness));if(orbit!=='off')q.set('orbit',orbit);const stamp=modelTime?new Date(modelTime).toISOString():search.get('date');if(stamp)q.set('date',stamp);if(dataset==='oscar')q.set('pace',paceView);history.replaceState(null,'',`${location.pathname}?${q}`);},[region,dataset,simSpeed,density,traceBrightness,orbit,Math.floor(modelTime/60000),paceView]);

  const modelStart=manifest?.snapshots.length?new Date(manifest.snapshots[0].time).valueOf():0;
  const modelEnd=manifest?.snapshots.length?new Date(manifest.snapshots.at(-1)!.time).valueOf():0;
  const multi=(manifest?.snapshots.length||0)>1;
  const estimated=manifest&&modelTime?gapAt(manifest,modelTime):null;
  const dateSummary=fastPreview?`${manifest?.snapshots.length||0} real daily current fields · compact preview`:`${manifest?.snapshots.length||0} source dates · ${manifest?.gaps?.length||0} interpolated spans`;
  const playbackSummary=fastPreview?`Daily currents · ${simSpeed} days/sec`:`${estimated?'Estimated between source dates · ':''}${simSpeed} model days / second · ${loop?'loop on':'loop off'}`;
  const orbitAction=orbit==='off'?'Start eastward auto orbit':orbit==='east'?'Switch to westward auto orbit':'Stop auto orbit';
  const pacePeriod=paceFrame?paceDate(paceFrame.start,paceFrame.end):paceData&&modelTime?'No PACE composite for this date':'Loading PACE dates…';
  const selectDataset=(next:CurrentDataset)=>{if(next===dataset)return;const selected=next==='oscar'?oscarManifest:eccoManifest;if(!selected)return;
    const first=new Date(selected.snapshots[0].time).valueOf();
    requestedModelTime.current=first;setModelTime(0);setPlaying(true);setDataset(next);setPaceNative(false);if(next==='oscar')setColor('speed');
  };
  const selectRegion=(id:string)=>{setRegion(id);setSettings(false)};
  const seek=(value:number)=>{const view=ocean.current;view?.setTime(value);if(!view)setModelTime(value)};
  const togglePlayback=()=>{if(playing){setPlaying(false);return}if(paceNative)setPaceNative(false);if(modelEnd&&modelTime>=modelEnd-1000)seek(modelStart);setPlaying(true)};
  const saveStill=()=>{try{const result=ocean.current?.screenshot(false);if(result)setStatus(`Saved PNG at ${result.width} × ${result.height} pixels`)}catch(e){setStatus(`Image export failed: ${e}`)}};
  const record=()=>{
    if(recording){recorder.current?.stop();return}
    const el=canvas.current;if(!el||!el.captureStream||!window.MediaRecorder){setStatus('This browser does not support canvas video recording.');return}
    try{const mime=['video/webm;codecs=vp9','video/webm;codecs=vp8','video/webm'].find(MediaRecorder.isTypeSupported)||'video/webm';const rec=new MediaRecorder(el.captureStream(30),{mimeType:mime});recorded.current=[];rec.ondataavailable=e=>{if(e.data.size)recorded.current.push(e.data)};rec.onstop=()=>{const blob=new Blob(recorded.current,{type:mime});download('ocean-in-motion.webm',blob);setRecording(false);setStatus(`Saved ${el.width} × ${el.height} WebM video`)};rec.start();recorder.current=rec;setRecording(true);setStatus(`Recording ${el.width} × ${el.height} WebM`)}catch(e){setStatus(`Recording failed: ${e}`)}
  };
  const exportConfig=()=>{const config={mode:'data',region,camera:region,dataset:manifest?.source,modelDate:new Date(modelTime||modelStart).toISOString(),pace:dataset==='oscar'?{view:paceView,period:paceFrame?.start,opacity:paceOpacity,source:paceData?.manifest.source_item}:undefined,seed:'fixed GPU hash, scene.ts',style:{color,density,trail,traceBrightness,simSpeed,orbit,fastPreview}};download('ocean-in-motion-scene.json',new Blob([JSON.stringify(config,null,2)],{type:'application/json'}))};
  const copyLink=()=>navigator.clipboard.writeText(location.href).then(()=>setStatus('Scene link copied')).catch(()=>setStatus('Copy the URL from your browser address bar'));

  return <main className={`portal ${presentation?'presentation':''} ${format}`}>
    <canvas ref={canvas} className="world" aria-label={`Interactive globe with ${dataset==='oscar'?'NASA OSCAR v2':'ECCO2'} numeric-current particle trails`}/>
    <div className="shade"/>
    <header className="header"><div className="identity"><span className="identity-mark">◌</span><div><strong>OCEAN <i>IN MOTION</i></strong><small>AN EXPLORATION OF EARTH'S CURRENTS</small></div></div><div className="header-actions"><button onClick={()=>setSources(true)} aria-label="Open data and sources">Data & Sources</button><button className="menu-toggle" aria-label={presentation?'Show all menus':'Minimize all menus'} aria-pressed={presentation} onClick={()=>{setPresentation(v=>!v);setSettings(false);setSources(false)}}>{presentation?'Show menus':'Hide menus'}</button></div></header>
    {!presentation&&<aside className="scene-label"><span className="eyebrow">{dataset==='oscar'?'NASA OSCAR V2 · DAILY CURRENTS':'ECCO2 CUBE92 · MODEL FIELD'}</span><h1>Follow the flow</h1><p>{`${dataset==='oscar'?'Top 30 m mixed-layer flow':'Global flow at 5 m'} · ${dateSummary}`}</p></aside>}
{!presentation&&<div className="side-tools">{<label>CURRENT DATASET<select aria-label="Current dataset" value={dataset} onChange={e=>selectDataset(e.target.value as CurrentDataset)}><option value="ecco2">ECCO2 · 2007–08</option><option value="oscar" disabled={!oscarManifest}>NASA OSCAR v2{oscarManifest?'':' · unavailable'}</option></select></label>}<label>REGION<select aria-label="Camera region" value={region} onChange={e=>selectRegion(e.target.value)}>{presets.map(([id,label])=><option key={id} value={id}>{label}</option>)}</select></label>{<div className="legend"><span>{color==='speed'?'CURRENT SPEED':'POTENTIAL TEMPERATURE'}</span><div className={`legend-bar ${color}`}/><small>{color==='speed'?'0 · 0.75 · 1.5+ m/s':'−2 · 14 · 30+ °C'}</small></div>}{dataset==='oscar'&&<section className="pace-card" aria-label="PACE ocean color layer">
  <div className="pace-title"><strong>PACE OCEAN COLOR</strong><small>AVW · nm</small></div>
  <div className="pace-sync-status">● Linked to current date</div>
  <label>Layer<select aria-label="PACE layer" value={paceView} onChange={e=>{setPaceView(e.target.value as PaceSelection);setPaceNative(false)}}><option value="reconstructed">Reconstructed · smooth</option><option value="reconstructed-step">Reconstructed · 8-day</option><option value="observed">Observed only</option><option value="off">Off</option></select></label>
  {paceView!=='off'&&<>
    <div className="pace-dates"><strong>{pacePeriod}</strong><small>{nativeLoading?'Loading 4 km detail…':paceBuffering?'Loading PACE…':paceView==='reconstructed'?'Synthetic in-between days · PACE-based':paceView==='reconstructed-step'?'PACE-based 8-day reconstruction':'Observed 8-day composite'}</small></div>
    <p className="pace-date-help">Use the current timeline to change both layers.</p>
    <div className="pace-actions"><label>Opacity<input aria-label="PACE opacity" type="range" min={0} max={1} step={.05} value={paceOpacity} onChange={e=>setPaceOpacity(Number(e.target.value))}/></label></div>
    {nativePaceAvailable&&<button className="native-toggle" onClick={()=>{setPlaying(false);setPaceNative(v=>!v)}}>{paceNative?'Use fast atlas':'Show native 4 km detail'}</button>}
    <div className="pace-scale"/><small className="pace-scale-label">450 · 475 · 500 nm</small>
  </>}
  <p className="pace-caveat">PACE has 8-day composites. Smooth mode estimates in-between days by interpolating adjacent reconstructions; those days are synthetic, not new observations. The 8-day and Observed views show discrete composites. PACE color does not drive the currents.</p>
</section>}
{dataset==='ecco2'&&<section className="pace-card pace-unavailable" aria-label="PACE date availability">
  <div className="pace-title"><strong>PACE OCEAN COLOR</strong><small>2024–26</small></div>
  <p>PACE has no observations for ECCO2's 2007–08 dates. Choose NASA OSCAR v2 to see both layers on matching dates.</p>
</section>}</div>}
{!presentation&&<div className="bottom"><div className="playback"><button className="round-play" type="button" aria-label={playing?'Pause':'Play'} title={playing?'Pause animation':'Play animation'} onClick={togglePlayback}><svg aria-hidden="true" focusable="false" viewBox="0 0 24 24" width="20" height="20">{playing?<><rect x="6" y="4" width="4" height="16" rx="1"/><rect x="14" y="4" width="4" height="16" rx="1"/></>:<path d="M7 4.5v15l12-7.5z"/>}</svg></button><div className="time-control"><div className="time-heading"><strong>{modelTime?date(modelTime):'Loading model time…'}</strong><span className={estimated?'estimated':''}>{buffering?'Buffering…':multi?playbackSummary:'Single model snapshot'}</span></div><input aria-label="Model date" type="range" min={modelStart} max={modelEnd||1} value={modelTime||modelStart} disabled={!multi} onChange={e=>seek(Number(e.target.value))}/></div><button className={`icon-control orbit-control ${orbit!=='off'?'active':''}`} type="button" aria-label={`Auto orbit ${orbit}. ${orbitAction}`} aria-pressed={orbit!=='off'} title={orbitAction} onClick={()=>setOrbit(value=>value==='off'?'east':value==='east'?'west':'off')}><span aria-hidden="true">{orbit==='west'?'↺':'↻'}</span><small aria-hidden="true">{orbit==='off'?'Orbit':orbit==='east'?'East':'West'}</small></button><button className="icon-control" onClick={()=>setSettings(v=>!v)} aria-label="Advanced settings">⚙</button><button className="icon-control" onClick={saveStill} aria-label="Save image">▣</button><button className="icon-control" onClick={copyLink} aria-label="Copy scene link">↗</button></div><div className={`advanced ${settings?'open':''}`}><div className="advanced-fields"><><label>Simulation speed<select value={simSpeed} onChange={e=>setSimSpeed(Number(e.target.value))}><option value={.25}>6 hours / sec</option><option value={1}>1 day / sec</option><option value={2}>2 days / sec</option><option value={4}>4 days / sec · compact daily</option><option value={7}>7 days / sec · compact daily</option></select></label><label>Particle density<select value={density} onChange={e=>setDensity(Number(e.target.value))}><option value={4096}>4k</option><option value={16384}>16k</option><option value={32768}>32k</option><option value={65536}>65k</option><option value={262144} disabled={innerWidth<700}>262k · 65k trails</option><option value={524288} disabled={innerWidth<700}>524k · 65k trails</option><option value={1000000} disabled={innerWidth<700}>1m · 1m trails (experimental)</option></select></label><label>Trail duration<select value={trail} onChange={e=>setTrail(Number(e.target.value))}><option value={12}>12 model hours</option><option value={24}>24 model hours</option><option value={48}>48 model hours</option></select></label><label className="trace-brightness"><span>Trace brightness <output>{traceBrightness.toFixed(1)}×</output></span><input aria-label="Trace brightness" type="range" min=".5" max="3" step=".1" value={traceBrightness} onChange={e=>setTraceBrightness(Number(e.target.value))} title="Trails brighten automatically as you zoom in"/></label><label className="checkbox-field"><input type="checkbox" checked={loop} onChange={e=>setLoop(e.target.checked)}/> Loop available dates</label><label>Color by<select value={color} onChange={e=>setColor(e.target.value as typeof color)}><option value="speed">Speed</option><option value="temperature" disabled={dataset==='oscar'}>Temperature</option></select></label><button onClick={()=>{ocean.current?.setTime(modelTime||modelStart);setStatus('Particle histories reset')}}>Reset particles</button></><button onClick={()=>{ocean.current?.preset(region)}}>Reset camera</button><label>Composition<select value={format} onChange={e=>setFormat(e.target.value as typeof format)}><option value="landscape">Landscape</option><option value="portrait">Portrait</option></select></label><button onClick={()=>document.documentElement.requestFullscreen?.()}>Fullscreen</button><button className={recording?'recording':''} onClick={record}>{recording?'Stop recording':'Record clip'}</button></div></div></div>}
<footer className="credit"><span>{dataset==='oscar'?'NASA OSCAR V2 · DAILY CURRENTS':'ECCO2 CUBE92 · 2007–2008 MODEL ESTIMATE'}</span>{recording&&<strong className="record-indicator">● RECORDING</strong>}<button onClick={()=>setSources(true)}>Sources & credits</button></footer>
    {status&&<div className="toast" role="status" onClick={()=>setStatus('')}>{status}<button aria-label="Dismiss">×</button></div>}
    {sources&&<div className="scrim" onClick={()=>setSources(false)}><section className="drawer sources" role="dialog" aria-label="Data and sources" onClick={e=>e.stopPropagation()}>
      <div className="drawer-head"><div><span className="eyebrow">PROVENANCE</span><h2>Data & Sources</h2></div><button aria-label="Close sources" onClick={()=>setSources(false)}>×</button></div>
      <h3>Current datasets</h3>
      <p><strong>ECCO2 archive</strong> advects particles through global Cube92 3-day mean UVEL and VVEL fields. Its 85 available dates span July 2007 to July 2008. The selected layer is centered at 5 m. The 29 missing spans are interpolated and labeled estimates, not extra observations.</p>
  <p><strong>NASA OSCAR v2</strong> uses daily total surface currents averaged over the top 30 m, on its native 0.25° global grid. It is a satellite-based analysis rather than the ECCO2 model. NASA PO.DAAC distributes OSCAR, and its source metadata names Copernicus altimetry and winds among the inputs. The current backdrop is drawn at screen resolution from numeric velocities; fine streaks add illustrative visual texture, not measured detail. Particle count changes how many tracers are shown, not the resolution or source of the current data. Dense settings draw up to 65k full trails and the remaining particles as moving points. NASA Blue Marble land imagery gives the globe its detailed land surface.</p>
      <p><strong>Fast preview at 4 or 7 model days per second</strong> uses 16 real OSCAR dates eight days apart on the same 0.25° grid and visually interpolates between them. Its 8-bit velocity packing has at most 0.021 m/s error relative to the daily browser fields. Choose 1 or 2 days per second to use every daily field.</p>
      <h3>PACE ocean color layer</h3>
      <p>The optional surface color is numeric apparent visible wavelength (AVW) from PACE OCI Level-3 mapped 8-day composites, in nanometers. Observed shows the original sampled AVW values. Both Reconstructed views use a trailing four-composite window and labeled PACE-based estimates where that window lacks observations; this is a visualization estimate, not a NASA Level-4 product. Smooth mode interpolates adjacent reconstructions across each 8-day interval to synthesize in-between days. This temporal interpolation adds no observations and may not capture changes within the interval. The discrete Reconstructed view holds each composite unchanged until the next one. Its 118 periods span March 2024 to September 2026. With OSCAR, the current date automatically selects the PACE composite containing that date. PACE color never changes the velocity field. The ECCO2 2007–2008 view has no simultaneous PACE observations, so the PACE overlay is unavailable there.</p>
      <p>The animated layer uses 1024 × 512 atlases rendered from numeric fields. A paused desktop view can load the mapped 8640 × 4320 (~4 km) PACE tiles on demand; these show the selected discrete composite. The underlying AVW values are numeric data, not colors extracted from a movie. Click the ocean for the AVW value; in Smooth mode it is a synthetic temporal estimate between the two numeric composites.</p>
      <h3>Original sources</h3>
      <a href="https://data.nas.nasa.gov/ecco/cs_510/" target="_blank" rel="noreferrer">ECCO2 Cube92 NASA archive</a>
      <a href="https://podaac.jpl.nasa.gov/dataset/oscar_l4_oc_nrt_v2.0" target="_blank" rel="noreferrer">NASA PO.DAAC OSCAR v2 daily currents</a>
      <a href="https://gis.earthdata.nasa.gov/portal/home/item.html?id=26e97ad918144076846924e9f2c20142" target="_blank" rel="noreferrer">NASA Earthdata PACE AVW image service</a>
      <a href="https://ecco-group.org/products.htm" target="_blank" rel="noreferrer">ECCO product descriptions and citation guide</a>
      <a href="https://www.naturalearthdata.com/downloads/10m-physical-vectors/10m-land/" target="_blank" rel="noreferrer">Natural Earth 1:10m land polygons</a>
      <a href="https://svs.gsfc.nasa.gov/4439/" target="_blank" rel="noreferrer">NASA SVS Blue Marble 8K land layer</a>
      {repoUrl&&<a href={repoUrl} target="_blank" rel="noreferrer">Project source repository</a>}
      <h3>Prepared scene</h3>
      <p>{dataset==='oscar'?'OSCAR daily total u and v, averaged over the top 30 m, on the geographic grid and source dates recorded in the selected manifest.':'ECCO2 native 0.25° latitude/longitude grid, 3-day means; UVEL and VVEL in m/s, THETA in °C at 5 m.'} Missing ocean cells stay masked for particle motion. OSCAR browser fields use 12-bit velocity packing on the original 0.25° grid (at most 0.00123 m/s quantization error); ECCO2 uses float16 gzip. Files have SHA-256 checksums. Snapshots load on demand and future dates are prefetched.</p>
      <a href={`${base}methods.html`} target="_blank" rel="noreferrer">Processing and validation methods</a>
      <a href={dataset==='oscar'?`${oscarBase}manifest.json`:`${base}data/manifest.json`} target="_blank" rel="noreferrer">Selected current manifest and checksums</a>
      <a href={`${base}pace/manifest.json`} target="_blank" rel="noreferrer">PACE observed AVW manifest and checksums</a>
      <a href={`${base}pace/reconstructed/manifest.json`} target="_blank" rel="noreferrer">PACE reconstruction methods and provenance</a>
      <button className="download-config" onClick={exportConfig}>Download scene configuration</button>
      <p className="small-print">Viewer and particle renderer: this project. Land basemap: NASA’s Scientific Visualization Studio. Current data: {dataset==='oscar'?'Earth & Space Research; NASA PO.DAAC':'ECCO Consortium, ECCO2 Cube92 from NASA NAS'}. PACE OCI AVW: NASA Earthdata. Fallback shoreline: Natural Earth public domain land polygons.</p>
    </section></div>}
  </main>;
}
createRoot(document.getElementById('root')!).render(<App/>);
