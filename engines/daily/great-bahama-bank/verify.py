"""Check the shipped sample against its CSV and, optionally, each source HDF5."""
import argparse
import base64
import csv
import gzip
import hashlib
import json
from itertools import groupby
from pathlib import Path

import h5py
import numpy as np

ROOT = Path(__file__).resolve().parent


def verify(cache):
    manifest = json.loads((ROOT / 'manifest.json').read_text())
    for filename, digest in manifest['exports'].items():
        assert hashlib.sha256((ROOT / filename).read_bytes()).hexdigest() == digest
    data = (ROOT / 'tracks.js').read_text().split('"')[1]
    tracks = json.loads(gzip.decompress(base64.b64decode(data)))
    sources = {g['name']: g for g in manifest['candidates'] if g['displayed']}
    assert [t['file'] for t in tracks] == list(sources)
    scales = np.array(manifest['integer_scales'])
    keys = manifest['fields']
    with (ROOT / 'returns.csv').open(newline='') as f:
        groups = groupby(csv.DictReader(f), key=lambda r: r['granule'])
        for name, group in groups:
            records = list(group)
            source = sources.pop(name)
            track = next(t for t in tracks if t['file'] == name)
            rows = np.asarray(track['rows'])
            assert len(rows) == len(records) == source['displayed'] <= source['usable']
            assert np.all(np.diff(rows[:, 0]) > 0)
            assert all(r['beam'] == 'gt1r' and r['class_ph'] == '40' for r in records)
            unscaled = rows / scales
            assert np.array_equal(unscaled, [[float(r[k]) for k in keys] for r in records])
            depths = np.array([float(r['depth_m']) for r in records])
            np.testing.assert_allclose(depths, unscaled[:, 3] - unscaled[:, 4], atol=1e-9)
            assert np.all(depths > 0)
            assert np.all(np.abs(unscaled[:, 1] + 78) <= 1)
            assert np.all(np.abs(unscaled[:, 2] - 24) <= 1)
            if cache:
                with h5py.File(cache / name) as f5:
                    beam = f5['gt1r']
                    # Locate the original observations independently via ATL03 photon index.
                    indices, pos = np.unique(beam['index_ph'][:], return_index=True)
                    matches = pos[np.searchsorted(indices, rows[:, -1])]
                    lo, hi = matches.min(), matches.max() + 1
                    def raw(k):
                        return beam[k][lo:hi][matches - lo]
                    assert np.all(raw('class_ph') == 40)
                    samples = np.column_stack([raw(k) for k in keys])
                    assert np.array_equal(np.rint(samples * scales), rows)
                    assert np.all(np.diff(np.floor(samples[:, 0] / 40)) > 0)
            print(track['id'], len(rows), 'verified')
    assert not sources


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--cache', type=Path, help='Directory containing source HDF5 files')
    verify(parser.parse_args().cache)
