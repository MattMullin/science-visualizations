"""Render source-derived ECCO2 streamlines for the global map view.

The image is visual ink, not an encoded scientific field. Browser simulation keeps
using the lossless numeric grids. Each line follows the selected snapshot's
eastward/northward velocity direction and stops at the ocean mask.
"""
from __future__ import annotations

import argparse
import hashlib
import json
from pathlib import Path

import numpy as np
from numba import njit
from PIL import Image


WIDTH, HEIGHT = 2048, 1024


@njit(cache=True)
def sample(data: np.ndarray, x: float, y: float, width: int, height: int) -> tuple[float, float, float, float]:
    # Put Greenwich at map center, matching conventional world maps.
    lon = (x / width * 360.0 + 180.0) % 360.0
    lat = 90.0 - y / height * 180.0
    if abs(lat) > 84.0:
        return 0.0, 0.0, 0.0, 0.0
    gx = ((lon - 0.125) / 0.25) % 1440.0
    gy = (lat + 89.875) / 0.25
    if gy < 0 or gy >= 719:
        return 0.0, 0.0, 0.0, 0.0
    ix, iy = int(gx), int(gy)
    fx, fy = gx - ix, gy - iy
    ix1 = (ix + 1) % 1440
    if min(data[iy, ix, 3], data[iy, ix1, 3], data[iy + 1, ix, 3], data[iy + 1, ix1, 3]) < .5:
        return 0.0, 0.0, 0.0, 0.0
    weights = ((1-fx)*(1-fy), fx*(1-fy), (1-fx)*fy, fx*fy)
    u = (data[iy, ix, 0]*weights[0] + data[iy, ix1, 0]*weights[1] +
         data[iy+1, ix, 0]*weights[2] + data[iy+1, ix1, 0]*weights[3])
    v = (data[iy, ix, 1]*weights[0] + data[iy, ix1, 1]*weights[1] +
         data[iy+1, ix, 1]*weights[2] + data[iy+1, ix1, 1]*weights[3])
    temp = (data[iy, ix, 2]*weights[0] + data[iy, ix1, 2]*weights[1] +
            data[iy+1, ix, 2]*weights[2] + data[iy+1, ix1, 2]*weights[3])
    return u, v, temp, 1.0


@njit(cache=True)
def trace(data: np.ndarray, ink: np.ndarray, seeds_x: np.ndarray, seeds_y: np.ndarray, width: int, height: int) -> None:
    for i in range(len(seeds_x)):
        x0, y0 = seeds_x[i], seeds_y[i]
        u0, v0, _, valid = sample(data, x0, y0, width, height)
        speed0 = (u0*u0 + v0*v0)**.5
        if valid < .5 or speed0 < .003:
            continue
        strength = min(1.7, max(.28, (speed0/.23)**.45))
        for direction in (-1.0, 1.0):
            x, y = x0, y0
            for _ in range(125):
                u, v, _, valid = sample(data, x, y, width, height)
                if valid < .5:
                    break
                east = u / max(.16, np.cos((90.0-y/height*180.0)*np.pi/180.0))
                north = -v
                norm = (east*east+north*north)**.5
                if norm < .003:
                    break
                dx, dy = direction*east/norm*.8, direction*north/norm*.8
                um, vm, _, mid_valid = sample(data, x+dx*.5, y+dy*.5, width, height)
                if mid_valid < .5:
                    break
                mid_east = um / max(.16, np.cos((90.0-(y+dy*.5)/height*180.0)*np.pi/180.0))
                mid_north = -vm
                mid_norm = (mid_east*mid_east+mid_north*mid_north)**.5
                if mid_norm < .003:
                    break
                nx = (x + direction*mid_east/mid_norm*.8) % width
                ny = y + direction*mid_north/mid_norm*.8
                if ny < 0 or ny >= height:
                    break
                _, _, _, next_valid = sample(data, nx, ny, width, height)
                if next_valid < .5:
                    break
                px, py = int(nx), int(ny)
                ink[py, px] += strength
                x, y = nx, ny


def palette() -> np.ndarray:
    stops = [(0, (7, 45, 151)), (.17, (8, 94, 213)), (.36, (0, 172, 202)),
             (.53, (38, 207, 121)), (.70, (219, 224, 27)),
             (.85, (255, 133, 13)), (1, (238, 47, 12))]
    channels = [np.interp(np.linspace(0, 1, 256), [x for x, _ in stops], [rgb[c] for _, rgb in stops])
                for c in range(3)]
    return np.stack(channels, axis=-1).astype(np.uint8)


def speed_palette() -> np.ndarray:
    # Blue water and pale fast currents, inspired by NASA SVS.
    stops = [(0, (11, 35, 91)), (.24, (20, 69, 148)), (.50, (82, 139, 200)),
             (.76, (190, 216, 232)), (1, (248, 251, 248))]
    channels = [np.interp(np.linspace(0, 1, 256), [x for x, _ in stops], [rgb[c] for _, rgb in stops])
                for c in range(3)]
    return np.stack(channels, axis=-1).astype(np.uint8)


