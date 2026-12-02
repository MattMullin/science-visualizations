"""Prepare NASA SVS Blue Marble land imagery for the numeric-current globe.

Source: https://svs.gsfc.nasa.gov/4439/ (8K static Blue Marble land layer).
The source TIFF is cached locally. Browser assets preserve its ocean alpha.
"""
from __future__ import annotations

import argparse
from pathlib import Path

from PIL import Image
import requests


SOURCE = 'https://svs.gsfc.nasa.gov/vis/a000000/a004400/a004439/flat_bluemarble_8192x4096.tif'


def prepare(cache: Path, output: Path) -> None:
    if not cache.is_file():
        cache.parent.mkdir(parents=True, exist_ok=True)
        response = requests.get(SOURCE, timeout=120)
        response.raise_for_status()
        if response.content[:4] not in (b'II*\x00', b'MM\x00*'):
            raise ValueError('NASA Blue Marble download is not a TIFF')
        cache.write_bytes(response.content)
    with Image.open(cache) as source:
        if source.size != (8192, 4096) or source.mode != 'RGBA':
            raise ValueError('Expected the 8192×4096 NASA RGBA land layer')
        if source.getextrema()[3] != (0, 255):
            raise ValueError('Blue Marble land alpha does not mask the ocean')
        output.mkdir(parents=True, exist_ok=True)
        for width in (8192, 4096):
            image = source.copy() if width == 8192 else source.resize((width, width // 2), Image.Resampling.LANCZOS)
            target = output / f'land-blue-marble-{width}.webp'
            image.save(target, format='WEBP', quality=90, method=6, exact=True)
            print(f'Prepared {target}: {target.stat().st_size / 1e6:.1f} MB')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--cache', type=Path, default=Path('.local/land-source/flat_bluemarble_8192x4096.tif'))
    parser.add_argument('--output', type=Path, default=Path('engines/ocean-in-motion/static'))
    args = parser.parse_args()
    prepare(args.cache, args.output)
