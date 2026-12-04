import React,{useEffect,useRef,useState} from 'react';
import {createRoot} from 'react-dom/client';
import {CinemaGlobe} from './cinema-globe';
import {OceanScene} from '../../ocean-currents/src/scene';
import {gapAt,loadManifest,type Manifest} from '../../ocean-currents/src/data';
import {loadPace,PaceAtlas,type PaceView} from './pace';
import {NativePace,nativePaceAvailable} from './pace-native';
import type {Texture} from 'three';
import './style.css';

type Mode='cinema'|'data';
type CurrentDataset='ecco2'|'oscar';
type PaceSelection=PaceView|'reconstructed-step'|'off';
type MediaEntry={id:string;title:string;sourceUrl:string;assetIdentifier:string;width:number;height:number;preview:string;projection:string|null;geographicFootprint:null;timing:null;mapOnGlobe:false;credit:string;sourcePage:string;pickerPage:string};
type NasaManifest={global:{sourceUrl:string;localUrl:string;width:number;height:number;timing:string};regions:MediaEntry[];note:string};
const presets=[['global','Global ocean'],['gulf','Gulf Stream'],['kuroshio','Kuroshio Current'],['agulhas','Agulhas Current'],['southern','Southern Ocean']] as const;
const search=new URLSearchParams(location.search);
const initialMode:Mode=search.get('mode')==='data'?'data':'cinema';
const initialDataset:CurrentDataset=search.get('dataset')==='oscar'?'oscar':'ecco2';
const base=import.meta.env.BASE_URL;
const oscarBase=(import.meta.env.VITE_OSCAR_DATA_BASE_URL||`${base}data/oscar/`).replace(/\/?$/,'/');
const nasaBase=(import.meta.env.VITE_NASA_ASSET_BASE_URL||base).replace(/\/?$/,'/');
const regionalBase=import.meta.env.VITE_NASA_REGIONAL_BASE_URL?String(import.meta.env.VITE_NASA_REGIONAL_BASE_URL).replace(/\/?$/,'/'):'';
const repoUrl=import.meta.env.VITE_PUBLIC_REPO_URL||'';
const number=(s:string|null,fallback:number)=>{const n=Number(s);return s!==null&&Number.isFinite(n)?n:fallback};
const date=(t:number)=>new Intl.DateTimeFormat('en-US',{year:'numeric',month:'short',day:'numeric',hour:'numeric',timeZone:'UTC',timeZoneName:'short'}).format(new Date(t));
const paceDate=(start:string,end:string)=>{const a=new Date(`${start}T12:00:00Z`),b=new Date(`${end}T12:00:00Z`);
  const first=new Intl.DateTimeFormat('en-US',{month:'short',day:'numeric',timeZone:'UTC'}).format(a);
  const last=a.getUTCMonth()===b.getUTCMonth()&&a.getUTCFullYear()===b.getUTCFullYear()?String(b.getUTCDate()):new Intl.DateTimeFormat('en-US',{month:'short',day:'numeric',timeZone:'UTC'}).format(b);
  return `${first}–${last}, ${b.getUTCFullYear()}`};
const download=(name:string,data:Blob)=>{const url=URL.createObjectURL(data),a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)};

