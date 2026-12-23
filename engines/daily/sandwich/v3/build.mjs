import {build} from 'esbuild';
import {readFileSync,writeFileSync} from 'node:fs';
const read=f=>readFileSync(f,'utf8');
const contents=read('app.js').replace('__DATA__','window.GRID').replace('__META__',()=>read('../manifest-v2.json'));
const js=await build({stdin:{contents,resolveDir:process.cwd()},bundle:true,minify:true,format:'iife',write:false,legalComments:'inline'});
const aerial=readFileSync('../aerial.jpg','base64');
writeFileSync('sandwich.html',(read('template.html')+`<!-- Map software notices\n${read("THREE-LICENSE.txt")}\n${read("vendor/mp4-muxer-LICENSE.txt")}\n-->`).replace('__APP__',()=>'window.GRID='+read('../data.json')+';window.PHOTO="data:image/jpeg;base64,'+aerial+'";'+js.outputFiles[0].text.replaceAll('</script','<\/script')).replace(/[ \t]+$/gm,'').trimEnd()+'\n');
