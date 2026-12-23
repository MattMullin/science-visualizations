import {chromium} from 'playwright'
export const url=process.env.BENNU_URL||'http://127.0.0.1:8731/'
export async function launch(){
 return chromium.launch({channel:process.env.BENNU_BROWSER||'chrome',headless:true,args:['--enable-webgl','--enable-unsafe-swiftshader','--ignore-gpu-blocklist','--disable-background-timer-throttling']})
}
export async function view(browser,width,height,mobile=false,query=''){
 const page=await browser.newPage({viewport:{width,height},hasTouch:mobile,isMobile:mobile,deviceScaleFactor:mobile?2:1})
 page.on('pageerror',err=>console.error(err))
 page.on('console',m=>{if(m.type()!=='debug')console.log(m.text().slice(0,1000))})
 await page.goto(url+query)
 await page.waitForFunction(()=>window.bennu,{},{timeout:20000})
 return page
}
