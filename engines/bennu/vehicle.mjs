import * as T from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
const V=(...args)=>new T.Vector3(...args)
export async function vehicle(origin){
 const root=(await new GLTFLoader().loadAsync(window.asset('vehicle.glb'))).scene
 root.updateMatrixWorld(true)
 const craft=new T.Group(),wings=[new T.Group(),new T.Group()]
 const scale=6.2/(5.29653+5.27837)
 // VTAD X = HGA, Y = science deck, Z = negative spacecraft Y.
 const conversion=new T.Matrix4().makeRotationX(Math.PI/2).scale(V(scale,scale,scale))
 const port=V(-.09288,1.548,1.1656)
 const shift=origin.clone().sub(port.clone().applyMatrix4(conversion))
 conversion.setPosition(shift)
 const children=[]
 root.traverse(m=>{if(m.isMesh)children.push(m)})
 for(const m of children){
   let parent=m,part=''
   while(parent){
      if(parent.name==='Array'||parent.name==='array_gobstopper')part='wing'
      if(parent.name==='Tagsam'||parent.name==='Tagsam_housing_cover')part='arm'
      parent=parent.parent
   }
   if(part==='arm'||m.name==='_root')continue
   let geo=m.geometry.clone().applyMatrix4(m.matrixWorld)
   const mat=m.material.clone()
   if(mat.name==='foil_silver'){mat.metalness=.82;mat.roughness=.32;mat.normalScale.setScalar(.95)}
   if(mat.name==='AA_gold_metal'){mat.metalness=.74;mat.roughness=.31}
   if(mat.name==='AA_bronze'){mat.metalness=.62}
   if(mat.name==='white_krinkle'||mat.name==='white krinkle')mat.normalScale?.setScalar(.65)
   if(mat.name==='shiny_panels'){
      // A blue anti-reflective tint. Preserve the panel grid from the NASA atlas.
      mat.metalness=.48;mat.roughness=.37
      mat.onBeforeCompile=shader=>{
        shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>',`
          #include <map_fragment>
          float cell=clamp(diffuseColor.r*22.,0.,1.);
          diffuseColor.rgb=mix(vec3(.012,.032,.085),vec3(.31,.46,.60),cell);
        `)
      }
   }
   if(m.name.startsWith('HGA')&&mat.name.includes('white')){
     mat.color.set(0xd2c9b8);mat.roughness=.75;mat.normalScale?.setScalar(1.25)
   }
   if(m.name.startsWith('BUS')||m.name.startsWith('side_bits')){
     mat.color.multiplyScalar(.52)
     mat.normalScale?.setScalar(1.1)
   }
   if(mat.name==='AA_Array_final')mat.roughness=.57
   const add=(group,g)=>{
     const item=new T.Mesh(g,mat);item.name=m.name
     item.castShadow=true;item.receiveShadow=true;group.add(item)
   }
   if(part!=='wing'){add(craft,geo.applyMatrix4(conversion));continue}
   // The two wings share one VTAD primitive. Separate triangles on each side
   // and express them in the corresponding NAIF solar array frame.
   for(let j=0;j<2;j++){
     const sign=j===0?-1:1
     const pivot=V(1.46,-.2,sign*1.97)
     const indices=[],ix=geo.index?.array,positions=geo.attributes.position
     for(let k=0;k<(ix?.length||positions.count);k+=3){
       const a=ix?ix[k]:k
       if(positions.getZ(a)*sign>0)indices.push(a,ix?ix[k+1]:k+1,ix?ix[k+2]:k+2)
     }
     if(!indices.length)continue
     const g=geo.clone();g.setIndex(indices)
     // Array +X toward hinge, +Z on active cell face (-Y in the VTAD GLB).
     const x=V(0,0,-sign),z=V(0,-1,0),y=z.clone().cross(x)
     g.translate(-pivot.x,-pivot.y,-pivot.z)
     g.applyMatrix4(new T.Matrix4().makeBasis(x,y,z).transpose().scale(V(scale,scale,scale)))
     wings[j].position.copy(pivot.applyMatrix4(conversion))
     add(wings[j],g)
   }
 }
 craft.add(...wings)
 // Close the empty stowage bay in the deployed-arm visualization mesh.
 const cap=new T.Mesh(new T.BoxGeometry(.43,.365,.026),new T.MeshStandardMaterial({color:0x79756e,metalness:.55,roughness:.44}))
 cap.position.copy(V(-.88,1.75,0).applyMatrix4(conversion));cap.castShadow=cap.receiveShadow=true;craft.add(cap)
 const eye=new T.Mesh(new T.CylinderGeometry(.026,.029,.016,32),new T.MeshStandardMaterial({color:0x101520,metalness:.6,roughness:.16}))
 eye.rotation.x=Math.PI/2;eye.position.copy(origin);craft.add(eye)
 return {craft,wings}
}
