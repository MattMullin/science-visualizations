#include "volume.cpp"
using C=float __attribute__((vector_size(16)));
constexpr int R=32,W=48*R,H=80*R,N=64;
struct Strip{int x;vector<C> data;};
struct Layer{vector<Strip> rows;float y;};
Layer layers[N];
void integrate(int n){
 Layer& l=layers[n];l.y=n*1.5-63.25;l.rows.resize(H);
 for(int k=1;k<H-1;k++){
 auto&r=l.rows[k];r.x=W;
 float z=k*4.f/R;
 int lo=W,hi=0;
 for(int i=0;i<X;i++)for(int j=n*6;j<n*6+6;j++)if(sdf[j][int(z)][i]>20){lo=min(lo,i);hi=max(hi,i);}
 if(hi==0)continue;
 r.x=max(0,(lo-2)*R/4);
 for(int i=r.x;i<min(W,(hi+2)*R/4);i++){
 float x=i*4.f/R;
 C col={};
 for(int j=0;j<12;j++){
 float y=n*6+j*.5;
 float d=density(x,y,z,7);if(d<=0||y>=383)continue;
 float f=fractal(.3*x,.34*y,.24*z,5);
 float a=1-expf(-d*.192f*max(.05f,1+.76f*f));
 auto light=[&](int b){auto p=web[b][int(z)],q=web[b][int(z)+1]; int m=x;return mixf(mixf(p[m].light,p[m+1].light,x-m),mixf(q[m].light,q[m+1].light,x-m),z-int(z));};
 float s=mixf(light(int(y)),light(int(y)+1),y-int(y))/255;
 float rim=s*s*(1-d)*(1.05f+.65f*f);
 float dust=.6+.38*f+.16*noise(x,y,z);
 C tint=C{12,8,17,0}+dust*C{31,15,14,0}+s*C{156,73,26,0}+rim*C{148,186,156,0};
 tint[3]=1;
 col+=tint*(a*(1-col[3]));
 }
 r.data.push_back(col);
 }
 }
}
constexpr int A=5400,D=3200;
C sky[D][A];
void heavens(){
 #pragma omp parallel for
 for(int y=0;y<D;y++)for(int x=0;x<A;x++){
 float u=(x-A*.5)/D,v=(y-D*.5)/D;
 float a=fractal(4*u,4*v,31,7),b=fractal(6*u,6*v,9,6);
 float f=fractal(8*u+.92*a,8*v+.75*b,7,9);
 float h=expf(-6*u*u-5*v*v);
 float m=sat(.49+.24*a+.17*f+.11*b);
 float cool=sat(.52+1.45*v+.28*b-.25*a);
 sky[y][x]=C{5,7,17,0}+(h*.78f+.22f)*(.29f+m)*(C{99,41,32,0}*(1-cool)+C{18,84,119,0}*cool+C{50,39,53,0}*(.22f+.16f*f));
 }
 mt19937 g(43);auto rand01=[&](){return g()/4294967296.f;};
 for(int i=0;i<47000;i++){
 int x=g()%A,y=g()%D;
 float r=.32f+.46f*rand01()+2.15f*powf(rand01(),100);
 float t=rand01(),amp=(.13f+.87f*rand01())*r;
 C color=amp*(t*C{255,151,93,0}+(1-t)*C{143,201,255,0});
 int b=r>1.35?55*r:7;
 for(int j=-b;j<=b;j++)for(int k=-b;k<=b;k++){
 if(y+j<0||y+j>=D||x+k<0||x+k>=A)continue;
 float d=(j*j+k*k)/(r*r);
 float q=expf(-d*.65f)+.13f*expf(-.28f*sqrtf(d));
 if(b>7)q+=.22f*expf(-sqrtf(d)*.087f-abs(abs(j)-abs(k))*.86f)+.033f*expf(-sqrtf(d)*.067f);
 sky[y+j][x+k]+=color*q;
 }
 }
}
int main(int argc,char**argv){
 bake();heavens();
 if(argc==1){
 FILE*f=fopen("sky.rgb","wb");for(auto&r:sky)for(auto&p:r)for(int i=0;i<3;i++)putc(clamp(int(p[i]),0,255),f);return 0;}
 int w=atoi(argv[1]),h=w*9/16;
 #pragma omp parallel for schedule(dynamic)
 for(int i=0;i<N;i++)integrate(i);
 vector<B> rgb(w*h*3);
 for(int frame=atoi(argv[2]);frame<=atoi(argv[3]);frame++){
 float t=frame/359.f,t2=t*t*(3-2*t);
 float cy=-166+132*(t*.34+t2*.66),cx=-.5+2.2*t2,cz=15+10*t2,scale=h/(.435-.035*t2);
 #pragma omp parallel for schedule(dynamic,8)
 for(int y=0;y<h;y++){
 vector<C> line(w);
 float v=(h*.5f-y)/scale;
 float sy=D*(.5f+v*.78f);int b=sy;
 for(int x=0;x<w;x++){
 float sx=A*.5f+D*.78f*(x-w*.5f)/scale;int a=sx;
 auto row=[&](int j){return sky[j][a]+(sky[j][a+1]-sky[j][a])*(sx-a);};
 line[x]=row(b)+(row(b+1)-row(b))*(sy-b);
 }
 for(int n=N-1;n>=0;n--){
 auto&l=layers[n];float dist=l.y-cy;if(dist<1)continue;
 float z=(cz+30+v*dist)*R;int k=z;
 if(k<0||k>=H-1)continue;
 auto&p=l.rows[k];auto&q=l.rows[k+1];
 float dx=dist*R/scale,base=(cx+24)*R-w*.5f*dx;
 int start=max(0,int(ceilf((max(p.x,q.x)-base)/dx))),end=min(w,int((min(p.x+int(p.data.size()),q.x+int(q.data.size()))-1-base)/dx));
 for(int x=start;x<end;x++){
 float u=base+x*dx;int i=u;
 auto sample=[&](const Strip&r){auto a=r.data.data()+(i-r.x);return a[0]+(a[1]-a[0])*(u-i);};
 C a=sample(p);a+=(sample(q)-a)*(z-k);line[x]=a+line[x]*(1-a[3]);
 }}
 for(int x=0;x<w;x++){
 C a=line[x];float m=(x-w*.5f)/w;
 float gain=1.22f-.94f*m*m-.54f*v*v;
 for(int j=0;j<3;j++)rgb[(y*w+x)*3+j]=clamp(int((a[j]-4)*gain),0,255);
 }}
 fwrite(rgb.data(),1,rgb.size(),stdout);
 if(frame%10==0)fprintf(stderr,"%d\n",frame);
 }
}
