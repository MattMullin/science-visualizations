"""Prepare the optional SVS reference texture for browsers with a 4K decode limit."""
import hashlib
from pathlib import Path
import subprocess
import sys

import requests

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
SOURCE = ROOT / 'output' / 'aerosols' / 'geos.mp4'
DEST = HERE / 'public' / 'studio.mp4'
URL = ('https://assets.science.nasa.gov/content/dam/science/cds/svs/'
       'a000000/a005500/a005572/Aerosols_6480x3240_30p.mp4')
DIGEST = '1288fb2517146a3bf9928af6e8b3777713d6d25cc2fdea19c0aac0258d333754'


def main():
    SOURCE.parent.mkdir(parents=True, exist_ok=True)
    if not SOURCE.exists():
        tmp = SOURCE.with_suffix('.part')
        with requests.get(URL, stream=True, timeout=120) as r, tmp.open('wb') as out:
            r.raise_for_status()
            for chunk in r.iter_content(1 << 20):
                out.write(chunk)
        tmp.replace(SOURCE)
    with SOURCE.open('rb') as media:
        if hashlib.file_digest(media, 'sha256').hexdigest() != DIGEST:
            raise ValueError('Check the NASA source version or download for ' + str(SOURCE))
    ffmpeg = subprocess.check_output(
        ['node', '-p', 'require("ffmpeg-static")'], cwd=HERE, text=True).strip()
    encoder = (['h264_nvenc', '-preset', 'p5', '-cq', '17', '-b:v', '0']
               if '--nvenc' in sys.argv else ['libx264', '-preset', 'fast', '-crf', '17'])
    subprocess.run([ffmpeg, '-y', '-i', str(SOURCE), '-an', '-vf',
                    'scale=3840:1920:flags=lanczos', '-c:v', *encoder, '-g', '30',
                    '-movflags', '+faststart', str(DEST)], check=True)


if __name__ == '__main__':
    main()
