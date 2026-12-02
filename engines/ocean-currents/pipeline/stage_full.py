"""Stage the locally prepared full ECCO2 period into a static site build."""
from __future__ import annotations

import argparse
import hashlib
import json
import shutil
from pathlib import Path


def stage(data: Path, dist: Path) -> None:
    manifest = json.loads((data / 'manifest.json').read_text())
    if manifest.get('status') != 'ready' or len(manifest['snapshots']) < 2:
        raise ValueError('A full, multi-snapshot prepared dataset is required')
    target = dist / 'data'
    if not (dist / 'index.html').is_file():
        raise FileNotFoundError('Build the frontend before staging data')
    target.mkdir(parents=True, exist_ok=True)
    wanted = {'manifest.json'}
    for entry in manifest['snapshots']:
        wanted.add(entry['file'])
        for visual_key in ('flow_map', 'speed_map'):
            if visual_key in entry:
                wanted.add(entry[visual_key]['file'])
    for stale in target.iterdir():
        if stale.is_file() and stale.name not in wanted:
            stale.unlink()
    for entry in manifest['snapshots']:
        assets = [(entry['file'], entry['sha256'])]
        assets.extend((entry[key]['file'], entry[key]['sha256'])
                      for key in ('flow_map', 'speed_map') if key in entry)
        for name, digest in assets:
            source = data / name
            if hashlib.sha256(source.read_bytes()).hexdigest() != digest:
                raise ValueError(f'Checksum mismatch: {name}')
            shutil.copy2(source, target / name)
    shutil.copy2(data / 'manifest.json', target / 'manifest.json')
    print(f"Staged {len(manifest['snapshots'])} ECCO2 dates in {target}")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--data', type=Path, default=Path('output/ocean-data'))
    parser.add_argument('--dist', type=Path, default=Path('dist/ocean-currents'))
    args = parser.parse_args()
    stage(args.data, args.dist)


if __name__ == '__main__':
    main()
