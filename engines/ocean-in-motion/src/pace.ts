import * as THREE from 'three';
import {colorForNm} from '../../living-ocean/src/numeric';

export type PaceView='reconstructed'|'observed';
export type PaceFrame={start:string;end:string;path:string;sha256:string;source_file:string;display_image?:string};
export type PaceManifest={kind:'numeric_avw';units:'nm';aggregation:string;grid:{width:number;height:number};source_item:string;frames:PaceFrame[]};
type Reconstruction={kind:'pace_avw_reconstruction';caveat:string;frames:{start:string;end:string;path:string;provenance_path:string;sha256:string;display_image?:string}[]};
const base=`${import.meta.env.BASE_URL}pace/`;

export async function loadPace():Promise<{manifest:PaceManifest;reconstruction:Reconstruction}>{
  const [a,b]=await Promise.all([fetch(`${base}manifest.json`),fetch(`${base}reconstructed/manifest.json`)]);
  if(!a.ok||!b.ok)throw Error(`PACE manifest unavailable (${a.status}, ${b.status})`);
  const manifest=await a.json() as PaceManifest,reconstruction=await b.json() as Reconstruction;
  if(manifest.kind!=='numeric_avw'||reconstruction.kind!=='pace_avw_reconstruction'||manifest.frames.length!==reconstruction.frames.length)
    throw Error('PACE manifests are incompatible');
  return {manifest,reconstruction};
}

