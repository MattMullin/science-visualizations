"""Rasterize Natural Earth 1:10m land once for the globe's sharp shoreline.

Source: https://www.naturalearthdata.com/downloads/10m-physical-vectors/10m-land/
The vector download is cached in output/; only the compact transparent texture
is staged with the site. Natural Earth data are public domain.
"""
from __future__ import annotations

import argparse
from io import BytesIO
from pathlib import Path
from urllib.request import urlopen
from zipfile import ZipFile

import shapefile
from PIL import Image, ImageChops, ImageFilter


SOURCE = 'https://naturalearth.s3.amazonaws.com/10m_physical/ne_10m_land.zip'
WIDTH, HEIGHT, SCALE = 4096, 2048, 2


def rasterize(source: Path, target: Path) -> None:
    if not source.is_file():
        source.parent.mkdir(parents=True, exist_ok=True)
        source.write_bytes(urlopen(SOURCE, timeout=60).read())
    with ZipFile(source) as archive:
        reader = shapefile.Reader(
            shp=BytesIO(archive.read('ne_10m_land.shp')),
            shx=BytesIO(archive.read('ne_10m_land.shx')),
            dbf=BytesIO(archive.read('ne_10m_land.dbf')),
        )
        mask = Image.new('L', (WIDTH * SCALE, HEIGHT * SCALE), 0)
        from PIL import ImageDraw
        draw = ImageDraw.Draw(mask)

        def pixels(ring):
            return [((lon + 180) / 360 * WIDTH * SCALE,
                     (90 - lat) / 180 * HEIGHT * SCALE) for lon, lat in ring]

        for shape in reader.iterShapes():
            geometry = shape.__geo_interface__
            polygons = geometry['coordinates'] if geometry['type'] == 'MultiPolygon' else [geometry['coordinates']]
            for polygon in polygons:
                draw.polygon(pixels(polygon[0]), fill=255)
                for hole in polygon[1:]:
                    draw.polygon(pixels(hole), fill=0)

    mask = mask.resize((WIDTH, HEIGHT), Image.Resampling.LANCZOS)
    # A one-pixel inner shoreline keeps the land edge legible without a halo.
    inner_edge = ImageChops.subtract(mask, mask.filter(ImageFilter.MinFilter(3)))
    land = Image.new('RGB', (WIDTH, HEIGHT), (18, 37, 48))
    shore = Image.new('RGB', (WIDTH, HEIGHT), (80, 132, 146))
    land.paste(shore, mask=inner_edge)
    land.putalpha(mask)
    target.parent.mkdir(parents=True, exist_ok=True)
    land.save(target, optimize=True)
    print(f'Rendered {target} from Natural Earth 1:10m land')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--source', type=Path, default=Path('output/natural-earth/ne_10m_land.zip'))
    parser.add_argument('--target', type=Path, default=Path('engines/ocean-in-motion/static/land-detail.png'))
    args = parser.parse_args()
    rasterize(args.source, args.target)
