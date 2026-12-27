// Native 3840 x 2160 point splats. Output RGB24 frames to stdout.
#include <cmath>
#include <cstdio>
#include <vector>
#include <algorithm>
using namespace std;
constexpr int W=3840,H=2160;
struct Point {float x,y,z,r,g,b;};
vector<Point> cloud;
float palette[][4]={{0,33,67,104},{10,47,130,157},{22,112,198,212},{34,218,239,229},{45,244,147,61},{65,255,189,63},{85,255,249,198}};
float pixels[H*W][3];
unsigned char out[H*W][3];
int main(int argc,char**argv){
 FILE*f=fopen("site/cloud.bin","rb");
 unsigned short v[4];
 while(fread(v,8,1,f)){
 float k=12.f/3937,x=(v[0]-32768)*k,y=(v[1]-32768)*k,z=(v[2]-32768)*k;
 int j=0;while(j<5&&palette[j+1][0]<z)++j;
 auto a=palette[j],b=palette[j+1];
 float t=clamp((z-a[0])/(b[0]-a[0]),0.f,1.f);
 float l=(.49f+.65f*min(1.f,v[3]/4400.f))*clamp((88-hypotf(x,y))/18,.04f,1.f);
 auto c=[&](int i){return l*(a[i]+t*(b[i]-a[i]));};
 cloud.push_back({x,y,z,c(1),c(2),c(3)});
 }
 for(int frame=atoi(argv[1]);frame<=atoi(argv[2]);frame+=atoi(argv[3])){
 float u=frame/359.f,s=u*u*(3-2*u),a=3.92f-1.56f*(.35f*u+.65f*s),e=.57f-.32f*s,d=197-134*s,h=34+31*s;
 float ca=cos(a),sa=sin(a),ce=cos(e),se=sin(e);
 fill_n(&pixels[0][0],W*H*3,0.f);
 for(auto p:cloud){
 float w=ca*p.x+sa*p.y,Z=d-ce*w-se*(p.z-h);
 if(Z<5)continue;
 float k=3250/Z,X=W*.5f+k*(ca*p.y-sa*p.x),Y=H*.5f-k*(ce*(p.z-h)-se*w);
 if(X<6||Y<6||X>=W-6||Y>=H-6)continue;
 float R=1.55f+min(2.7f,k*.044f),ir=1/(R*R),lum=clamp(d/Z,.45f,1.25f);
 for(int j=int(Y-R)+1;j<=Y+R;j++){
 float dy=(j-Y)*(j-Y);
 for(int i=int(X-R)+1;i<=X+R;i++){
 float l=(1-(dy+(i-X)*(i-X))*ir)*lum;
 if(l<=0)continue;
 auto q=pixels[j*W+i];
 q[0]=max(q[0],l*p.r);q[1]=max(q[1],l*p.g);q[2]=max(q[2],l*p.b);
 }}
 }
 for(int i=0;i<W*H;i++)for(int j=0;j<3;j++)out[i][j]=min(255.f,4+4*j+pixels[i][j]);
 fwrite(out,sizeof(out),1,stdout);
 }
}
