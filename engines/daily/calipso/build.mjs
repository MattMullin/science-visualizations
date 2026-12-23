import {build} from 'esbuild'
import {readFileSync as read,writeFileSync as write} from 'node:fs'
const res=await build({stdin:{contents:read('scene.js','utf8')+'\n'+read('hud.js','utf8'),resolveDir:process.cwd()},bundle:true,minify:true,write:false,loader:{'.webp':'dataurl'},legalComments:'inline'})
const html=read('shell.html','utf8').replace('/*BUNDLE*/',()=>res.outputFiles[0].text.replace(/<\/script/gi,'<\\/script'))
write('index.html',html+'\n<!-- Three.js license\n'+read(new URL('../LICENSE',import.meta.resolve('three')),'utf8')+'-->\n')