def render(binary: Path, target: Path, seed: int = 1842, color_mode: str = 'temperature',
           width: int = WIDTH, ink: np.ndarray | None = None, webp_method: int = 6) -> np.ndarray:
    data = np.fromfile(binary, dtype='<f4').reshape(720, 1440, 4)
    height = width // 2
    if ink is None:
        rng = np.random.default_rng(seed)
        # Keep line density steady as the output resolution rises.
        cols, rows = round(340 * width / WIDTH), round(170 * height / HEIGHT)
        xs = ((np.arange(cols)[None, :] + rng.random((rows, cols))) * width / cols).astype(np.float32).ravel()
        ys = ((np.arange(rows)[:, None] + rng.random((rows, cols))) * height / rows).astype(np.float32).ravel()
        ink = np.zeros((height, width), dtype=np.float32)
        trace(data, ink, xs, ys, width, height)

    # A source field supplies color, while streamline visits supply the light.
    # Prepared grids run south-to-north; image rows run top-to-bottom.
    # Rotate Greenwich to the center and flip latitude for both raster fields.
    if color_mode == 'speed':
        speed = np.hypot(data[:, :, 0], data[:, :, 1])
        metric = np.sqrt(np.clip(np.flipud(np.roll(speed, -720, axis=1)) / 1.5, 0, 1))
        colors = speed_palette()
        base, land, coast_color = (2, 8, 20), (35, 26, 20), (68, 75, 84)
    else:
        metric = np.clip((np.flipud(np.roll(data[:, :, 2], -720, axis=1)) + 2) / 32, 0, 1)
        colors = palette()
        base, land, coast_color = (2, 10, 21), (31, 33, 37), (69, 86, 91)
    metric_img = Image.fromarray((metric * 255).astype(np.uint8)).resize((width, height), Image.Resampling.BILINEAR)
    mask_img = Image.fromarray((np.flipud(np.roll(data[:, :, 3], -720, axis=1)) * 255).astype(np.uint8)).resize((width, height), Image.Resampling.NEAREST)
    indices = np.asarray(metric_img)
    ocean = np.asarray(mask_img) > 127
    color = colors[indices].astype(np.float32)
    light = np.clip(1.0 - np.exp(-ink*.43), 0, 1)
    image = np.array(base, dtype=np.float32) + color * light[..., None]
    image[~ocean] = land
    # One-pixel coastline separates the data mask from the dark land.
    coast = ocean & (~np.roll(ocean, 1, 0) | ~np.roll(ocean, -1, 0) |
                     ~np.roll(ocean, 1, 1) | ~np.roll(ocean, -1, 1))
    image[coast] = image[coast]*.45 + np.array(coast_color)*.55
    target.parent.mkdir(parents=True, exist_ok=True)
    picture = Image.fromarray(np.uint8(np.clip(image, 0, 255)), 'RGB')
    if target.suffix == '.webp':
        picture.save(target, format='WEBP', quality=82 if color_mode == 'speed' else 90, method=webp_method)
    else:
        picture.save(target, optimize=True)
    print(f"Rendered {target} from {binary.name} at {width}×{height}", flush=True)
    return ink


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--data', type=Path, required=True, help='Directory containing prepared manifest and binaries')
    parser.add_argument('--output', type=Path, required=True)
    parser.add_argument('--format', choices=('png', 'webp'), default='png')
    parser.add_argument('--color', choices=('temperature', 'speed'), default='temperature')
    parser.add_argument('--skip-existing', action='store_true', help='Reuse previously rendered images of the selected format')
    args = parser.parse_args()
    manifest = json.loads((args.data / 'manifest.json').read_text())
    for entry in manifest['snapshots']:
        kind = 'speed' if args.color == 'speed' else 'flow'
        filename = entry['file'].replace('.bin', f'.{kind}.{args.format}')
        destination = args.output / filename
        if not (args.skip_existing and destination.is_file()):
            render(args.data / entry['file'], destination, color_mode=args.color)
        if args.output.resolve() == args.data.resolve():
            key = 'speed_map' if args.color == 'speed' else 'flow_map'
            entry[key] = {'file': filename, 'sha256': hashlib.sha256(destination.read_bytes()).hexdigest(),
                          'method': 'Frozen-time, bidirectional streamlines following surface UVEL/VVEL; color from sqrt(UVEL² + VVEL²) in m/s' if args.color == 'speed' else 'Frozen-time, bidirectional streamlines following surface UVEL/VVEL; color from THETA'}
    if args.output.resolve() == args.data.resolve():
        manifest.setdefault('visualization', {})['speed_map' if args.color == 'speed' else 'flow_map'] = 'Data-derived illustrative streamlines; not an additional model field'
        (args.data / 'manifest.json').write_text(json.dumps(manifest, indent=2) + '\n')


if __name__ == '__main__':
    main()
