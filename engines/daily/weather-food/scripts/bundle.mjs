// Build a portable file that makes no network requests. Preserve the served entry point as well.
import {mkdirSync} from 'node:fs'
import {build} from 'esbuild'
import {readFileSync,writeFileSync,existsSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {gzipSync} from 'node:zlib'
process.chdir(fileURLToPath(new URL('../',import.meta.url)))
const read=name=>readFileSync(name,'utf8').replace(/^\uFEFF/,'')
const json=name=>JSON.parse(read('data/'+name+'.json'))
const data=Object.fromEntries(['weather','land','drought','markets','counties','context'].map(k=>[k,json(k)]))
const manifest=json('manifest')
const bundled=await build({stdin:{contents:"import './app.js';import './ask.js'",resolveDir:process.cwd()},bundle:true,minify:true,format:'iife',write:false,platform:'browser',target:'es2020'})
const css=(read('style.css')+read('ask.css')).replace(/url\((vendor\/.*?\.woff2)\)/g,(_,f)=>'url(data:font/woff2;base64,'+readFileSync(f).toString('base64')+')')
const scripts=[read('vendor/d3.min.js'),'window.localData='+JSON.stringify(data)+';window.localManifest='+JSON.stringify(manifest)+';',bundled.outputFiles[0].text].map(src=>'<script>'+src.replace(/<\/script/gi,'<\\/script')+'</script>').join('\n')
const html=read('index.html').replace(/ *<link rel="stylesheet"[^>]*>\s*/g,'').replace(/ *<script [^>]+><\/script>\s*/g,'').replace('</head>',()=>'<style>'+css+'</style></head>').replace('</body>',()=>scripts+'</body>')
const licenses=['atlas-LICENSE','d3-LICENSE','inter-OFL','newsreader-OFL'].map(id=>read('vendor/'+id+'.txt')).join('\n\n')
const portable=html.replace('</body>',()=>'<script type="text/plain" id="licenses">'+licenses+'</script></body>')
writeFileSync('Weather-Food.html',portable)
mkdirSync('media',{recursive:true})
writeFileSync('media/Weather-Food.html.gz',gzipSync(portable,{level:9}))
console.log('Portable HTML',html.length,'characters')
