import {chromium} from 'playwright';
import {writeFileSync} from 'node:fs';
const b=await chromium.launch({channel:'chrome'});
try{
const p=await b.newPage({viewport:{width:1600,height:1260}});
await p.goto(new URL('sandwich.html',import.meta.url).href);await p.evaluate(()=>ready);
const url=await p.evaluate(()=>{demo.frame(0);return document.querySelector('canvas').toDataURL('image/webp',.95)});
writeFileSync('sample.webp',Buffer.from(url.split(',')[1],'base64'))
}finally{await b.close()}
