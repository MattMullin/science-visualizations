"""Stage numeric PACE AVW atlases for the Ocean in Motion surface layer.

The small global grids support responsive playback. Native 4 km PACE tiles
remain in Living Ocean's data store and can be served separately on demand.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import shutil
from pathlib import Path
from render_pace_atlases import render


def verified_copy(source: Path, target: Path, digest: str | None = None) -> None:
    if digest and hashlib.sha256(source.read_bytes()).hexdigest() != digest:
        raise ValueError(f'PACE checksum mismatch: {source}')
    target.parent.mkdir(parents=True, exist_ok=True)
    shutil.copyfile(source, target)


def stage(source: Path, target: Path) -> None:
    observed = json.loads((source / 'manifest.json').read_text(encoding='utf-8'))
    reconstructed = json.loads((source / 'reconstructed/manifest.json').read_text(encoding='utf-8'))
    if observed['kind'] != 'numeric_avw' or reconstructed['kind'] != 'pace_avw_reconstruction':
        raise ValueError('Expected numeric PACE AVW and reconstructed manifests')
    if observed['grid']['width'] != 1024 or observed['grid']['height'] != 512:
        raise ValueError('Unexpected PACE animation grid')
    if len(observed['frames']) != len(reconstructed['frames']):
        raise ValueError('PACE observed and reconstructed dates do not match')
    for frame, estimate in zip(observed['frames'], reconstructed['frames']):
        if (frame['start'], frame['end']) != (estimate['start'], estimate['end']):
            raise ValueError('PACE date mismatch')
        for path, digest in ((frame['path'], frame['sha256']),
                             (estimate['path'], estimate['sha256']),
                             (estimate['provenance_path'], None)):
            relative = Path(path.removeprefix('/data/'))
            verified_copy(source / relative, target / relative, digest)
    verified_copy(source / 'land.png', target / 'land.png')
    for land_tile in (source / 'native/land').glob('tile-*.png'):
        verified_copy(land_tile, target / 'native-land' / land_tile.name)
    for name in ('manifest.json', 'reconstructed/manifest.json'):
        verified_copy(source / name, target / name)
    count = render(target)
    print(f"Staged {len(observed['frames'])} real PACE periods and {count} display atlases")


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--source', type=Path, default=Path('engines/living-ocean/public/data'))
    parser.add_argument('--target', type=Path, default=Path('engines/ocean-in-motion/static/pace'))
    args = parser.parse_args()
    stage(args.source, args.target)
