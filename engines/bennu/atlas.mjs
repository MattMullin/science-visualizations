// Tile the unscaled, east-positive 5 cm PolyCam panchromatic mosaic.
import fs from 'node:fs'
import {execFileSync,spawn} from 'node:child_process'
import {once} from 'node:events'
import {createHash} from 'node:crypto'
import ffmpeg from 'ffmpeg-static'
const source='Bennu_global_FB34_FB56_ShapeV28_GndControl_MinnaertPhase30_PAN_8bit.tif'
const url='https://assets.science.nasa.gov/content/dam/science/cds/svs/a000000/a005000/a005069/'+source
const path=(process.env.BENNU_IMAGE_DIR||'source')+'/'+source
const sha=b=>createHash('sha256').update(b).digest('hex')
fs.mkdirSync(process.env.BENNU_IMAGE_DIR||'source',{recursive:true})
if(!fs.existsSync(path))execFileSync('curl',['-fLSs','--retry','2',url,'-o',path])
const hash=sha(fs.readFileSync(path))
if(hash!=='7bab2d349967ea0b31021f93c37411e4be48147cb8ad4c1612b9e7e1371445bd')throw Error('Unexpected source')
fs.mkdirSync('source',{recursive:true})
fs.mkdirSync('site/atlas',{recursive:true})
execFileSync('python',['-c',"import sys,rasterio; d=rasterio.open(sys.argv[1]);assert d.shape==(15709,31417);d.read(1).tofile('source/pan.raw')",path])
const raw=fs.readFileSync('source/pan.raw')
const tile=1964,W=31417,H=15709
const manifest={source:url,sha256:hash,width:W,height:H,tile,description:'PolyCam global panchromatic mosaic. 0.05 m per source pixel at the equator. Native grid, WebP quality 58. Longitude 180 at center. Uncovered polar areas use simulated relief. Approximate registration with the independent OLA model.',assets:{}}
let id=0
async function encode(){
 while(id<128){
  const k=id++,x=k%16,y=k>>4,b=Buffer.alloc(tile*tile)
  for(let j=0;j<tile;j++){
   const row=y*tile+j
   if(row>=H)break
   raw.copy(b,j*tile,row*W+x*tile,row*W+Math.min(W,(x+1)*tile))
  }
  const name=k+'.webp'
  const job=spawn(ffmpeg,['-v','error','-y','-f','rawvideo','-pix_fmt','gray','-s','1964x1964','-i','-','-frames:v','1','-quality','58','site/atlas/'+name],{windowsHide:true,stdio:['pipe','ignore','inherit']})
  job.stdin.end(b)
  if((await once(job,'close'))[0])throw Error(name)
  manifest.assets[name]=sha(fs.readFileSync('site/atlas/'+name))
  if(k%16===0)console.log('row',y)
 }
}
await Promise.all([encode(),encode(),encode(),encode()])
fs.writeFileSync('site/atlas/index.json',JSON.stringify(manifest,null,2)+'\n')