export class PaceAtlas {
  private images=new Map<string,Promise<THREE.Texture>>();
  private values=new Map<string,Promise<Uint16Array>>();
  private sources=new Map<number,Promise<Uint8Array>>();
  private land?:Promise<HTMLImageElement>;
  private protectedImages=new Set<string>();
  private loader=new THREE.TextureLoader();
  private disposed=false;
  constructor(readonly manifest:PaceManifest,readonly reconstruction:Reconstruction){}
  private file(index:number,view:PaceView){return view==='observed'?this.manifest.frames[index].path:this.reconstruction.frames[index].path}
  private url(path:string){return `${base}${path.replace(/^\/data\//,'')}`}
  private async data(index:number,view:PaceView):Promise<Uint16Array>{
    const key=`${view}:${index}`,existing=this.values.get(key);if(existing)return existing;
    const task=fetch(this.url(this.file(index,view))).then(async response=>{
      if(!response.ok)throw Error(`PACE grid ${index} failed (${response.status})`);
      const bytes=await response.arrayBuffer(),count=this.manifest.grid.width*this.manifest.grid.height;
      if(bytes.byteLength!==count*2)throw Error('PACE grid length does not match manifest');
      return new Uint16Array(bytes);
    });
    this.values.set(key,task);task.catch(()=>this.values.delete(key));
    while(this.values.size>6)this.values.delete(this.values.keys().next().value!);
    return task;
  }
  private landImage():Promise<HTMLImageElement>{
    if(!this.land){const image=new Image();image.src=`${base}land.png`;this.land=image.decode().then(()=>image)}
    return this.land;
  }
  keepImages(indices:number[],view:PaceView){
    this.protectedImages=new Set(indices.filter(i=>i>=0&&i<this.manifest.frames.length).map(i=>`${view}:${i}`));
    this.trimImages();
  }
  private trimImages(){
    while(this.images.size>8){
      const oldest=[...this.images.keys()].find(key=>!this.protectedImages.has(key));
      if(!oldest)break;
      const task=this.images.get(oldest)!;this.images.delete(oldest);task.then(t=>t.dispose()).catch(()=>{});
    }
  }
  texture(index:number,view:PaceView):Promise<THREE.Texture>{
    const key=`${view}:${index}`,existing=this.images.get(key);if(existing)return existing;
    const display=view==='observed'?this.manifest.frames[index].display_image:this.reconstruction.frames[index].display_image;
    const task=(display?this.loader.loadAsync(this.url(display)).catch(()=>this.renderTexture(index,view)):this.renderTexture(index,view)).then(texture=>{
      texture.colorSpace=THREE.SRGBColorSpace;texture.wrapS=THREE.RepeatWrapping;
      texture.minFilter=THREE.LinearFilter;texture.magFilter=THREE.LinearFilter;
      if(this.disposed)texture.dispose();
      return texture;
    });
    this.images.set(key,task);task.catch(()=>this.images.delete(key));this.trimImages();
    return task;
  }
  private renderTexture(index:number,view:PaceView):Promise<THREE.CanvasTexture>{
    return Promise.all([this.data(index,view),this.landImage()]).then(([values,land])=>{
      const {width,height}=this.manifest.grid,canvas=document.createElement('canvas');canvas.width=width;canvas.height=height;
      const ctx=canvas.getContext('2d')!,image=ctx.createImageData(width,height);
      for(let i=0;i<values.length;i++){
        const value=values[i]&0x7fff;if(!value)continue;
        const [r,g,b]=colorForNm(value/10),p=i*4;
        image.data[p]=r;image.data[p+1]=g;image.data[p+2]=b;image.data[p+3]=255;
      }
      ctx.putImageData(image,0,0);ctx.globalCompositeOperation='destination-out';ctx.drawImage(land,0,0,width,height);
      const texture=new THREE.CanvasTexture(canvas);texture.colorSpace=THREE.SRGBColorSpace;texture.wrapS=THREE.RepeatWrapping;
      texture.minFilter=THREE.LinearFilter;texture.magFilter=THREE.LinearFilter;
      return texture;
    });
  }
  private provenance(index:number):Promise<Uint8Array>{
    const existing=this.sources.get(index);if(existing)return existing;
    const task=fetch(this.url(this.reconstruction.frames[index].provenance_path)).then(async response=>{
      if(!response.ok)throw Error(`PACE provenance ${index} failed (${response.status})`);
      const bytes=new Uint8Array(await response.arrayBuffer());
      if(bytes.length!==this.manifest.grid.width*this.manifest.grid.height)throw Error('PACE provenance grid length mismatch');
      return bytes;
    });
    this.sources.set(index,task);task.catch(()=>this.sources.delete(index));
    while(this.sources.size>4)this.sources.delete(this.sources.keys().next().value!);
    return task;
  }
  async sample(index:number,view:PaceView,lon:number,lat:number):Promise<{nm:number|null;source:string}>{
    const {width,height}=this.manifest.grid,x=Math.max(0,Math.min(width-1,Math.floor((lon+180)/360*width)));
    const y=Math.max(0,Math.min(height-1,Math.floor((90-lat)/180*height))),cell=y*width+x;
    const [values,sources]=await Promise.all([this.data(index,view),view==='reconstructed'?this.provenance(index):Promise.resolve(null)]);
    const value=values[cell]&0x7fff;
    if(!value)return {nm:null,source:'No PACE AVW value at this location'};
    const source=view==='observed'?'Observed PACE 8-day composite':sources?.[cell]===1?'Observed in trailing ~32-day window':'PACE-based reconstruction estimate';
    return {nm:value/10,source};
  }
  async sampleInterpolated(index:number,blend:number,lon:number,lat:number):Promise<{nm:number|null;source:string}>{
    const next=index+1;
    if(blend<=0||next>=this.manifest.frames.length)return this.sample(index,'reconstructed',lon,lat);
    const {width,height}=this.manifest.grid;
    const x=Math.max(0,Math.min(width-1,Math.floor((lon+180)/360*width)));
    const y=Math.max(0,Math.min(height-1,Math.floor((90-lat)/180*height)));
    const cell=y*width+x;
    const [a,b]=await Promise.all([this.data(index,'reconstructed'),this.data(next,'reconstructed')]);
    const first=a[cell]&0x7fff,second=b[cell]&0x7fff;
    if(!first&&!second)return {nm:null,source:'No PACE AVW value in either adjacent reconstruction'};
    if(!first||!second)return {nm:(first||second)/10,source:'One adjacent PACE reconstruction has no AVW here; showing the available estimate'};
    return {nm:(first*(1-blend)+second*blend)/10,source:`Synthetic temporal estimate between ${this.manifest.frames[index].start} and ${this.manifest.frames[next].start} PACE reconstructions`};
  }
  dispose(){this.disposed=true;for(const task of this.images.values())task.then(t=>t.dispose()).catch(()=>{});this.images.clear();this.values.clear();this.sources.clear()}
}
