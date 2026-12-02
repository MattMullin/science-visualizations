"""Download and pack recent Copernicus GLO12 currents for Ocean in Motion.

Requires a free Copernicus Marine account configured with ``copernicusmarine login``.
The default month overlaps PACE's last available composites. Downloaded NetCDF
files remain in a local cache; only verified numeric grids enter the site bundle.
"""
from __future__ import annotations

import argparse
from datetime import date, datetime, timedelta
import gzip
import hashlib
import json
import os
from pathlib import Path

import numpy as np
import xarray as xr


PRODUCT = 'GLOBAL_ANALYSISFORECAST_PHY_001_024'
CURRENTS = 'cmems_mod_glo_phy-cur_anfc_0.083deg_P1D-m'
TEMPERATURE = 'cmems_mod_glo_phy-thetao_anfc_0.083deg_P1D-m'
SOURCE_URL = 'https://data.marine.copernicus.eu/product/GLOBAL_ANALYSISFORECAST_PHY_001_024'


def credentials_available() -> bool:
    home = Path.home()
    return bool(
        (os.environ.get('COPERNICUSMARINE_SERVICE_USERNAME') and
         os.environ.get('COPERNICUSMARINE_SERVICE_PASSWORD')) or
        (home / '.copernicusmarine' / '.copernicusmarine-credentials').is_file() or
        (home / '.copernicusmarine-credentials').is_file()
    )


def download_day(day: date, cache: Path) -> tuple[Path, Path]:
    if not credentials_available():
        raise RuntimeError('Copernicus credentials are missing. Run copernicusmarine login in your terminal first.')
    import copernicusmarine

    cache.mkdir(parents=True, exist_ok=True)
    output = []
    for dataset, variables, prefix in (
        (CURRENTS, ['uo', 'vo'], 'currents'),
        (TEMPERATURE, ['thetao'], 'temperature'),
    ):
        filename = f'{prefix}-{day.isoformat()}.nc'
        path = cache / filename
        if not path.is_file():
            copernicusmarine.subset(
                dataset_id=dataset, variables=variables,
                minimum_longitude=-180, maximum_longitude=180,
                minimum_latitude=-80, maximum_latitude=90,
                minimum_depth=0, maximum_depth=5,
                start_datetime=f'{day.isoformat()}T00:00:00',
                end_datetime=f'{day.isoformat()}T23:59:59',
                output_directory=cache, output_filename=filename,
                disable_progress_bar=True,
            )
        if not path.is_file():
            raise RuntimeError(f'Copernicus did not create {path}')
        output.append(path)
    return output[0], output[1]


def surface(ds: xr.Dataset, variable: str) -> tuple[np.ndarray, float, str]:
    field = ds[variable]
    vertical = next((dim for dim in ('depth', 'elevation') if dim in field.dims), None)
    if vertical:
        positions = np.asarray(ds[vertical].values, dtype=float)
        index = int(np.argmin(np.abs(positions)))
        depth = abs(float(positions[index]))
        field = field.isel({vertical: index})
    else:
        depth = 0.0
    if depth > 5:
        raise ValueError(f'{variable}: selected depth {depth} m exceeds the 5 m surface limit')
    if 'time' not in field.dims or field.sizes['time'] != 1:
        raise ValueError(f'{variable}: expected exactly one daily time')
    stamp = np.datetime_as_string(np.asarray(ds.time.values)[0].astype('datetime64[s]'), unit='s') + 'Z'
    values = np.asarray(field.isel(time=0).transpose('latitude', 'longitude').values, dtype=np.float32)
    return values, depth, stamp


def pack_day(currents_file: Path, temperature_file: Path, output: Path, width: int,
             expected_source_grid: tuple[int, int] = (4320, 2041)) -> dict:
    with xr.open_dataset(currents_file) as currents, xr.open_dataset(temperature_file) as temperature:
        u, u_depth, u_time = surface(currents, 'uo')
        v, v_depth, v_time = surface(currents, 'vo')
        theta, t_depth, t_time = surface(temperature, 'thetao')
        lon = np.asarray(currents.longitude.values, dtype=np.float64)
        lat = np.asarray(currents.latitude.values, dtype=np.float64)
        if u_time != v_time or u_time != t_time:
            raise ValueError('Current and temperature timestamps differ')
        if u.shape != v.shape or u.shape != theta.shape or u.shape != (len(lat), len(lon)):
            raise ValueError('Copernicus surface grids do not align')
        if not np.allclose(lon, temperature.longitude.values, atol=1e-5) or not np.allclose(lat, temperature.latitude.values, atol=1e-5):
            raise ValueError('Current and temperature coordinates differ')
        if not np.all(np.diff(lon) > 0) or not np.all(np.diff(lat) > 0):
            raise ValueError('Expected increasing geographic coordinates')
        if (len(lon), len(lat)) != expected_source_grid:
            raise ValueError('Expected the published 1/12° global Copernicus grid')
        if len(lon) % width or width > len(lon):
            raise ValueError('Output width must divide the source longitude count')
        stride = len(lon) // width
        if not np.isclose(np.median(np.diff(lon)) * len(lon), 360, atol=.1):
            raise ValueError('Longitude grid must wrap the globe')
        shift = int(np.searchsorted(lon, 0))
        rolled_lon = np.roll(lon, -shift) % 360
        if not np.allclose(np.diff(rolled_lon), np.median(np.diff(lon)), atol=1e-3):
            raise ValueError('Longitude rotation is not regular')
        values = [np.roll(item, -shift, axis=1)[::stride, ::stride] for item in (u, v, theta)]
        mask = np.isfinite(values[0]) & np.isfinite(values[1]) & np.isfinite(values[2])
        if mask.any() and (max(float(np.max(np.abs(item[mask]))) for item in values[:2]) > 5.1 or
                           float(np.min(values[2][mask])) < -10 or float(np.max(values[2][mask])) > 50):
            raise ValueError('Surface values exceed plausible Copernicus velocity or temperature bounds')
        packed = np.zeros((*mask.shape, 4), dtype=np.float32)
        for channel, item in enumerate(values):
            packed[..., channel] = np.where(mask, item, 0)
        packed[..., 3] = mask
        if not mask.any():
            raise ValueError('Copernicus day has no valid ocean cells')
        output.mkdir(parents=True, exist_ok=True)
        name = f"snapshot-{u_time.replace(':', '-').replace('Z', 'Z')}.f16g"
        payload = gzip.compress(packed.astype('<f2').tobytes(), compresslevel=6, mtime=0)
        (output / name).write_bytes(payload)
        return {
            'time': u_time, 'file': name,
            'sha256': hashlib.sha256(payload).hexdigest(),
            'ocean_cells': int(mask.sum()),
            'grid': {
                'width': width, 'height': int(mask.shape[0]),
                'lon0': float(rolled_lon[0]), 'lat0': float(lat[0]),
                'dlon': float(np.median(np.diff(lon)) * stride),
                'dlat': float(np.median(np.diff(lat)) * stride),
            },
            'source_fields': {
                'uo': {'units': str(currents.uo.attrs.get('units', 'm s-1')), 'depth_value': u_depth, 'depth_units': 'm', 'time': u_time},
                'vo': {'units': str(currents.vo.attrs.get('units', 'm s-1')), 'depth_value': v_depth, 'depth_units': 'm', 'time': v_time},
                'thetao': {'units': str(temperature.thetao.attrs.get('units', 'degrees_C')), 'depth_value': t_depth, 'depth_units': 'm', 'time': t_time},
            },
        }


