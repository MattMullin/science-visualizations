"""Build browser texture packs using the verified GEOS-FP display grids."""
import gzip
import io
import struct
import sys
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor

import numpy as np
from PIL import Image

source = Path(__file__).parent / 'public' / 'fields'
out = Path(sys.argv[1])
out.mkdir(exist_ok=True, parents=True)


def pack(i):
    raw = gzip.decompress((source / f'{i:03}.bin.gz').read_bytes())
    field = np.frombuffer(raw, np.uint8).reshape(721, 1152, 4)
    # Independent grayscale planes with padded edges prevent color conversion,
    # chroma subsampling and JPEG blocks crossing between aerosol species.
    result = []
    for stride, quality in [(4, 87), (2, 89), (1, 93)]:
        height, width = 720 // stride + 1, 1152 // stride
        planes = np.zeros((4, (height+7)//8*8, width), dtype=np.uint8)
        for k in range(4):
            im = Image.fromarray(field[:, :, k])
            if stride > 1:
                # A grid point at longitude -180 is centered on the first texel.
                p = stride // 2
                padded = np.pad(field[:, :, k], ((0, 0), (p, p)), mode='wrap')
                im = Image.fromarray(np.pad(padded, ((p, p), (0, 0)), mode='edge'))
                im = im.resize((width, height), Image.Resampling.BILINEAR,
                               box=(.5, .5, width*stride+.5, height*stride+.5))
            planes[k, :height] = np.asarray(im)
            planes[k, height:] = planes[k, height-1]
        buf = io.BytesIO()
        Image.fromarray(planes.reshape(-1, width)).save(buf, 'JPEG', quality=quality, optimize=True)
        frame = buf.getvalue()
        result.append(struct.pack('<HI', i, len(frame)) + frame)
    (out / f'detail-{i}.bin').write_bytes(result[2])
    return result[:2]


with ThreadPoolExecutor(6) as pool:
    frames = list(pool.map(pack, range(360)))

def batch(name, tier, ids):
    (out / (name + '.bin')).write_bytes(b''.join(frames[i][tier] for i in ids))

batch('start', 0, [0, 359, *range(6, 359, 6)])
for i in range(12):
    batch(f'base-{i}', 0, [n for n in range(i*30, (i+1)*30) if n%6 and n!=359])
    batch(f'motion-{i}', 1, range(i*30, (i+1)*30))
for prefix in ('start', 'base', 'motion', 'detail'):
    print(prefix, sum(p.stat().st_size for p in out.glob(prefix+'*.bin')))
