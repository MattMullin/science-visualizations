"""Build low-bandwidth daily OSCAR fields for fast playback.

The preview retains every real daily field on its original 0.25-degree grid,
while quantizing velocity to one byte per component. Full 12-bit daily fields
remain available for normal playback and exact date inspection.
"""
from __future__ import annotations

import argparse
import copy
import gzip
import hashlib
import json
from datetime import datetime
from pathlib import Path

import numpy as np


def build(source: Path, target: Path, stride: int = 1) -> dict:
    manifest = json.loads((source / 'manifest.json').read_text(encoding='utf-8'))
    if manifest['encoding']['type'] != 'velocity12-gzip':
        raise ValueError('Expected staged OSCAR 12-bit fields')
    if stride < 1 or len(manifest['snapshots']) < 2:
        raise ValueError('Expected at least two source dates and a positive stride')
    grid = manifest['grid']
    count = grid['width'] * grid['height']
    target.mkdir(parents=True, exist_ok=True)
    selected = []
    indices = list(range(0, len(manifest['snapshots']), stride))
    if indices[-1] != len(manifest['snapshots']) - 1:
        indices.append(len(manifest['snapshots']) - 1)
    for index in indices:
        source_entry = manifest['snapshots'][index]
        payload = (source / source_entry['file']).read_bytes()
        if hashlib.sha256(payload).hexdigest() != source_entry['sha256']:
            raise ValueError(f"OSCAR checksum mismatch: {source_entry['file']}")
        packed = np.frombuffer(gzip.decompress(payload), dtype=np.uint8)
        if packed.size != count * 3:
            raise ValueError(f"OSCAR grid size mismatch: {source_entry['file']}")
        packed = packed.reshape(count, 3)
        east12 = packed[:, 0].astype(np.uint16) | ((packed[:, 1] & 15).astype(np.uint16) << 8)
        north12 = (packed[:, 1].astype(np.uint16) >> 4) | (packed[:, 2].astype(np.uint16) << 4)
        valid = east12 != 4095
        if int(valid.sum()) != source_entry['ocean_cells']:
            raise ValueError(f"OSCAR ocean mask mismatch: {source_entry['file']}")
        east8 = np.rint(east12.astype(np.float32) * 254 / 4094).astype(np.uint8)
        north8 = np.rint(north12.astype(np.float32) * 255 / 4095).astype(np.uint8)
        east8[~valid] = 255
        compact = np.stack((east8, north8), axis=1).tobytes()
        encoded = gzip.compress(compact, compresslevel=6, mtime=0)
        entry = copy.deepcopy(source_entry)
        entry['file'] = Path(source_entry['file']).with_suffix('.q8g').name
        entry['sha256'] = hashlib.sha256(encoded).hexdigest()
        (target / entry['file']).write_bytes(encoded)
        selected.append(entry)
    preview = copy.deepcopy(manifest)
    preview['source'] = manifest['source'] + ' (compact daily fast visual preview)'
    preview['encoding'] = {
        'type': 'velocity8-gzip', 'byte_order': 'little',
        'layout': 'row-major, south-to-north, 0–360 longitude, 2 bytes per cell',
        'channels': ['eastward_m_s', 'northward_m_s', 'valid_ocean'],
        'velocity_range_m_s': [-5, 5],
        'max_quantization_error_m_s': 5 / 254 + 5 / 4094,
        'mask_code': 255,
    }
    preview['snapshots'] = selected
    preview['gaps'] = [gap for a, b in zip(selected, selected[1:])
                       if (gap := {'from': a['time'], 'to': b['time'],
                                   'days': round((datetime.fromisoformat(b['time'].replace('Z', '+00:00'))
                                                  - datetime.fromisoformat(a['time'].replace('Z', '+00:00'))).total_seconds() / 86400) - 1})['days'] > 0]
    preview['fast_preview'] = {
        'sample_every_days': stride,
        'source_dates': len(manifest['snapshots']),
        'sampled_dates': len(selected),
        'note': 'All NASA OSCAR daily fields are present; velocities are compacted to 8-bit for fast playback.',
    }
    (target / 'manifest.json').write_text(json.dumps(preview, indent=2) + '\n', encoding='utf-8')
    return preview


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--source', type=Path, default=Path('engines/ocean-in-motion/static/data/oscar'))
    parser.add_argument('--target', type=Path, default=Path('engines/ocean-in-motion/static/data/oscar/fast'))
    parser.add_argument('--stride', type=int, default=1, help='Keep every Nth real daily field (default: every day)')
    args = parser.parse_args()
    result = build(args.source, args.target, args.stride)
    print(f"Prepared {len(result['snapshots'])} fast OSCAR dates")
