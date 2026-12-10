import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import featuredMedia from './featured_media.json';
import './style.css';

const $ = id => document.getElementById(id);
const oxides = ['SiO2', 'TiO2', 'Al2O3', 'FeOT', 'MgO', 'CaO', 'Na2O', 'K2O'];
const names = {SiO2:'Silica · SiO₂',TiO2:'Titanium oxide · TiO₂',Al2O3:'Aluminum oxide · Al₂O₃',FeOT:'Total iron as FeO',MgO:'Magnesium oxide · MgO',CaO:'Calcium oxide · CaO',Na2O:'Sodium oxide · Na₂O',K2O:'Potassium oxide · K₂O'};
const colorStops = [new THREE.Color('#347c9d'),new THREE.Color('#d6b869'),new THREE.Color('#dd7050')];
let catalog, terrain, heights, scene, camera, renderer, controls, terrainMesh, heatMesh, markers, routeLine, selectedPoint, selectedMarker, filtered = [], domain = [0,1], spectrumData, imageIndex = {}, photoRequest = 0;
let currentMetric = 'SiO2';
const elementLines = [
  {key:'SiO2',symbol:'Si',species:'Si I',element:'silicon',nm:288.16},
  {key:'Al2O3',symbol:'Al',species:'Al I',element:'aluminum',nm:394.40},
  {key:'CaO',symbol:'Ca',species:'Ca I',element:'calcium',nm:422.67},
  {key:'MgO',symbol:'Mg',species:'Mg II',element:'magnesium',nm:279.55},
  {key:'FeOT',symbol:'Fe',species:'Fe I',element:'iron',nm:404.58},
  {key:'TiO2',symbol:'Ti',species:'Ti II',element:'titanium',nm:334.94},
  {key:'Na2O',symbol:'Na',species:'Na I',element:'sodium',nm:588.99},
  {key:'K2O',symbol:'K',species:'K I',element:'potassium',nm:766.49}
];
let selectedLine = 'SiO2';
const mission = new URLSearchParams(location.search).get('mission') === 'chemcam' ? 'chemcam' : 'supercam';
const dataBase = mission === 'chemcam' ? './data/chemcam/' : './data/';
const spectrumApi = import.meta.env.VITE_MARS_API_BASE || '';
const featuredDefinitions = {
  chemcam: [
    {name:'Elk',sol:992,point:1,metric:'SiO2',title:'Silica-rich Elk',summary:'ChemCam found unusually high silica in finely layered Murray Formation rock near Marias Pass.',evidence:'This observation has a high SiO₂ estimate. The geological setting and interpretation come from the linked mission report; SiO₂ alone does not identify a mineral.',source:'https://www.jpl.nasa.gov/images/pia20175-area-with-silica-rich-target-near-marias-pass-on-mars/'},
    {name:'Buckskin',sol:1053,point:2,metric:'SiO2',title:'Buckskin and silica enrichment',summary:'The Buckskin area helped reveal silica-rich sediment at Marias Pass. A later drill sample contained amorphous silica and tridymite.',evidence:'This ChemCam observation shows elevated SiO₂. The mineral identifications and groundwater context use other measurements described in the paper.',source:'https://agupubs.onlinelibrary.wiley.com/doi/full/10.1002/2017GL073323'},
    {name:'Indianola',sol:938,point:3,metric:'CaO',title:'Boron-bearing vein at Indianola',summary:'Researchers reported boron at the light-toned Indianola vein in the Garden City outcrop, evidence of boron-bearing fluids in Gale crater.',evidence:'The panel shows a calcium-rich vein observation. Boron is not in this atlas’s oxide table; the boron detection is reported in the linked paper, not inferred from CaO.',source:'https://agupubs.onlinelibrary.wiley.com/doi/10.1002/2017GL074480'}
  ],
  supercam: [
    {name:'aegis_0910a',sol:910,point:3,metric:'SiO2',title:'Hydrated silica at AEGIS_0910A',summary:'Researchers combined high-silica LIBS chemistry with infrared absorptions and found a hydrated silica target with chalcedony-like spectral properties.',evidence:'This point’s SiO₂ estimate is visible below. Hydration and the chalcedony comparison come from SuperCam infrared data analyzed in the paper; the plot here is LIBS only.',source:'https://elib.dlr.de/213027/2/Beck_2025_silica.pdf'},
    {name:'chignik',sol:680,point:2,metric:'Al2O3',title:'Aluminum-rich Chignik',summary:'Chignik is one of the unusually aluminum-rich rocks used to investigate intense water-driven alteration in Jezero crater.',evidence:'This observation has high Al₂O₃. The paper’s clay mineral interpretation draws on multiple SuperCam modes and imagery, beyond the LIBS plot here.',source:'https://doi.org/10.1038/s43247-024-01837-2'},
    {name:'rainbow_curve',sol:777,point:1,metric:'Al2O3',title:'Aluminum-rich Rainbow Curve',summary:'Rainbow Curve is another aluminum-rich rock in the study of extensive aqueous alteration at Jezero crater.',evidence:'This observation has high Al₂O₃. The alteration interpretation is from the linked multi-instrument study, not an automatic mineral identification from this oxide estimate.',source:'https://doi.org/10.1038/s43247-024-01837-2'}
  ]
};
let featured = [];

