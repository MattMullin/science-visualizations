import {chromium} from 'playwright'
import {existsSync} from 'node:fs'
export async function open(width=1440,height=900){
 const browser=await chromium.launch({channel:existsSync('C:/Program Files/Google/Chrome/Application/chrome.exe')?'chrome':undefined,args:['--enable-unsafe-swiftshader','--disable-background-timer-throttling']})
 const page=await browser.newPage({viewport:{width,height},hasTouch:width===390,isMobile:width===390})
 page.on('pageerror',console.error);page.on('console',msg=>console.log(msg.text()))
 await page.goto(process.env.DUNES_URL||'http://127.0.0.1:8736/')
 await page.waitForFunction(()=>window.dunes?.ready,null,{timeout:15000})
 return {page,browser}
}
if(process.argv[1]?.endsWith('browser.mjs')){
 const {browser,page}=await open()
 await page.screenshot({path:'cache/main.png'})
 await page.setViewportSize({width:390,height:844})
 await page.waitForTimeout(350)
 await page.screenshot({path:'cache/mobile.png'})
 await browser.close()
}
