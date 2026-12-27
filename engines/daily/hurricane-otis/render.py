#!/usr/bin/env python3
"""Render a phone-first, real-data storm sequence, with no synthetic time steps."""
import base64, datetime as dt, json, math, pathlib, re, subprocess, xml.etree.ElementTree as ET
import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageEnhance, ImageFilter
P=pathlib.Path(__file__).resolve().parent
M=json.loads((P/'manifest.json').read_text())
OUT=P/'output'; FRAMES=OUT/'rendered'; WEB=P/'web'; WFR=WEB/'frames'
for d in [FRAMES,WFR]:d.mkdir(parents=True,exist_ok=True)
W,H=1080,1920
MH=1498
BG=(5,12,22)
FONT='/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf'
BOLD='/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'
def font(n,b=False):
    names=[BOLD if b else FONT, 'DejaVuSans-Bold.ttf' if b else 'DejaVuSans.ttf', 'arialbd.ttf' if b else 'arial.ttf', 'Arial Bold.ttf' if b else 'Arial.ttf']
    for name in names:
        try: return ImageFont.truetype(name,n)
        except OSError: pass
    raise RuntimeError('Install DejaVu Sans or Arial before rendering.')
# Exact GIBS color-bin mapping. Unknown opaque colors are rejected, not guessed.
stops=np.array([.1,.5,1,3,5,10,20,40,80,150])
rgb=np.array([[42,91,124],[48,143,173],[68,200,224],[116,222,244],[181,240,252],[255,218,132],[255,145,65],[255,76,51],[255,236,195],[255,255,245]])
opacity=np.array([.28,.44,.59,.78,.87,.94,.98,1.,1.,1.])
def tone(v):
    x=np.log10(max(.1,min(150,v))); xp=np.log10(stops)
    return tuple(round(np.interp(x,xp,rgb[:,i])) for i in range(3))+(round(255*np.interp(x,xp,opacity)),)
def decode_palette():
    palette={}
    for e in ET.parse(P/M['palette']['file']).iter('ColorMapEntry'):
        a=e.attrib
        if a.get('transparent')=='true':continue
        k=tuple(map(int,a['rgb'].split(',')))
        nums=re.findall(r'[-+]?\d+(?:\.\d+)?',a.get('sourceValue',''))
        if not nums:continue
        lo=float(nums[0]);hi=float(nums[1]) if len(nums)>1 and 'INF' not in a.get('sourceValue','') else lo
        val=math.sqrt(lo*hi) if lo>0 and hi>0 else lo
        palette[k]=tone(val)
    return palette
PALETTE=decode_palette()
raw=np.array(Image.open(P/M['basemap']['file']).convert('RGB'),dtype=np.float32)
# Preserve terrain and shoreline while giving the data visual priority.
water=(raw[:,:,2]>raw[:,:,1]*1.15)&(raw[:,:,2]>raw[:,:,0]*1.12)
lum=raw.mean(axis=2)
base=np.empty_like(raw)
base[water]=(.38*raw[water]+np.array([4,9,18]))
base[~water]=(.30*raw[~water]+.26*lum[~water,None]+np.array([11,15,18]))
base=np.clip(base,0,255).astype(np.uint8)
BASE=Image.fromarray(base,'RGB').convert('RGBA')
# Actual nearest source color bins; light Gaussian softness only for display edges.
def map_frame(rec):
    a=np.asarray(Image.open(P/rec['file']).convert('RGBA')); a=a.copy()
    unique=np.unique(a.reshape((-1,4)),axis=0)
    for color in unique:
        if color[3]==0:continue
        key=tuple(map(int,color[:3]))
        if key not in PALETTE:raise ValueError(f"unexpected opaque source color {key}")
        a[(a==color).all(axis=2)]=PALETTE[key]
    # Resize source rendering; interpolated screen color is presentation, not a data value.
    overlay=Image.fromarray(a,'RGBA').resize((W,MH),Image.Resampling.BILINEAR)
    im=Image.alpha_composite(BASE,overlay).convert('RGB')
    d=ImageDraw.Draw(im)
    lon0,lat0,lon1,lat1=M['bbox_lonlat']
    def xy(lon,lat):return ((lon-lon0)/(lon1-lon0)*W,(lat1-lat)/(lat1-lat0)*MH)
    # Static geographic labels; stroke prevents them disappearing over the rain field.
    ax,ay=xy(-99.90,16.85)
    d.ellipse((ax-7,ay-7,ax+7,ay+7),fill=(255,245,212),outline=(15,20,25),width=2)
    d.text((ax+17,ay-27),'ACAPULCO',font=font(25,True),fill=(231,238,245),stroke_width=2,stroke_fill=(8,15,24))
    d.text(xy(-103.7,20.7),'MEXICO',font=font(34,True),fill=(188,203,202),stroke_width=2,stroke_fill=(16,24,29))
    d.text(xy(-104.7,9.0),'PACIFIC OCEAN',font=font(23),fill=(111,151,179),stroke_width=1,stroke_fill=(10,18,28))
    return im
