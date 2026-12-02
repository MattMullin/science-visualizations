import {defineConfig} from 'vite';
import {createReadStream,statSync} from 'node:fs';
import {resolve,sep} from 'node:path';

const nativeRoot=resolve(__dirname,'../living-ocean/public/data/native');
export default defineConfig({root:__dirname,publicDir:'static',base:'./',resolve:{alias:{three:resolve(__dirname,'node_modules/three')}},build:{outDir:'../../dist/ocean-in-motion',emptyOutDir:true},
  plugins:[{name:'local-pace-native-tiles',configureServer(server){server.middlewares.use('/pace-native',(request,response)=>{
    const relative=decodeURIComponent((request.url||'').split('?')[0]).replace(/^\/+/,''),file=resolve(nativeRoot,relative);
    if(!file.startsWith(nativeRoot+sep)||!file.endsWith('.bin')){response.statusCode=403;response.end();return}
    try{const stat=statSync(file);response.setHeader('Content-Type','application/octet-stream');response.setHeader('Content-Length',stat.size);
      createReadStream(file).pipe(response);
    }catch{response.statusCode=404;response.end()}
  })}}]
});
