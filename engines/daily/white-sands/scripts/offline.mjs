import {readFileSync as read,writeFileSync} from 'node:fs'
import {build} from 'esbuild'
const source=file=>read(file,'utf8')
const uri=(file,mime)=>'data:'+mime+';base64,'+read(file).toString('base64')
const manifest=uri('data/manifest.json','application/json')
const {outputFiles}=await build({entryPoints:['app.js'],bundle:true,minify:true,write:false,format:'iife',target:'es2021'})
let js=outputFiles[0].text
for(const [file,mime] of [['data/elevation.bin','application/octet-stream'],['data/sun.png','image/png'],['data/manifest.json','application/json']]){
 if(!js.includes(file))throw Error(file)
 js=js.replaceAll(file,uri(file,mime))
}
const html=source('index.html').replace('<link rel="stylesheet" href="style.css">',()=>'<style>'+source('style.css')+'</style>')
 .replace('href="data/manifest.json"','download="manifest.json" href="'+manifest+'"')
 .replace('<script type="module" src="app.js"></script>',()=>'<script>/*'+source('vendor/three-LICENSE')+'*/\n'+js.replace(/<\/script/gi,'<\\/script')+'</script>')
writeFileSync('The Moving Desert.html',html)
