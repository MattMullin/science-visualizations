"""Compact staged OSCAR float16 fields without changing their geographic grid.

Each valid cell stores two 12-bit velocities in three bytes. Eastward code 4095
marks masked cells. Velocities use a fixed ±5 m/s range; maximum quantization
error is 0.001222 m/s before conversion back to float16 for the GPU.
"""
from __future__ import annotations

import argparse
import gzip
import hashlib
import json
from pathlib import Path

import numpy as np


def compact(directory: Path) -> dict:
    path = directory / 'manifest.json'
    manifest = json.loads(path.read_text(encoding='utf-8'))
    if manifest['encoding']['type'] != 'float16-gzip':
        raise ValueError('Expected an OSCAR float16-gzip manifest')
    if manifest.get('product_id') != 'OSCAR_L4_OC_NRT_V2.0':
        raise ValueError('Expected NASA OSCAR v2 fields')
    grid = manifest['grid']
    count = grid['width'] * grid['height']
    output = []
    for entry in manifest['snapshots']:
        source = directory / entry['file']
        payload = source.read_bytes()
        if hashlib.sha256(payload).hexdigest() != entry['sha256']:
            raise ValueError(f'Checksum mismatch: {source.name}')
        field = np.frombuffer(gzip.decompress(payload), dtype='<f2')
        if field.size != count * 4:
            raise ValueError(f'Grid mismatch: {source.name}')
        field = field.reshape(count, 4)
        mask = field[:, 3] > 0
        u = field[:, 0].astype(np.float32)
        v = field[:, 1].astype(np.float32)
        if (np.abs(u[mask]) > 5).any() or (np.abs(v[mask]) > 5).any():
            raise ValueError(f'Velocity exceeds ±5 m/s: {source.name}')
        east = np.rint((u + 5) * (4094 / 10)).astype(np.uint16)
        north = np.rint((v + 5) * (4095 / 10)).astype(np.uint16)
        east[~mask] = 4095
        packed = np.empty((count, 3), dtype=np.uint8)
        packed[:, 0] = east & 255
        packed[:, 1] = (east >> 8) | ((north & 15) << 4)
        packed[:, 2] = north >> 4
        compressed = gzip.compress(packed.tobytes(), compresslevel=6, mtime=0)
        target = source.with_suffix('.q12g')
        target.write_bytes(compressed)
        output.append((source, target, entry, compressed, int(mask.sum())))
    for source, target, entry, payload, ocean_cells in output:
        entry['file'] = target.name
        entry['sha256'] = hashlib.sha256(payload).hexdigest()
        if entry['ocean_cells'] != ocean_cells:
            raise ValueError(f'Ocean mask changed: {source.name}')
    manifest['encoding'] = {
        'type': 'velocity12-gzip', 'byte_order': 'little',
        'layout': 'row-major, south-to-north, 0–360 longitude, 3 bytes per cell',
        'channels': ['eastward_m_s', 'northward_m_s', 'valid_ocean'],
        'velocity_range_m_s': [-5, 5],
        'max_quantization_error_m_s': 5 / 4094,
        'mask_code': 4095,
    }
    temp = path.with_suffix('.json.tmp')
    temp.write_text(json.dumps(manifest, indent=2) + '\n', encoding='utf-8')
    temp.replace(path)
    for source, *_ in output:
        source.unlink()
    return manifest


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('directory', type=Path)
    args = parser.parse_args()
    result = compact(args.directory)
    print(f"Compacted {len(result['snapshots'])} OSCAR fields in {args.directory}")
