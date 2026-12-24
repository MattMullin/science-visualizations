"""The Good Earth | picture and sound edit. Times are seconds from program start."""
import os, sys, subprocess as sp, json, math, wave, csv
from pathlib import Path
import numpy as np
import cv2
from PIL import Image, ImageDraw, ImageFont
from imageio_ffmpeg import get_ffmpeg_exe

ROOT = Path(__file__).resolve().parent
MEDIA = Path(os.environ.get("MEDIA", ROOT/"media")).resolve()
OUT = Path(os.environ.get("OUT", ROOT/"out")).resolve()
OUT.mkdir(exist_ok=True, parents=True)
FF = [get_ffmpeg_exe(), '-nostdin', '-hide_banner', '-loglevel','error','-y']
FPS, RATE, DURATION = 30, 48000, 82
cv2.setNumThreads(6)
# Incoming dissolves run forward from the edit point. Keep outgoing handles.
# For stills the camera keys are (source centre x, y, width), all normalized.
# The window is always 16:9. No synthesized in-between video frames.
SHOTS = [
 (0,'a6.mp4',3180.31,0,'Saturn V ignition to liftoff'),
 (4,'d21.mp4',1436.65,0,'SLS on the same vertical axis'),
 (6.7,'d21.mp4',687.3,0,'SLS climbs above the cloud of exhaust'),
 (8.9,'a6.mp4',3198.3,0,'Apollo 8 home movies'),
 (11.2,'b31.mp4',300.25,0,'The crew lifts the Artemis II emblem'),
 (13.4,'a6.mp4',3213.28,0,'Inside the command module'),
 (15.9,'b31.mp4',2368.14,0,'Four faces in Orion'),
 (18.6,'a6.mp4',3221.45,0,'Through the Apollo window'),
 (22.7,'art002e014045.jpg',((.43,.36,.828),(.51,.412,.915)),.8,'The lunar terminator from Orion'),
 (26.9,'a6.mp4',3235.05,.5,'Shadows lengthen over the craters'),
 (30.3,'S68-56007.jpg',((.50,.51,1),(.49,.48,.93)),0,'Houston watches Apollo 8 TV'),
 (33.1,'b31.mp4',2038.2,.5,'Houston during the Artemis flyby'),
 (35.4,'c4.mp4',.38,0,'Orion Mission Evaluation Room'),
 (38.1,'art002e010782.jpg',((.48,.51,.97),(.52,.51,.84)),.3,'Light at the lunar limb'),
 (40.6,'a6.mp4',3229.4,0,'Apollo 8 at the window'),
 (43,'art002e009273.jpg',((.51,.58,.98),(.55,.58,.89)),.3,'Victor Glover at the Orion window'),
 (45.5,'as08-14-2383.jpg',((.5,.616,1),(.566,.605,.82)),.6,'Earthrise / Bill Anders'),
 (50.4,'art002e021219.jpg',((.471,.365,.997),(.47,.374,.86)),.8,'Earthset / Artemis II'),
 (55.1,'art002e009280b.jpg',((.484,.59,.93),(.484,.535,.79)),.8,'Earthrise / Artemis II'),
 (59.7,'art002e012279.jpg',((.42,.53,.68),(.48,.515,.92)),1,'Earth and Moon framed by Orion'),
 (64,'art002e000192.jpg',((.478,.432,1.015),(.478,.43,1.25)),1.3,'Earth by moonlight on the outbound leg'),
 (74.4,'black',0,0,'Dedication'),
]
# Destination in, source file, source in, length, target active RMS dBFS, fades.
SOUND = [
 (0,'pao.mp3',6.82,4.00,-16,.04,.25),
 (3.72,'d21.mp4',1435.53,5.49,-16,.26,.09),
 (8.9,'d21.mp4',1444.36,1.58,-26,.15,1.27),
 (9.35,'xmas.mov',66.50,39.45,-16.5,.32,1.42),
 (49.47,'b31.mp4',1285.41,8.26,-16.2,.09,.25),
 (59.25,'xmas.mov',168.12,13.98,-16.0,.40,1.45),
]
LABELS = [(18.7,22.65,'BILL ANDERS','APOLLO 8    ·    24 DEC 1968'),
          (49.1,53.7,'VICTOR GLOVER','ARTEMIS II    ·    06 APR 2026'),
          (59.35,63.95,'FRANK BORMAN','APOLLO 8    ·    24 DEC 1968')]

