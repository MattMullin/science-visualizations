#include <bits/stdc++.h>
using namespace std;
using B=unsigned char;
float mixf(float a,float b,float f){return a+f*(b-a);}
float sat(float x){return clamp(x,0.f,1.f);}
float table[64][64][64];
float noise(float x,float y,float z){
 int i=floorf(x),j=floorf(y),k=floorf(z);
 x-=i;y-=j;z-=k;
 x=x*x*(3-2*x);y=y*y*(3-2*y);z=z*z*(3-2*z);
 auto row=[&](int a,int b){auto p=table[a&63][b&63];return mixf(p[i&63],p[(i+1)&63],x);};
 return mixf(mixf(row(k,j),row(k,j+1),y),mixf(row(k+1,j),row(k+1,j+1),y),z);
}
float fractal(float x,float y,float z,int n){
 float s=0,a=1;
 for(int i=0;i<n;i++){
 s+=a*noise(x,y,z);a*=.62f;
 float t=1.6f*x+1.23f*y;y=1.6f*y-1.23f*x;x=t;z*=2.04f;
 }return s;
}
constexpr int X=192,Z=320,Y=384;
B sdf[Y][Z][X];
struct V{B rho,light;};
V web[Y][Z][X];
float field(float x,float y,float z){
 int i=x,j=y,k=z;
 if(i<1||i>=X-1||j<1||j>=Y-1||k<1||k>=Z-1)return -6;
 auto row=[&](int a,int b){auto p=sdf[a][b];return mixf(p[i],p[i+1],x-i);};
 return (mixf(mixf(row(j,k),row(j,k+1),z-k),mixf(row(j+1,k),row(j+1,k+1),z-k),y-j)-128)/24;
}
float density(float x,float y,float z,int n){
 if(field(x,y,z)<-4.8)return 0;
 float a=x*.095,b=y*.096,c=z*.071;
 float u=fractal(a,b,c,n),v=fractal(a+29,b,c,n);
 float w=fractal(a+.68*u,b+.67*v,c+.21*u,n);
 float d=field(x+4*u,y+4*v,z+4*w)+.88*w;
 return sat((d+1.65)*.42)*sat(.25+.38*w+.19*u+.17*d)*sat((d+2.6)*.85);
}
int bake(){
 mt19937 rng(679);
 for(auto &p:table)for(auto&r:p)for(auto&x:r)x=rng()/2147483648.f-1;
 fread(sdf,1,sizeof sdf,fopen("sdf","rb"));
 #pragma omp parallel for
 for(int j=0;j<Y;j++)for(int k=0;k<Z;k++)for(int i=0;i<X;i++)
 web[j][k][i].rho=round(255*density(i,j,k,4));
 static float shade[Y][X],prev[Y][X];
 for(int k=Z-1;k>=0;k--){
 for(int j=0;j<Y-1;j++)for(int i=0;i<X-1;i++){
 auto &p=web[j][k][i];
 float l=mixf(mixf(prev[j][i],prev[j][i+1],.49),mixf(prev[j+1][i],prev[j+1][i+1],.49),.78);
 shade[j][i]=l+p.rho*.00097;
 p.light=p.rho||sdf[j][k][i]>18?round(255*expf(-l)):0;
 } memcpy(prev,shade,sizeof prev);}
 fwrite(web,1,sizeof web,fopen("web","wb"));
 return 0;
}
