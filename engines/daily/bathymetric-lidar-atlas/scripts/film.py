"""Offscreen OpenGL, same grid, shaders and transforms as the browser."""
from pathlib import Path
import os,subprocess,sys,json,math,gzip
import numpy as np,moderngl as gl
from PIL import Image,ImageDraw,ImageFont
scenes=json.loads(Path('data/atlas.json').read_text('utf8'))
out=Path('film')
out.mkdir(exist_ok=True)
ctx=gl.create_standalone_context(require=330)
print(ctx.info['GL_RENDERER'],flush=True)
preview='--preview' in sys.argv
W,H=(1280,720) if preview else (3840,2160)
fb=ctx.simple_framebuffer((W,H),components=4)
fb.use()
def shader(ext):return '#version 330\n'+Path('terrain.'+ext).read_text()
prog=ctx.program(vertex_shader=shader('vert'),fragment_shader=shader('frag'))
vao=ctx.vertex_array(prog,[])
label=ctx.program(vertex_shader='''#version 330
out vec2 uv;
void main(){uv=vec2(gl_VertexID%2,gl_VertexID/2);gl_Position=vec4(uv*2.-1.,0.,1.);uv.y=1.-uv.y;}''',fragment_shader='''#version 330
in vec2 uv;out vec4 c;uniform sampler2D overlay;
void main(){c=texture(overlay,uv);}''')
quad=ctx.vertex_array(label,[])
ctx.blend_func=gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA
def font(size,bold=False):
    file=os.environ.get('ATLAS_BOLD' if bold else 'ATLAS_FONT','C:/Windows/Fonts/segoeui'+('b' if bold else '')+'.ttf')
    return ImageFont.truetype(file,size)
def caption(s,ex):
    im=Image.new('RGBA',(3840,2160))
    draw=ImageDraw.Draw(im)
    for y in range(2160):
        a=max(0,(y-1350)/810)**1.8
        b=max(0,(600-y)/600)**2
        draw.line((0,y,3840,y),fill=(2,13,26,int(228*a+130*b)))
    draw.text((150,122),'BATHYMETRIC    LiDAR    ATLAS',font=font(38,True),fill='#efffff')
    draw.text((3690,122),f'{order.index(s["id"])+1:02d}    /    05',font=font(40,True),fill='#efffff',anchor='ra')
    draw.text((145,1705),s['title'],font=font(142,True),fill='white')
    draw.text((154,1905),s['place']+'   /   '+s['region'],font=font(58),fill='#e2f4f6')
    year={'dry':'2015','maui':'2013','bear':'2021','vineyard':'2016','looe':'2016'}[s['id']]
    source='USGS · NOAA' if s['id']=='looe' else s['agency']
    draw.text((3690,1840),f'{source}   /   {year}   /   {s["spacing"]} DEM' if s['id']!='looe' else 'USGS  ·  NOAA   /   2016   /   2 m samples',font=font(45,True),fill='white',anchor='ra')
    draw.text((3690,1918),f'Dark gaps = no data    ·    Illustrative water    ·    {ex}× vertical scale',font=font(39),fill='#e0e8ec',anchor='ra')
    return ctx.texture((3840,2160),4,im.tobytes())
def load(s):
    n=s['n']
    raw=gzip.decompress((Path('data')/s['layers'][0]['file']).read_bytes())
    arr=np.zeros((n,n,4),dtype='u1')
    z=np.frombuffer(raw,'<i2',n*n).reshape(n,n).astype('i4')+32768
    arr[:,:,0]=z>>8
    arr[:,:,1]=z&255
    arr[:,:,2]=np.frombuffer(raw,'u1',n*n,n*n*2).reshape(n,n)
    return ctx.texture((n,n),4,arr.tobytes())