def mix():
    bus = np.zeros(DURATION*RATE,np.float32)
    for at,file,ss,length,level,attack,release in SOUND:
        filters='highpass=f=36'
        if file=='xmas.mov':
            filters='highpass=f=105,afftdn=nr=5:nf=-38:gs=5,lowpass=f=6500'
        data=sp.check_output(FF+['-ss',str(ss),'-i',str(MEDIA/file),'-t',str(length),
            '-vn','-af',filters,'-ar',str(RATE),'-ac','1','-f','f32le','-'])
        x=np.frombuffer(data,np.float32).copy()
        assert abs(len(x)/RATE-length)<.05
        # Match radio voice levels with a single gain per excerpt.
        rms=np.sqrt((x[:len(x)//2400*2400].reshape(-1,2400)**2).mean(axis=1))
        x*=min(.81/max(1e-5,abs(x).max()),10**(level/20)/max(1e-5,np.percentile(rms,85)))
        for end,d in ((False,attack),(True,release)):
            n=round(d*RATE)
            (x[::-1] if end else x)[:n]*=np.sin(np.linspace(0,np.pi/2,n))**2
        start=round(RATE*at)
        bus[start:start+len(x)]+=x
    assert np.max(abs(bus))<.97
    with wave.open(str(OUT/'mix.wav'),'wb') as w:
        w.setparams((1,2,RATE,0,'NONE','NONE'))
        w.writeframes(np.rint(bus*32767).astype('<i2').tobytes())

def font(size,serif=False):
    defaults=('BASKVILL.TTF','DejaVuSerif.ttf') if serif else ('seguisb.ttf','DejaVuSans.ttf')
    for f in (os.getenv('SERIF' if serif else 'SANS'),*defaults):
        if f:
            try:return ImageFont.truetype(f,round(size))
            except OSError:pass
    raise RuntimeError('Set SERIF and SANS to local font paths')

def line(canvas,s,x,y,size,space,color,serif=False,center=True):
    draw=ImageDraw.Draw(canvas)
    face=font(size,serif)
    if center:x-=(sum(face.getlength(c) for c in s)+(len(s)-1)*space)/2
    for c in s:
        draw.text((round(x),round(y)),c,fill=color,font=face,anchor='ls')
        x+=face.getlength(c)+space

def ease(t):
    t=min(1,max(0,t))
    return t*t*(3-2*t)

def photograph(file):
    # Work in sensor row order for 9280b to keep the occulting edge horizontal.
    im=cv2.imread(str(MEDIA/file),cv2.IMREAD_COLOR|cv2.IMREAD_IGNORE_ORIENTATION)
    assert im is not None,file
    if file.startswith('art002e'):
        # A soft toe removes the lifted black of window reflections.
        black=18 if '000192' in file else 5
        v=np.arange(256,dtype=float)
        v=np.maximum(0,(v-black)*255/(255-black))
        if '014045' in file or '009273' in file:v=255*(v/255)**.83
        im=cv2.LUT(im,np.uint8(np.rint(v)))
        if '000192' in file:
            h,w=im.shape[:2]
            for side in (im, im[::-1], im.transpose(1,0,2), im.transpose(1,0,2)[::-1]):
                n=int(.033*len(side))
                side[:n]=(side[:n]*np.linspace(0,1,n)[:,None,None]).astype('uint8')
    return im

def view(im,key,w,h):
    ih,iw=im.shape[:2]
    x,y,width=key
    scale=w/(width*iw)
    mat=np.array([[scale,0,w/2-scale*x*iw],[0,scale,h/2-scale*y*ih]])
    return cv2.warpAffine(im,mat,(w,h),flags=cv2.INTER_CUBIC)

def poster():
    im=photograph('as08-14-2383.jpg')
    p=Image.fromarray(view(im,(.5,.552,1),3840,2160)[:,:,::-1])
    line(p,'APOLLO 8     ·     ARTEMIS II',1920,205,46,13,'#A9BFCC')
    line(p,'THE GOOD EARTH',1920,488,220,23,'#F6F1E7',True)
    line(p,'1968    —    2026',1920,634,49,10,'#DEE4E5')
    p.save(OUT/'The_Good_Earth_Poster.png')
    p.resize((1600,900),Image.Resampling.LANCZOS).save(OUT/'cover.jpg',quality=94)

def picture(row,n,w,h):
    start,file,src,dissolve,_=row
    if file=='black':
        frame=Image.new('RGB',(3840,2160))
        line(frame,'APOLLO 8  ·  1968',1920,849,67,15,'#CCD9E0')
        line(frame,'ARTEMIS II  ·  2026',1920,1021,67,15,'#CCD9E0')
        line(frame,'58 years apart. One good Earth.',1920,1343,127,1,'#F6F2EB',True)
        im=cv2.resize(np.array(frame)[:,:,::-1],(w,h),interpolation=cv2.INTER_AREA)
        for i in range(n):yield im
    elif file.endswith('.jpg'):
        im=photograph(file)
        if w<1900:
            im=cv2.resize(im,None,fx=.5,fy=.5,interpolation=cv2.INTER_AREA)
        for i in range(n):
            t=i/(n-1)
            t=.52*t+.48*ease(t)
            yield view(im,np.array(src[0])*(1-t)+np.array(src[1])*t,w,h)
    else:
        vf='fps=30,'
        if file=='a6.mp4':
            vf+='hqdn3d=1.1:1:1.5:1.3,eq=saturation=0.85:gamma=1.06,'
        if file=='b31.mp4' and src==300.25:
            vf+='crop=trunc(iw*.54/2)*2:trunc(ih*.54/2)*2:iw*.265:ih*.05,'
        if file=='c4.mp4':vf+='crop=trunc(ih*16/9/2)*2:ih,'
        vf+=f'scale={w}:{h}:flags=lanczos:out_color_matrix=bt709,format=yuv444p,scale=in_color_matrix=bt709,format=bgr24'
        proc=sp.Popen(FF+['-ss',str(src),'-i',str(MEDIA/file),'-an','-frames:v',str(n),
              '-vf',vf,'-pix_fmt','bgr24','-f','rawvideo','-'],stdout=sp.PIPE)
        for i in range(n):
            buf=proc.stdout.read(w*h*3)
            if len(buf)!=w*h*3:raise RuntimeError((file,src,i))
            yield np.frombuffer(buf,'u1').reshape(h,w,3)
        assert proc.wait()==0

def titles(w):
    for at,end,name,mission in LABELS:
        p=Image.new('RGBA',(1440,230))
        line(p,name,35,89,72,11,'#FFFDF8',center=False)
        line(p,mission,35,176,50,7,'#BDD3E1',center=False)
        a=cv2.resize(np.asarray(p),(round(w*.375),round(w*230/3840)),interpolation=3)
        yield at,end,a

def render(preview=False,nv=False):
    w,h=(960,540) if preview else (3840,2160)
    captions=list(titles(w))
    dest=OUT/('preview.mp4' if preview else 'The_Good_Earth_4K.mp4')
    codec=['-c:v','libx264','-preset','veryfast','-crf','16']
    if nv:codec=['-c:v','h264_nvenc','-preset','p6','-rc','vbr','-cq','17','-b:v','0','-maxrate','85M','-bufsize','120M']
    proc=sp.Popen(FF+['-f','rawvideo','-s',f'{w}x{h}','-pix_fmt','bgr24','-r','30','-i','-',
        '-i',str(OUT/'mix.wav'),'-vf','scale=out_color_matrix=bt709:out_range=tv,format=yuv420p',
        *codec,'-g','60','-colorspace','bt709','-color_primaries','bt709','-color_trc','bt709',
        '-c:a','aac','-b:a','192k','-metadata','title=The Good Earth | 1968–2026',
        '-metadata','comment=Independent edit by Matt Mullin. Imagery and recordings courtesy NASA.',
        '-movflags','+faststart',str(dest)],stdin=sp.PIPE)
    old=None
    for j,row in enumerate(SHOTS):
        print(row[0],row[-1],flush=True)
        end,_,_,handle,_=SHOTS[j+1] if j+1<len(SHOTS) else (DURATION,None,None,0,None)
        first,last=round(row[0]*FPS),round(end*FPS)
        frames=picture(row,last-first+round(handle*FPS),w,h)
        for k in range(first,last):
            im=next(frames)
            t=k/FPS
            if k-first<round(row[3]*FPS):
                alpha=ease((k-first+.5)/(row[3]*FPS))
                im=cv2.addWeighted(next(old),1-alpha,im,alpha,0)
            if k-first==round(row[3]*FPS) and old is not None:
                assert next(old,None) is None
                old=None
            for a,b,overlay in captions:
                if a<=t<b:
                    y,x=round(.076*h),round(.053*w)
                    im=im.copy()
                    roi=im[y:y+overlay.shape[0],x:x+overlay.shape[1]]
                    mask=overlay[:,:,3:4].astype('f')/255*ease(min(t-a,b-t)/.48)
                    roi[:]=roi*(1-mask)+overlay[:,:,2::-1]*mask
            opacity=1
            if t<.2:opacity=ease(t/.2)
            if 71.8<t<74.4:opacity=ease((74.4-t)/2.6)
            if t>=74.4:opacity=ease(min((t-74.4)/1.1,(81.75-t)/1.35))
            if opacity<1:im=cv2.convertScaleAbs(im,alpha=opacity)
            proc.stdin.write(memoryview(im))
        old=frames
    proc.stdin.close()
    if proc.wait():raise RuntimeError('Encode failed')

if __name__=='__main__':
    mix()
    poster()
    render('--preview' in sys.argv,'--nvenc' in sys.argv)
    if '--preview' not in sys.argv:
        sp.run(FF+['-i',str(OUT/'The_Good_Earth_4K.mp4'),'-vf','scale=1920:1080:flags=lanczos',
          '-c:v','libx264','-preset','fast','-crf','17','-maxrate','17M','-bufsize','32M','-c:a','copy',
          '-movflags','+faststart',str(OUT/'The_Good_Earth_1080p.mp4')],check=True)
