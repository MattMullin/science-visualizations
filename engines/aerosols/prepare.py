"""Build time slices from the public NASA GMAO GEOS-FP archive."""
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import timedelta
import gzip
import io
import threading
import time

import h5py
import numpy as np
import requests

from geos_source import HERE, START, LAYERS, source

OUTPUT = HERE / 'public' / 'fields'
worker = threading.local()


def fetch(session, url, start, size):
    end = start + size - 1
    # Let requests try the next address promptly if the first route is unavailable.
    with session.get(url, headers={'Range': f'bytes={start}-{end}'}, stream=True, timeout=(4, 60)) as r:
        r.raise_for_status()
        span, total = r.headers.get('Content-Range', '/0').split('/')
        if span != f'bytes {start}-{end}' or len(r.content) != size:
            raise ValueError(f'Invalid range {span}')
        return r.content, int(total)


def read_fields(session, t):
    # Fetch metadata first, then just the four compressed HDF5 chunks.
    # All network I/O happens outside h5py's process-wide lock.
    url = source(t)
    header, size = fetch(session, url, 0, 600000)
    data = io.BytesIO(header)
    data.seek(size - 8192)
    data.write(fetch(session, url, size - 8192, 8192)[0])
    with h5py.File(data, 'r') as f:
        chunks = [f[key].id.get_chunk_info(i) for key in LAYERS
                  for i in range(f[key].id.get_num_chunks())]
    for chunk in chunks:
        data.seek(chunk.byte_offset)
        data.write(fetch(session, url, chunk.byte_offset, chunk.size)[0])
    with h5py.File(data, 'r') as f:
        assert f['time'].attrs['units'].decode() == t.strftime('minutes since %Y-%m-%d %H:%M:%S')
        assert f['time'][0] == 0
        assert np.allclose(f['lon'][:], np.arange(1152) * .3125 - 180)
        assert np.allclose(f['lat'][:], np.arange(721) * .25 - 90)
        assert all(b'550 nm' in f[k].attrs['long_name'] for k in LAYERS)
        fields = np.stack([f[k][0, :, :] for k in LAYERS], axis=2)
    if fields.shape != (721, 1152, 4) or not np.all((fields >= 0) & (fields < 100)):
        raise ValueError(f'Invalid AOT {fields.min()} {fields.max()}')
    return fields


def pack(i):
    path = OUTPUT / f'{i:03}.bin.gz'
    if path.exists():
        return
    t = START + timedelta(hours=i*3)
    if not hasattr(worker, 'session'):
        worker.session = requests.Session()
    for attempt in range(5):
        try:
            values = read_fields(worker.session, t)
            break
        except Exception as error:
            print(i, repr(error), flush=True)
            if attempt == 4:
                raise
            time.sleep(2 ** attempt)
    # A logarithmic scale preserves weak signals and very dense plumes.
    encoded = np.rint(np.log1p(values * 1000) * 22).astype('u1')
    tmp = path.with_suffix('.part')
    tmp.write_bytes(gzip.compress(encoded.tobytes(), compresslevel=2, mtime=0))
    tmp.replace(path)
    print(i, t, path.stat().st_size, flush=True)


if __name__ == '__main__':
    OUTPUT.mkdir(parents=True, exist_ok=True)
    with ThreadPoolExecutor(4) as pool:
        jobs = [pool.submit(pack, i) for i in range(360)]
        for job in as_completed(jobs):
            job.result()