function colorAt(t) { t=Math.max(0,Math.min(1,t)); return t<.5 ? colorStops[0].clone().lerp(colorStops[1],t*2) : colorStops[1].clone().lerp(colorStops[2],(t-.5)*2); }
function percentile(sorted,p){return sorted[Math.max(0,Math.min(sorted.length-1,Math.floor((sorted.length-1)*p)))];}
function sampleHeight(x,y){const col=Math.max(0,Math.min(terrain.width-1,Math.round(x/terrain.stride)));const row=Math.max(0,Math.min(terrain.height-1,Math.round(y/terrain.stride)));return heights[row*terrain.width+col]/65535*76;}
function world(x,y,lift=0){return new THREE.Vector3(x/terrain.stride-terrain.width/2,sampleHeight(x,y)+lift,y/terrain.stride-terrain.height/2);}

function initScene(){
  scene=new THREE.Scene();scene.background=new THREE.Color('#211b1c');
  const host=$('viewport'); camera=new THREE.PerspectiveCamera(45,host.clientWidth/host.clientHeight,.5,5000);
  renderer=new THREE.WebGLRenderer({antialias:true});renderer.setPixelRatio(Math.min(devicePixelRatio,2));renderer.setSize(host.clientWidth,host.clientHeight);host.appendChild(renderer.domElement);
  controls=new OrbitControls(camera,renderer.domElement);controls.enableDamping=true;controls.dampingFactor=.08;controls.maxPolarAngle=Math.PI*.48;controls.minDistance=40;controls.maxDistance=2800;
  const geometry=new THREE.PlaneGeometry(terrain.width,terrain.height,185,72);geometry.rotateX(-Math.PI/2);
  const p=geometry.attributes.position;for(let i=0;i<p.count;i++){const x=(p.getX(i)+terrain.width/2)*terrain.stride;const y=(p.getZ(i)+terrain.height/2)*terrain.stride;p.setY(i,sampleHeight(x,y));}p.needsUpdate=true;geometry.computeVertexNormals();
  const texture=new THREE.TextureLoader().load(dataBase+'relief.jpg');texture.colorSpace=THREE.SRGBColorSpace;
  terrainMesh=new THREE.Mesh(geometry,new THREE.MeshBasicMaterial({map:texture,side:THREE.DoubleSide}));scene.add(terrainMesh);
  const heatCanvas=document.createElement('canvas');heatCanvas.width=terrain.width;heatCanvas.height=terrain.height;
  const heatTexture=new THREE.CanvasTexture(heatCanvas);heatTexture.colorSpace=THREE.SRGBColorSpace;
  heatMesh=new THREE.Mesh(geometry.clone(),new THREE.MeshBasicMaterial({map:heatTexture,transparent:true,opacity:.75,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1}));
  const hp=heatMesh.geometry.attributes.position;for(let i=0;i<hp.count;i++)hp.setY(i,hp.getY(i)+.8);hp.needsUpdate=true;scene.add(heatMesh);heatMesh.userData={canvas:heatCanvas,texture:heatTexture};
  const path=catalog.route.map(v=>world(v[0],v[1],3));const pathGeo=new THREE.BufferGeometry().setFromPoints(path);
  routeLine=new THREE.Line(pathGeo,new THREE.LineBasicMaterial({color:'#f4d4b7',transparent:true,opacity:.8}));scene.add(routeLine);
  const bounds=new THREE.Box3().setFromPoints(catalog.points.map(p=>world(p.x,p.y)));
  const center=bounds.getCenter(new THREE.Vector3());const size=bounds.getSize(new THREE.Vector3());
  const span=Math.max(size.x,size.z,120);camera.position.set(center.x+span*.8,span*.95+120,center.z+span*1.1);controls.target.copy(center);controls.update();
  $('reset').onclick=()=>{camera.position.set(center.x+span*.8,span*.95+120,center.z+span*1.1);controls.target.copy(center);controls.update()};
  let pointerDown=null;renderer.domElement.addEventListener('pointerdown',event=>{pointerDown=[event.clientX,event.clientY]});
  renderer.domElement.addEventListener('pointerup',event=>{if(pointerDown && Math.hypot(event.clientX-pointerDown[0],event.clientY-pointerDown[1])<5)pick(event);pointerDown=null});
  new ResizeObserver(()=>{const w=host.clientWidth,h=host.clientHeight;camera.aspect=w/h;camera.updateProjectionMatrix();renderer.setSize(w,h)}).observe(host);
  function animate(){requestAnimationFrame(animate);controls.update();renderer.render(scene,camera);positionFeaturedPins()}animate();
}

