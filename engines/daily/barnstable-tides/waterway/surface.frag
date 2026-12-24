uniform sampler2D grid;
uniform vec2 limits;
in vec2 world;
uniform float plane,opacity,clockTime,yaw;
uniform int surface,change;
in vec2 uv;
in float altitude,missing;
out vec4 color;
float hash(vec2 p){
 vec3 q=fract(p.xyx*vec3(.1031,.1030,.0973));
 q+=dot(q,q.yzx+33.33);
 return fract((q.x+q.y)*q.z);
}
float noise(vec2 p){
 vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
 return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);
}
vec3 bottom(float d){
 vec3 c=mix(vec3(.96,.88,.64),vec3(.44,.90,.79),smoothstep(0.,.17,d));
 c=mix(c,vec3(.075,.68,.68),smoothstep(.15,.42,d));
 c=mix(c,vec3(.045,.365,.53),smoothstep(.37,.72,d));
 return mix(c,vec3(.046,.142,.33),smoothstep(.70,1.,d));
}
vec3 land(float h){
 float f=h/(limits.y-plane);
 vec3 c=mix(vec3(1.,.94,.74),vec3(.87,.73,.48),smoothstep(0.,min(.37,1.5/(limits.y-plane)),f));
 c=mix(c,vec3(.46,.54,.31),smoothstep(.22,.55,f));
 c=mix(c,vec3(.22,.35,.24),smoothstep(.51,.87,f));
 return mix(c,vec3(.56,.53,.37),smoothstep(.83,1.1,f));
}
void main(){
 if(missing>0.000001) discard;
 vec4 tex=texture(grid,uv);
 float h=altitude-plane;
 float d=max(0.,-h/(plane-limits.x));
 if(surface==1){
   if(h>=0.)discard;
   vec2 p=world;
   p=mat2(.91,.41,-.41,.91)*p;
   p.y+=noise(p*.025)*6.;
   float t=clockTime;
   float a=noise(p*vec2(.07,.32)+vec2(.14*t,-.6*t));
   float b=noise(p*vec2(.23,.97)+vec2(t*.26,t*.78));
   float glint=pow(a*.62+b*.38,8.);
   float shine=exp(-pow(abs(world.x/20480.*.85+world.y/7168.*.55-.6-.19*sin(yaw))*4.,2.));
   vec3 c=mix(vec3(.10,.87,.79),vec3(.01,.31,.50),smoothstep(.02,.55,d));
   c=mix(c,vec3(.01,.12,.27),smoothstep(.52,1.,d));
   c+=vec3(.72,.91,1.)*(.19*shine+(a+b-1.)*.09+glint*(.3+1.4*shine));
   color=vec4(c,opacity*(.64+.36*smoothstep(0.,.45,d))*smoothstep(0.,.12,-h));
 }else{
   vec3 c=h>0.?land(h):bottom(d);
   if(change==1){
     float f=texelFetch(grid,ivec2(uv*vec2(textureSize(grid,0))),0).a*255.-128.;
     c=mix(vec3(.37,.43,.48),f<0.?vec3(1.,.41,.18):vec3(.15,.93,.86),step(.5,abs(f))*(.4+.6*min(1.,abs(f)/100.)));
   }
   float shade=tex.b*255./142.;
   c*=.18+.82*shade;
   c+=vec3(1.,.91,.81)*max(0.,shade-1.)*.28;
   color=vec4(c,1.);
 }
}
