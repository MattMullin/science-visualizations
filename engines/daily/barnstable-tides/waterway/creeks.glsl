uniform highp sampler2DArray creeks;
uniform int showCreeks;
uniform float ripples;
vec2 channelAt(vec2 pos){
 int l=int(pos.x>=10240.);
 return texelFetch(creeks,ivec3(ivec2(pos*.5)-ivec2(l*5120,0),l),0).rg;
}
vec3 mappedSurface(vec2 code){
 float stage=smoothstep(-1.8,1.6,plane);
 vec3 base=mix(vec3(.10,.38,.49),vec3(.10,.50,.59),stage);
 float grain=noise(world*.021)*.07+noise(world*.17+vec2(.14,-.23)*clockTime)*.052;
 float phase=code.g*6.283185-ripples*6.283185;
 float waves=code.g>0.?pow(.5+.5*cos(phase+noise(world*.044)*1.1),4.)*.082:0.;
 return base+vec3(.78,.92,1.)*(grain+waves-.05);
}
