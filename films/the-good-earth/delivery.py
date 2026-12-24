"""Create the upload and portfolio encodes and browser captions."""
from cut import FF, OUT, ROOT
import subprocess as sp
import sys

def deliver():
    drive=OUT/'drive'
    web=OUT/'web'
    for p in (drive,web):
        p.mkdir(exist_ok=True)
    master='The_Good_Earth_4K.mp4'
    codec=['-c:v','libx264','-preset','fast','-crf','16']
    if '--nvenc' in sys.argv:
        codec=['-c:v','h264_nvenc','-preset','p6','-rc','vbr','-cq','18','-b:v','0','-bf','3']
    flags=['-colorspace','bt709','-color_primaries','bt709','-color_trc','bt709','-c:a','copy','-movflags','+faststart']
    sp.run(FF+['-i',str(OUT/master),*codec,'-g','60','-maxrate','44M','-bufsize','64M',*flags,str(drive/master)],check=True)
    sp.run(FF+['-i',str(OUT/'The_Good_Earth_1080p.mp4'),'-c:v','libx264','-preset','fast','-crf','21',
              '-maxrate','7M','-bufsize','11M','-g','60',*flags,str(web/'film.mp4')],check=True)
    sp.run(FF+['-i',str(ROOT/'The_Good_Earth.en.srt'),str(web/'en.vtt')],check=True)
if __name__=='__main__':
    deliver()
