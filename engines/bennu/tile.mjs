import fs from 'node:fs'
import {createHash} from 'node:crypto'
import meshopt from 'meshoptimizer'
const {MeshoptEncoder:E,MeshoptSimplifier:S}=meshopt
await Promise.all([S.ready,E.ready])
const record=JSON.parse(fs.readFileSync('site/manifest.json'))
const dir=process.env.BENNU_TILE_DIR||'source'
record.originalTile=JSON.parse(fs.readFileSync(dir+'/tile.json'))
record.originalTile.processing='PDS v21 tile translated by originM and converted to metres. Local and compact use mesh simplification. Full preserves every vertex and face. All positions quantized to 2 mm. Nominal grid spacing describes sampling density.'
record.sampleSite={name:'Nightingale',lat:55.9,east:41.8,location:'Rounded coordinates from section 6, projected radially onto each display mesh.',source:'https://link.springer.com/article/10.1007/s11214-022-00887-2'}
record.processing=record.processing.replace('No site tile, displacement','Global model only. No displacement')
const indices=new Uint32Array(fs.readFileSync(dir+'/tile.idx').buffer)
const positions=new Float32Array(fs.readFileSync(dir+'/tile.xyz').buffer)
for(const [name,n] of [['local',1100000],['compact',280000],['full',null]]){
 const [tri,error]=n===null?[indices.slice(),0]:S.simplify(indices,positions,3,n*3,1,['ErrorAbsolute','LockBorder'])
 const [map,count]=E.reorderMesh(tri,true,true)
 if(!n&&(count!==record.originalTile.vertices||tri.length!==record.originalTile.triangles*3))throw Error('Incomplete source grid')
 const packed=new Int16Array(count*4)
 for(let i=0;i<map.length;i++) if(map[i]!==0xffffffff)
   for(let k=0;k<3;k++) packed[4*map[i]+k]=Math.round(500*positions[i*3+k])
 const v=E.encodeVertexBuffer(new Uint8Array(packed.buffer),count,8)
 const t=E.encodeIndexBuffer(new Uint8Array(tri.buffer,tri.byteOffset,tri.byteLength),tri.length,4)
 const out=Buffer.concat([new Uint8Array(new Uint32Array([count,tri.length,v.length,5]).buffer),v,t])
 fs.writeFileSync('site/data/'+name+'.bin',out)
 record.derived[name]={vertices:count,triangles:tri.length/3,bytes:out.length,sha256:createHash('sha256').update(out).digest('hex'),meshoptStepErrorM:error,source:'originalTile'}
 console.log(record.derived[name])
}
fs.writeFileSync('site/manifest.json',JSON.stringify(record,null,2)+'\n')