function initFeatured(){
  featured=featuredDefinitions[mission].map(item=>{
    const matches=catalog.points.filter(p=>p.name.toLowerCase()===item.name.toLowerCase() && p.sol===item.sol && p.point===item.point && Number.isFinite(p.oxides[item.metric]));
    matches.sort((a,b)=>b.oxides[item.metric]-a.oxides[item.metric]);
    if(!matches.length)throw new Error(`Featured target missing from PDS catalog: ${item.name}`);
    return {...item,observation:matches[0]};
  });
  const list=$('featuredList'),pins=$('featuredPins');list.replaceChildren();pins.replaceChildren();
  for(const item of featured){
    const card=document.createElement('button');card.className='featured-card';card.innerHTML=`<span>SOL ${item.sol} · ${item.observation.oxides[item.metric].toFixed(1)} WT% ${item.metric==='SiO2'?'SiO₂':item.metric==='Al2O3'?'Al₂O₃':'CaO'}</span><strong>${item.title}</strong><small>${item.name.replaceAll('_',' ')} · point ${item.point}</small>`;card.onclick=()=>openFeatured(item);list.append(card);item.card=card;
    const pin=document.createElement('button');pin.className='featured-pin';pin.type='button';pin.textContent=item.name.replaceAll('_',' ');pin.title=`${item.title} · sol ${item.sol}`;pin.onclick=()=>openFeatured(item);pins.append(pin);item.pin=pin;
  }
}

function positionFeaturedPins(){
  if(!camera)return;
  const host=$('viewport'),w=host.clientWidth,h=host.clientHeight;
  for(const item of featured){
    const p=item.observation,v=world(p.x,p.y,12).project(camera);
    const visible=item.visible && v.z>=-1 && v.z<=1 && v.x>=-0.93 && v.x<=0.93 && v.y>=-0.88 && v.y<=0.88;
    item.pin.hidden=!visible;
    if(visible){item.pin.style.left=`${(v.x+1)*w/2}px`;item.pin.style.top=`${(1-v.y)*h/2}px`;}
  }
}

