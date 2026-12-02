import * as THREE from 'three';

export interface Manifest {
  schema: number;
  status: 'ready' | 'awaiting-source-data';
  message?: string;
  source: string;
  sourceUrl: string;
  averaging_period?: {duration:string;time_label:string;source:string}|null;
  visualization?: {flow_map:string;speed_map?:string};
  gaps?: {from:string;to:string;days:number}[];
  grid?: {width:number;height:number;lon0:number;lat0:number;dlon:number;dlat:number};
  encoding?: {type:string;max_absolute_error?:Record<string,number>};
  snapshots: {time:string;file:string;sha256:string;ocean_cells:number;flow_map?:{file:string;sha256:string;method:string};speed_map?:{file:string;sha256:string;method:string};source_fields:Record<string,{units:string;depth_value:number;depth_units:string;time:string}>}[];
  assetBase?: string;
}

const base = (import.meta.env.VITE_DATA_BASE_URL || `${import.meta.env.BASE_URL}data/`).replace(/\/?$/, '/');
const east12=Array.from({length:4095},(_,i)=>THREE.DataUtils.toHalfFloat(i*10/4094-5));
const north12=Array.from({length:4096},(_,i)=>THREE.DataUtils.toHalfFloat(i*10/4095-5));
const east8=Array.from({length:255},(_,i)=>THREE.DataUtils.toHalfFloat(i*10/254-5));
const north8=Array.from({length:256},(_,i)=>THREE.DataUtils.toHalfFloat(i*10/255-5));
const validHalf=THREE.DataUtils.toHalfFloat(1);

export async function loadManifest(datasetBase=base):Promise<Manifest> {
  const assetBase=datasetBase.replace(/\/?$/, '/');
  const response = await fetch(`${assetBase}manifest.json`);
  if (!response.ok) throw Error(`Manifest request failed (${response.status})`);
  const manifest = await response.json() as Manifest;
  if (manifest.schema !== 1) throw Error('Unsupported manifest schema');
  manifest.assetBase=assetBase;
  return manifest;
}

export class SnapshotCache {
  private entries = new Map<number, Promise<THREE.DataTexture>>();
  private ready = new Map<number, THREE.DataTexture>();
  private disposed = false;
  constructor(private manifest:Manifest) {}
  get(index:number):Promise<THREE.DataTexture> {
    if(this.disposed)return Promise.reject(new Error('Snapshot cache disposed'));
    const existing = this.entries.get(index);
    if (existing) return existing;
    const task = this.fetch(index).then(texture=>{if(this.disposed){texture.dispose();throw Error('Snapshot cache disposed')}return texture});
    this.entries.set(index, task);
    task.then(texture=>{if(this.entries.get(index)===task)this.ready.set(index,texture)}).catch(()=>{});
    task.catch(() => this.entries.delete(index));
    // Retain the active pair and up to four future dates for smoother playback.
    while (this.entries.size > 7) {
      const oldest = this.entries.keys().next().value!;
      if (oldest === index) break;
      const old=this.entries.get(oldest)!;
      this.entries.delete(oldest);
      this.ready.delete(oldest);
      old.then(texture=>texture.dispose()).catch(()=>{});
    }
    return task;
  }
  peek(index:number):THREE.DataTexture|undefined{return this.ready.get(index)}
  dispose(){this.disposed=true;for(const task of this.entries.values())task.then(texture=>texture.dispose()).catch(()=>{});this.entries.clear();this.ready.clear();}
  private async fetch(index:number):Promise<THREE.DataTexture> {
    const snapshot=this.manifest.snapshots[index], grid=this.manifest.grid!;
    const response=await fetch(`${this.manifest.assetBase||base}${snapshot.file}`);
    if(!response.ok) throw Error(`Snapshot ${index} failed (${response.status})`);
    const encoding=this.manifest.encoding?.type;
    const packed=encoding==='float16-gzip';
    const compact=encoding==='velocity12-gzip';
    const fast=encoding==='velocity8-gzip';
    const download=await response.arrayBuffer();
    const buffer=packed||compact||fast?await new Response(new Blob([download]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer():download;
    const cellCount=grid.width*grid.height;
    if(buffer.byteLength!==cellCount*(fast?2:compact?3:packed?8:16)) throw Error('Snapshot length does not match manifest');
    let values:Uint16Array|Float32Array;
    if(fast){
      const bytes=new Uint8Array(buffer),decoded=new Uint16Array(cellCount*4);
      for(let i=0,p=0;i<cellCount;i++,p+=2){
        if(bytes[p]!==255){const out=i*4;decoded[out]=east8[bytes[p]];decoded[out+1]=north8[bytes[p+1]];decoded[out+3]=validHalf;}
      }
      values=decoded;
    }else if(compact){
      const bytes=new Uint8Array(buffer),decoded=new Uint16Array(cellCount*4);
      for(let i=0,p=0;i<cellCount;i++,p+=3){
        const u=bytes[p]|((bytes[p+1]&15)<<8),v=(bytes[p+1]>>4)|(bytes[p+2]<<4),out=i*4;
        if(u!==4095){decoded[out]=east12[u];decoded[out+1]=north12[v];decoded[out+3]=validHalf;}
      }
      values=decoded;
    }else values=packed?new Uint16Array(buffer):new Float32Array(buffer);
    const texture=new THREE.DataTexture(values,grid.width,grid.height,THREE.RGBAFormat,packed||compact||fast?THREE.HalfFloatType:THREE.FloatType);
    texture.magFilter=THREE.NearestFilter;
    texture.minFilter=THREE.NearestFilter;
    texture.wrapS=grid.width*grid.dlon>359?THREE.RepeatWrapping:THREE.ClampToEdgeWrapping;
    texture.wrapT=THREE.ClampToEdgeWrapping;
    texture.flipY=false;
    texture.generateMipmaps=false;
    texture.needsUpdate=true;
    return texture;
  }
}

const snapshotTimes=new WeakMap<Manifest,number[]>();
const missingPairs=new WeakMap<Manifest,Set<number>>();

export function modelTimes(manifest:Manifest):number[] {
  let times=snapshotTimes.get(manifest);
  if(!times){times=manifest.snapshots.map(s=>new Date(s.time).valueOf());snapshotTimes.set(manifest,times);}
  return times;
}

function gaps(manifest:Manifest):Set<number> {
  let pairs=missingPairs.get(manifest);
  if(!pairs){
    const listed=new Set((manifest.gaps||[]).map(g=>`${g.from}|${g.to}`));
    pairs=new Set<number>();
    for(let i=0;i<manifest.snapshots.length-1;i++){
      if(listed.has(`${manifest.snapshots[i].time}|${manifest.snapshots[i+1].time}`))pairs.add(i);
    }
    missingPairs.set(manifest,pairs);
  }
  return pairs;
}

export function gapAt(manifest:Manifest,value:number):[number,number]|null {
  const times=modelTimes(manifest),[left]=timePair(manifest,value);
  return left<times.length-1&&gaps(manifest).has(left)&&value>times[left]&&value<times[left+1]
    ?[times[left],times[left+1]]:null;
}

export function timePair(manifest:Manifest, value:number):[number,number,number] {
  const times=modelTimes(manifest);
  if(times.length===1) return [0,0,0];
  const t=Math.max(times[0],Math.min(times[times.length-1],value));
  if(t>=times[times.length-1])return [times.length-1,times.length-1,0];
  let left=0,right=times.length-1;
  while(left+1<right){const mid=(left+right)>>1;if(t>=times[mid])left=mid;else right=mid;}
  return [left,left+1,(t-times[left])/(times[left+1]-times[left])];
}
