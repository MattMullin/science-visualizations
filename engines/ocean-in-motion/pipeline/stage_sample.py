"""Stage a short, real ECCO2 time series into the portal's static assets.

Input is the packed output produced by the existing ocean-currents pipeline.
This keeps large source NetCDF and the full year outside Git.
"""
from __future__ import annotations

import argparse
import gzip
import hashlib
import json
from pathlib import Path

import numpy as np

from surface_map import render_pair


# Browser subset with room for the Florida Current, Gulf Stream, and downstream
# meanders. These are selection bounds for this portal, not NASA film footprints.
GULF_SELECTION = {'lon_min': 260.0, 'lon_max': 340.0,
                  'lat_min': 10.0, 'lat_max': 60.0}


def stage(source: Path, target: Path, count: int) -> None:
    manifest = json.loads((source / 'manifest.json').read_text())
    snapshots = manifest['snapshots'][:count]
    if len(snapshots) < 2:
        raise ValueError('At least two consecutive prepared snapshots are required')
    grid = manifest['grid']
    if manifest['encoding']['type'] != 'float16-gzip':
        raise ValueError('Expected packed float16-gzip source fields')
    xs = np.arange(grid['width']) * grid['dlon'] + grid['lon0']
    ys = np.arange(grid['height']) * grid['dlat'] + grid['lat0']
    selected_x = np.flatnonzero((xs >= GULF_SELECTION['lon_min']) & (xs <= GULF_SELECTION['lon_max']))
    selected_y = np.flatnonzero((ys >= GULF_SELECTION['lat_min']) & (ys <= GULF_SELECTION['lat_max']))
    if not len(selected_x) or not len(selected_y):
        raise ValueError('Gulf selection does not intersect source grid')
    x0, x1 = selected_x[[0, -1]]
    y0, y1 = selected_y[[0, -1]]
    cropped_grid = {**grid, 'width': int(x1-x0+1), 'height': int(y1-y0+1),
                    'lon0': float(xs[x0]), 'lat0': float(ys[y0])}
    target.mkdir(parents=True, exist_ok=True)
    for snapshot in snapshots:
        name = snapshot['file']
        data = (source / name).read_bytes()
        if hashlib.sha256(data).hexdigest() != snapshot['sha256']:
            raise ValueError(f'Checksum mismatch: {name}')
        values = np.frombuffer(gzip.decompress(data), dtype='<f2').reshape(grid['height'], grid['width'], 4)
        cropped = np.ascontiguousarray(values[y0:y1+1, x0:x1+1])
        packed = gzip.compress(cropped.tobytes(), compresslevel=6, mtime=0)
        (target / name).write_bytes(packed)
        snapshot['sha256'] = hashlib.sha256(packed).hexdigest()
        snapshot['ocean_cells'] = int((cropped[..., 3] > 0).sum())
        flow, speed = snapshot.get('flow_map'), snapshot.get('speed_map')
        if flow and speed:
            for asset in (flow, speed):
                if hashlib.sha256((source / asset['file']).read_bytes()).hexdigest() != asset['sha256']:
                    raise ValueError(f'Checksum mismatch: {asset["file"]}')
            render_pair(cropped, cropped_grid, target / flow['file'], target / speed['file'],
                        source / flow['file'], source / speed['file'])
            for asset, kind in ((flow, 'temperature'), (speed, 'speed')):
                asset['sha256'] = hashlib.sha256((target / asset['file']).read_bytes()).hexdigest()
                asset['method'] = (f'4096 × 2048 high-quality WebP; fine bidirectional streamlines '
                                   f'following surface UVEL/VVEL with smooth {kind} field context; '
                                   'dimmed global ECCO2 streamlines outside a feathered Gulf focus; '
                                   'Natural Earth 1:10m land texture overlaid separately')
    manifest['grid'] = cropped_grid
    manifest['region'] = {'name': 'Gulf Stream', 'selection_bounds_degrees': GULF_SELECTION,
                          'periodic_longitude': False,
                          'note': 'Portal selection bounds with boundary padding; not a NASA movie footprint'}
    manifest['snapshots'] = snapshots
    manifest['gaps'] = [gap for gap in manifest.get('gaps', [])
                        if gap['from'] >= snapshots[0]['time'] and gap['to'] <= snapshots[-1]['time']]
    manifest['portal_subset'] = {'description': 'Short real-data playback sample',
                                  'source_manifest': str(source / 'manifest.json'),
                                  'snapshot_count': len(snapshots)}
    (target / 'manifest.json').write_text(json.dumps(manifest, indent=2) + '\n')
    print(f'Staged {len(snapshots)} Gulf Stream snapshots on {manifest["grid"]["width"]}x{manifest["grid"]["height"]} grid: {snapshots[0]["time"]} to {snapshots[-1]["time"]}')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--source', type=Path, default=Path('output/ocean-year-site'))
    parser.add_argument('--target', type=Path, default=Path('engines/ocean-in-motion/static/data'))
    parser.add_argument('--count', type=int, default=4)
    args = parser.parse_args()
    stage(args.source, args.target, args.count)