function openFeatured(item){
  $('search').value='';$('sol').value=Math.max(+$('sol').value,item.sol);update();
  focusPoint(item.observation);selectPoint(item.observation);
}

function renderLineGuide(){
  const host=$('lineGuide');host.replaceChildren();
  for(const line of elementLines){
    const button=document.createElement('button');button.type='button';button.className='line-chip';button.classList.toggle('active',line.key===selectedLine);
    button.innerHTML=`<b>${line.symbol}</b><span>${line.nm.toFixed(2)} nm</span>`;
    button.title=`${line.species} reference emission line`;
    button.onclick=()=>{selectedLine=line.key;renderLineGuide();if(spectrumData)drawSpectrum(spectrumData)};
    host.append(button);
  }
  const line=elementLines.find(item=>item.key===selectedLine);
  $('lineReading').textContent=`${line.species} · ${line.nm.toFixed(2)} nm: a reference line for ${line.element}. Related oxide estimate: ${line.key}.`;
}

function normalizedTarget(value){return value.toLowerCase().replace(/[^a-z0-9]/g,'')}

function imageForPoint(p){
  const sequence=p.id.match(mission==='chemcam'?/ccam\d{5}/i:/scam\d{5}/i)?.[0]?.toLowerCase();
  const candidates=imageIndex[`${p.sol}:${sequence}`] || [];
  const name=normalizedTarget(p.name);
  const exact=candidates.filter(item=>normalizedTarget(item.target)===name);
  if(exact.length)return {url:exact[0].url,match:'Target and observation sequence match'};
  const shortened=candidates.filter(item=>{const target=normalizedTarget(item.target);return target.length>=4 && (name.startsWith(target)||target.startsWith(name))});
  if(shortened.length===1)return {url:shortened[0].url,match:'Target and observation sequence match'};
  if(candidates.length===1 && (!candidates[0].target || p.name==='Unquantified LIBS target'))return {url:candidates[0].url,match:'Observation sequence match; target label unavailable'};
  const featured=featuredMedia[mission][p.name];
  if(featured && featured.label.toLowerCase().includes(`sol ${p.sol}`))return {url:featured.source,match:'Target and sol match'};
  return null;
}

function showPhoto(p){
  const request=++photoRequest,media=imageForPoint(p),figure=$('targetImage'),photo=$('targetPhoto'),source=$('targetImageSource');
  const state=$('photoState');figure.hidden=false;photo.hidden=true;photo.removeAttribute('src');
  if(!media){state.textContent='No target-matched RMI mosaic is indexed for this observation.';state.hidden=false;$('targetImageLink').hidden=true;source.hidden=true;$('targetImageCaption').textContent='NASA PDS image index';return;}
  state.textContent='Loading RMI mosaic from NASA PDS…';state.hidden=false;$('targetImageLink').hidden=false;source.hidden=false;
  $('targetImageLink').href=media.url;source.href=media.url;
  $('targetImageCaption').textContent=`${mission==='chemcam'?'ChemCam':'SuperCam'} RMI · ${media.match}`;
  photo.alt=`${p.name} RMI mosaic, sol ${p.sol}`;photo.loading='eager';
  photo.onload=()=>{if(request!==photoRequest)return;photo.hidden=false;state.hidden=true};
  photo.onerror=()=>{if(request===photoRequest)state.textContent='RMI mosaic could not be loaded from NASA PDS.'};
  photo.src=media.url;
}

