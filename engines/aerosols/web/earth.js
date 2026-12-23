// Orthographic and equirectangular projections share the same camera and texture coordinates.
const vertex = `#version 300 es
void main(){
  vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);
  gl_Position=vec4(p*2.-1.,0.,1.);
}`;

const fragment = `#version 300 es
precision highp float;
uniform vec2 center, angle;
uniform float radius, fraction;
uniform bool flatMap, film;
uniform sampler2D day, night, first, second, studio;
uniform vec4 layers;
out vec4 color;
const float PI=3.14159265;

vec4 opticalDepth(sampler2D field, vec2 uv){
  vec2 size=vec2(textureSize(field,0));
  vec2 st=vec2(uv.x+.5/size.x,(uv.y*(size.y-1.)+.5)/size.y);
  return (exp(texture(field,st)*255./22.)-1.)*.001;
}

vec3 composite(vec2 uv){
  vec2 photo=vec2(uv.x,1.-uv.y);
  if(film) return texture(studio,photo).rgb;
  vec3 land=texture(day,photo).rgb;
  vec3 black=texture(night,photo).rgb;
  float lights=max(0.,black.r-.17);
  vec3 base=land*vec3(.32,.32,.26)+vec3(.003,.012,.016)+vec3(1.,1.,.94)*pow(lights,1.24);
  vec4 tau=mix(opticalDepth(first,uv),opticalDepth(second,uv),fraction);
  // Different thresholds emphasize individual species. Hue mixtures are qualitative.
  vec4 signal=max((tau-vec4(.009,.014,.018,.014))/vec4(.091,.236,.168,.187),0.);
  vec4 weight=pow(signal,vec4(1.55,1.44,1.85,1.67))*layers;
  float total=dot(weight,vec4(1.));
  vec3 tint=mat4x3(vec3(1.,.36,.21),vec3(.80,.59,.95),vec3(.50,.75,.93),vec3(.15,.87,.20))*weight;
  tint/=max(total,.00001);
  tint=mix(tint,vec3(1.,.99,.93),.64*smoothstep(1.,9.,total));
  return mix(base,tint,.92*(1.-exp(-1.2*total)));
}
void main(){
  vec2 p=(gl_FragCoord.xy-center)/radius;
  float d=length(p);
  vec3 sky=vec3(.007,.017,.032)+vec3(.012,.028,.048)*exp(-.48*d*d);
  vec2 uv;
  float z=1., edge=1.;
  if(flatMap){
    uv=vec2(.5)+angle/vec2(2.*PI,PI)+p*vec2(.25,.5);
    if(abs(p.x)>2. || uv.y<0. || uv.y>1.){color=vec4(sky,1.);return;}
  }else{
    sky+=vec3(.05,.19,.29)*exp(-42.*abs(d-1.));
    if(d>1.+1./radius){color=vec4(sky,1.);return;}
    z=sqrt(max(0.,1.-d*d));
    float c=cos(angle.y),s=sin(angle.y);
    uv=.5+vec2((angle.x+atan(p.x,c*z-s*p.y))/(2.*PI),asin(clamp(c*p.y+s*z,-1.,1.))/PI);
    edge=1.-smoothstep(-.75,.75,(d-1.)*radius);
  }
  vec3 earth=composite(uv);
  earth*=.64+.36*smoothstep(0.,.6,z);
  earth+=vec3(.17,.43,.62)*pow(1.-z,6.);
  color=vec4(mix(sky,earth,edge),1.);
}`;

export async function renderer(canvas){
  const gl=canvas.getContext('webgl2',{alpha:false,antialias:false,preserveDrawingBuffer:false});
  if(!gl) throw Error('This viewer needs WebGL 2.');
  const program=gl.createProgram();
  for(const [kind,src] of [[gl.VERTEX_SHADER,vertex],[gl.FRAGMENT_SHADER,fragment]]){
    const shader=gl.createShader(kind);
    gl.shaderSource(shader,src);
    gl.compileShader(shader);
    if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(shader));
    gl.attachShader(program,shader);
  }
  gl.linkProgram(program);
  if(!gl.getProgramParameter(program,gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program));
  gl.useProgram(program);
  const locations={};
  const u=name=>locations[name]??=gl.getUniformLocation(program,name);
  const images=['day','night','first','second','studio'].map((name,i)=>{
    gl.uniform1i(u(name),i);
    gl.activeTexture(gl.TEXTURE0+i);
    const tex=gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D,tex);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,1,1,0,gl.RGBA,gl.UNSIGNED_BYTE,null);
    return tex;
  });
  function upload(i,img){
    gl.activeTexture(gl.TEXTURE0+i);
    gl.bindTexture(gl.TEXTURE_2D,images[i]);
    if(img.grid){
      const tex=images[i];
      if(tex.w!==img.w){
        gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,img.w,img.h,0,gl.RGBA,gl.UNSIGNED_BYTE,img.grid);
        tex.w=img.w;
      }else gl.texSubImage2D(gl.TEXTURE_2D,0,0,0,img.w,img.h,gl.RGBA,gl.UNSIGNED_BYTE,img.grid);
    }
    else gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,img);
  }
  await Promise.all(['day','night'].map(async(name,i)=>{
    const img=new Image();
    img.src='./v1/'+name+'.jpg';
    await img.decode();
    upload(i,img);
  }));
  let left=2, right=3, videoTime=-1;
  const resident=[];
  return (view,a,b,video)=>{
    const {w,h,x,y,r,lon,lat,map,t,layers}=view;
    // Render at phone pixel density. Limit the buffer on tablets and large displays.
    const scale=Math.min(window.devicePixelRatio,3,Math.sqrt(3700000/(w*h)));
    if(canvas.width!==Math.round(w*scale)||canvas.height!==Math.round(h*scale)){
      canvas.width=Math.round(w*scale);
      canvas.height=Math.round(h*scale);
      gl.viewport(0,0,canvas.width,canvas.height);
    }
    if(video){
      if(videoTime!==video.currentTime){
        upload(4,video);
        videoTime=video.currentTime;
      }
    }else{
      // Reuse the previous right grid as the new left, transferring just one grid.
      if(resident[right]===a)[left,right]=[right,left];
      if(resident[left]!==a){upload(left,a);resident[left]=a}
      if(resident[right]!==b){upload(right,b);resident[right]=b}
      gl.uniform1i(u('first'),left);
      gl.uniform1i(u('second'),right);
    }
    gl.uniform2f(u('center'),x*scale,(h-y)*scale);
    gl.uniform2f(u('angle'),lon,lat);
    gl.uniform1f(u('radius'),r*scale);
    gl.uniform1f(u('fraction'),view.fraction||0);
    gl.uniform1i(u('flatMap'),map);
    gl.uniform1i(u('film'),!!video);
    gl.uniform4fv(u('layers'),layers);
    gl.drawArrays(gl.TRIANGLES,0,3);
  };
}
