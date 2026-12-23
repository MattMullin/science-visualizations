import numpy as np, math
from numba import njit

@njit
def raster(p,faces,x,y,r,w):
    h=w//2
    norm=np.zeros_like(p)
    for i,j,k in faces:
        a,b,c=p[j,0]-p[i,0],p[j,1]-p[i,1],p[j,2]-p[i,2]
        d,e,f=p[k,0]-p[i,0],p[k,1]-p[i,1],p[k,2]-p[i,2]
        for q in (i,j,k):
            norm[q,0]+=b*f-c*e
            norm[q,1]+=c*d-a*f
            norm[q,2]+=a*e-b*d
    for i in range(len(norm)):
        m=math.sqrt(norm[i,0]**2+norm[i,1]**2+norm[i,2]**2)
        for l in range(3): norm[i,l]/=max(m,1e-12)
    radius=np.zeros((h,w),np.float32)
    out=np.zeros((h,w,3),np.float32)
    for i,j,k in faces:
        x0,x1,x2=x[i],x[j],x[k]
        if x1-x0>w/2: x1-=w
        if x2-x0>w/2: x2-=w
        if x0-x1>w/2: x1+=w
        if x0-x2>w/2: x2+=w
        y0,y1,y2=y[i],y[j],y[k]
        det=(x1-x0)*(y2-y0)-(x2-x0)*(y1-y0)
        if abs(det)<1e-12: continue
        for v in range(max(0,math.ceil(min(y0,y1,y2))),min(h,1+math.floor(max(y0,y1,y2)))):
            for u in range(math.ceil(min(x0,x1,x2)),1+math.floor(max(x0,x1,x2))):
                a=((u-x0)*(y2-y0)-(v-y0)*(x2-x0))/det
                b=((v-y0)*(x1-x0)-(u-x0)*(y1-y0))/det
                c=1-a-b
                if min(a,b,c)<-1e-5: continue
                col=u%w
                z=r[i]*c+r[j]*a+r[k]*b
                if z>radius[v,col]:
                    radius[v,col]=z
                    for l in range(3):
                        out[v,col,l]=norm[i,l]*c+norm[j,l]*a+norm[k,l]*b
    return radius,out
