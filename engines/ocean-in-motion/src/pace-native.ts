import {colorForNm,type DataView} from '../../living-ocean/src/numeric';

const tileSize=2160;
const base=String(import.meta.env.VITE_PACE_NATIVE_BASE_URL||(import.meta.env.DEV?`${import.meta.env.BASE_URL}pace-native/`:''));
export const nativePaceAvailable=!!base;
const palette=new Uint8Array(7001*3);
for(let value=0;value<=7000;value++){
  const [r,g,b]=colorForNm(value/10),p=value*3;palette[p]=r;palette[p+1]=g;palette[p+2]=b;
}

export class NativePace {
  private land=new Map<string,Promise<HTMLImageElement>>();
  private values=new Map<string,Uint16Array>();
  private key(date:string,view:DataView,row:number,col:number){return `${view}:${date}:${row}:${col}`}
  private path(date:string,view:DataView,row:number,col:number){return `${base.replace(/\/?$/,'/')}${view}/${date}/tile-${row}-${col}.bin`}
  private landImage(row:number,col:number):Promise<HTMLImageElement>{
    const key=`${row}-${col}`,cached=this.land.get(key);if(cached)return cached;
    const image=new Image();image.src=`${import.meta.env.BASE_URL}pace/native-land/tile-${row}-${col}.png`;
    const task=image.decode().then(()=>image);this.land.set(key,task);return task;
  }
  async frame(date:string,view:DataView,signal:AbortSignal):Promise<HTMLCanvasElement[]>{
    if(!base)throw Error('Native PACE tile base URL is not configured');
    const output:HTMLCanvasElement[]=[];this.values.clear();
    for(let row=0;row<2;row++)for(let col=0;col<4;col++){
      if(signal.aborted)throw new DOMException('Native PACE load cancelled','AbortError');
      const path=this.path(date,view,row,col);
      const [response,land]=await Promise.all([fetch(path,{signal}),this.landImage(row,col)]);
      if(!response.ok)throw Error(`Native PACE tile failed (${response.status}): ${date} ${row}-${col}`);
      const bytes=await response.arrayBuffer();if(bytes.byteLength!==tileSize*tileSize*2)throw Error('Native PACE tile length mismatch');
      const values=new Uint16Array(bytes),canvas=document.createElement('canvas');canvas.width=tileSize;canvas.height=tileSize;
      this.values.set(this.key(date,view,row,col),values);
      const ctx=canvas.getContext('2d')!,image=ctx.createImageData(tileSize,tileSize);
      for(let i=0;i<values.length;i++){
        const value=values[i]&0x7fff;if(!value)continue;
        const p=Math.min(value,7000)*3,q=i*4;
        image.data[q]=palette[p];image.data[q+1]=palette[p+1];image.data[q+2]=palette[p+2];image.data[q+3]=255;
      }
      ctx.putImageData(image,0,0);ctx.globalCompositeOperation='destination-out';ctx.drawImage(land,0,0);
      output.push(canvas);
      await new Promise<void>(resolve=>setTimeout(resolve,0));
    }
    return output;
  }
  async sample(date:string,view:DataView,lon:number,lat:number):Promise<{nm:number|null;source:string}>{
    const u=Math.max(0,Math.min(.999999,(lon+180)/360)),v=Math.max(0,Math.min(.999999,(90-lat)/180));
    const col=Math.floor(u*4),row=Math.floor(v*2),x=Math.floor(u*8640)-col*tileSize,y=Math.floor(v*4320)-row*tileSize;
    const key=this.key(date,view,row,col);let values=this.values.get(key);
    if(!values){const response=await fetch(this.path(date,view,row,col));if(!response.ok)throw Error(`Native PACE tile failed (${response.status})`);
      const bytes=await response.arrayBuffer();if(bytes.byteLength!==tileSize*tileSize*2)throw Error('Native PACE tile length mismatch');
      values=new Uint16Array(bytes);this.values.set(key,values)}
    const encoded=values[y*tileSize+x],value=encoded&0x7fff;
    return {nm:value?value/10:null,source:!value?'No native PACE AVW value at this location':
      view==='observed'?'Native 4 km PACE observation':encoded&0x8000?'PACE-based estimate (coarser than 4 km)':'Observed in trailing ~32-day window at 4 km'};
  }
}