def frame(s,tex,cap,v,ex,water,time,shift=.05):
    n=s['n']
    x,y,yaw,tilt,span=v
    fb.clear(.018,.051,.089,1)
    tex.use()
    ctx.enable_only(gl.DEPTH_TEST)
    settings=dict(center=(x*n,y*n),cell=(s['dx'],s['dy']),screen=(W,H),limits=(s['low'],s['high']),plane=s['plane'],vertical=ex,ppm=W/(span*n*s['dx']),tilt=math.radians(tilt),yaw=math.radians(yaw),shift=shift,change=0,opacity=water,clockTime=time)
    for key,value in settings.items():prog[key].value=value
    prog['surface'].value=0
    vao.render(gl.TRIANGLE_STRIP,vertices=n*2,instances=n-1)
    ctx.enable(gl.BLEND)
    if water>0:
        prog['surface'].value=1
        vao.render(gl.TRIANGLE_STRIP,vertices=n*2,instances=n-1)
    if cap:
        ctx.disable(gl.DEPTH_TEST)
        cap.use()
        quad.render(gl.TRIANGLE_STRIP,vertices=4)
    return fb.read(components=3,alignment=1)
def pose(s,t):
    k=t*t*(3-2*t)
    a,b,ex=shots[s['id']]
    return [i+(j-i)*(.65*t+.35*k) for i,j in zip(a,b)],ex,1-min(1,max(0,(t-.06)*1.37))**1.4
shots={
 'dry':([.477,.511,-14,72,.97],[.42,.52,12,41,.71],4),
 'looe':([.522,.598,13,59,.93],[.544,.635,-15,30,.64],4),
 'maui':([.453,.478,-31,64,.94],[.399,.511,-61,34,.76],1),
 'bear':([.461,.294,11,65,.91],[.425,.333,35,35,.73],2),
 'vineyard':([.48,.49,-9,75,.91],[.511,.50,21,43,.66],4),
 'nantucket':([.4,.467,-24,66,.94],[.4,.467,-7,49,.8],4)}
order=['dry','looe','bear','vineyard','maui']
ff=os.environ.get('FFMPEG','ffmpeg')
def main():
    if not preview:
        s=scenes[0]
        tex=load(s)
        v,ex,w=pose(s,.43)
        raw=frame(s,tex,None,v,ex,.34,2.1,0)
        Image.frombytes('RGB',(W,H),raw).transpose(Image.Transpose.FLIP_TOP_BOTTOM).resize((1920,1080),Image.Resampling.LANCZOS).save('cover.jpg',quality=94)
        tex.release()
        proc=subprocess.Popen([ff,'-loglevel','error','-y','-f','rawvideo','-pix_fmt','rgb24','-s',f'{W}x{H}','-r','30','-i','-','-vf','vflip,scale=in_range=full:out_range=tv:out_color_matrix=bt709,format=yuv420p','-c:v','libx264','-threads','8','-crf','15','-preset','veryfast','-g','180','-keyint_min','180','-sc_threshold','0','-colorspace','bt709','-color_primaries','bt709','-color_trc','bt709','-an','-movflags','+faststart',str(out/'Atlas-master.mp4')],stdin=subprocess.PIPE)
    for key in order+(['nantucket'] if preview else []):
        s=next(i for i in scenes if i['id']==key)
        tex=load(s)
        cap=caption(s,shots[key][2]) if key in order else None
        for j in ([0,90,179] if preview else range(180)):
            v,ex,w=pose(s,j/179)
            raw=frame(s,tex,cap,v,ex,w,j/30)
            if j%30==0:print(key,j,flush=True)
            if preview:
                img=Image.frombytes('RGB',(W,H),raw).transpose(Image.Transpose.FLIP_TOP_BOTTOM)
                img.resize((640,360)).save(f'cache/{key}{j}.jpg',quality=94)
                if j==90:
                    raw=frame(s,tex,None,v,ex,.16,1,0)
                    img=Image.frombytes('RGB',(W,H),raw).transpose(Image.Transpose.FLIP_TOP_BOTTOM)
                    img.resize((340,192),Image.Resampling.LANCZOS).save(f'data/{key}.jpg',quality=90)
            else:proc.stdin.write(raw)
        tex.release()
        if cap:cap.release()
    if not preview:
        proc.stdin.close()
        assert proc.wait()==0
if __name__=='__main__':main()
