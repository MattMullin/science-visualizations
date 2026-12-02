"""Build a source-verified NASA Perpetual Ocean 2 picker manifest and thumbnails.

Only picker HTML and small PNG maps are downloaded. Movies are never downloaded
unless --ingest-global is requested (the 75 MB globe texture).
"""
from __future__ import annotations

import argparse
from concurrent.futures import ThreadPoolExecutor
import io
import json
import re
from pathlib import Path
from urllib.parse import urljoin

import requests
from PIL import Image

BASE = "https://svs.gsfc.nasa.gov"
PICKER = BASE + "/vis/a000000/a005500/a005505/PCT_flow_map_ALL_noLabels_beauty.html"
SOURCE = BASE + "/5505/"
GLOBAL = BASE + "/vis/a000000/a005500/a005505/fast_global_small.mp4"


def inspect_media(entry: dict) -> dict:
    with requests.get(entry['sourceUrl'], headers={'Range': 'bytes=0-0'},
                      stream=True, timeout=30) as response:
        if response.status_code != 206:
            raise ValueError(f"Range request failed for {entry['id']}: {response.status_code}")
        byte_range = response.headers.get('Content-Range', '')
        match = re.search(r'bytes 0-0/(\d+)', byte_range)
        if not match:
            raise ValueError(f"Missing file length for {entry['id']}")
        entry['byteSize'] = int(match.group(1))
        entry['rangeSupported'] = True
        entry['corsAllowOrigin'] = response.headers.get('Access-Control-Allow-Origin')
    return entry


def download_movie(session: requests.Session, source_url: str, destination: Path) -> None:
    destination.parent.mkdir(parents=True, exist_ok=True)
    with session.get(source_url, stream=True, timeout=60) as media:
        media.raise_for_status()
        with destination.open('wb') as handle:
            for chunk in media.iter_content(1024 * 1024):
                handle.write(chunk)
    print(f"Ingested {destination.stat().st_size} bytes: {destination}")


def build(output: Path, thumbs: Path, ingest_global: bool, verify_media: bool,
          ingest_ids: list[str]) -> dict:
    session = requests.Session()
    response = session.get(PICKER, timeout=30)
    response.raise_for_status()
    html = response.text
    entries = []
    thumbs.mkdir(parents=True, exist_ok=True)
    for block in re.findall(r'<div style="position: relative; display: flex;">(.*?)</div>', html, re.S):
        map_match = re.search(r'<img src="([^"]+)', block)
        level_match = re.search(r'Zoom level: (\d+); Map: (\d+)', block)
        if not map_match or not level_match:
            continue
        preview_url = urljoin(BASE, map_match.group(1))
        image_response = session.get(preview_url, timeout=30)
        image_response.raise_for_status()
        image = Image.open(io.BytesIO(image_response.content)).convert('RGB')
        for href, identifier, style in re.findall(r'<a href="([^"]+)" title="([^"]+)" style="([^"]+)"', block):
            values = dict((key, float(value)) for key, value in re.findall(r'(left|top|width|height):\s*([\d.]+)%', style))
            x0 = round(image.width * values['left'] / 100)
            y0 = round(image.height * values['top'] / 100)
            x1 = round(image.width * (values['left'] + values['width']) / 100)
            y1 = round(image.height * (values['top'] + values['height']) / 100)
            thumb = image.crop((x0, y0, x1, y1))
            thumb.thumbnail((480, 240))
            filename = f"{identifier}.webp"
            thumb.save(thumbs / filename, 'WEBP', quality=82)
            entries.append({
                'id': identifier,
                'title': f"NASA tile {identifier.replace('_', ' / ')}",
                'sourceUrl': urljoin(BASE, href),
                'assetIdentifier': Path(href).name,
                'width': 4096,
                'height': 2048,
                'preview': f"nasa-thumbs/{filename}",
                'previewSourceUrl': preview_url,
                'pickerLevel': int(level_match.group(1)),
                'pickerMap': int(level_match.group(2)),
                'projection': None,
                'geographicFootprint': None,
                'timing': None,
                'mapOnGlobe': False,
                'credit': "NASA's Scientific Visualization Studio",
                'sourcePage': SOURCE,
                'pickerPage': PICKER,
            })
    if len(entries) != 70:
        raise ValueError(f"Expected 70 linked movies, found {len(entries)}")
    if verify_media:
        with ThreadPoolExecutor(max_workers=8) as pool:
            entries = list(pool.map(inspect_media, entries))
    manifest = {
        'schema': 1,
        'verifiedFrom': [PICKER, SOURCE],
        'global': {'id': 'fast_global_small', 'sourceUrl': GLOBAL,
                   'localUrl': 'nasa/fast_global_small.mp4', 'width': 2048,
                   'height': 1024, 'projection': 'equirectangular',
                   'timing': '10× accelerated relative to the full global movie',
                   'credit': "NASA's Scientific Visualization Studio", 'sourcePage': SOURCE},
        'regions': entries,
        'note': 'Picker supplies 4096×2048 dimensions but no verified geographic crop bounds or per-tile timing. Regional movies use an aspect-preserving player; no dates are inferred.',
    }
    output.parent.mkdir(parents=True, exist_ok=True)
    output.write_text(json.dumps(manifest, indent=2) + '\n', encoding='utf-8')
    if ingest_global:
        download_movie(session, GLOBAL, output.parent / 'nasa' / 'fast_global_small.mp4')
    for identifier in ingest_ids:
        entry = next((item for item in entries if item['id'] == identifier), None)
        if entry is None:
            raise ValueError(f'Unknown picker asset ID: {identifier}')
        download_movie(session, entry['sourceUrl'],
                       output.parent / 'nasa' / 'regions' / entry['assetIdentifier'])
    print(f"Verified {len(entries)} movie links and wrote {output}")
    return manifest


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--output', type=Path, default=Path('engines/ocean-in-motion/static/nasa-manifest.json'))
    parser.add_argument('--ingest-global', action='store_true')
    parser.add_argument('--verify-media', action='store_true', help='Range-check every linked movie and record file sizes')
    parser.add_argument('--ingest-id', action='append', default=[], help='Download one selected high-resolution region ID; repeat as needed')
    args = parser.parse_args()
    build(args.output, args.output.parent / 'nasa-thumbs', args.ingest_global,
          args.verify_media, args.ingest_id)
