import fs from 'node:fs'
import {createHash} from 'node:crypto'
import {execFileSync} from 'node:child_process'
import assert from 'node:assert/strict'
import meshopt from 'meshoptimizer'
const {MeshoptEncoder:E,MeshoptSimplifier:S}=meshopt
const url='https://assets.science.nasa.gov/content/dam/science/cds/svs/a000000/a005000/a005069/bennu_OLA_v21_PTM_very-high.glb'
const file='source/v21.glb'
for(const d of ['source','site/data','site/vendor']) fs.mkdirSync(d,{recursive:true})
if(!fs.existsSync(file)) execFileSync('curl',['-fL','--retry','3','-o',file,url])
const bytes=fs.readFileSync(file), hash=b=>createHash('sha256').update(b).digest('hex')
const sha256=hash(bytes)
assert.equal(sha256,'3fb1ab134535ccba6aba92dc33331d6fd6f6a2785ca9f87e89c04f223cca92bb')
assert.equal(bytes.toString('ascii',0,4),'glTF')
assert.equal(bytes.readUInt32LE(4),2)
assert.equal(bytes.readUInt32LE(8),bytes.length)
const end=20+bytes.readUInt32LE(12),g=JSON.parse(bytes.toString('utf8',20,end))
assert.deepEqual(g.nodes,[{name:'file1',mesh:0}])
assert.equal(bytes.readUInt32LE(end+4),0x004e4942)
function data(i,T,n,type){
 const a=g.accessors[i],v=g.bufferViews[a.bufferView]
 assert(!v.byteStride && !a.sparse && a.componentType===type && v.byteLength===4*a.count*n)
 return new T(bytes.buffer,bytes.byteOffset+end+8+(v.byteOffset||0)+(a.byteOffset||0),a.count*n)
}
const pr=g.meshes[0].primitives[0],ix=data(pr.indices,Uint32Array,1,5125),p=data(pr.attributes.POSITION,Float32Array,3,5126)
const min=[Infinity,Infinity,Infinity],max=min.map(x=>-x)
for(let i=0;i<p.length;i++){
 const j=i%3,v=p[i]*=1000
 min[j]=Math.min(min[j],v); max[j]=Math.max(max[j],v)
}
for(let j=0;j<3;j++) for(const [arr,key] of [[min,'min'],[max,'max']]) assert(Math.abs(arr[j]-1000*g.accessors[1][key][j])<.0001)
let vol=0
for(let i=0;i<ix.length;i+=3){
 let a=ix[i]*3,b=ix[i+1]*3,c=ix[i+2]*3
 vol+=p[a]*(p[b+1]*p[c+2]-p[b+2]*p[c+1])+p[a+1]*(p[b+2]*p[c]-p[b]*p[c+2])+p[a+2]*(p[b]*p[c+1]-p[b+1]*p[c])
}
vol/=6
assert(Math.abs(vol)>60000000 && Math.abs(vol)<65000000)
if(vol<0) for(let i=0;i<ix.length;i+=3){let t=ix[i];ix[i]=ix[i+1];ix[i+1]=t}
const record={original:{url,sha256,bytes:bytes.length,vertices:p.length/3,triangles:ix.length/3,asset:g.asset,node:g.nodes[0],minM:min,maxM:max,spansM:max.map((v,i)=>v-min[i]),signedVolumeM3:vol,positionOffset:end+8+g.bufferViews[1].byteOffset,indexOffset:end+8},derived:{}}
console.log(record)
await Promise.all([S.ready,E.ready])
let indices=ix,positions=p
for(const [name,n] of [['detail',2100000],['mobile',420000]]){
 console.time(name)
 const [tri,error]=S.simplify(indices,positions,3,n*3,1,['ErrorAbsolute'])
 const [map,count]=E.reorderMesh(tri,true,true)
 const packed=new Int16Array(count*4),xyz=new Float32Array(count*3)
 for(let i=0;i<map.length;i++) if(map[i]!==0xffffffff)
   for(let k=0;k<3;k++) packed[4*map[i]+k]=Math.round(100*(xyz[3*map[i]+k]=positions[i*3+k]))
 const v=E.encodeVertexBuffer(new Uint8Array(packed.buffer),count,8)
 const t=E.encodeIndexBuffer(new Uint8Array(tri.buffer,tri.byteOffset,tri.byteLength),tri.length,4)
 const out=Buffer.concat([new Uint8Array(new Uint32Array([count,tri.length,v.length,1]).buffer),v,t])
 fs.writeFileSync('site/data/'+name+'.bin',out)
 record.derived[name]={vertices:count,triangles:tri.length/3,bytes:out.length,sha256:hash(out),meshoptStepErrorM:error}
 console.log(record.derived[name]);console.timeEnd(name)
 positions=xyz;indices=tri
}
fs.writeFileSync('source/mesh.json',JSON.stringify(record,null,2))
for(const [a,b] of [['meshopt_decoder.module.js','decode.js'],['LICENSE.md','meshopt-license.md']]) fs.copyFileSync('node_modules/meshoptimizer/'+a,'site/vendor/'+b)
