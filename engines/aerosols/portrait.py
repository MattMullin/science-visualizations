"""Portrait 4K60 render of the GEOS timelapse from the native NetCDF grids."""
import argparse
import math
import re
import subprocess
import sys
import time
from datetime import timedelta
from functools import lru_cache
from pathlib import Path

from geos_source import HERE, START, MAIN, LAYERS

ROOT = HERE.parents[1]
import h5py
import moderngl as gl
import numpy as np
from PIL import Image, ImageDraw, ImageFont

OUT = ROOT / 'output' / 'aerosols'
W, H, FPS = 2160, 3840, 60
N = 24 * FPS
CX, CY, R = W / 2, H * .47, W * .47
X0, X1, TY = 150, W-150, 2960
INTERACTIVE = "--interactive" in sys.argv
SWEEPS = [(2.05 if INTERACTIVE else .65, 6.7), (9.35, 15.05), (17.8, 23.45)]
PANS = [(7.25, 8.8, 71, -21), (15.65, 17.25, 73, 10)]


def pose(t):
    def ease(a, b):
        x = min(1, max(0, (t-a)/(b-a)))
        return x**3 * (10-15*x+6*x*x)

    def integral(x):
        return 0 if x<=0 else x-.15 if x>=.3 else x*x/.6

    extra = (359-24*5)/sum(b-a-.3 for a,b in SWEEPS)
    u = min(359, 5*t+extra*sum(integral(t-a)-integral(t-b+.3) for a,b in SWEEPS))
    a, b = (ease(*p[:2]) for p in PANS)
    lon = -62 + 9*t + 71*a + 73*b
    lat = 9+6*ease(0,6.7)-21*a+28*ease(8.8,15.1)+10*b-23*ease(17.25,24)
    touch = (0, 0, 0)
    for begin,end,dx,dy in PANS:
        if begin-.16 <= t <= end+.16:
            k = (.5-ease(begin,end))*R*math.pi/180
            touch = (CX+k*dx, CY-k*dy, ease(begin-.16,begin)*(1-ease(end,end+.16)))
    if INTERACTIVE and t<2.05:
        # Start over North America and swipe west across the glass.
        drag = ease(.12,1.63)
        lon -= 65*(1-drag)
        lat += 12*(1-drag)
        travel = ease(1.62,2.05)
        x = CX+R*(.62-1.24*drag)
        y = CY+R*(-.16+.25*drag)
        touch = (x+(X0+(X1-X0)*u/359-x)*travel, y+(TY-33-y)*travel,
                 (1-.65*ease(1.55,1.68))*(1-ease(1.92,2.05)))
    pressure = sum(ease(a-.15,a)*(1-ease(b,b+.15)) for a,b in SWEEPS)
    return u, (math.radians(lon), math.radians(lat)), touch, pressure


@lru_cache(None)
def font(size, bold=False):
    return ImageFont.truetype('C:/Windows/Fonts/'+('seguisb' if bold else 'segoeui')+'.ttf',size)


def overlay():
    img = Image.new('RGBA', (W,H))
    d = ImageDraw.Draw(img)
    ink, muted, accent = '#F0F7FF','#A3B8CB','#94F3E3'
    def label(x,y,s,f,color=ink):
        d.text((x,y),s,font=f,fill=color,anchor='mm')

    if INTERACTIVE:
        for x in (235,W-235):
            d.ellipse((x-92,3118,x+92,3302),fill='#101D29',outline='#466072',width=4)
        for x in (205,248):
            d.rounded_rectangle((x,3172,x+18,3248),radius=6,fill=accent)
        label(W-235,3202,'3×',font(68,True),accent)
    else:
        label(CX,344,'N A S A   /   G E O S - F P',font(44,True),accent)
        label(CX,474,'Aerosols in Motion',font(132,True))
    keys = [('Black carbon','#FF794E'),('Dust','#D69AFF'),('Sea salt','#7CD4FF'),('Sulfate','#64EB73')]
    f = font(56)
    lengths = [f.getlength(name)+60 for name,_ in keys]
    gap = 82
    x = (W-sum(lengths)-gap*3)/2
    for (name,color),length in zip(keys,lengths):
        if INTERACTIVE:
            d.rounded_rectangle((x-32,577,x+length+25,706),radius=56,outline='#394C60',fill='#0E1A27',width=3)
        d.ellipse((x,626,x+29,655),fill=color)
        d.text((x+51,637),name,font=f,fill='#D3DFEB',anchor='lm')
        x += length+gap
    for i in range(181):
        x = X0+(X1-X0)*i/180
        height = 66 if i%36==0 else 44 if i%4==0 else 22
        d.rounded_rectangle((x-2,TY-height,x+2,TY),2,fill='#657C92')
    for i,s in enumerate(['Aug 1','Aug 10','Aug 19','Aug 28','Sep 6','Sep 14']):
        label(X0+(X1-X0)*i/5,TY+62,s,font(45),muted)
    return img