function App(){
  const canvas=useRef<HTMLCanvasElement>(null),globalVideo=useRef<HTMLVideoElement>(null),regionalVideo=useRef<HTMLVideoElement>(null);
  const cinema=useRef<CinemaGlobe|null>(null),ocean=useRef<OceanScene|null>(null);
  const paceAtlas=useRef<PaceAtlas|null>(null),paceRequest=useRef(0),paceScene=useRef<OceanScene|null>(null);
  const pacePair=useRef<{key:string;current:Texture;next?:Texture}|null>(null);
  const nativeLoader=useRef<NativePace|null>(null);if(!nativeLoader.current)nativeLoader.current=new NativePace();
  const recorder=useRef<MediaRecorder|null>(null),recorded=useRef<BlobPart[]>([]);
  const[mode,setMode]=useState<Mode>(initialMode),[region,setRegion]=useState(search.get('camera')||'global');
  const[tile,setTile]=useState(search.get('region')||'global'),[nasa,setNasa]=useState<NasaManifest|null>(null);
  const[simSpeed,setSimSpeed]=useState([.25,1,2,4,7].includes(number(search.get('speed'),-1))?number(search.get('speed'),1):innerWidth<700?.25:1),[density,setDensity]=useState(()=>{
    const requested=number(search.get('particles'),0),mobile=innerWidth<700;
    return [4096,16384,32768,65536,262144,524288].includes(requested)&&(!mobile||requested<=65536)?requested:mobile?32768:262144;
  }),[trail,setTrail]=useState(48),[loop,setLoop]=useState(true);
  const[dataset,setDataset]=useState<CurrentDataset>(initialDataset),[eccoManifest,setEccoManifest]=useState<Manifest|null>(null),[oscarManifest,setOSCARManifest]=useState<Manifest|null>(null);
  const[fastManifest,setFastManifest]=useState<Manifest|null>(null),[fastUnavailable,setFastUnavailable]=useState(false);
  const sourceManifest=dataset==='oscar'?oscarManifest:eccoManifest;
  const fastRequested=dataset==='oscar'&&simSpeed>=4;
  const manifest=fastRequested&&!fastUnavailable?fastManifest:sourceManifest;
  const fastPreview=fastRequested&&!!fastManifest&&!fastUnavailable;
  const requestedModelTime=useRef<number|null>(Number.isFinite(new Date(search.get('date')||'').valueOf())?new Date(search.get('date')!).valueOf():null);
  const[playing,setPlaying]=useState(true),[position,setPosition]=useState(number(search.get('t'),0)),[duration,setDuration]=useState(0);
  const[modelTime,setModelTime]=useState(0),[buffering,setBuffering]=useState(false),[rate,setRate]=useState(1);
  const[color,setColor]=useState<'speed'|'temperature'>('speed');
  const[sources,setSources]=useState(false),[gallery,setGallery]=useState(false),[settings,setSettings]=useState(false);
  const[presentation,setPresentation]=useState(false),[tour,setTour]=useState(false),[recording,setRecording]=useState(false);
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

  useEffect(()=>{fetch(`${base}nasa-manifest.json`).then(r=>{if(!r.ok)throw Error(`NASA manifest ${r.status}`);return r.json()}).then(setNasa).catch(e=>setStatus(String(e)));
    loadManifest().then(setEccoManifest).catch(e=>setStatus(`ECCO2 data unavailable: ${e}`));
    loadManifest(oscarBase).then(setOSCARManifest).catch(()=>{if(initialDataset==='oscar'){setDataset('ecco2');setStatus('NASA OSCAR currents have not been staged yet. Showing ECCO2.') }});
    loadManifest(`${oscarBase}fast/`).then(setFastManifest).catch(()=>setFastUnavailable(true));
    loadPace().then(setPaceData).catch(e=>setStatus(`PACE layer unavailable: ${e}`));},[]);
  useEffect(()=>{if(!paceData)return;const atlas=new PaceAtlas(paceData.manifest,paceData.reconstruction);paceAtlas.current=atlas;return()=>{atlas.dispose();paceAtlas.current=null}},[paceData]);

  useEffect(()=>{
    if(!canvas.current)return;
    if(mode==='cinema'&&tile==='global'&&globalVideo.current){
      const view=new CinemaGlobe(canvas.current,globalVideo.current);cinema.current=view;view.preset(region);
      if(tour)view.startTour();
      return()=>{view.dispose();cinema.current=null};
    }
    if(mode==='data'){
      const view=new OceanScene(canvas.current);ocean.current=view;view.setDisplayMode(true);view.preset(region);
      view.setOptions({density,trailLength:24,trailHours:trail,colorMode:color,speed:simSpeed,playing,loop,surfaceBrightness:1});
      view.onTime=(t,b)=>{setModelTime(t);setBuffering(b)};view.onPlaybackEnd=()=>setPlaying(false);
      if(manifest?.status==='ready'&&manifest.snapshots.length){view.setData(manifest);const first=new Date(manifest.snapshots[0].time).valueOf(),last=new Date(manifest.snapshots.at(-1)!.time).valueOf();const requested=requestedModelTime.current??(modelTime||first);view.setTime(Math.max(first,Math.min(last,requested)));requestedModelTime.current=null}
      return()=>{view.dispose();ocean.current=null};
    }
  // The renderer lifetime follows the mode; options are updated below.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  },[mode,tile,manifest]);
  useEffect(()=>{cinema.current?.preset(region);ocean.current?.preset(region);},[region]);
  useEffect(()=>{ocean.current?.setOptions({density,trailLength:24,trailHours:trail,colorMode:color,speed:simSpeed,playing,loop,surfaceBrightness:1});},[density,trail,color,simSpeed,playing,loop]);
  useEffect(()=>{
    const view=ocean.current,atlas=paceAtlas.current;
    if(!view||!atlas||!paceData||mode!=='data'||dataset!=='oscar'||paceView==='off'||pacePosition<0){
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
  },[mode,manifest,dataset,paceData,paceView,pacePosition]);
  useEffect(()=>{ocean.current?.setPaceOpacity(paceOpacity)},[paceOpacity]);
  useEffect(()=>{const view=ocean.current,atlas=paceAtlas.current;if(!view||!atlas||mode!=='data'||dataset!=='oscar'||pacePosition<0||paceView==='off')return;
    view.onPick=(lon,lat)=>{const index=pacePosition;
      const result=paceNative&&!nativeLoading&&nativeDate?nativeLoader.current!.sample(nativeDate,paceSource,lon,lat):paceView==='reconstructed'?atlas.sampleInterpolated(index,view.getPaceBlend(),lon,lat):atlas.sample(index,paceSource,lon,lat);
      result.then(sample=>
      setStatus(sample.nm===null?sample.source:`PACE AVW ${sample.nm.toFixed(1)} nm · ${sample.source} · ${lat.toFixed(1)}°, ${lon.toFixed(1)}°`)).catch(e=>setStatus(`PACE sample failed: ${e}`))};
    return()=>{if(ocean.current===view)view.onPick=undefined};
  },[mode,manifest,dataset,paceData,paceView,pacePosition,paceNative,nativeLoading,nativeDate]);
  useEffect(()=>{
    const view=ocean.current;
    if(!view||!paceNative||!nativePaceAvailable||paceView==='off'||mode!=='data'||dataset!=='oscar'||!nativeDate){view?.clearPaceNative();setNativeLoading(false);return}
    const controller=new AbortController();setNativeLoading(true);
    nativeLoader.current!.frame(nativeDate,paceSource,controller.signal).then(canvases=>{
      if(controller.signal.aborted||ocean.current!==view)return;
      view.setPaceNativeTiles(canvases,paceOpacity);setNativeLoading(false);
    }).catch(e=>{if(!controller.signal.aborted){setNativeLoading(false);setStatus(`Native PACE detail unavailable: ${e}`)}});
    return()=>{controller.abort();view.clearPaceNative()};
  },[paceNative,nativeDate,paceView,mode,dataset,manifest]);
  useEffect(()=>{ocean.current?.setPaceNativeOpacity(paceOpacity)},[paceOpacity]);
  useEffect(()=>{if(tour)cinema.current?.startTour();else cinema.current?.stopTour();},[tour]);
  useEffect(()=>{const video=tile==='global'?globalVideo.current:regionalVideo.current;if(mode!=='cinema'||!video)return;video.playbackRate=rate;if(playing)video.play().catch(()=>setPlaying(false));else video.pause();},[mode,tile,rate,playing]);
  useEffect(()=>{if(mode!=='cinema')return;const video=tile==='global'?globalVideo.current:regionalVideo.current;return()=>{if(video){video.pause();video.removeAttribute('src');video.load()}}},[mode,tile]);
  useEffect(()=>{const q=new URLSearchParams();q.set('mode',mode);q.set('region',mode==='cinema'?tile:region);q.set('camera',region);if(mode==='cinema'&&position>0)q.set('t',position.toFixed(1));if(mode==='data'){q.set('dataset',dataset);q.set('speed',String(simSpeed));q.set('particles',String(density));const stamp=modelTime?new Date(modelTime).toISOString():search.get('date');if(stamp)q.set('date',stamp);if(dataset==='oscar')q.set('pace',paceView)}history.replaceState(null,'',`${location.pathname}?${q}`);},[mode,tile,region,dataset,simSpeed,density,Math.floor(position),Math.floor(modelTime/60000),paceView]);

  const selected=nasa?.regions.find(r=>r.id===tile),activeVideo=tile==='global'?globalVideo.current:regionalVideo.current;
  const modelStart=manifest?.snapshots.length?new Date(manifest.snapshots[0].time).valueOf():0;
  const modelEnd=manifest?.snapshots.length?new Date(manifest.snapshots.at(-1)!.time).valueOf():0;
  const multi=(manifest?.snapshots.length||0)>1;
  const estimated=manifest&&modelTime?gapAt(manifest,modelTime):null;
  const dateSummary=fastPreview?`${manifest?.snapshots.length||0} sampled dates · interpolated 8-day preview`:`${manifest?.snapshots.length||0} source dates · ${manifest?.gaps?.length||0} interpolated spans`;
  const playbackSummary=fastPreview?`Fast preview · 8-day samples · ${simSpeed} days/sec`:`${estimated?'Estimated between source dates · ':''}${simSpeed} model days / second · ${loop?'loop on':'loop off'}`;
  const pacePeriod=paceFrame?paceDate(paceFrame.start,paceFrame.end):paceData&&modelTime?'No PACE composite for this date':'Loading PACE dates…';
  const selectDataset=(next:CurrentDataset)=>{if(next===dataset)return;const selected=next==='oscar'?oscarManifest:eccoManifest;if(!selected)return;
    const first=new Date(selected.snapshots[0].time).valueOf();
    requestedModelTime.current=first;setModelTime(0);setPlaying(true);setDataset(next);setPaceNative(false);if(next==='oscar')setColor('speed');
  };
  const selectMode=(next:Mode)=>{if(recording)return;setStatus('');setMode(next);setPlaying(true);setPosition(0);setGallery(false);setSettings(false);setTour(false);setRegion('global');if(next==='cinema')setTile('global')};
  const selectRegion=(id:string)=>{setRegion(id);if(mode==='cinema'){setTile('global');setGallery(false)}else{setSettings(false)}};
  const selectTile=(id:string)=>{setTile(id);setPosition(0);setDuration(0);setPlaying(true);setGallery(false);setTour(false)};
  const onVideoReady=(video:HTMLVideoElement)=>{setDuration(video.duration||0);if(position>0&&video.seekable.length){try{video.currentTime=Math.min(position,video.duration||position)}catch{}}video.playbackRate=rate;if(playing)video.play().catch(()=>setPlaying(false));};
  const seek=(value:number)=>{if(mode==='cinema'){if(activeVideo&&Number.isFinite(value))activeVideo.currentTime=value;setPosition(value)}else{const view=ocean.current;view?.setTime(value);if(!view)setModelTime(value)}};
  const togglePlayback=()=>{
    if(playing){setPlaying(false);return;}
    if(mode==='data'){
      if(paceNative)setPaceNative(false);
      if(modelEnd&&modelTime>=modelEnd-1000)seek(modelStart);
    }else if(activeVideo?.duration&&activeVideo.currentTime>=activeVideo.duration-.05){
      activeVideo.currentTime=0;setPosition(0);
    }
    setPlaying(true);
  };
  const saveStill=()=>{
    if(mode==='data'){try{const result=ocean.current?.screenshot(false);if(result)setStatus(`Saved PNG at ${result.width} × ${result.height} pixels`)}catch(e){setStatus(`Image export failed: ${e}`)}return}
    if(tile!=='global'){setStatus('Regional NASA media is cross-origin. Use its source link for the original movie.');return}
    try{const still=cinema.current?.still();if(!still)return;const a=document.createElement('a');a.href=still.url;a.download='ocean-in-motion-nasa.png';a.click();setStatus(`Saved PNG at ${still.width} × ${still.height} pixels`)}
    catch{setStatus('Canvas export is blocked by media origin. Ingest the global movie locally or use an allowed CDN.')}
  };
  const record=()=>{
    if(recording){recorder.current?.stop();return}
    if(mode==='cinema'&&tile!=='global'){setStatus('Regional NASA movies cannot be captured through this cross-origin canvas.');return}
    const el=canvas.current;if(!el||!el.captureStream||!window.MediaRecorder){setStatus('This browser does not support canvas video recording.');return}
    try{const mime=['video/webm;codecs=vp9','video/webm;codecs=vp8','video/webm'].find(MediaRecorder.isTypeSupported)||'video/webm';const rec=new MediaRecorder(el.captureStream(30),{mimeType:mime});recorded.current=[];rec.ondataavailable=e=>{if(e.data.size)recorded.current.push(e.data)};rec.onstop=()=>{const blob=new Blob(recorded.current,{type:mime});download('ocean-in-motion.webm',blob);setRecording(false);setStatus(`Saved ${el.width} × ${el.height} WebM video`)};rec.start();recorder.current=rec;setRecording(true);setStatus(`Recording ${el.width} × ${el.height} WebM`)}catch(e){setStatus(`Recording failed: ${e}`)}
  };
  const exportConfig=()=>{const config={mode,region:mode==='cinema'?tile:region,camera:region,positionSeconds:mode==='cinema'?position:undefined,dataset:mode==='data'?manifest?.source:undefined,modelDate:mode==='data'?new Date(modelTime||modelStart).toISOString():undefined,pace:mode==='data'&&dataset==='oscar'?{view:paceView,period:paceFrame?.start,opacity:paceOpacity,source:paceData?.manifest.source_item}:undefined,seed:mode==='data'?'fixed GPU hash, scene.ts':undefined,style:mode==='data'?{color,density,trail,simSpeed,fastPreview}:undefined};download('ocean-in-motion-scene.json',new Blob([JSON.stringify(config,null,2)],{type:'application/json'}))};
  const copyLink=()=>navigator.clipboard.writeText(location.href).then(()=>setStatus('Scene link copied')).catch(()=>setStatus('Copy the URL from your browser address bar'));

  return <main className={`portal ${presentation?'presentation':''} ${format}`}>
    {mode==='cinema'&&tile==='global'&&<video ref={globalVideo} className="texture-video" src={`${nasaBase}nasa/fast_global_small.mp4`} crossOrigin="anonymous" muted playsInline loop preload="auto" onLoadedMetadata={e=>onVideoReady(e.currentTarget)} onTimeUpdate={e=>setPosition(e.currentTarget.currentTime)} onWaiting={()=>setBuffering(true)} onPlaying={()=>setBuffering(false)} onError={()=>setStatus('NASA globe film could not load. Run the media ingestion script or configure VITE_NASA_ASSET_BASE_URL.')} />}
    {(mode==='data'||tile==='global')&&<canvas ref={canvas} className="world" aria-label={mode==='cinema'?'Interactive globe textured with NASA Perpetual Ocean 2 film':`Interactive globe with ${dataset==='oscar'?'NASA OSCAR v2':'ECCO2'} numeric-current particle trails`}/>}
    {mode==='cinema'&&tile!=='global'&&selected&&<div className="regional-stage"><video key={tile} ref={regionalVideo} className="regional-film" src={regionalBase?`${regionalBase}${selected.assetIdentifier}`:selected.sourceUrl} muted playsInline preload="metadata" onLoadedMetadata={e=>onVideoReady(e.currentTarget)} onTimeUpdate={e=>setPosition(e.currentTarget.currentTime)} onWaiting={()=>setBuffering(true)} onPlaying={()=>setBuffering(false)} onError={()=>setStatus('This NASA movie could not play here. Open the original file from the source link.')} /><div className="regional-caption"><span>NASA HIGH RESOLUTION REGION · {selected.width} × {selected.height}</span><strong>{selected.title}</strong><small>Original aspect ratio · geographic footprint unverified</small></div></div>}
    <div className="shade"/>
    <header className="header"><div className="identity"><span className="identity-mark">◌</span><div><strong>OCEAN <i>IN MOTION</i></strong><small>AN EXPLORATION OF EARTH'S CURRENTS</small></div></div><nav className="mode-switch" aria-label="Viewing mode"><button className={mode==='cinema'?'active':''} onClick={()=>selectMode('cinema')}>NASA Cinema</button><button className={mode==='data'?'active':''} onClick={()=>selectMode('data')}>Data Explorer</button></nav><div className="header-actions"><button onClick={()=>setSources(true)} aria-label="Open data and sources">Data & Sources</button><button className="menu-toggle" aria-label={presentation?'Show all menus':'Minimize all menus'} aria-pressed={presentation} onClick={()=>{setPresentation(v=>!v);setSettings(false);setGallery(false);setSources(false)}}>{presentation?'Show menus':'Hide menus'}</button></div></header>
    {!presentation&&<aside className="scene-label"><span className="eyebrow">{mode==='cinema'?'NASA SCIENTIFIC VISUALIZATION STUDIO':dataset==='oscar'?'NASA OSCAR V2 · DAILY CURRENTS':'ECCO2 CUBE92 · MODEL FIELD'}</span><h1>{mode==='cinema'?(tile==='global'?'The living ocean':selected?.title||'Ocean currents'):'Follow the flow'}</h1><p>{mode==='cinema'?'Rendered particle paths are part of NASA’s film.':`${dataset==='oscar'?'Top 30 m mixed-layer flow':'Global flow at 5 m'} · ${dateSummary}`}</p></aside>}
{!presentation&&<div className="side-tools">{mode==='data'&&<label>CURRENT DATASET<select aria-label="Current dataset" value={dataset} onChange={e=>selectDataset(e.target.value as CurrentDataset)}><option value="ecco2">ECCO2 · 2007–08</option><option value="oscar" disabled={!oscarManifest}>NASA OSCAR v2{oscarManifest?'':' · unavailable'}</option></select></label>}<label>REGION<select aria-label="Camera region" value={region} onChange={e=>selectRegion(e.target.value)}>{presets.map(([id,label])=><option key={id} value={id}>{label}</option>)}</select></label>{mode==='cinema'&&<button onClick={()=>setGallery(true)}>Browse 70 high-res regions</button>}{mode==='cinema'&&tile!=='global'&&<button onClick={()=>selectTile('global')}>Return to globe</button>}{mode==='data'&&<div className="legend"><span>{color==='speed'?'CURRENT SPEED':'POTENTIAL TEMPERATURE'}</span><div className={`legend-bar ${color}`}/><small>{color==='speed'?'0 · 0.75 · 1.5+ m/s':'−2 · 14 · 30+ °C'}</small></div>}{mode==='data'&&dataset==='oscar'&&<section className="pace-card" aria-label="PACE ocean color layer">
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
{mode==='data'&&dataset==='ecco2'&&<section className="pace-card pace-unavailable" aria-label="PACE date availability">
  <div className="pace-title"><strong>PACE OCEAN COLOR</strong><small>2024–26</small></div>
  <p>PACE has no observations for ECCO2's 2007–08 dates. Choose NASA OSCAR v2 to see both layers on matching dates.</p>
</section>}</div>}
{!presentation&&<div className="bottom"><div className="playback"><button className="round-play" type="button" aria-label={playing?'Pause':'Play'} title={playing?'Pause animation':'Play animation'} onClick={togglePlayback}><svg aria-hidden="true" focusable="false" viewBox="0 0 24 24" width="20" height="20">{playing?<><rect x="6" y="4" width="4" height="16" rx="1"/><rect x="14" y="4" width="4" height="16" rx="1"/></>:<path d="M7 4.5v15l12-7.5z"/>}</svg></button><div className="time-control"><div className="time-heading"><strong>{mode==='cinema'?`${Math.floor(position/60).toString().padStart(2,'0')}:${Math.floor(position%60).toString().padStart(2,'0')} / ${duration?`${Math.floor(duration/60).toString().padStart(2,'0')}:${Math.floor(duration%60).toString().padStart(2,'0')}`:'--:--'}`:modelTime?date(modelTime):'Loading model time…'}</strong><span className={estimated?'estimated':''}>{buffering?'Buffering…':mode==='cinema'?'Normalized clip position · no date mapping':multi?playbackSummary:'Single model snapshot'}</span></div><input aria-label={mode==='cinema'?'Movie position':'Model date'} type="range" min={mode==='cinema'?0:modelStart} max={mode==='cinema'?duration||1:modelEnd||1} value={mode==='cinema'?Math.min(position,duration||1):modelTime||modelStart} disabled={mode==='data'&&!multi} onChange={e=>seek(Number(e.target.value))}/></div><button className="icon-control" onClick={()=>setSettings(v=>!v)} aria-label="Advanced settings">⚙</button><button className="icon-control" onClick={saveStill} aria-label="Save image">▣</button><button className="icon-control" onClick={copyLink} aria-label="Copy scene link">↗</button></div><div className={`advanced ${settings?'open':''}`}><div className="advanced-fields">{mode==='cinema'?<><label>Playback rate<select value={rate} onChange={e=>setRate(Number(e.target.value))}><option value={.5}>0.5×</option><option value={1}>1×</option><option value={1.5}>1.5×</option><option value={2}>2×</option></select></label><button onClick={()=>{setTour(v=>!v);if(tile!=='global')selectTile('global')}}>{tour?'Stop tour':'Guided tour'}</button></>:<><label>Simulation speed<select value={simSpeed} onChange={e=>setSimSpeed(Number(e.target.value))}><option value={.25}>6 hours / sec</option><option value={1}>1 day / sec</option><option value={2}>2 days / sec</option><option value={4}>4 days / sec · fast preview</option><option value={7}>7 days / sec · fast preview</option></select></label><label>Particle density<select value={density} onChange={e=>setDensity(Number(e.target.value))}><option value={4096}>4k</option><option value={16384}>16k</option><option value={32768}>32k</option><option value={65536}>65k</option><option value={262144} disabled={innerWidth<700}>262k · 65k trails</option><option value={524288} disabled={innerWidth<700}>524k · 65k trails</option></select></label><label>Trail duration<select value={trail} onChange={e=>setTrail(Number(e.target.value))}><option value={12}>12 model hours</option><option value={24}>24 model hours</option><option value={48}>48 model hours</option></select></label><label className="checkbox-field"><input type="checkbox" checked={loop} onChange={e=>setLoop(e.target.checked)}/> Loop available dates</label><label>Color by<select value={color} onChange={e=>setColor(e.target.value as typeof color)}><option value="speed">Speed</option><option value="temperature" disabled={dataset==='oscar'}>Temperature</option></select></label><button onClick={()=>{ocean.current?.setTime(modelTime||modelStart);setStatus('Particle histories reset')}}>Reset particles</button></> }<button onClick={()=>{mode==='cinema'?cinema.current?.preset(region):ocean.current?.preset(region)}}>Reset camera</button><label>Composition<select value={format} onChange={e=>setFormat(e.target.value as typeof format)}><option value="landscape">Landscape</option><option value="portrait">Portrait</option></select></label><button onClick={()=>document.documentElement.requestFullscreen?.()}>Fullscreen</button><button className={recording?'recording':''} onClick={record}>{recording?'Stop recording':'Record clip'}</button></div></div></div>}
<footer className="credit"><span>{mode==='cinema'?'NASA SVS · PERPETUAL OCEAN 2':dataset==='oscar'?'NASA OSCAR V2 · DAILY CURRENTS':'ECCO2 CUBE92 · 2007–2008 MODEL ESTIMATE'}</span>{recording&&<strong className="record-indicator">● RECORDING</strong>}<button onClick={()=>setSources(true)}>Sources & credits</button></footer>
    {status&&<div className="toast" role="status" onClick={()=>setStatus('')}>{status}<button aria-label="Dismiss">×</button></div>}
    {gallery&&nasa&&<div className="scrim" onClick={()=>setGallery(false)}><section className="drawer gallery" role="dialog" aria-label="NASA regional movie gallery" onClick={e=>e.stopPropagation()}><div className="drawer-head"><div><span className="eyebrow">NASA CINEMA</span><h2>High-resolution regions</h2><p>70 original 4096 × 2048 NASA movies. Open one on demand.</p></div><button aria-label="Close gallery" onClick={()=>setGallery(false)}>×</button></div><div className="gallery-grid">{nasa.regions.map(entry=><button key={entry.id} onClick={()=>selectTile(entry.id)}><img src={`${base}${entry.preview}`} loading="lazy" alt=""/><span>{entry.title}</span></button>)}</div></section></div>}
    {sources&&<div className="scrim" onClick={()=>setSources(false)}><section className="drawer sources" role="dialog" aria-label="Data and sources" onClick={e=>e.stopPropagation()}>
      <div className="drawer-head"><div><span className="eyebrow">PROVENANCE</span><h2>Data & Sources</h2></div><button aria-label="Close sources" onClick={()=>setSources(false)}>×</button></div>
      <h3>Two different views</h3>
      <p><strong>NASA Cinema</strong> presents NASA SVS rendered Perpetual Ocean 2 media. Particle paths, depth styling, and colors are baked into the film. The small globe clip runs about 10 times faster than the full global movie; no exact dates are assigned to clip positions.</p>
      <p><strong>ECCO2 archive</strong> advects particles through global Cube92 3-day mean UVEL and VVEL fields. Its 85 available dates span July 2007 to July 2008. The selected layer is centered at 5 m. The 29 missing spans are interpolated and labeled estimates, not extra observations.</p>
  <p><strong>NASA OSCAR v2</strong> uses daily total surface currents averaged over the top 30 m, on its native 0.25° global grid. It is a satellite-based analysis rather than the ECCO2 model. NASA PO.DAAC distributes OSCAR, and its source metadata names Copernicus altimetry and winds among the inputs. The current backdrop is drawn at screen resolution from numeric velocities; fine streaks add illustrative visual texture, not measured detail. Particle count changes how many tracers are shown, not the resolution or source of the current data. Dense settings draw up to 65k full trails and the remaining particles as moving points. NASA Blue Marble land imagery gives the globe its detailed land surface.</p>
      <p><strong>Fast preview at 4 or 7 model days per second</strong> uses 16 real OSCAR dates eight days apart on the same 0.25° grid and visually interpolates between them. Its 8-bit velocity packing has at most 0.021 m/s error relative to the daily browser fields. Choose 1 or 2 days per second to use every daily field.</p>
      <h3>PACE ocean color layer</h3>
      <p>The optional surface color is numeric apparent visible wavelength (AVW) from PACE OCI Level-3 mapped 8-day composites, in nanometers. Observed shows the original sampled AVW values. Both Reconstructed views use a trailing four-composite window and labeled PACE-based estimates where that window lacks observations; this is a visualization estimate, not a NASA Level-4 product. Smooth mode interpolates adjacent reconstructions across each 8-day interval to synthesize in-between days. This temporal interpolation adds no observations and may not capture changes within the interval. The discrete Reconstructed view holds each composite unchanged until the next one. Its 118 periods span March 2024 to September 2026. With OSCAR, the current date automatically selects the PACE composite containing that date. PACE color never changes the velocity field. The ECCO2 2007–2008 view has no simultaneous PACE observations, so the PACE overlay is unavailable there.</p>
      <p>The animated layer uses 1024 × 512 atlases rendered from numeric fields. A paused desktop view can load the mapped 8640 × 4320 (~4 km) PACE tiles on demand; these show the selected discrete composite. The underlying AVW values are numeric data, not colors extracted from a movie. Click the ocean for the AVW value; in Smooth mode it is a synthetic temporal estimate between the two numeric composites.</p>
      <h3>Original sources</h3>
      <a href="https://svs.gsfc.nasa.gov/5505/" target="_blank" rel="noreferrer">NASA equirectangular animations and downloads</a>
      <a href="https://svs.gsfc.nasa.gov/vis/a000000/a005500/a005505/PCT_flow_map_ALL_noLabels_beauty.html" target="_blank" rel="noreferrer">NASA 70-region picker</a>
      <a href="https://svs.gsfc.nasa.gov/5425/" target="_blank" rel="noreferrer">NASA Perpetual Ocean 2 visualization</a>
      <a href="https://data.nas.nasa.gov/ecco/cs_510/" target="_blank" rel="noreferrer">ECCO2 Cube92 NASA archive</a>
      <a href="https://podaac.jpl.nasa.gov/dataset/oscar_l4_oc_nrt_v2.0" target="_blank" rel="noreferrer">NASA PO.DAAC OSCAR v2 daily currents</a>
      <a href="https://gis.earthdata.nasa.gov/portal/home/item.html?id=26e97ad918144076846924e9f2c20142" target="_blank" rel="noreferrer">NASA Earthdata PACE AVW image service</a>
      <a href="https://ecco-group.org/products.htm" target="_blank" rel="noreferrer">ECCO product descriptions and citation guide</a>
      <a href="https://www.naturalearthdata.com/downloads/10m-physical-vectors/10m-land/" target="_blank" rel="noreferrer">Natural Earth 1:10m land polygons</a>
      <a href="https://svs.gsfc.nasa.gov/4439/" target="_blank" rel="noreferrer">NASA SVS Blue Marble 8K land layer</a>
      {selected&&<a href={selected.sourceUrl} target="_blank" rel="noreferrer">Download selected original regional movie</a>}
      {repoUrl&&<a href={repoUrl} target="_blank" rel="noreferrer">Project source repository</a>}
      <h3>Prepared scene</h3>
      <p>{dataset==='oscar'?'OSCAR daily total u and v, averaged over the top 30 m, on the geographic grid and source dates recorded in the selected manifest.':'ECCO2 native 0.25° latitude/longitude grid, 3-day means; UVEL and VVEL in m/s, THETA in °C at 5 m.'} Missing ocean cells stay masked for particle motion. OSCAR browser fields use 12-bit velocity packing on the original 0.25° grid (at most 0.00123 m/s quantization error); ECCO2 uses float16 gzip. Files have SHA-256 checksums. Snapshots load on demand and future dates are prefetched.</p>
      <a href={`${base}methods.html`} target="_blank" rel="noreferrer">Processing and validation methods</a>
      <a href={dataset==='oscar'?`${oscarBase}manifest.json`:`${base}data/manifest.json`} target="_blank" rel="noreferrer">Selected current manifest and checksums</a>
      <a href={`${base}pace/manifest.json`} target="_blank" rel="noreferrer">PACE observed AVW manifest and checksums</a>
      <a href={`${base}pace/reconstructed/manifest.json`} target="_blank" rel="noreferrer">PACE reconstruction methods and provenance</a>
      <button className="download-config" onClick={exportConfig}>Download scene configuration</button>
      <p className="small-print">Viewer and particle renderer: this project. NASA media and land basemap: NASA’s Scientific Visualization Studio. Current data: {dataset==='oscar'?'Earth & Space Research; NASA PO.DAAC':'ECCO Consortium, ECCO2 Cube92 from NASA NAS'}. PACE OCI AVW: NASA Earthdata. Fallback shoreline: Natural Earth public domain land polygons.</p>
    </section></div>}
  </main>;
}
createRoot(document.getElementById('root')!).render(<App/>);