function update(){
  const sol=+$('sol').value, query=$('search').value.trim().toLowerCase();$('solValue').textContent=sol;
  filtered=catalog.points.filter(p=>p.sol<=sol && (!query || p.name.toLowerCase().includes(query) || String(p.sol).includes(query)));
  for(const item of featured){item.visible=filtered.some(p=>p.id===item.observation.id);item.card.classList.toggle('active',selectedPoint?.id===item.observation.id)}
  if(selectedMarker)selectedMarker.visible=filtered.some(p=>p.id===selectedPoint?.id);
  $('visibleCount').textContent=filtered.length.toLocaleString();
  const results=$('results');results.replaceChildren();if(query){for(const p of filtered.slice(0,12)){const button=document.createElement('button');button.textContent=`Sol ${p.sol} · ${p.name} · point ${p.point}`;button.onclick=()=>{selectPoint(p);focusPoint(p)};results.append(button)}if(filtered.length>12){const more=document.createElement('small');more.textContent=`${(filtered.length-12).toLocaleString()} more points on the map`;results.append(more)}}
  const values=catalog.points.map(p=>p.oxides[currentMetric]).filter(v=>Number.isFinite(v)).sort((a,b)=>a-b);
  domain=[percentile(values,.05),percentile(values,.95)];$('low').textContent=domain[0].toFixed(1)+' wt%';$('high').textContent=domain[1].toFixed(1)+' wt%';
  if(markers){scene.remove(markers);markers.geometry.dispose();markers.material.dispose()}
  const pos=new Float32Array(filtered.length*3),cols=new Float32Array(filtered.length*3);
  filtered.forEach((p,i)=>{const v=world(p.x,p.y,5);pos.set([v.x,v.y,v.z],i*3);const value=p.oxides[currentMetric];const color=Number.isFinite(value)?colorAt((value-domain[0])/(domain[1]-domain[0])):new THREE.Color('#7d7773');cols.set(color.toArray(),i*3)});
  const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.BufferAttribute(pos,3));geo.setAttribute('color',new THREE.BufferAttribute(cols,3));
  markers=new THREE.Points(geo,new THREE.PointsMaterial({size:5,vertexColors:true,sizeAttenuation:false,transparent:true,opacity:.9,depthTest:false}));markers.visible=$('points').checked;scene.add(markers);
  routeLine.visible=$('path').checked;heatMesh.visible=$('heat').checked;
  let lo=0,hi=catalog.route.length;while(lo<hi){const mid=(lo+hi)>>1;if(catalog.route[mid][2]<=sol)lo=mid+1;else hi=mid}routeLine.geometry.setDrawRange(0,lo);
  drawHeat();
}

function focusPoint(p){const target=world(p.x,p.y,5);controls.target.copy(target);camera.position.copy(target.clone().add(new THREE.Vector3(95,125,135)));controls.update()}

function drawHeat(){
  const {canvas,texture}=heatMesh.userData,ctx=canvas.getContext('2d');ctx.clearRect(0,0,canvas.width,canvas.height);
  for(const p of filtered){const value=p.oxides[currentMetric];if(!Number.isFinite(value))continue;const c=colorAt((value-domain[0])/(domain[1]-domain[0]));const x=p.x/terrain.stride,y=p.y/terrain.stride;
    const g=ctx.createRadialGradient(x,y,0,x,y,8);g.addColorStop(0,`rgba(${Math.round(c.r*255)},${Math.round(c.g*255)},${Math.round(c.b*255)},0.24)`);g.addColorStop(1,'rgba(0,0,0,0)');ctx.fillStyle=g;ctx.fillRect(x-8,y-8,16,16);
  }texture.needsUpdate=true;
}

