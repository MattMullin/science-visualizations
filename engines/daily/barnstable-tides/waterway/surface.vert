uniform sampler2D grid;
uniform vec2 center,cell,screen,origin;
out vec2 world;
uniform float tilt,yaw,ppm,plane,vertical,shift;
uniform int surface;
out vec2 uv;
out float altitude,missing;
float readHeight(vec4 v){return (dot(floor(v.rg*255.+.5),vec2(256.,1.))-32768.)*.01;}
void main(){
 ivec2 p=ivec2(gl_VertexID/2,gl_InstanceID+gl_VertexID%2);
 vec4 v=texelFetch(grid,p,0);
 float h=readHeight(v);
 missing=step(h,-320.);
 altitude=mix(h,plane,missing);
 uv=(vec2(p)+.5)/vec2(textureSize(grid,0));
 world=origin+(vec2(p)+.5)*cell;
 vec2 q=world-center;
 vec2 xy=mat2(cos(yaw),sin(yaw),-sin(yaw),cos(yaw))*q;
 float z=surface==1?0.:(altitude-plane)*vertical;
 float up=z*cos(tilt)-xy.y*sin(tilt);
 float toward=z*sin(tilt)+xy.y*cos(tilt);
 gl_Position=vec4(vec2(xy.x,up)*ppm*2./screen+vec2(0.,shift),-toward/35000.,1.);
}
