"""Prepare Blue Marble land imagery for the numeric-current globe.

Source: https://svs.gsfc.nasa.gov/4439/ (8K static Blue Marble land layer).
The optional 16K asset uses NASA Blue Marble Next Generation imagery and
Natural Earth 10m land polygons for a more detailed coastline.
"""
from __future__ import annotations

import argparse
import zipfile
from pathlib import Path

from PIL import Image, ImageFilter
import requests
import shapefile
from rasterio.features import rasterize
from rasterio.transform import from_bounds


SOURCE = 'https://svs.gsfc.nasa.gov/vis/a000000/a004400/a004439/flat_bluemarble_8192x4096.tif'
HIGH_RES_SOURCE = 'https://assets.science.nasa.gov/content/dam/science/esd/eo/images/bmng/bmng-base/july/world.200407.3x21600x10800.jpg'
LAND_SOURCE = 'https://naturalearth.s3.amazonaws.com/10m_physical/ne_10m_land.zip'
Image.MAX_IMAGE_PIXELS = 250_000_000  # The verified NASA source is 21600×10800.


def download(url: str, path: Path) -> None:
    if path.is_file():
        return
    path.parent.mkdir(parents=True, exist_ok=True)
    with requests.get(url, timeout=120, stream=True) as response:
        response.raise_for_status()
        with path.open('wb') as target:
            for chunk in response.iter_content(1024 * 1024):
                target.write(chunk)


def prepare_high_res(cache_dir: Path, output: Path) -> None:
    image_path = cache_dir / 'world.200407.3x21600x10800.jpg'
    land_path = cache_dir / 'ne_10m_land.zip'
    download(HIGH_RES_SOURCE, image_path)
    download(LAND_SOURCE, land_path)
    # WebP's maximum dimension is 16383; keep the exact 2:1 globe aspect.
    width, height = 16382, 8191
    with zipfile.ZipFile(land_path) as archive:
        archive.extractall(cache_dir / 'ne_10m_land')
    shape_path = cache_dir / 'ne_10m_land' / 'ne_10m_land.shp'
    with shapefile.Reader(str(shape_path)) as shapes:
        alpha = rasterize(
            ((shape.__geo_interface__, 255) for shape in shapes.shapes()),
            out_shape=(height, width),
            transform=from_bounds(-180, -90, 180, 90, width, height),
            fill=0,
            dtype='uint8',
        )
    # One-pixel antialiasing avoids a stair-step shoreline at close zoom.
    mask = Image.fromarray(alpha).filter(ImageFilter.GaussianBlur(.45))
    with Image.open(image_path) as source:
        if source.size != (21600, 10800):
            raise ValueError('Expected the NASA 21600×10800 Blue Marble image')
        image = source.convert('RGB').resize((width, height), Image.Resampling.LANCZOS)
    image.putalpha(mask)
    output.mkdir(parents=True, exist_ok=True)
    target = output / 'land-blue-marble-16384.webp'
    image.save(target, format='WEBP', quality=88, method=5, exact=True)
    print(f'Prepared {target}: {target.stat().st_size / 1e6:.1f} MB')


def prepare(cache: Path, output: Path, high_res: bool = False) -> None:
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
            target = output / f'land-blue-marble-{width}.webp'
            if high_res and target.is_file() and target.stat().st_size > 0:
                continue
            image = source.copy() if width == 8192 else source.resize((width, width // 2), Image.Resampling.LANCZOS)
            image.save(target, format='WEBP', quality=90, method=6, exact=True)
            print(f'Prepared {target}: {target.stat().st_size / 1e6:.1f} MB')
    if high_res:
        prepare_high_res(cache.parent, output)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--cache', type=Path, default=Path('.local/land-source/flat_bluemarble_8192x4096.tif'))
    parser.add_argument('--output', type=Path, default=Path('engines/ocean-in-motion/static'))
    parser.add_argument('--high-res', action='store_true', help='Add a 16K NASA/Natural Earth desktop texture')
    args = parser.parse_args()
    prepare(args.cache, args.output, args.high_res)
