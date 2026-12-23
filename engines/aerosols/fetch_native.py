"""Download native float32 GEOS-FP fields without the viewer's 8-bit transform."""
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import timedelta
import gzip
import time
import numpy as np
import requests

from prepare import START, OUTPUT, read_fields, worker

from geos_source import DATA, CACHE


def fetch_native(i):
    t = START + timedelta(hours=3*i)
    path = CACHE / f"{i:03}.npy"
    if not path.exists():
        if not hasattr(worker, "session"):
            worker.session = requests.Session()
        for attempt in range(6):
            try:
                grid = read_fields(worker.session, t)
                break
            except Exception as e:
                print(t, repr(e), flush=True)
                if attempt == 5:
                    raise
                time.sleep(2**attempt)
        if grid.dtype != np.float32:
            raise ValueError(f"Unexpected precision {grid.dtype}")
        tmp = path.with_suffix(".part")
        with tmp.open("wb") as f:
            np.save(f, np.ascontiguousarray(grid.transpose(2, 0, 1)))
        tmp.replace(path)
    packed = OUTPUT / f"{i:03}.bin.gz"
    if i < 360 and packed.exists():
        native = np.load(path, mmap_mode="r").transpose(1, 2, 0)
        encoded = np.rint(np.log1p(native * 1000) * 22).astype("u1")
        if encoded.tobytes() != gzip.decompress(packed.read_bytes()):
            raise ValueError(f"Viewer differs at {t}")
    print(i, t, "OK", flush=True)


if __name__ == "__main__":
    CACHE.mkdir(parents=True, exist_ok=True)
    DATA.mkdir(exist_ok=True)
    # Include Sep 15 because SVS lists it in the dataset metadata.
    with ThreadPoolExecutor(4) as pool:
        jobs = [pool.submit(fetch_native, i) for i in range(368)]
        for task in as_completed(jobs):
            task.result()
