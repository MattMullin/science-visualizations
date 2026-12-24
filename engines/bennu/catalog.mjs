import {writeFileSync} from 'node:fs'
const root='https://sbnarchive.psi.edu/pds4/orex/orex.altimetry/data_derived_altimetry_lidar_tileset_models/global_tileset_models/OLAv21_05cm/Group_'
const ids=[]
for(const group of 'ABCD'){
 const res=await fetch(root+group+'/')
 if(!res.ok)throw Error(group+' '+res.status)
 for(const m of (await res.text()).matchAll(/href="l_00050mm_alt_dtm_([0-9]{4}[ns][0-9]{5})_v021\.fits"/g))ids.push(group+m[1])
}
if(ids.length!==800||new Set(ids).size!==800)throw Error('Review changes in PDS product listings')
writeFileSync('site/catalog.js','// PDS OLA v21 5 cm DTM keys. Group, latitude, hemisphere and east longitude.\nexport const catalog=['+ids.map(x=>JSON.stringify(x)).join(', ')+']\n')
