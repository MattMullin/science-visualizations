import {readFileSync,writeFileSync,readdirSync} from 'node:fs'
import {build} from 'esbuild'
await build({entryPoints:['app.js'],outfile:'web/viewer.js',bundle:true,minify:true,banner:{js:'/*! three.js and meshoptimizer | MIT | see notices.txt */'},legalComments:'eof',target:'es2021'})
writeFileSync('web/viewer.js', readFileSync('web/viewer.js','utf8').replace(/[ \t]+$/gm,''))
await import('./offline.mjs')
