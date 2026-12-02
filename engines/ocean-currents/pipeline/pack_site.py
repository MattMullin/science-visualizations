"""Package ECCO2 grids for browser playback with optional regridding and float16 gzip.

The prepared quarter-degree float32 grids remain the archival source. A site
can use a 960x480 browser grid while its visual flow maps retain source detail.
Record the measured half-precision error and spatial regridding method.
"""
from __future__ import annotations

import argparse
import gzip
import hashlib
import json
import shutil
from pathlib import Path

import numpy as np


def regrid(values: np.ndarray, grid: dict, width: int) -> np.ndarray:
    """Bilinearly sample a global ocean grid; keep only four-cell ocean support."""
    if width % 2 or width >= grid['width'] or grid['width'] != 1440 or grid['height'] != 720:
        raise ValueError('Browser regridding requires an even width below 1440 on the ECCO2 grid')
    height = width // 2
    lon = (np.arange(width) + .5) * 360 / width
    lat = -90 + (np.arange(height) + .5) * 180 / height
    gx = (lon - grid['lon0']) / grid['dlon']
    gy = (lat - grid['lat0']) / grid['dlat']
    x0 = np.floor(gx).astype(int) % grid['width']
    y0 = np.floor(gy).astype(int)
    x1 = (x0 + 1) % grid['width']
    y1 = y0 + 1
    fx = (gx - np.floor(gx))[None, :, None]
    fy = (gy - np.floor(gy))[:, None, None]
    a = values[y0[:, None], x0[None, :]]
    b = values[y0[:, None], x1[None, :]]
    c = values[y1[:, None], x0[None, :]]
    d = values[y1[:, None], x1[None, :]]
    valid = np.minimum(np.minimum(a[..., 3], b[..., 3]), np.minimum(c[..., 3], d[..., 3])) > .5
    result = (a*(1-fx)*(1-fy) + b*fx*(1-fy) + c*(1-fx)*fy + d*fx*fy).astype('<f4')
    result[..., :3] *= valid[..., None]
    result[..., 3] = valid
    return result


def pack(source: Path, output: Path, *, width: int | None = None, include_visuals: bool = True) -> dict:
    manifest = json.loads((source / 'manifest.json').read_text(encoding='utf-8'))
    output.mkdir(parents=True, exist_ok=True)
    source_grid = dict(manifest['grid'])
    if width is not None:
        manifest['grid'] = {'width': width, 'height': width // 2,
                            'lon0': 180 / width, 'lat0': -90 + 180 / width,
                            'dlon': 360 / width, 'dlat': 360 / width}
    errors = np.zeros(3, dtype=np.float64)
    for entry in manifest['snapshots']:
        raw = source / entry['file']
        if hashlib.sha256(raw.read_bytes()).hexdigest() != entry['sha256']:
            raise ValueError(f"Source checksum mismatch: {raw.name}")
        values = np.fromfile(raw, dtype='<f4').reshape(source_grid['height'], source_grid['width'], 4)
        if width is not None:
            values = regrid(values, source_grid, width)
            entry['source_ocean_cells'] = entry['ocean_cells']
            entry['ocean_cells'] = int(np.count_nonzero(values[..., 3] > .5))
        half = values.astype('<f2')
        valid = values[..., 3] > .5
        for channel in range(3):
            errors[channel] = max(errors[channel], float(np.max(np.abs(
                values[..., channel][valid] - half[..., channel][valid].astype(np.float32)))))
        payload = gzip.compress(half.tobytes(), compresslevel=6, mtime=0)
        name = raw.name.replace('.bin', '.f16g')
        (output / name).write_bytes(payload)
        entry['file'] = name
        entry['sha256'] = hashlib.sha256(payload).hexdigest()
        for visual_key in ('flow_map', 'speed_map'):
            if visual_key not in entry:
                continue
            if not include_visuals:
                del entry[visual_key]
                continue
            visual = entry[visual_key]['file']
            visual_path = source / visual
            if hashlib.sha256(visual_path.read_bytes()).hexdigest() != entry[visual_key]['sha256']:
                raise ValueError(f"Flow image checksum mismatch: {visual}")
            shutil.copy2(visual_path, output / visual)
    manifest['encoding'] = {
        'type': 'float16-gzip', 'byte_order': 'little',
        'layout': 'row-major, south-to-north, west-to-east, RGBA',
        'channels': ['eastward_m_s', 'northward_m_s', 'temperature_degC', 'valid_ocean_0_or_1'],
        'max_absolute_error': dict(zip(('UVEL_m_s', 'VVEL_m_s', 'THETA_degC'), map(float, errors))),
        'source_precision': 'float32',
        'missing': 'alpha=0; RGB=0',
    }
    if width is not None:
        manifest['encoding']['spatial_resampling'] = {
            'source_grid': source_grid, 'method': 'bilinear interpolation of source UVEL, VVEL, THETA; four valid source ocean cells required',
            'visual_flow_maps': 'original 0.25-degree source grids',
        }
    if not include_visuals:
        manifest['visualization'] = {'backdrop': 'screen-resolution shading from numeric UVEL, VVEL, and THETA'}
    (output / 'manifest.json').write_text(json.dumps(manifest, indent=2) + '\n', encoding='utf-8')
    print(f"Packed {len(manifest['snapshots'])} real ECCO2 dates; maximum absolute error: {manifest['encoding']['max_absolute_error']}")
    return manifest


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--data', type=Path, required=True)
    parser.add_argument('--output', type=Path, required=True)
    parser.add_argument('--width', type=int, help='Optional browser grid width; 960 preserves more eddies within static-host limits')
    parser.add_argument('--numeric-only', action='store_true', help='Omit pre-rendered flow images when using live data shading')
    args = parser.parse_args()
    pack(args.data, args.output, width=args.width, include_visuals=not args.numeric_only)


if __name__ == '__main__':
    main()
