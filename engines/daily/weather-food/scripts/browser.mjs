import {chromium} from 'playwright'
import fs from 'node:fs'
import {fileURLToPath,pathToFileURL} from 'node:url'
import {resolve} from 'node:path'
import http from 'node:http'
process.chdir(fileURLToPath(new URL('../',import.meta.url)))
export const file=pathToFileURL(resolve('Weather-Food.html')).href
export async function launch(){
  const cached=process.env.LOCALAPPDATA+'/ms-playwright/chromium_headless_shell-1228/chrome-headless-shell-win64/chrome-headless-shell.exe'
  return chromium.launch({executablePath:process.env.CHROME_BIN||(!fs.existsSync(chromium.executablePath())&&fs.existsSync(cached)?cached:undefined)})
}
export async function serve(){
  const server=http.createServer((req,res)=>{
    const name=req.url==='/'?'index.html':req.url.slice(1)
    if(!/^(?:(?:data|vendor)\/)?[a-z0-9_.-]+\.(html|css|js|woff2|json)$/.test(name)||!fs.existsSync(name)){
      res.writeHead(404);res.end();return
    }
    res.setHeader('Content-Type',({js:'text/javascript',css:'text/css',html:'text/html',json:'application/json',woff2:'font/woff2'})[name.split('.').pop()])
    res.end(fs.readFileSync(name))
  })
  await new Promise((ok,fail)=>server.once('error',fail).listen(0,'127.0.0.1',ok))
  return {url:'http://127.0.0.1:'+server.address().port+'/',close:()=>server.close()}
}
export async function load(page,url=file){
  await page.goto(url)
  await page.waitForFunction(()=>window.showFrame&&window.foodTools,null,{timeout:8000})
  await page.evaluate(()=>document.fonts.ready)
  await page.waitForTimeout(180)
}
