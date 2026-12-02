"""Render small PACE display atlases from the staged numeric AVW fields.

The WebP files are visualizations only. The original uint16 fields and their
checksums remain in the manifests for exact value sampling and provenance.
"""
from __future__ import annotations

import argparse
import hashlib
import json
from pathlib import Path

import numpy as np
from PIL import Image


PALETTE = np.array([
    [3, 8, 66], [21, 40, 123], [34, 112, 143],
    [48, 143, 104], [118, 169, 80], [185, 187, 95],
], dtype=np.float32)


def render(directory: Path) -> int:
    paths = [directory / 'manifest.json', directory / 'reconstructed/manifest.json']
    observed, reconstructed = [json.loads(path.read_text(encoding='utf-8')) for path in paths]
    width = observed['grid']['width']
    height = observed['grid']['height']
    if (width, height) != (1024, 512) or len(observed['frames']) != len(reconstructed['frames']):
        raise ValueError('Unexpected staged PACE atlas grid or frame count')
    land = np.asarray(Image.open(directory / 'land.png').convert('RGBA'))[:, :, 3]
    if land.shape != (height, width):
        raise ValueError('PACE land mask dimensions do not match numeric grid')
    count = 0
    for view, manifest in (('observed', observed), ('reconstructed', reconstructed)):
        for entry in manifest['frames']:
            source = directory / entry['path'].removeprefix('/data/')
            payload = source.read_bytes()
            if hashlib.sha256(payload).hexdigest() != entry['sha256']:
                raise ValueError(f'PACE numeric checksum mismatch: {source}')
            if len(payload) != width * height * 2:
                raise ValueError(f'PACE grid length mismatch: {source}')
            values = np.frombuffer(payload, dtype='<u2').reshape(height, width) & 0x7fff
            position = np.clip((values.astype(np.float32) / 10 - 450) / 10, 0, 5)
            index = np.minimum(np.floor(position).astype(np.int32), 4)
            fraction = position - index
            pixels = np.empty((height, width, 4), dtype=np.uint8)
            pixels[:, :, :3] = np.floor(
                PALETTE[index] * (1 - fraction[:, :, None])
                + PALETTE[index + 1] * fraction[:, :, None] + 0.5
            ).astype(np.uint8)
            pixels[:, :, 3] = np.where(values > 0, 255 - land, 0).astype(np.uint8)
            relative = Path('display') / view / f"avw-{entry['start']}.webp"
            target = directory / relative
            target.parent.mkdir(parents=True, exist_ok=True)
            Image.fromarray(pixels).save(target, format='WEBP', quality=90, method=4)
            entry['display_image'] = relative.as_posix()
            entry['display_sha256'] = hashlib.sha256(target.read_bytes()).hexdigest()
            count += 1
        manifest['display_note'] = 'WebP visualization from numeric AVW; sample values from the original uint16 grids.'
    for path, manifest in zip(paths, (observed, reconstructed)):
        temporary = path.with_suffix('.json.tmp')
        temporary.write_text(json.dumps(manifest, indent=2) + '\n', encoding='utf-8')
        temporary.replace(path)
    return count


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('directory', type=Path)
    args = parser.parse_args()
    print(f'Rendered {render(args.directory)} PACE display atlases')
