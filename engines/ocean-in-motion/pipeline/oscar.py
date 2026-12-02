"""Download and pack NASA PO.DAAC OSCAR v2 daily currents for Ocean in Motion.

Uses the existing NASA Earthdata login in the user's .netrc. Source NetCDF
files stay in .local; the portal receives verified numeric velocity fields.
"""
from __future__ import annotations

import argparse
from datetime import date, datetime, timedelta, timezone
import gzip
import hashlib
import json
from pathlib import Path

import numpy as np
import requests
import xarray as xr


COLLECTION = 'OSCAR_L4_OC_NRT_V2.0'
SOURCE_URL = 'https://podaac.jpl.nasa.gov/dataset/oscar_l4_oc_nrt_v2.0'
CMR_URL = 'https://cmr.earthdata.nasa.gov/search/granules.json'
ARCHIVE_PREFIX = ('https://archive.podaac.earthdata.nasa.gov/'
                  'podaac-ops-cumulus-protected/OSCAR_L4_OC_NRT_V2.0/')


def granule_url(day: date, session: requests.Session) -> str:
    stamp = day.isoformat()
    response = session.get(CMR_URL, params={
        'short_name': COLLECTION,
        'temporal': f'{stamp}T00:00:00Z,{stamp}T23:59:59Z',
        'page_size': 10,
    }, timeout=30)
    response.raise_for_status()
    expected = f'oscar_currents_nrt_{day:%Y%m%d}.nc'
    matches = [link['href'] for entry in response.json()['feed']['entry']
               for link in entry.get('links', [])
               if link.get('href') == ARCHIVE_PREFIX + expected]
    if len(matches) != 1:
        raise ValueError(f'Expected one PO.DAAC OSCAR granule for {stamp}; found {len(matches)}')
    return matches[0]


def download_day(day: date, cache: Path, session: requests.Session) -> Path:
    target = cache / f'oscar_currents_nrt_{day:%Y%m%d}.nc'
    if target.is_file():
        return target
    url = granule_url(day, session)
    cache.mkdir(parents=True, exist_ok=True)
    part = target.with_suffix('.nc.part')
    with session.get(url, stream=True, timeout=120) as response:
        response.raise_for_status()
        if response.headers.get('content-type', '').startswith('text/html'):
            raise RuntimeError('NASA Earthdata returned a login page; check your local .netrc')
        with part.open('wb') as output:
            for chunk in response.iter_content(chunk_size=1024 * 1024):
                if chunk:
                    output.write(chunk)
    with part.open('rb') as source:
        if source.read(8) != bytes.fromhex('894844460d0a1a0a'):
            raise ValueError(f'OSCAR download is not NetCDF/HDF5: {target.name}')
    part.replace(target)
    return target