def prepare(start: date, end: date, output: Path, cache: Path, width: int, sample_every: int) -> dict:
    if start > end or sample_every < 1:
        raise ValueError('Expected an ordered date range and a positive sample interval')
    entries = []
    day = start
    while day <= end:
        currents, temperature = download_day(day, cache)
        entry = pack_day(currents, temperature, output, width)
        if entries and entry['time'] <= entries[-1]['time']:
            raise ValueError('Copernicus dates are not strictly increasing')
        if entries and entry['grid'] != entries[0]['grid']:
            raise ValueError('Copernicus grid changed during the selected series')
        entries.append(entry)
        print(f"Prepared {day}: {entry['ocean_cells']:,} ocean cells", flush=True)
        day += timedelta(days=sample_every)
    gaps = []
    for a, b in zip(entries, entries[1:]):
        delta = (datetime.fromisoformat(b['time'].replace('Z', '+00:00')) -
                 datetime.fromisoformat(a['time'].replace('Z', '+00:00'))).total_seconds() / 86400
        if delta > sample_every + .1:
            gaps.append({'from': a['time'], 'to': b['time'], 'days': delta})
    grid = entries[0].pop('grid')
    for entry in entries[1:]:
        entry.pop('grid')
    manifest = {
        'schema': 1, 'status': 'ready',
        'source': 'Copernicus Marine GLO12 global physics analysis and forecast',
        'sourceUrl': SOURCE_URL, 'product_id': PRODUCT,
        'dataset_ids': {'currents': CURRENTS, 'temperature': TEMPERATURE},
        'averaging_period': {'duration': 'P1D', 'time_label': 'source coordinate', 'source': SOURCE_URL},
        'grid': grid,
        'coverage': {'latitude_min': grid['lat0'], 'latitude_max': grid['lat0'] + (grid['height'] - 1) * grid['dlat']},
        'encoding': {
            'type': 'float16-gzip', 'byte_order': 'little',
            'layout': 'row-major, south-to-north, 0–360 longitude, RGBA',
            'channels': ['eastward_m_s', 'northward_m_s', 'temperature_degC', 'valid_ocean_0_or_1'],
            'spatial_resampling': {'source_width': 4320, 'source_latitudes': 2041,
                                   'method': f'every {4320 // width} source cell(s) after geographic rotation'},
        },
        'visualization': {'backdrop': 'screen-resolution shading from numeric uo, vo, and thetao'},
        'gaps': gaps, 'snapshots': entries,
        'portal_playback': {'scope': 'global except latitudes south of 80°S', 'source_kind': 'analysis and forecast'},
    }
    temporary = output / 'manifest.json.tmp'
    temporary.write_text(json.dumps(manifest, indent=2) + '\n', encoding='utf-8')
    temporary.replace(output / 'manifest.json')
    return manifest


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--start', type=date.fromisoformat, default=date(2026, 9, 1))
    parser.add_argument('--end', type=date.fromisoformat, default=date(2026, 9, 29))
    parser.add_argument('--output', type=Path, default=Path('output/copernicus-packed'))
    parser.add_argument('--cache', type=Path, default=Path('.local/copernicus-downloads'))
    parser.add_argument('--width', type=int, choices=(2160, 4320), default=2160)
    parser.add_argument('--sample-every', type=int, default=1, help='Days between snapshots; 1 keeps daily source cadence')
    args = parser.parse_args()
    manifest = prepare(args.start, args.end, args.output, args.cache, args.width, args.sample_every)
    print(f"Packed {len(manifest['snapshots'])} Copernicus days at {manifest['grid']['width']}×{manifest['grid']['height']}")


if __name__ == '__main__':
    main()
