const PDS = 'pds-geosciences.wustl.edu';
const PATHS = {
  supercam: '/m2020/urn-nasa-pds-mars2020_supercam/data_calibrated_spectra/',
  chemcam: '/msl/msl-m-chemcam-libs-4_5-rdr-v1/mslccm_1xxx/data/'
};
const cors = {'access-control-allow-origin':'*','access-control-allow-methods':'GET, OPTIONS','access-control-allow-headers':'Content-Type'};
const ascii = new TextDecoder('ascii');
const block = n => Math.ceil(n / 2880) * 2880;
const json = (body,status=200) => new Response(JSON.stringify(body),{status,headers:{'content-type':'application/json; charset=utf-8','cache-control':status===200?'public, max-age=86400':'no-store',...cors}});

function header(data, start) {
  const values={};let at=start;
  while(at+80<=data.byteLength){
    const card=ascii.decode(new Uint8Array(data,at,80));at+=80;
    const key=card.slice(0,8).trim();
    if(key==='END')return {values,dataAt:block(at)};
    if(card[8]!=='=')continue;
    const raw=card.slice(10).split('/')[0].trim();
    values[key]=raw.startsWith("'")?raw.slice(1,raw.lastIndexOf("'")).trim():raw;
  }
  throw new Error('Invalid FITS header');
}

function sections(data){
  const result={};let at=0;
  while(at<data.byteLength){
    const h=header(data,at),v=h.values,axes=Number(v.NAXIS||0);let bytes=0;
    if(v.XTENSION==='BINTABLE')bytes=Number(v.NAXIS1)*Number(v.NAXIS2)+Number(v.PCOUNT||0);
    else if(axes){bytes=Math.abs(Number(v.BITPIX||0))/8;for(let i=1;i<=axes;i++)bytes*=Number(v[`NAXIS${i}`]||0);bytes=(bytes+Number(v.PCOUNT||0))*Number(v.GCOUNT||1)}
    if(v.EXTNAME)result[v.EXTNAME.toUpperCase()]=h;
    const next=h.dataAt+block(bytes);if(next<=at)throw new Error('Invalid FITS section length');at=next;
  }
  return result;
}

function fields(h){
  const out=[];let offset=0;
  for(let i=1;i<=Number(h.values.TFIELDS);i++){
    const form=String(h.values[`TFORM${i}`]).match(/^(\d*)([A-Z])/);
    if(!form)throw new Error('Unsupported FITS column');
    const repeat=Number(form[1]||1),kind=form[2],width={A:1,B:1,I:2,J:4,K:8,E:4,D:8}[kind];
    if(!width)throw new Error(`Unsupported FITS type ${kind}`);
    out.push({name:String(h.values[`TTYPE${i}`]).trim(),offset,kind});offset+=repeat*width;
  }
  return out;
}

function column(data,h,field){
  const view=new DataView(data),rows=Number(h.values.NAXIS2),step=Number(h.values.NAXIS1),out=new Array(rows);
  for(let i=0;i<rows;i++){
    const at=h.dataAt+i*step+field.offset;
    out[i]=field.kind==='E'?view.getFloat32(at,false):field.kind==='D'?view.getFloat64(at,false):field.kind==='J'?view.getInt32(at,false):field.kind==='I'?view.getInt16(at,false):view.getUint8(at);
  }
  return out;
}

function finish(wave,intensity,count){
  const valid=[];for(let i=0;i<wave.length;i++)if(Number.isFinite(wave[i])&&wave[i]>0&&Number.isFinite(intensity[i]))valid.push(i);
  const stride=Math.max(1,Math.floor(valid.length/1800)),wavelength=[],signal=[];
  for(let j=0;j<valid.length;j+=stride){const i=valid[j];wavelength.push(Math.round(wave[i]*1000)/1000);signal.push(Math.round(intensity[i]*1000)/1000)}
  return {wavelength,intensity:signal,count};
}

function supercam(data,shot){
  const h=sections(data),wave=h.WAVELENGTH,stats=h.STATISTICS,spectra=h.SPECTRA;
  if(!wave||!stats||!spectra)throw new Error('SuperCam FITS tables are missing');
  const wavelengths=fields(wave).find(x=>x.name==='Wavelength');
  const shots=fields(spectra).filter(x=>/^Spectrum\d+$/.test(x.name));
  const selected=shot==='mean'?fields(stats).find(x=>x.name==='Mean'):shots.find(x=>x.name===`Spectrum${Number(shot)}`);
  if(!wavelengths||!selected)throw new Error('Shot or wavelength column unavailable');
  return finish(column(data,wave,wavelengths),column(data,shot==='mean'?stats:spectra,selected),shots.length);
}

function chemcam(csv,shot){
  const wavelength=[],signal=[];let count=0;
  for(const line of csv.split(/\r?\n/)){
    if(!line||line[0]==='#')continue;
    const values=line.split(',').map(Number);if(!count)count=values.length-1;
    if(shot!=='mean'&&Number(shot)>=count)throw new Error('Shot index out of range');
    wavelength.push(values[0]);signal.push(shot==='mean'?values.slice(1).reduce((a,b)=>a+b,0)/count:values[Number(shot)+1]);
  }
  if(!count)throw new Error('ChemCam CSV has no spectra');
  return finish(wavelength,signal,count);
}

export default {async fetch(request){
  if(request.method==='OPTIONS')return new Response(null,{status:204,headers:cors});
  const url=new URL(request.url);
  if(url.pathname==='/')return new Response('Mars Laser Atlas spectrum service',{headers:{'content-type':'text/plain; charset=utf-8'}});
  if(url.pathname!=='/api/spectrum'||request.method!=='GET')return json({error:'Not found'},404);
  try{
    const mission=url.searchParams.get('mission'),source=new URL(url.searchParams.get('source')||''),shot=url.searchParams.get('shot')||'mean';
    if(!Object.hasOwn(PATHS,mission)||source.protocol!=='https:'||source.hostname!==PDS||!source.pathname.startsWith(PATHS[mission])||!source.pathname.endsWith(mission==='chemcam'?'.csv':'.fits')||source.search||source.hash||!(shot==='mean'||/^(0|[1-9]\d{0,2})$/.test(shot)))return json({error:'Invalid spectrum request'},400);
    const response=await fetch(source.toString());if(!response.ok)return json({error:`PDS returned HTTP ${response.status}`},502);
    if(Number(response.headers.get('content-length')||0)>12_000_000)return json({error:'Spectrum file exceeds service limit'},502);
    const result=mission==='chemcam'?chemcam(await response.text(),shot):supercam(await response.arrayBuffer(),shot);
    return json({...result,source:source.toString()});
  }catch(error){return json({error:String(error?.message||error)},502)}
}};
