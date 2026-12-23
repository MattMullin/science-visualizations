import fs from 'node:fs'
import {build} from 'esbuild'
const read=p=>fs.readFileSync(p,'utf8')
const assets=['vehicle.glb','returns.bin','normals.bin','track.json','../data/detail.bin','../data/mobile.bin','../data/relief.jpg','../data/small.jpg']
const files=Object.fromEntries(assets.map(p=>[p,fs.readFileSync('site/flight/'+p).toString('base64')]))
const surface=read('site/render.js').split('export async function createSurface')[0]
 .replace("'./vendor/three.module.min.js'","'three'")
 .replace("fetch('data/'+name+'.bin')","fetch(window.asset('../data/'+name+'.bin'))")
const bundle=await build({entryPoints:['flight.mjs'],bundle:true,write:false,minify:true,format:'esm',
 plugins:[{name:'reuse',setup(b){b.onLoad({filter:/[\\/]site[\\/]render\.js$/},()=>({contents:surface+'\nexport {geometry,vertexShader,fragmentShader}',loader:'js'}))}}]})
const js=bundle.outputFiles[0].text
const template=read('flight.html')
fs.writeFileSync('site/flight/scene.js',js)
fs.writeFileSync('site/flight/index.html',template)
const setup=`
const fileData=${JSON.stringify(files)},u={}
window.asset=function(path){
 if(!u[path]){
   const s=atob(fileData[path]),v=new Uint8Array(s.length)
   for(let i=0;i<s.length;i++)v[i]=s.charCodeAt(i)
   u[path]=URL.createObjectURL(new Blob([v],{type:path.endsWith('.jpg')?'image/jpeg':'application/octet-stream'}))
   delete fileData[path]
 }
 return u[path]
}
`
fs.writeFileSync('OSIRIS-REx.html',template.replace('../index.html','Bennu.html').replace('<script type="module" src="scene.js"></script>',()=>'<script type="module">'+setup+js+'</script>')+'\n<!--\n'+read('site/vendor/three-LICENSE.txt')+'\n'+read('site/vendor/meshopt-license.md')+'\n-->')
