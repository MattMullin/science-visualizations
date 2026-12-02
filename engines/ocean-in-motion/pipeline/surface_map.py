"""Render crisp ECCO2 field context behind the animated Gulf Stream particles.

The lines follow the prepared UVEL/VVEL field at one model time. Their paths
are illustrative; the live GPU particles continue to use the numeric fields.
"""
from __future__ import annotations

from pathlib import Path

import numpy as np
from numba import njit
from PIL import Image
from scipy.ndimage import map_coordinates


WIDTH, HEIGHT = 4096, 2048
OCEAN = np.array([3., 13., 24.], dtype=np.float32)


@njit(cache=True)
def field(values: np.ndarray, x: float, y: float, lon0: float, lat0: float,
          dlon: float, dlat: float) -> tuple[float, float, float]:
    lon = 180. + x / WIDTH * 360.
    lat = 90. - y / HEIGHT * 180.
    gx, gy = (lon - lon0) / dlon, (lat - lat0) / dlat
    ix, iy = int(np.floor(gx)), int(np.floor(gy))
    if ix < 0 or iy < 0 or ix >= values.shape[1] - 1 or iy >= values.shape[0] - 1:
        return 0., 0., 0.
    if min(values[iy, ix, 3], values[iy, ix+1, 3],
           values[iy+1, ix, 3], values[iy+1, ix+1, 3]) < .5:
        return 0., 0., 0.
    fx, fy = gx - ix, gy - iy
    w00, w10, w01, w11 = (1-fx)*(1-fy), fx*(1-fy), (1-fx)*fy, fx*fy
    u = (values[iy, ix, 0]*w00 + values[iy, ix+1, 0]*w10 +
         values[iy+1, ix, 0]*w01 + values[iy+1, ix+1, 0]*w11)
    v = (values[iy, ix, 1]*w00 + values[iy, ix+1, 1]*w10 +
         values[iy+1, ix, 1]*w01 + values[iy+1, ix+1, 1]*w11)
    return u, v, 1.


@njit(cache=True)
def direction(values: np.ndarray, x: float, y: float, lon0: float, lat0: float,
              dlon: float, dlat: float) -> tuple[float, float, float]:
    u, v, wet = field(values, x, y, lon0, lat0, dlon, dlat)
    if wet < .5:
        return 0., 0., 0.
    lat = 90. - y / HEIGHT * 180.
    east = u / max(.16, np.cos(lat * np.pi / 180.))
    north = -v
    length = np.sqrt(east*east + north*north)
    if length < .004:
        return 0., 0., 0.
    return east/length, north/length, min(1.5, max(.4, length/.25))


@njit(cache=True)
def trace(values: np.ndarray, ink: np.ndarray, seeds_x: np.ndarray, seeds_y: np.ndarray,
          lon0: float, lat0: float, dlon: float, dlat: float) -> None:
    for i in range(len(seeds_x)):
        for sign in (-1., 1.):
            x, y = seeds_x[i], seeds_y[i]
            for _ in range(90):
                dx, dy, strength = direction(values, x, y, lon0, lat0, dlon, dlat)
                if strength == 0.:
                    break
                mx, my = x + sign*dx*.52, y + sign*dy*.52
                mdx, mdy, valid = direction(values, mx, my, lon0, lat0, dlon, dlat)
                if valid == 0.:
                    break
                x += sign*mdx*1.04
                y += sign*mdy*1.04
                px, py = int(np.floor(x)), int(np.floor(y))
                if px < 0 or py < 0 or px >= WIDTH-1 or py >= HEIGHT-1:
                    break
                fx, fy = x-px, y-py
                value = .5 + min(strength, 1.5)*.33
                ink[py, px] += value*(1-fx)*(1-fy)
                ink[py, px+1] += value*fx*(1-fy)
                ink[py+1, px] += value*(1-fx)*fy
                ink[py+1, px+1] += value*fx*fy