def film_frame(mapim,rec,i):
    im=Image.new('RGB',(W,H),BG);im.paste(mapim,(0,190))
    # subtle edge fade into the map, never obscures central storm.
    fade=Image.new('RGBA',(W,140));pix=np.zeros((140,W,4),np.uint8);pix[:,:,:3]=BG
    pix[:,:,3]=np.linspace(220,0,140)[:,None];fade=Image.fromarray(pix)
    im.paste(fade,(0,190),fade)
    d=ImageDraw.Draw(im)
    t=dt.datetime.fromisoformat(rec['utc'].replace('Z','+00:00'))
    d.text((52,34),'NASA / JAXA  •  GPM IMERG',font=font(30,True),fill=(136,204,220))
    d.text((49,77),'Hurricane Otis',font=font(66,True),fill=(246,248,248))
    d.text((52,154),'21 hours from tropical storm to Category 5',font=font(33),fill=(191,207,218))
    # Timestamp locked to each half-hour input, no invented intermediate frame.
    d.rectangle((0,1688,W,H),fill=BG)
    d.text((52,1710),t.strftime('%d %b 2023  •  %H:%M UTC').upper(),font=font(39,True),fill=(242,246,247))
    d.text((52,1774),'RAIN RATE  (mm/h)',font=font(27,True),fill=(166,195,213))
    x0,x1,y0,y1=52,1028,1822,1841
    for xx in range(x0,x1):
        value=10**(math.log10(.1)+(xx-x0)/(x1-x0)*(math.log10(100)-math.log10(.1)))
        c=tone(value)[:3]
        d.line((xx,y0,xx,y1),fill=c)
    for val in [.1,1,5,20,100]:
        xx=x0+(math.log10(val)+1)/3*(x1-x0)
        lab='100+' if val==100 else str(val)
        anchor='la' if val==.1 else ('ra' if val==100 else 'ma')
        d.text((xx,1852),lab,font=font(26),fill=(199,215,228),anchor=anchor)
    d.rounded_rectangle((52,1894,1028,1903),radius=4,fill=(31,48,58))
    d.rounded_rectangle((52,1894,52+(976*i/(len(M['frames'])-1)),1903),radius=4,fill=(117,221,233))
    return im
def main():
    qa=[]
    for i,r in enumerate(M['frames']):
        m=map_frame(r)
        m.resize((720,999),Image.Resampling.LANCZOS).save(WFR/f'{i:03d}.jpg',quality=89,optimize=True)
        film_frame(m,r,i).save(FRAMES/f'{i:03d}.png',compress_level=3)
        a=np.asarray(Image.open(P/r['file']).convert('RGBA'))
        qa.append({'utc':r['utc'],'visible_precip_pixels':int((a[:,:,3]>0).sum())})
        if i%10==0:print('rendered',i,flush=True)
    (WEB/'timeline.json').write_text(json.dumps({'frames':[{'utc':r['utc'],'file':f'frames/{i:03d}.jpg'} for i,r in enumerate(M['frames'])]},indent=1))
    (OUT/'qa.json').write_text(json.dumps(qa,indent=1))
    # each real timestamp appears for seven 24-fps video frames; no temporal interpolation.
    cmd=['ffmpeg','-hide_banner','-loglevel','warning','-y','-framerate','24/7','-i',str(FRAMES/'%03d.png'),'-vf','fps=24,tpad=stop_mode=clone:stop_duration=1','-c:v','libx264','-preset','fast','-crf','19','-pix_fmt','yuv420p','-movflags','+faststart','-an',str(OUT/'hurricane-otis-vertical.mp4')]
    subprocess.run(cmd,check=True)
if __name__=='__main__':main()
