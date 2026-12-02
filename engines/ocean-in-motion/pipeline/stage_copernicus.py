"""Verify and stage a prepared Copernicus GLO12 series for the dataset selector."""
from __future__ import annotations

import argparse
import hashlib
import json
import shutil
from pathlib import Path


def stage(source: Path, target: Path, product_id: str = 'GLOBAL_ANALYSISFORECAST_PHY_001_024') -> dict:
    manifest = json.loads((source / 'manifest.json').read_text(encoding='utf-8'))
    if manifest.get('product_id') != product_id:
        raise ValueError(f'Expected product {product_id}')
    if manifest.get('encoding', {}).get('type') != 'float16-gzip':
        raise ValueError('Expected float16-gzip numeric fields')
    entries = manifest['snapshots']
    if len(entries) < 2 or [item['time'] for item in entries] != sorted(item['time'] for item in entries):
        raise ValueError('Expected at least two ordered source dates')
    target.mkdir(parents=True, exist_ok=True)
    expected = set()
    for entry in entries:
        name = Path(entry['file']).name
        if name != entry['file'] or not name.endswith('.f16g'):
            raise ValueError('Snapshot path is not a local numeric asset')
        path = source / name
        if hashlib.sha256(path.read_bytes()).hexdigest() != entry['sha256']:
            raise ValueError(f'Checksum mismatch: {path}')
        shutil.copyfile(path, target / name)
        expected.add(name)
    for old in target.glob('snapshot-*.f16g'):
        if old.name not in expected:
            old.unlink()
    temporary = target / 'manifest.json.tmp'
    temporary.write_text(json.dumps(manifest, indent=2) + '\n', encoding='utf-8')
    temporary.replace(target / 'manifest.json')
    return manifest


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--source', type=Path, default=Path('output/copernicus-packed'))
    parser.add_argument('--target', type=Path, default=Path('engines/ocean-in-motion/static/data/copernicus'))
    args = parser.parse_args()
    result = stage(args.source, args.target)
    print(f"Staged {len(result['snapshots'])} Copernicus days for Ocean in Motion")