def region(values: np.ndarray, grid: dict) -> tuple[slice, slice, np.ndarray, np.ndarray, np.ndarray]:
    lon0, lat0 = grid['lon0'], grid['lat0']
    lon1 = lon0 + (grid['width']-1)*grid['dlon']
    lat1 = lat0 + (grid['height']-1)*grid['dlat']
    x0, x1 = int((lon0-180)/360*WIDTH), int(np.ceil((lon1-180)/360*WIDTH))
    y0, y1 = int((90-lat1)/180*HEIGHT), int(np.ceil((90-lat0)/180*HEIGHT))
    yy, xx = np.mgrid[y0:y1, x0:x1].astype(np.float32)
    gx = ((180 + (xx+.5)/WIDTH*360) - lon0) / grid['dlon']
    gy = ((90 - (yy+.5)/HEIGHT*180) - lat0) / grid['dlat']
    coords = np.stack([gy, gx])
    wet = map_coordinates(values[..., 3], coords, order=1, mode='nearest')
    speed = np.hypot(map_coordinates(values[..., 0], coords, order=3, mode='nearest'),
                     map_coordinates(values[..., 1], coords, order=3, mode='nearest'))
    temp = map_coordinates(values[..., 2], coords, order=3, mode='nearest')
    # Fade the selected numeric subset into the quiet global ocean.
    edge = np.minimum.reduce((xx-x0, x1-xx, yy-y0, y1-yy))
    nx = (xx-(x0+x1)*.5)/((x1-x0)*.39)
    ny = (yy-(y0+y1)*.5)/((y1-y0)*.39)
    focus = np.exp(-.5*(nx**4+ny**4))
    fade = np.clip(edge/110., 0, 1) * focus * np.clip(wet, 0, 1)
    return slice(y0,y1), slice(x0,x1), speed, temp, fade


def palette(metric: np.ndarray, stops: list[tuple[float, tuple[int,int,int]]]) -> np.ndarray:
    levels = [s[0] for s in stops]
    return np.stack([np.interp(metric, levels, [s[1][c] for s in stops]) for c in range(3)], axis=-1)


def render_pair(values: np.ndarray, grid: dict, flow_target: Path, speed_target: Path,
                flow_context: Path | None = None, speed_context: Path | None = None) -> None:
    values = values.astype(np.float32)
    ys, xs, speed, temp, fade = region(values, grid)
    rng = np.random.default_rng(1842)
    x0, x1, y0, y1 = xs.start, xs.stop, ys.start, ys.stop
    cols, rows = 135, 80
    seeds_x = ((np.arange(cols)[None,:] + rng.random((rows,cols)))*((x1-x0)/cols)+x0).astype(np.float32).ravel()
    seeds_y = ((np.arange(rows)[:,None] + rng.random((rows,cols)))*((y1-y0)/rows)+y0).astype(np.float32).ravel()
    ink = np.zeros((HEIGHT, WIDTH), dtype=np.float32)
    trace(values, ink, seeds_x, seeds_y, grid['lon0'], grid['lat0'], grid['dlon'], grid['dlat'])
    light = 1 - np.exp(-ink[ys,xs]*.9)

    for mode, target, context in [('speed', speed_target, speed_context),
                                  ('temperature', flow_target, flow_context)]:
        if mode == 'speed':
            metric = np.sqrt(np.clip(speed/1.5, 0, 1))
            base = palette(metric, [(0,(5,20,35)),(.55,(10,39,63)),(1,(25,83,112))])
            stroke = np.array([85,160,189], dtype=np.float32)
        else:
            metric = np.clip((temp+2)/32, 0, 1)
            base = palette(metric, [(0,(7,27,55)),(.45,(9,52,65)),(.7,(55,72,53)),(1,(92,47,35))])
            stroke = np.array([116,170,178], dtype=np.float32)
        if context:
            with Image.open(context) as source:
                source = source.convert('RGB').resize((WIDTH,HEIGHT), Image.Resampling.BICUBIC)
                global_ink = np.asarray(source, dtype=np.float32)
            global_ink = OCEAN + (global_ink-OCEAN)*.12
            image = Image.fromarray(np.uint8(np.clip(global_ink,0,255)), 'RGB')
            background = global_ink[ys,xs]
        else:
            image = Image.new('RGB', (WIDTH, HEIGHT), tuple(OCEAN.astype(np.uint8)))
            background = OCEAN
        color = background + (base-background)*fade[...,None]
        color += light[...,None]*stroke*fade[...,None]*.42
        image.paste(Image.fromarray(np.uint8(np.clip(color,0,255)), 'RGB'), (x0,y0))
        target.parent.mkdir(parents=True, exist_ok=True)
        image.save(target, format='WEBP', quality=95, method=6)
        print(f'Rendered {target} at {WIDTH} × {HEIGHT}')