function pick(event){
  if(!markers?.visible)return;
  const rect=renderer.domElement.getBoundingClientRect(),positions=markers.geometry.attributes.position,v=new THREE.Vector3();
  let nearest=-1,best=18*18;
  for(let i=0;i<positions.count;i++){
    v.fromBufferAttribute(positions,i).project(camera);
    if(v.z<-1||v.z>1)continue;
    const dx=(v.x+1)*.5*rect.width+rect.left-event.clientX;
    const dy=(1-v.y)*.5*rect.height+rect.top-event.clientY;
    const d=dx*dx+dy*dy;if(d<best){best=d;nearest=i}
  }
  if(nearest>=0)selectPoint(filtered[nearest]);
}
function composition(p){$('composition').innerHTML=p.chemistry_status==='no PDS MOC estimate'?'<p class="accuracy">No oxide estimate is available in the released composition table for this spectrum.</p>':oxides.map(k=>{const v=p.oxides[k];return `<div class="comp"><span>${k.replace('2','₂').replace('3','₃')}</span><div class="bar"><i style="width:${v==null?0:Math.min(100,v/80*100)}%"></i></div><b>${v==null?'—':v.toFixed(1)}</b></div>`}).join('')}
async function selectPoint(p){
  selectedPoint=p;$('empty').hidden=true;$('selected').hidden=false;$('targetSol').textContent=`SOL ${p.sol}`;$('pointNumber').textContent=`POINT ${p.point}`;$('targetName').textContent=p.name;
  const finding=featured.find(item=>item.name.toLowerCase()===p.name.toLowerCase() && item.sol===p.sol);
  $('finding').hidden=!finding;
  if(finding){$('findingTitle').textContent=finding.title;$('findingText').textContent=finding.summary;$('findingEvidence').textContent=finding.evidence;$('findingSource').href=finding.source;}
  showPhoto(p);
  selectedLine=finding?.metric || currentMetric;renderLineGuide();spectrumData=null;
  for(const item of featured)item.card.classList.toggle('active',item.observation.id===p.id);
  if(selectedMarker)scene.remove(selectedMarker);
  selectedMarker=new THREE.Group();const marker=new THREE.Mesh(new THREE.SphereGeometry(2.5,12,10),new THREE.MeshBasicMaterial({color:'#fff4cf',depthTest:false}));
  const ring=new THREE.Mesh(new THREE.TorusGeometry(6,.9,8,32),new THREE.MeshBasicMaterial({color:'#f5b372',depthTest:false}));ring.rotation.x=Math.PI/2;selectedMarker.add(marker,ring);selectedMarker.position.copy(world(p.x,p.y,9));scene.add(selectedMarker);
  $('coords').textContent=`Rover at ${p.lat?.toFixed(5) ?? '—'}° N, ${p.lon?.toFixed(5) ?? '—'}° E · laser range ${p.distance_m?.toFixed(2) ?? '—'} m`;
  const gapSols=p.rover_sclk_delta/88775;
  $('locationNote').textContent=`Marker location uses the nearest archived rover position${gapSols>1?` (${gapSols.toFixed(1)} sols from this observation)`:''}; the exact laser spot is not surveyed here.`;
  const neighbors=catalog.points.filter(q=>q.sol===p.sol && Math.abs(q.x-p.x)<2 && Math.abs(q.y-p.y)<2);
  const nearby=$('nearby');nearby.replaceChildren();neighbors.forEach(q=>nearby.add(new Option(`${q.name} · point ${q.point}`,q.id)));nearby.value=p.id;
  nearby.onchange=()=>selectPoint(neighbors.find(q=>q.id===nearby.value));
  composition(p);$('sourceLink').href=p.spectra_url;$('sourceLink').textContent=`Open original PDS ${mission==='chemcam'?'CSV':'FITS'} ↗`;$('shot').innerHTML='<option value="mean">Mean spectrum</option>';$('spectraState').textContent='Loading spectrum…';$('spectrum').innerHTML='';
  try{await loadSpectrum('mean')}catch(e){$('spectraState').textContent='Spectrum unavailable locally';$('spectrum').innerHTML='';console.error(e)}
}
async function loadSpectrum(shot){if(!selectedPoint)return;const id=selectedPoint.id;const query=spectrumApi?new URLSearchParams({mission,source:selectedPoint.spectra_url,shot}):new URLSearchParams({id,shot});const res=await fetch(`${spectrumApi}/api/spectrum?${query}`);if(!res.ok)throw new Error(await res.text());const data=await res.json();if(selectedPoint?.id!==id)return;spectrumData=data;$('spectraState').textContent=`${data.count} laser shots · ${data.wavelength.length} plotted wavelengths`;
  if($('shot').options.length===1)for(let i=0;i<data.count;i++)$('shot').add(new Option(`Shot ${i+1}`,String(i)));
  $('shot').value=shot;drawSpectrum(data);
}
function drawSpectrum(data){const x=data.wavelength,y=data.intensity;if(!x.length)return;const ymin=Math.min(...y),ymax=Math.max(...y),xmin=x[0],xmax=x[x.length-1],scale=(v,a,b)=>b===a?0:(v-a)/(b-a);let d='';for(let i=0;i<x.length;i++)d+=(i && x[i]-x[i-1]<5?'L':'M')+(24+scale(x[i],xmin,xmax)*324).toFixed(1)+','+(160-scale(y[i],ymin,ymax)*136).toFixed(1);const line=elementLines.find(item=>item.key===selectedLine),lineX=24+scale(line.nm,xmin,xmax)*324;const overlay=line.nm>=xmin&&line.nm<=xmax?`<line class="reference-line" x1="${lineX.toFixed(1)}" y1="23" x2="${lineX.toFixed(1)}" y2="160"/><text class="reference-label" x="${Math.min(293,lineX+4).toFixed(1)}" y="18">${line.symbol} ${line.nm.toFixed(2)} nm</text>`:'';$('spectrum').innerHTML=`<line x1="24" y1="160" x2="348" y2="160"/><line x1="24" y1="24" x2="24" y2="160"/><path d="${d}"/>${overlay}<text x="24" y="178">${xmin.toFixed(0)}</text><text x="318" y="178">${xmax.toFixed(0)}</text>`;}

