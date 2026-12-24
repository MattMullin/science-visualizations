// Reproject calibrated Recon C reflectances onto the SPOv54 grid, in original row order.
import {createHash} from 'node:crypto'
import {execFileSync} from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import ffmpeg from 'ffmpeg-static'
import meshopt from 'meshoptimizer'
import {levels} from './site/levels.js'
const {MeshoptEncoder:E}=meshopt
await E.ready
const json=f=>JSON.parse(fs.readFileSync(f,'utf8').replace(/^\uFEFF/,''))
const osprey=process.argv.includes('--osprey')?json('osprey-poses.json'):null
const name=osprey?'osprey':'nightingale'
const source=process.env.NIGHTINGALE_DIR||'source/'+name
const origin=osprey?osprey.origin:levels.origin
const files=osprey?[osprey.dtm]:json('nightingale-sources.json'), poses=osprey?osprey.frames:json('polycam-poses.json')
const base=osprey?'https://sbnarchive.psi.edu/pds4/orex/orex.ocams/data_calibrated/sample_collection/':'https://sbnarchive.psi.edu/pds4/orex/orex.ocams/data_calibrated/recon_c/'
const sha=b=>createHash('sha256').update(b).digest('hex')
fs.mkdirSync(source,{recursive:true})
const out='site/'+name+'/'
fs.mkdirSync(out,{recursive:true})
function original(file){
 const f=path.join(source,file)
 const item=files.find(x=>x.file===file)||poses.find(x=>x.file===file)
 if(!fs.existsSync(f))execFileSync('curl',['-fsSL','--retry','3',item.url||base+file,'-o',f])
 const b=fs.readFileSync(f)
 if(sha(b)!==(item.hash||item.sha256))throw Error('Source checksum failed '+file)
 return b
}
const data=original('hr.fits'), count=1001*1001, p=new Float64Array(3*count), packed=new Int16Array(4*count)
for(let i=0;i<count;i++)for(let k=0;k<3;k++){
 const v=p[i*3+k]=data.readFloatBE(8640+4*(count*(3+k)+i))*1000
 const dx=Math.round((v-origin[k])*2000)
 if(!Number.isFinite(v)||Math.abs(dx)>32767)throw Error('Bounds')
 packed[4*i+k]=dx
}
const v=E.encodeVertexBuffer(new Uint8Array(packed.buffer),count,8)
const header=new Uint32Array([count,0,v.length,20])
fs.writeFileSync(out+'centimetre.bin',Buffer.concat([new Uint8Array(header.buffer),v]))
// Oversample the 1 cm grid to preserve the camera's finer horizontal detail.
const width=3001,sum=new Float32Array(width**2),weights=new Float32Array(width**2)
for(const {file,camera,matrix,correlation} of poses){
 const raw=original(file)
 const img=new Float32Array(1024**2)
 for(let j=0;j<img.length;j++)img[j]=raw.readFloatBE(11520+4*j)
 const u=new Float32Array(count),v=new Float32Array(count),d=new Float32Array(count)
 const m=matrix.flat(), zbuf=new Float32Array(512**2).fill(Infinity)
 let xmin=1000,ymin=1000,xmax=0,ymax=0
 for(let i=0;i<count;i++){
   const x=p[i*3]-camera[0],y=p[i*3+1]-camera[1],z=p[i*3+2]-camera[2]
   d[i]=x*m[2]+y*m[5]+z*m[8]
   u[i]=(x*m[0]+y*m[3]+z*m[6])/d[i];v[i]=(x*m[1]+y*m[4]+z*m[7])/d[i]
   if(u[i]<0||v[i]<0||u[i]>=1024||v[i]>=1024)continue
   const col=i%1001,row=(i-col)/1001
   xmin=Math.min(col,xmin);xmax=Math.max(col,xmax);ymin=Math.min(row,ymin);ymax=Math.max(row,ymax)
   const j=Math.floor(v[i]/2)*512+Math.floor(u[i]/2)
   for(let o=-1;o<=1;o++)for(let a=-1;a<=1;a++){
    const k=j+o*512+a
    if(d[i]<zbuf[k])zbuf[k]=d[i]
   }
 }
 // Barycentric interpolation using the same diagonal as the viewer.
 for(let y=ymin*3;y<=ymax*3;y++)for(let x=xmin*3;x<=xmax*3;x++){
   const ix=Math.min(999,Math.floor(x/3)),iy=Math.min(999,Math.floor(y/3))
   let j=iy*1001+ix,dx=x/3-ix,dy=y/3-iy,s=1
   if(dx+dy>1){j+=1002;dx=1-dx;dy=1-dy;s=-1}
   const a=j+s,b=j+s*1001, f=1-dx-dy
   const col=u[j]*f+u[a]*dx+u[b]*dy,row=v[j]*f+v[a]*dx+v[b]*dy
   const edge=Math.min(row,col,1023-row,1023-col)
   if(edge<8)continue
   if(d[j]*f+d[a]*dx+d[b]*dy>zbuf[(row>>1)*512+(col>>1)]+.028)continue
   const k=(row|0)*1024+(col|0),fx=col%1,fy=row%1
   const io=(1-fy)*((1-fx)*img[k]+fx*img[k+1])+fy*((1-fx)*img[k+1024]+fx*img[k+1025])
   if(!Number.isFinite(io))continue
   const weight=(Math.min(350,edge-8)/350)**5*correlation**2
   const index=y*width+x
   sum[index]+=weight*Math.max(0,io);weights[index]+=weight
 }
}
const pixels=Buffer.alloc(sum.length)
let covered=0,core=0
for(let i=0;i<pixels.length;i++){
 if(weights[i]<=0){
  if(Math.abs(i%width-(osprey?1500:1257))<900&&Math.abs(Math.floor(i/width)-(osprey?1500:1542))<900)core++
  continue
 }
 covered++
 pixels[i]=Math.min(255,Math.round(16+232*Math.sqrt(sum[i]/weights[i]/(osprey?.052:.035))))
}
const coverage=covered/pixels.length
console.log(poses.length,'frames, coverage',coverage,'missing in central 6 m',core)
if(coverage<.90||core>50000)throw Error('Insufficient coverage')
function convert(args,input){execFileSync(ffmpeg,['-loglevel','error','-y',...args],{input,windowsHide:true})}
convert(['-f','rawvideo','-pix_fmt','gray','-s',width+'x'+width,'-i','-','-frames:v','1','-quality','95',out+'polycam.webp'],pixels)
if(!osprey){
for(const f of ['before.png','after.png'])fs.writeFileSync(out+f,original(f))
original('sam.mp4')
convert(['-ss','22.86','-t','5.5','-i',path.join(source,'sam.mp4'),'-an','-vf','crop=2160:2160:840:0,scale=1024:1024:flags=lanczos,format=yuv420p','-c:v','libx264','-crf','16','-threads','5','-movflags','+faststart',out+'touchdown.mp4'])
}
const record=json('site/manifest.json')
if(osprey)record.osprey={
 name:'Osprey',role:'Backup sample site, no collection',origin,archive:files,reconC:base,frames:poses.map(p=>p.file),
 terrain:'SPO v54 metric XYZ from all 1001 × 1001 grid points, nominal 1 cm, OLA and stereophotoclinometry. Coordinates relative to origin in 0.5 mm steps.',
 imagery:'Fitted projection of PolyCam I/F onto the terrain using osprey-poses.json. Approximate alignment. Relief shading in gaps.',
 coverage,sourceDate:'2020-05-26',credits:'NASA / Goddard / University of Arizona / CSA / York University / MDA / NASA PDS',
 assets:Object.fromEntries(fs.readdirSync(out).map(f=>{const b=fs.readFileSync(out+f);return [f,{bytes:b.length,sha256:sha(b)}]}))
}
else
record.nightingale={
  archive:files.filter(i=>i.file!=='mid.fits'),reconC:base,frames:poses.map(p=>p.file),
  terrain:'SPO v54, 1001 × 1001 grid, nominal 1 cm. OLA and stereophotoclinometry. XYZ in metres relative to the OLA tile origin, quantized at 0.5 mm. Two triangles per cell.',
  imagery:'Pre-contact PolyCam I/F reprojected using fitted cameras from polycam-poses.json. Approximate alignment. Occlusion screening and edge-weighted overlap. Square-root display stretch. No synthesized surface details.',
  coverage,sourceDate:'2020-03-03',
  comparison:'Unmodified NASA PolyCam release PNGs from 2019-03-07 and 2021-04-07. Differences in lighting and viewpoint remain. No post-contact 3D survey.',
  touchdown:'Silent SamCam excerpt from SVS 13745, from 22.86 seconds, 5.5 seconds duration at release speed. Original square field within the NASA video.',
  credits:'NASA / Goddard / University of Arizona / CSA / York University / MDA / NASA PDS',
  assets:Object.fromEntries(fs.readdirSync(out).map(f=>{const b=fs.readFileSync(out+f);return [f,{bytes:b.length,sha256:sha(b)}]}))
}
fs.writeFileSync('site/manifest.json',JSON.stringify(record,null,2)+'\n')
