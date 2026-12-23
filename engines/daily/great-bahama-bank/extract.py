"""Rebuild the Great Bahama Bank static snapshot. See README.md for login setup."""
import argparse
import base64
import csv
import datetime as dt
import gzip
import hashlib
import io
import json
from pathlib import Path

import h5py
import numpy as np
import requests

ROOT = Path(__file__).resolve().parent
BBOX = [-79, 23, -77, 25]
CMR = 'https://cmr.earthdata.nasa.gov/search/granules.json'
QUERY = dict(short_name='ATL24', version='003', bounding_box=','.join(map(str, BBOX)), page_size=100)
# Pin exact first-cycle candidates, including the coverage check that failed.
CANDIDATES = """20181018202112_03090101 20181026200436_04310101 20181030080200_04840107
20181103075345_05450107 20181107074531_06060107 20181120184903_08120101
20181124184036_08730101 20181202062939_09870107 20181206062120_10480107
20181219172500_12540101 20181223171641_13150101""".split()
BASE = ('https://gibs.earthdata.nasa.gov/wms/epsg4326/best/wms.cgi?SERVICE=WMS&VERSION=1.1.1'
        '&REQUEST=GetMap&LAYERS=MODIS_Terra_CorrectedReflectance_TrueColor&STYLES=&SRS=EPSG:4326'
        '&BBOX=-84,21,-72,27&WIDTH=4800&HEIGHT=2400&FORMAT=image/jpeg&TIME=2022-01-25')
BEAM = 'gt1r'
BIN = 40
COLUMNS = ['x_atc', 'lon_ph', 'lat_ph', 'surface_h', 'ortho_h', 'sigma_tvu',
           'sigma_thu', 'confidence', 'quality_ph', 'night_flag', 'index_ph']
SCALES = [100, 1000000, 1000000, 1000, 1000, 1000, 1000, 10000, 1, 1, 1]


def fetch(url, path):
    """requests uses the Earthdata Login machine entry in the user's netrc."""
    if not path.exists():
        tmp = path.with_suffix('.part')
        try:
            with requests.get(url, stream=True, timeout=180) as response:
                response.raise_for_status()
                with tmp.open('wb') as target:
                    for block in response.iter_content(1024 * 1024):
                        target.write(block)
        except requests.RequestException:
            # Signed redirect targets must stay out of logs.
            raise SystemExit(f'Download failed for {path.name}. Check Earthdata login and network.') from None
        if path.suffix == '.h5' and not h5py.is_hdf5(str(tmp)):
            raise SystemExit('No HDF5 response. Check Earthdata Login and NSIDC authorization.')
        tmp.replace(path)
    digest = hashlib.sha256()
    with path.open('rb') as f:
        for block in iter(lambda: f.read(1024 * 1024), b''):
            digest.update(block)
    return dict(bytes=path.stat().st_size, sha256=digest.hexdigest())


