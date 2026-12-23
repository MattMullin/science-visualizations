import {readFileSync,writeFileSync,readdirSync} from 'node:fs'
const files={}
for(const name of ['notices.txt',...readdirSync('web/data').map(f=>'data/'+f)]){
 const type=({json:'application/json',jpg:'image/jpeg',txt:'text/plain;charset=utf-8',glb:'model/gltf-binary'})[name.split('.').pop()]||'application/octet-stream'
 files[name]=[type,readFileSync('web/'+name).toString('base64')]
}
const block='<script>window.localData={};for(const [name,[type,data]] of Object.entries('+JSON.stringify(files)+')){const raw=atob(data),bytes=new Uint8Array(raw.length);for(let i=0;i<raw.length;i++)bytes[i]=raw.charCodeAt(i);window.localData[name]=URL.createObjectURL(new Blob([bytes],{type}))}</script>'
const source=readFileSync('web/viewer.js','utf8').replaceAll('</script','<\\/script')
writeFileSync('GEDI.html',readFileSync('web/index.html','utf8').replace('<script src="viewer.js"></script>',()=>block+'<script>'+source+'</script>'))