def clock(stamp):
    im = Image.new('RGBA',(1320,150))
    d = ImageDraw.Draw(im)
    d.text((635,72),stamp.strftime('%d %b %Y'),font=font(99,True),fill='#F1F7FE',anchor='rm')
    d.ellipse((690,70,709,89),fill='#668694')
    d.text((766,75),stamp.strftime('%H:%M UTC'),font=font(75),fill='#96EDE1',anchor='lm')
    return im


@lru_cache(None)
def heading(cue):
    im = Image.new('RGBA',(W,310))
    d = ImageDraw.Draw(im)
    d.text((CX,64),'EXPLORE THE GLOBE' if cue==3 else 'INTERACTIVE GLOBE    /    NASA GEOS-FP' if cue<2 else 'N A S A   /   G E O S - F P',
           font=font(47,True),fill='#94F3E3',anchor='mm')
    d.text((CX,194),['Drag to rotate','Scrub through time','Aerosols in Motion','mattmullin.space'][cue],
           font=font(132,True),fill='#F0F7FF',anchor='mm')
    return im.tobytes()


def setup():
    ctx = gl.create_standalone_context(require=330)
    print(ctx.info['GL_RENDERER'],flush=True)
    vert, frag = re.findall(r'const (?:vertex|fragment) = `(.*?)`;', (HERE/'earth.js').read_text(), re.S)
    # Use the app's optical-depth shader, with native float values and top-down readback.
    vert = vert.replace('300 es','330')
    frag = frag.replace('300 es','330').replace('precision highp float;', '')
    frag = frag.replace('void main(){','void globe(){').replace('gl_FragCoord.xy-center','vec2(gl_FragCoord.x,3840.-gl_FragCoord.y)-center')
    frag = frag.replace('(exp(texture(field,st)*255./22.)-1.)*.001','texture(field,st)')
    frag += """
uniform sampler2D overlay, digits, intro;
uniform float gesture;
uniform vec3 touch;
uniform float tick, pressure;
void main(){
    globe();
    vec2 q=gl_FragCoord.xy;
    vec4 hud=texture(overlay,q/vec2(2160,3840));
    if(q.y>2880. && q.y<2962. && q.x<=tick) hud.rgb=vec3(.55,.93,.87);
    if(abs(q.x-1080.)<660. && abs(q.y-3210.)<75.)
        hud=texture(digits,(q-vec2(420,3135))/vec2(1320,150));
    if(gesture>0. && abs(q.y-435.)<155.) hud=texture(intro,(q-vec2(0,280))/vec2(2160,310));
    color.rgb=mix(color.rgb,hud.rgb,hud.a);
    vec3 mint=vec3(.53,.99,.90);
    vec2 v=q-vec2(tick,2927);
    float bar=length(vec2(v.x,max(0.,abs(v.y)-41.)));
    color.rgb+=mint*.26*exp(-.075*bar);
    color.rgb=mix(color.rgb,mint,1.-smoothstep(6.,8.,bar));
    float dist=length(q-touch.xy);
    if(gesture>0.){
        // Show a fingertip footprint with a short fading wake on each globe drag.
        float wake=length(vec2((q.x-touch.x)*.33, q.y-touch.y+(q.x-touch.x)*.2));
        color.rgb=mix(color.rgb,mint,.32*touch.z*exp(-wake*.017)*smoothstep(0.,80.,q.x-touch.x));
        color.rgb=mix(color.rgb,vec3(.03,.12,.17),touch.z*.53*(1.-smoothstep(74.,87.,dist)));
        color.rgb=mix(color.rgb,vec3(1.),touch.z*.93*(1.-smoothstep(33.,37.,dist)));
        dist*=.76;
    }
    float ring=(1.-smoothstep(1.,4.,abs(dist-56.)))+.16*(1.-smoothstep(53.,56.,dist));
    color.rgb=mix(color.rgb,mint,min(1.,ring)*touch.z);
    float drag=length(v)/(1.+.42*gesture);
    color.rgb=mix(color.rgb,mint,pressure*(.13*(1.-smoothstep(49.,51.,drag))
              +.68*(1.-smoothstep(1.,3.,abs(drag-51.)))));
}
"""
    prog = ctx.program(vertex_shader=vert,fragment_shader=frag)
    vao = ctx.vertex_array(prog,[])
    frame = ctx.simple_framebuffer((W,H),components=4)
    frame.use()
    for key,val in dict(center=(CX,H-CY),radius=R,flatMap=False,film=False,layers=(1.,1.,1.,1.)).items():
        prog[key].value = val
    textures = []
    for n,name in enumerate(['day','night','first','second','studio','overlay','digits','intro']):
        if n < 2:
            im = Image.open(HERE/'public'/(name+'.jpg')).convert('RGB')
            tex = ctx.texture(im.size,3,im.tobytes())
        elif n in (2,3):
            tex = ctx.texture((1152,721),4,dtype='f4')
        elif n == 4:
            tex = ctx.texture((1,1),3)
        elif n == 5:
            tex = ctx.texture((W,H),4,overlay().tobytes())
        elif n == 6:
            tex = ctx.texture((1320,150),4)
        else:
            tex = ctx.texture((W,310),4)
        tex.repeat_y = False
        tex.use(n)
        prog[name].value = n
        textures.append(tex)
    return ctx,prog,vao,frame,textures