def extract(group):
    west, south, east, north = BBOX
    lat, lon = group['lat_ph'][:], group['lon_ph'][:]
    inside = (lat >= south) & (lat <= north) & (lon >= west) & (lon <= east)
    bottom = np.flatnonzero(inside & (group['class_ph'][:] == 40))
    stats = dict(in_bbox=int(inside.sum()), class40=int(bottom.size), usable=0, displayed=0)
    if not bottom.size:
        return stats, []
    # Read only the HDF5 chunk range spanning the crop.
    lo, hi = bottom[0], bottom[-1] + 1
    a = np.column_stack([group[key][lo:hi][bottom - lo] for key in COLUMNS])
    good = (np.isfinite(a).all(axis=1) & (a[:, 3] > a[:, 4]) &
            (a[:, 5:7] >= 0).all(axis=1) & (a[:, 7] >= 0) & (a[:, 7] <= 1))
    a = a[good]
    stats['usable'] = len(a)
    if not len(a):
        return stats, []
    # Lower median by depth, keeping every field from one real photon.
    bins = np.floor(a[:, 0] / BIN)
    order = np.lexsort((a[:, 10], a[:, 3] - a[:, 4], bins))
    _, counts = np.unique(bins, return_counts=True)
    chosen = order[np.cumsum(counts) - 1 - counts // 2]
    rows = np.rint(a[chosen] * SCALES).astype(np.int64).tolist()
    stats.update(displayed=len(rows), non_nominal=sum(row[8] != 0 for row in rows))
    return stats, rows


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--cache', type=Path, default=Path.home() / '.cache' / 'atl24-bahamas')
    parser.add_argument('--out', type=Path, default=ROOT)
    args = parser.parse_args()
    args.cache.mkdir(exist_ok=True, parents=True)
    args.out.mkdir(exist_ok=True, parents=True)
    search = requests.get(CMR, params=QUERY, timeout=60)
    search.raise_for_status()
    records = {g['producer_granule_id']: g for g in search.json()['feed']['entry']}
    manifest = dict(
        product='NASA ICESat-2 ATL24 V003', doi='https://doi.org/10.5067/ATLAS/ATL24.003',
        citation='Magruder, L. A., Parrish, C. E., Perry, J., Swinski, J. P., Holwill, M., To, A., & Kief, K. (2026). ATLAS/ICESat-2 L3A Along Track Coastal and Nearshore Bathymetry (ATL24, Version 3). NASA NSIDC DAAC.',
        accessed_utc=dt.datetime.now(dt.timezone.utc).date().isoformat(), bbox=BBOX,
        cmr=search.url, hits=int(search.headers['CMR-Hits']), beam=BEAM, class_ph=40,
        method='Inclusive bbox. Finite fields, positive surface_h minus ortho_h, nonnegative uncertainties, confidence in [0,1]. One lower-median-depth photon per occupied 40 m x_atc bin. No interpolation. Quality flags retained.',
        fields=COLUMNS, integer_scales=SCALES, elevation='EGM2008 geoid, metres',
        context=dict(source='NASA EOSDIS GIBS Terra MODIS true color, 2022-01-25', url=BASE,
                     **fetch(BASE, args.out / 'bank.jpg')), candidates=[])
    tracks = []
    table = io.StringIO(newline='')
    writer = csv.writer(table)
    writer.writerow(['granule', 'beam', 'class_ph', *COLUMNS, 'depth_m'])
    for pin in CANDIDATES:
        name = f'ATL24_{pin}_007_01_003_01.h5'
        g = records[name]
        url = next(link['href'] for link in g['links'] if link['href'].startswith(
            'https://data.nsidc.earthdatacloud.nasa.gov/') and link['href'].endswith('/' + name))
        path = args.cache / name
        meta = dict(name=name, id=g['id'], start=g['time_start'], url=url, **fetch(url, path))
        with h5py.File(path) as f:
            stats, rows = extract(f[BEAM])
        print(name, stats, flush=True)
        manifest['candidates'].append({**meta, **stats})
        if rows:
            tracks.append(dict(file=name, id=pin[15:19], date=g['time_start'][:10], beam=BEAM.upper(), rows=rows))
            for r in rows:
                vals = [v / s if s != 1 else v for v, s in zip(r, SCALES)]
                writer.writerow([name, BEAM, 40, *vals, (r[3] - r[4]) / 1000])
    if not tracks:
        raise SystemExit('No valid bottom returns in crop')
    payload = json.dumps(tracks, separators=(',', ':')).encode()
    encoded = base64.b64encode(gzip.compress(payload, compresslevel=7, mtime=0)).decode()
    (args.out / 'tracks.js').write_bytes(f'const packedTracks = "{encoded}";\n'.encode())
    (args.out / 'returns.csv').write_bytes(table.getvalue().encode())
    manifest['exports'] = {file: hashlib.sha256((args.out / file).read_bytes()).hexdigest()
                           for file in ('tracks.js', 'returns.csv')}
    (args.out / 'manifest.json').write_text(json.dumps(manifest, indent=2) + '\n', encoding='utf-8')


if __name__ == '__main__':
    main()
