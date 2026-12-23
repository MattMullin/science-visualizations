import {build} from 'esbuild';
import {readFileSync,writeFileSync} from 'node:fs';
const read=f=>readFileSync(f,'utf8').replace(/^\uFEFF/,'');
const bundle=async contents=>(await build({stdin:{contents,resolveDir:process.cwd()},bundle:true,minify:true,format:'iife',write:false,legalComments:'inline'})).outputFiles[0].text;
const js=await bundle(read('app.js').replace('__DATA__','window.GRID').replace('__META__','window.META'));
const template=(read('template.html')+`<!-- Map software notices\n${read("THREE-LICENSE.txt")}\n${read("vendor/mp4-muxer-LICENSE.txt")}\n-->`).replaceAll("Sandwich","__NAME__")
 .replaceAll('Your town in LiDAR','Your town in 3D').replace(' &nbsp; / &nbsp; 01','')
 .replace('LiDAR relief model','Elevation model').replace('Spring 2021 &nbsp; · &nbsp; NAVD88','USGS 3DEP')
 .replace('USDA optical<small>22 Aug 2023','USGS aerial<small>Dates vary')
 .replace('2021 LiDAR · ft NAVD88','USGS 3DEP · ft')
 .replace(/<div class="labels">.*?<\/div>/,'<div class="labels">__LABELS__</div>')
 .replace('>LiDAR<','>Elevation<')
 .replace('MassGIS &nbsp;·&nbsp; 3DEP · MassDEP · USDA NAIP','MassGIS · USGS · USDA')
 .replace(/<p>The outline follows[\s\S]*?<\/dialog>/,`<p>Drag to orbit, scroll or pinch to zoom, and use two fingers or Shift + drag to pan. Tap to sample the elevation. Height 1× shows true proportions. The walls beneath the terrain are a graphic base.</p>
<p>Play orbits and cycles between layers. Drag to steer. Toggle Orbit separately to stop rotation during the fades or to turn while comparing the layers manually. Drag the slider to compare the elevation model with the aerial photograph. The two layers may come from different years.</p>
<p>The MassGIS municipal line is simplified for display. USGS 3DEP supplies a multi-resolution bare-earth elevation model. The grid spacing here is about __CELL__ m, with coarser geometry and finer shaded relief. Heights are displayed in feet. The color ramp uses the central 99.6% of elevations to choose rounded limits. Tap to read values beyond the end colors. Water surfaces give no indication of depth. Missing elevations are masked. The scale bar is approximate.</p>
<p>USDA and USGS The National Map supply the orthoimagery. Contrast and color are adjusted for display. Dates and native resolution vary. This map is for exploration.</p>
<p><a href="https://www.mass.gov/info-details/massgis-data-municipalities">MassGIS</a> · <a href="https://elevation.nationalmap.gov/arcgis/rest/services/3DEPElevation/ImageServer">3DEP elevation</a> · <a href="https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer">Aerial imagery</a> · <a id="sourceLink" download="manifest.json">Source manifest</a></p></dialog>`)
 .replace('</style>',`@media(max-width:620px){.legend{min-width:0;width:52%}.labels{font-size:9px}.labels span:nth-child(even){display:none}h1 span{display:none}#compare button{font-size:12px}}@media(max-height:420px) and (orientation:landscape){#compare{min-width:160px}#compare button{font-size:11px}#compare input{min-width:34px}.labels span:nth-child(even){display:none}}@media(max-width:365px){#sources{gap:1px}.pair{gap:2px}#settings{gap:4px}#distance{font-size:8px}}
</style>`)
 .replace('__APP__',()=>'__PAYLOAD__;'+js);
const contents='const TEMPLATE='+JSON.stringify(template)+',INDEX="'+readFileSync('towns.gz','base64')+'";\n'+read('maker.js');
const maker=await bundle(contents);
writeFileSync('Town Maker.html',read('maker.html').replace('__PREVIEW__',readFileSync('sample.webp','base64')).replace('__MAKER__',()=>maker.replaceAll('</script','<\\/script')).replace(/[ \t]+$/gm,'').trimEnd()+'\n');