def pack_day(source: Path, output: Path, expected_day: date) -> dict:
    # OSCAR specifies a Julian calendar. Its ISO coverage attributes avoid
    # depending on cftime and make the filename/date check explicit.
    with xr.open_dataset(source, decode_times=False) as data:
        if data.attrs.get('id') != COLLECTION:
            raise ValueError(f'Unexpected OSCAR collection in {source.name}')
        if data.sizes.get('time') != 1:
            raise ValueError('Expected exactly one daily OSCAR time')
        start = data.attrs.get('time_coverage_start', '')
        end = data.attrs.get('time_coverage_end', '')
        if start[:10] != expected_day.isoformat() or end[:10] != expected_day.isoformat():
            raise ValueError(f'OSCAR coverage does not match {expected_day}')
        lat = np.asarray(data.lat.values, dtype=np.float64)
        lon = np.asarray(data.lon.values, dtype=np.float64)
        if len(lon) != 1440 or len(lat) != 719 or not np.allclose(np.diff(lon), .25) or not np.allclose(np.diff(lat), .25):
            raise ValueError('Expected the published global 0.25 degree OSCAR grid')
        if not np.isclose(lon[0], 0) or not np.isclose(lat[0], -89.75):
            raise ValueError('Unexpected OSCAR grid origin')
        u = np.asarray(data.u.isel(time=0).transpose('latitude', 'longitude').values, dtype=np.float32)
        v = np.asarray(data.v.isel(time=0).transpose('latitude', 'longitude').values, dtype=np.float32)
        mask = np.isfinite(u) & np.isfinite(v)
        if not mask.any() or float(np.max(np.abs(u[mask]))) > 5 or float(np.max(np.abs(v[mask]))) > 5:
            raise ValueError('OSCAR currents are empty or outside plausible velocity bounds')
        packed = np.zeros((len(lat), len(lon), 4), dtype=np.float32)
        packed[..., 0] = np.where(mask, u, 0)
        packed[..., 1] = np.where(mask, v, 0)
        packed[..., 3] = mask
        output.mkdir(parents=True, exist_ok=True)
        name = f'snapshot-{expected_day.isoformat()}.f16g'
        payload = gzip.compress(packed.astype('<f2').tobytes(), compresslevel=6, mtime=0)
        (output / name).write_bytes(payload)
        return {
            'time': f'{expected_day.isoformat()}T12:00:00Z',
            'file': name,
            'source_granule': ARCHIVE_PREFIX + f'oscar_currents_nrt_{expected_day:%Y%m%d}.nc',
            'sha256': hashlib.sha256(payload).hexdigest(),
            'ocean_cells': int(mask.sum()),
            'source_fields': {
                'u': {'units': str(data.u.attrs.get('units', 'm s-1')), 'depth_value': 0,
                      'depth_units': 'mixed layer (top 30 m)', 'time': f'{expected_day.isoformat()}T12:00:00Z'},
                'v': {'units': str(data.v.attrs.get('units', 'm s-1')), 'depth_value': 0,
                      'depth_units': 'mixed layer (top 30 m)', 'time': f'{expected_day.isoformat()}T12:00:00Z'},
            },
        }


def prepare(start: date, end: date, output: Path, cache: Path) -> dict:
    if start > end or end >= datetime.now(timezone.utc).date():
        raise ValueError('Expected a past, ordered date range')
    session = requests.Session()
    session.headers['User-Agent'] = 'Ocean-in-Motion-OSCAR/1.0'
    entries = []
    day = start
    while day <= end:
        source = download_day(day, cache, session)
        entry = pack_day(source, output, day)
        entries.append(entry)
        print(f'Packed {day}: {entry["ocean_cells"]:,} ocean cells', flush=True)
        day += timedelta(days=1)
    manifest = {
        'schema': 1, 'status': 'ready',
        'source': 'OSCAR v2 near real time daily mixed layer currents, NASA PO.DAAC',
        'sourceUrl': SOURCE_URL, 'product_id': COLLECTION,
        'averaging_period': {'duration': 'P1D', 'time_label': 'day center', 'source': SOURCE_URL},
        'grid': {'width': 1440, 'height': 719, 'lon0': 0, 'lat0': -89.75,
                 'dlon': .25, 'dlat': .25},
        'coverage': {'latitude_min': -89.75, 'latitude_max': 89.75},
        'encoding': {'type': 'float16-gzip', 'byte_order': 'little',
                     'layout': 'row-major, south-to-north, 0–360 longitude, RGBA',
                     'channels': ['eastward_m_s', 'northward_m_s', 'unused', 'valid_ocean_0_or_1']},
        'visualization': {'backdrop': 'screen-resolution shading from numeric OSCAR u and v'},
        'provenance_note': ('OSCAR is NASA funded and distributed through PO.DAAC; source metadata '
                            'cites Copernicus altimetry and winds among its inputs.'),
        'gaps': [], 'snapshots': entries,
        'portal_playback': {'scope': 'global ocean', 'source_kind': 'near real time satellite analysis'},
    }
    temporary = output / 'manifest.json.tmp'
    temporary.write_text(json.dumps(manifest, indent=2) + '\n', encoding='utf-8')
    temporary.replace(output / 'manifest.json')
    return manifest


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--start', type=date.fromisoformat, default=date(2026, 6, 1))
    parser.add_argument('--end', type=date.fromisoformat, default=date(2026, 9, 29))
    parser.add_argument('--output', type=Path, default=Path('output/oscar-packed'))
    parser.add_argument('--cache', type=Path, default=Path('.local/oscar-downloads'))
    args = parser.parse_args()
    result = prepare(args.start, args.end, args.output, args.cache)
    print(f'Packed {len(result["snapshots"])} NASA OSCAR daily snapshots')
