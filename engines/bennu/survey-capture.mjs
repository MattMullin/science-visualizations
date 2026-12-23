import {launch} from './browser.mjs'
import {openFlight} from './flight-check.mjs'
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import fs from 'node:fs'
import {build} from 'esbuild'
import ffmpeg from 'ffmpeg-static'
const read=p=>fs.readFileSync(p,'utf8')
const surface=read('site/render.js').split('export async function createSurface')[0]
 .replace("'./vendor/three.module.min.js'","'three'")
 .replace("fetch('data/'+name+'.bin')","fetch('site/data/'+name+'.bin')")
const bundle=await build({entryPoints:['survey.mjs'],bundle:true,write:false,minify:true,format:'esm',
 plugins:[{name:'reuse',setup(b){b.onLoad({filter:/[\\/]site[\\/]render\.js$/},()=>({contents:surface+'\nexport {geometry,vertexShader,fragmentShader}',loader:'js'}))}}]})
const uhd=process.argv.includes('--4k')
const name='Bennu-Survey-Surface'+(uhd?'-4K':'')
const preview=process.argv.slice(2).filter(x=>x!=='--4k').map(Number)
async function flightPage(b,w,h){
 if(!uhd)return openFlight(b,w,h)
 // Keep the illustrated beam width and dot size constant in screen space.
 const html=read('OSIRIS-REx.html').replace('perp*16.*','perp*32.*').replace('gl_PointSize=24.','gl_PointSize=48.').replace('clamp(size/(-v.z),1.,5.)','clamp(size/(-v.z),2.,10.)')
 const page=await b.newPage({viewport:{width:w,height:h}})
 page.on('pageerror',e=>console.error(e))
 await page.route('http://survey.local/flight**',r=>r.fulfill({contentType:'text/html',body:html}))
 await page.goto('http://survey.local/flight?pause&clean',{timeout:60000})
 await page.waitForFunction(()=>!!window.flight,null,{timeout:30000})
 return page
}
const b=await launch(),fps=30,frames=41*fps
try{
 const w=uhd?3840:1920,h=uhd?2160:1080
 const p=await b.newPage({viewport:{width:w,height:h}})
 p.on('pageerror',e=>console.error(e))
 p.on('console',m=>{if(m.type()==='error')console.error(m.text().slice(0,1800))})
 await p.route('**/*',r=>{

  const path=new URL(r.request().url()).pathname.slice(1)
  if(!path)return r.fulfill({contentType:'text/html',body:'<!DOCTYPE html><script src="a.js" type="module"></script>'})
  if(path==='a.js')return r.fulfill({contentType:'text/javascript',body:bundle.outputFiles[0].text})
  if(['source/survey-derived/pan.bin','source/survey-derived/albedo.bin','site/data/detail.bin','site/data/relief.jpg','site/flight/returns.bin','source/survey-derived/fill.bin','source/survey-derived/measurements.bin','source/survey-derived/catalog.json'].includes(path))return r.fulfill({path})
  return r.abort()
 })
 await p.goto('http://survey.local/')
 console.log("loaded");await p.waitForFunction(()=>window.survey,null,{timeout:30000})
 console.log("ready");const f=(!preview.length||preview.some(t=>t>=3.5&&t<6.5))?await flightPage(b,w,h):null
 for(const page of [p,f].filter(Boolean))await page.addScriptTag({path:'survey-overlay.js'})
 async function render(t){
  const page=t>=3.5&&t<6.5?f:p
  const u=await page.evaluate(t=>window.capture(t),t)
  return Buffer.from(u.split(',')[1],'base64')
 }
 if(preview.length){
  for(const t of preview)fs.writeFileSync('review/survey'+(uhd?'4k-':'')+t+'.jpg',await render(t))
 }else{
 const enc=spawn(ffmpeg,['-y','-loglevel','error','-f','image2pipe','-vcodec','mjpeg','-framerate',String(fps),'-i','-','-an','-vf','scale=in_range=full:out_range=limited:in_color_matrix=bt601:out_color_matrix=bt709,format=yuv420p','-c:v','libx264','-preset','fast','-crf',uhd?'16':'15','-threads','6','-colorspace','bt709','-color_trc','bt709','-color_primaries','bt709','-movflags','+faststart','-metadata','title=Bennu | From laser returns to elevation','-metadata','artist=Matt Mullin | Daily Science Visualizations','-metadata','comment=Orbital B coverage reconstruction. Sampled OLA returns and v21 mesh. Time remapped. Beam illustrated. OCAMS PolyCam mosaic and albedo on OLA terrain. NASA / University of Arizona / CSA / York University / MDA / PDS / NAIF.',name+'.mp4'],{windowsHide:true,stdio:['pipe','inherit','inherit']})
 const done=once(enc,'close')
 for(let i=0;i<frames;i++){
   const data=await render(i/fps)
   if(i===0)fs.writeFileSync(name+'.jpg',data)
   if(uhd&&[120,235,740,980,1102,1229].includes(i))fs.writeFileSync('review/uhd-source-'+i+'.jpg',data)
   if(i%90===0)console.log(i,data.length,Date.now())
   if(!enc.stdin.write(data))await once(enc.stdin,'drain')
 }
 enc.stdin.end()
 if((await done)[0])throw Error('ffmpeg failed')
 }
}finally{await b.close()}