async function main(){
  const [cat,met,bin,images]=await Promise.all([fetch(dataBase+'catalog.json').then(r=>r.json()),fetch(dataBase+'terrain.json').then(r=>r.json()),fetch(dataBase+'terrain.bin').then(r=>r.arrayBuffer()),fetch(dataBase+'rmi-images.json').then(r=>r.ok?r.json():{}).catch(()=>({}))]);catalog=cat;terrain=met;heights=new Uint16Array(bin);imageIndex=images;if(heights.length!==terrain.width*terrain.height)throw new Error('Terrain dimensions do not match');
  $('mission').value=mission;$('mission').onchange=e=>{location.search=e.target.value==='chemcam'?'?mission=chemcam':''};
  const isChem=mission==='chemcam';$('subtitle').textContent=isChem?'ChemCam · Gale Crater':'SuperCam · Jezero Crater';$('mapname').textContent=isChem?'GALE CRATER':'JEZERO CRATER';$('intro').textContent=`Follow ${isChem?'Curiosity':'Perseverance'} across real Martian terrain. Select a laser observation to inspect its measured light and estimated chemistry.`;
  $('instrumentSource').href=isChem?'https://pds-geosciences.wustl.edu/missions/msl/chemcam.htm':'https://pds-geosciences.wustl.edu/missions/mars2020/supercam.htm';$('placesSource').href=isChem?'https://pds.nasa.gov/ds-view/pds/viewBundle.jsp?identifier=urn%3Anasa%3Apds%3Amsl_places':'https://pds-geosciences.wustl.edu/missions/mars2020/places.htm';
  $('metric').innerHTML=oxides.map(k=>`<option value="${k}">${names[k]}</option>`).join('');$('sol').max=Math.max(...catalog.points.map(p=>p.sol));$('sol').value=$('sol').max;$('totalCount').textContent=catalog.points.length.toLocaleString();$('status').textContent=`${catalog.points.length.toLocaleString()} PDS spectra loaded`;
  const photoState=document.createElement('p');photoState.id='photoState';$('targetImage').prepend(photoState);
  initFeatured();initScene();update();$('metric').onchange=e=>{currentMetric=e.target.value;update()};$('sol').oninput=update;$('search').oninput=update;for(const id of ['heat','points','path'])$(id).onchange=update;$('shot').onchange=e=>loadSpectrum(e.target.value).catch(err=>{$('spectraState').textContent='Spectrum unavailable';console.error(err)});
}
main().catch(e=>{$('status').textContent=`Could not load map: ${e.message}`;console.error(e)});