def render(proof):
    ctx,prog,vao,frame,textures = setup()
    name = OUT/'Aerosols-in-Motion-iPhone-4K60.mp4'
    if INTERACTIVE: name = OUT/'Aerosols-in-Motion-Interactive-iPhone-4K60.mp4'
    prog['gesture'].value=float(INTERACTIVE)
    previous_cue=None
    tmp = name.with_suffix('.partial.mp4')
    ff = subprocess.check_output(['node','-p','require("ffmpeg-static")'],cwd=HERE,text=True).strip()
    proc = None
    if not proof:
        args = [ff,'-loglevel','error','-y','-f','rawvideo','-pix_fmt','rgba','-s','2160x3840','-r','60',
                '-i','pipe:0','-an','-vf','scale=out_color_matrix=bt709:out_range=tv,format=yuv420p',
                '-c:v','h264_nvenc','-preset','p5','-profile:v','high','-level:v','5.2','-rc','vbr',
                '-cq','17','-b:v','36M','-maxrate','52M','-bufsize','80M','-g','120','-colorspace','bt709',
                '-color_primaries','bt709','-color_trc','bt709','-movflags','+faststart',str(tmp)]
        proc = subprocess.Popen(args,stdin=subprocess.PIPE)
    block, resident = None, [-1,-1]
    buf = bytearray(W*H*4)
    now = time.monotonic()
    try:
        with h5py.File(MAIN,'r') as src:
            for n in ([0, 54, 147, 300, 983] if INTERACTIVE and proof else [0, 470, 983, 1390] if proof else range(N)):
                t,angle,touch,pressure = pose(n*24/(N-1))
                if INTERACTIVE:
                    cue = 0 if n<111 else 1 if n<264 else 2 if n<1260 else 3
                    if cue!=previous_cue:
                        textures[7].write(heading(cue))
                        previous_cue=cue
                i = int(t)
                for j in (i,min(i+1,359)):
                    if resident[j%2] == j: continue
                    if block != j//8:
                        block = j//8
                        data = np.stack([src[key][8*block:8*block+8] for key in LAYERS],axis=-1)
                    textures[2+j%2].write(data[j%8])
                    resident[j%2] = j
                prog['first'].value=2+i%2
                prog['second'].value=2+min(i+1,359)%2
                prog['fraction'].value=t-i
                prog['angle'].value=angle
                prog['tick'].value=X0+(X1-X0)*t/359
                prog['touch'].value=touch
                prog['pressure'].value=pressure
                textures[6].write(clock(START+timedelta(minutes=round(180*t))).tobytes())
                vao.render(vertices=3)
                frame.read_into(buf,components=4)
                if proof:
                    still=Image.frombuffer('RGBA',(W,H),buf,'raw','RGBA',0,1).convert('RGB')
                    still.resize((540,960),Image.Resampling.LANCZOS).save(OUT/f'iphone-{n}.jpg',quality=94)
                else:
                    proc.stdin.write(buf)
                if proof or n%180==0 or n==N-1:print(n,round(time.monotonic()-now,2),flush=True)
    finally:
        if proc:
            proc.stdin.close()
            if proc.wait(): raise RuntimeError('Encoding failed')
        ctx.release()
    if proc: tmp.replace(name)


if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('--proof',action='store_true')
    parser.add_argument('--interactive',action='store_true')
    render(parser.parse_args().proof)
