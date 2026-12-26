#version 300 es
precision highp float;
precision highp sampler3D;
uniform sampler3D volume,grain;
uniform sampler2D sky;
uniform vec3 eye,forward,right,up;
uniform vec2 res;
uniform float lens,ir,stepSize;
out vec4 frag;
void main(){
 vec2 uv=(gl_FragCoord.xy-.5*res)/res.y*lens;
 vec3 d=normalize(forward+right*uv.x+up*uv.y);
 vec3 a=(vec3(-24,-64,-30)-eye)/d,b=(vec3(24,32,50)-eye)/d;
 vec3 lo=min(a,b),hi=max(a,b);
 float t=max(.01,max(lo.x,max(lo.y,lo.z))),end=min(hi.x,min(hi.y,hi.z));
 t+=stepSize*fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.005837))));
 vec3 col=vec3(0);float T=1.;
 for(int i=0;i<580;i++){
 if(t>end||T<.005)break;
 vec3 p=eye+t*d;
 vec3 q=(p.xzy+vec3(24,30,64))/vec3(48,80,96);
 vec2 v=texture(volume,q).rg;
 if(v.g+v.r<.001){t+=1.3;continue;}
 vec3 n=texture(grain,p*.063).rgb-.5;
 vec3 h=texture(grain,p*.216+n*.06).rgb-.5;
 float f=dot(n+h*.6,vec3(1.2,.65,.81));
 v=texture(volume,q+(n+.4*h)*.006).rg;
 float rho=max(0.,v.r*(1.+f)+.09*f*min(1.,v.r*12.));
 float alpha=1.-exp(-rho*stepSize*mix(1.55,.43,ir));
 float s=v.g,rim=s*s*(1.-v.r)*(1.05+.74*f);
 vec3 base=vec3(12,8,17)+vec3(31,15,14)*(.6+.52*f)+s*vec3(156,73,26)+rim*vec3(148,186,156);
 vec3 warm=vec3(28,13,38)+vec3(85,51,13)*(.46+.6*f)+s*vec3(148,87,34)+rim*vec3(89,92,70);
 col+=T*alpha*mix(base,warm,ir)/255.;
 T*=1.-alpha;t+=stepSize;
 }
 vec2 st=vec2(.5)+vec2(atan(d.x,d.y)*.46,asin(d.z)*.78);
 vec3 bg=texture(sky,st).rgb*mix(vec3(1),vec3(.74,.9,1.45),ir);
 frag=vec4((col+T*bg-.016)*(1.22-.24*dot(uv,uv)),1);
}
