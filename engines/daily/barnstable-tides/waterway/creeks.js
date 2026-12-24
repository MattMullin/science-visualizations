// Independent surface layer. Never treat these classifications as bed elevations.
let aerialMask,ebb=0
async function initCreeks(){
 const data=packaged('creeks.gz')
 const bytes=Uint8Array.fromBase64?Uint8Array.fromBase64(data):Uint8Array.from(atob(data),c=>c.charCodeAt(0))
 aerialMask=new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer())
 if(aerialMask.length!==10240*3584*2)throw Error('Incomplete aerial water mask')
 gl.activeTexture(gl.TEXTURE4)
 const tex=gl.createTexture()
 gl.bindTexture(gl.TEXTURE_2D_ARRAY,tex)
 for(const flag of [gl.TEXTURE_MIN_FILTER,gl.TEXTURE_MAG_FILTER])gl.texParameteri(gl.TEXTURE_2D_ARRAY,flag,gl.NEAREST)
 gl.texImage3D(gl.TEXTURE_2D_ARRAY,0,gl.RG8,5120,3584,2,0,gl.RG,gl.UNSIGNED_BYTE,aerialMask)
 gl.uniform1i(loc('creeks'),4)
 gl.activeTexture(gl.TEXTURE0)
}
function creekAt(x,y){
 if(!aerialMask||!$('channels').checked||x<0||x>=20480||y<0||y>=7168)return 0
 const i=Math.floor(x/2),j=Math.floor(y/2)
 return aerialMask[2*((j+(i>=5120?3584:0))*5120+i%5120)]
}
function creekUniforms(){
 gl.uniform1i(loc('showCreeks'),$('channels').checked?1:0)
 const t=performance.now()*.001
 if(flowMode){
   const r=flowMeta.data
   ebb=Math.tanh(14*(r[Math.min(flowIndex+1,288)][3]-r[Math.max(0,flowIndex-1)][3]))
 }else if(compare)ebb=0
 else{
   const a=levelAt(viewTime-300000),b=levelAt(viewTime+300000)
   ebb=a&&b?Math.tanh(14*(b.m-a.m)):0
 }
 const dt=Math.min(.4,t-(creekUniforms.time??t))
 creekUniforms.time=t
 if(!matchMedia('(prefers-reduced-motion: reduce)').matches)creekUniforms.phase=((creekUniforms.phase||0)+dt*ebb*.12)%1
 gl.uniform1f(loc('ripples'),creekUniforms.phase||0)
}
$('channels').onchange=()=>{
 document.body.classList.toggle('bareModel',!$('channels').checked)
 draw()
}
