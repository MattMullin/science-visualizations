import * as T from 'three'

// Enlarged schematic spacecraft. X spans the arrays, -Y faces the surface.
export function satellite(){
 const bus=new T.Group()
 const alloy=new T.MeshStandardMaterial({color:0xe4e8e9,metalness:.34,roughness:.45})
 const foil=new T.MeshStandardMaterial({color:0xf0a74a,metalness:.48,roughness:.36})
 const dark=new T.MeshStandardMaterial({color:0x172334,roughness:.4})
 const glass=new T.MeshStandardMaterial({color:0x294764,metalness:.6,roughness:.25})
 function solid(geo,m,x,y,z,g=bus){
   const obj=new T.Mesh(geo,m);obj.position.set(x,y,z);g.add(obj);return obj
 }
 const box=(m,x,y,z,w,h,d,g)=>solid(new T.BoxGeometry(w,h,d),m,x,y,z,g)
 const cyl=(m,x,y,z,r,h)=>solid(new T.CylinderGeometry(r,r,h,32),m,x,y,z)
 box(alloy,0,0,0,2.6,2.15,2.15)
 box(foil,0,.8,0,2.7,1.05,2.25)
 box(alloy,0,1.39,0,2.84,.14,2.31)
 box(dark,0,-.9,0,2.77,.15,2.22)
 for(const s of [-1,1]){
   box(dark,0,-.29,s*1.08,2.35,.85,.04)
   for(let j=0;j<10;j++)box(alloy,j*.237-1.067,-.29,s*1.12,.176,.73,.05)
   box(alloy,s*1.35,-.02,0,.08,1.76,1.95)
   box(foil,s*1.43,0,0,.1,1.52,1.68)
   for(let j=-2;j<=2;j++)box(alloy,j*.49,.79,s*1.135,.036,1.04,.04)
 }
 cyl(dark,0,-1.26,0,.99,.52)
 cyl(alloy,0,-1.59,0,.95,.24)
 cyl(glass,0,-1.73,0,.83,.08)
 cyl(foil,0,-1.82,0,.34,.22)
 cyl(dark,0,-1.96,0,.24,.14)
 cyl(glass,.72,1.62,.34,.35,.4)
 cyl(alloy,.72,1.87,.34,.42,.1)
 cyl(alloy,-.68,1.8,-.34,.046,1.1)
 cyl(foil,-.68,2.37,-.34,.12,.14)
 const canvas=document.createElement('canvas');canvas.width=512;canvas.height=256
 const ctx=canvas.getContext('2d')
 ctx.fillStyle='#7795bb';ctx.fillRect(0,0,512,256)
 for(let y=0;y<8;y++)for(let x=0;x<16;x++){
   ctx.fillStyle=['#0f2753','#183869','#122e60','#173561'][(x*y+x+y)%4]
   ctx.fillRect(x*32+1,y*32+1,30,30)
   ctx.fillStyle='#385482';ctx.fillRect(x*32+15,y*32+1,1,30)
 }
 const tex=new T.CanvasTexture(canvas);tex.colorSpace=T.SRGBColorSpace
 const panel=new T.MeshPhongMaterial({map:tex,side:T.DoubleSide,specular:0x63789f,shininess:18})
 for(const s of [-1,1]){
   const wing=new T.Group();bus.add(wing);wing.rotation.x=-.36
   box(alloy,1.91*s,0,0,1.2,.14,.16,wing)
   box(foil,1.65*s,0,0,.55,.49,.48,wing)
   for(let j=0;j<2;j++){
     const x=s*(3.75+j*2.94)
     box(alloy,x,0,0,2.91,1.93,.079,wing)
     for(const f of [-1,1])solid(new T.PlaneGeometry(2.81,1.82),panel,x,0,f*.07,wing)
     box(foil,x,0,0,.043,1.89,.152,wing)
   }
 }
 return bus
}
