"""Rebuild global source-derived backdrop maps with native 4096×2048 detail.

Run against the prepared 960×480 site bundle and its 1440×720 float32 source
grids. Images are written under new names; the manifest changes only after all
images are complete, so an interrupted run leaves the existing portal usable.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import sys
from pathlib import Path

from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / 'ocean-currents' / 'pipeline'))
from flow_map import render  # noqa: E402


def upgrade(raw: Path, site: Path) -> None:
    manifest_path = site / 'manifest.json'
    manifest = json.loads(manifest_path.read_text(encoding='utf-8'))
    if (manifest['grid']['width'], manifest['grid']['height']) != (960, 480):
        raise ValueError('Expected the prepared global browser grid')
    entries = manifest['snapshots']
    for number, entry in enumerate(entries, 1):
        stem = Path(entry['file']).name.removesuffix('.f16g')
        source = raw / f'{stem}.bin'
        if not source.is_file():
            raise FileNotFoundError(source)
        speed = site / f'{stem}.speed-4k.webp'
        flow = site / f'{stem}.flow-4k.webp'
        if not (speed.is_file() and flow.is_file()):
            ink = render(source, speed, color_mode='speed', width=4096, webp_method=4)
            render(source, flow, color_mode='temperature', width=4096,
                   ink=ink, webp_method=4)
            del ink
        for path in (speed, flow):
            with Image.open(path) as image:
                if image.size != (4096, 2048):
                    raise ValueError(f'Wrong image size: {path}')
        for key, path in (('speed_map', speed), ('flow_map', flow)):
            entry[key]['file'] = path.name
            entry[key]['sha256'] = hashlib.sha256(path.read_bytes()).hexdigest()
            detail = 'native 4096×2048 streamline render from the source field'
            if detail not in entry[key]['method']:
                entry[key]['method'] += '; ' + detail
        print(f'{number}/{len(entries)}: {stem}', flush=True)
    manifest.setdefault('visualization', {})['resolution'] = '4096×2048 source-derived streamline maps'
    temporary = manifest_path.with_suffix('.json.tmp')
    temporary.write_text(json.dumps(manifest, indent=2) + '\n', encoding='utf-8')
    temporary.replace(manifest_path)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--raw', type=Path, default=Path('output/ocean-year-raw'))
    parser.add_argument('--site', type=Path, default=Path('output/ocean-year-site'))
    args = parser.parse_args()
    upgrade(args.raw, args.site)
