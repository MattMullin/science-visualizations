import {build} from 'esbuild'
import fs from 'node:fs'
const read=name=>fs.readFileSync('site/'+name,'utf8')
const media={}
for(const file of fs.readdirSync('site/data')){
 const path='data/'+file
 media[path]=fs.readFileSync('site/'+path).toString('base64')
}
for(const folder of ['nightingale','osprey'])for(const file of fs.readdirSync('site/'+folder)){
 const path=folder+'/'+file
 media[path]=fs.readFileSync('site/'+path).toString('base64')
}
const src=read('render.js')
  .replace("fetch('osprey/centimetre.bin')","fetch(offline('osprey/centimetre.bin'))")
  .replace("loadAsync('osprey/polycam.webp')","loadAsync(offline('osprey/polycam.webp'))")
  .replace("fetch('nightingale/centimetre.bin')","fetch(offline('nightingale/centimetre.bin'))")
  .replace("loadAsync('nightingale/polycam.webp')","loadAsync(offline('nightingale/polycam.webp'))")
  .replace("fetch('data/'+name+'.bin')","fetch(offline('data/'+name+'.bin'))")
  .replace("loadAsync(mobile?'data/small.jpg':'data/relief.jpg')","loadAsync(offline(mobile?'data/small.jpg':'data/relief.jpg'))")
const bundle=await build({entryPoints:['site/app.js'],bundle:true,write:false,format:'esm',minify:true,
 plugins:[{name:'inline',setup(b){b.onLoad({filter:/[\\/]app\.js$/},()=>({contents:read('app.js').replace(/src='(nightingale\/[^']+)'/g,"src=offline('$1')"),loader:'js'}));b.onLoad({filter:/[\\/]site[\\/]render\.js$/},()=>({contents:src,loader:'js'}))}}]})
const setup=`
const data=${JSON.stringify(media)},urls={}
function offline(path){
 if(!urls[path]){
   let s=atob(data[path]),v=new Uint8Array(s.length)
   for(let i=0;i<s.length;i++)v[i]=s.charCodeAt(i)
   urls[path]=URL.createObjectURL(new Blob([v],{type:path.endsWith('.mp4')?'video/mp4':path.endsWith('.webp')?'image/webp':path.endsWith('.png')?'image/png':path.endsWith('.jpg')?'image/jpeg':'application/octet-stream'}))
   delete data[path]
 }
 return urls[path]
}
document.querySelector('a[href="manifest.json"]').href=URL.createObjectURL(new Blob([${JSON.stringify(read('manifest.json'))}],{type:'application/json'}))
`
const html=read('index.html').replaceAll('flight/index.html','OSIRIS-REx.html')
 .replace('<link rel="stylesheet" href="style.css">',()=>'<style>'+read('style.css')+'</style>')
 .replace('<script type="module" src="app.js"></script>',()=>'<script type="module">'+setup+bundle.outputFiles[0].text+'</script>')
fs.writeFileSync('Bennu.html',html+'\n<!--\n'+read('vendor/three-LICENSE.txt')+'\n'+read('vendor/meshopt-license.md')+'\n-->')

fs.writeFileSync('Bennu-elevation.html',fs.readFileSync('Bennu.html','utf8').replace('<body>','<body data-mode="elevation">'))
