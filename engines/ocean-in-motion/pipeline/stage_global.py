"""Stage the prepared, year-long global ECCO2 series for the portal.

Copies only files named by the verified source manifest, then writes the global
manifest last so a running local server never advertises an incomplete series.
The original 3-day means and missing intervals are preserved verbatim.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import shutil
from pathlib import Path


def stage(source: Path, target: Path) -> dict:
    manifest = json.loads((source / 'manifest.json').read_text(encoding='utf-8'))
    grid = manifest['grid']
    if (grid['width'], grid['height']) != (1440, 720) or grid['width'] * grid['dlon'] != 360:
        raise ValueError('Expected the native global 1440×720 ECCO2 grid')
    if manifest['encoding']['type'] != 'float16-gzip' or len(manifest['snapshots']) < 20:
        raise ValueError('Expected a multi-month packed source series')
    target.mkdir(parents=True, exist_ok=True)
    expected = {'manifest.json'}
    for snapshot in manifest['snapshots']:
        name = snapshot['file']
        expected.add(name)
        src = source / name
        if hashlib.sha256(src.read_bytes()).hexdigest() != snapshot['sha256']:
            raise ValueError(f'Checksum mismatch: {src}')
        shutil.copyfile(src, target / name)
    # Remove only files from this generator's snapshot namespace.
    for old in target.glob('snapshot-*'):
        if old.name not in expected and old.is_file():
            old.unlink()
    manifest['portal_playback'] = {
        'scope': 'global',
        'missing_intervals': 'Playback interpolates between available source endpoints; the interface labels these spans as estimates',
    }
    (target / 'manifest.json').write_text(json.dumps(manifest, indent=2) + '\n', encoding='utf-8')
    print(f"Staged {len(manifest['snapshots'])} global snapshots with {len(manifest.get('gaps', []))} gaps: "
          f"{manifest['snapshots'][0]['time']} to {manifest['snapshots'][-1]['time']}")
    return manifest


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--source', type=Path, default=Path('output/ocean-year-site-native'))
    parser.add_argument('--target', type=Path, default=Path('engines/ocean-in-motion/static/data'))
    args = parser.parse_args()
    stage(args.source, args.target)
