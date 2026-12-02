"""Prepare matched ECCO2 surface snapshots as lossless float32 RGBA grids.

Each input triplet must contain one source time. No spatial interpolation is done.
The output grid has longitude increasing eastward and latitude increasing northward.
"""
from __future__ import annotations

import argparse
import hashlib
import json
from datetime import datetime
from pathlib import Path

import numpy as np
import xarray as xr


VARIABLES = ("UVEL", "VVEL", "THETA")
COORDS = {
    "lat": ("LATITUDE_T", "LATITUDE", "lat", "latitude", "Y"),
    "lon": ("LONGITUDE_T", "LONGITUDE", "lon", "longitude", "X"),
    "depth": ("DEPTH_T", "DEPTH", "depth", "Z"),
    "time": ("TIME", "time", "T"),
}


def find_dim(array: xr.DataArray, kind: str) -> str | None:
    return next((name for name in COORDS[kind] if name in array.dims), None)


def surface(path: Path, name: str) -> tuple[np.ndarray, np.ndarray, np.ndarray, dict]:
    with xr.open_dataset(path, decode_times=True, mask_and_scale=True) as ds:
        if name not in ds:
            raise ValueError(f"{path}: expected variable {name}; found {list(ds.data_vars)}")
        a = ds[name]
        lat_dim, lon_dim = find_dim(a, "lat"), find_dim(a, "lon")
        if not lat_dim or not lon_dim:
            raise ValueError(f"{path}: latitude/longitude dimensions not recognized: {a.dims}")
        meta = {"variable": name, "units": str(a.attrs.get("units", "")), "source": path.name, "attrs": dict(a.attrs), "global_attrs": dict(ds.attrs)}
        time_dim = find_dim(a, "time")
        if time_dim:
            if a.sizes[time_dim] != 1:
                raise ValueError(f"{path}: expected exactly one time, got {a.sizes[time_dim]}")
            time_value = ds[time_dim].values[0]
            if not isinstance(time_value, np.datetime64):
                raise ValueError(f"{path}: expected a standard UTC-compatible time coordinate")
            meta["time"] = str(time_value.astype("datetime64[s]")) + "Z"
            bounds_name = ds[time_dim].attrs.get("bounds") or f"{time_dim}_bnds"
            if bounds_name in ds:
                meta["time_bounds"] = [str(x) for x in ds[bounds_name].values[0]]
            a = a.isel({time_dim: 0})
        else:
            raise ValueError(f"{path}: source time coordinate is required")
        depth_dim = find_dim(a, "depth")
        if depth_dim:
            depths = np.asarray(ds[depth_dim].values, dtype=float)
            index = int(np.argmin(np.abs(depths)))
            meta["depth_coordinate"] = depth_dim
            meta["depth_value"] = float(depths[index])
            meta["depth_units"] = str(ds[depth_dim].attrs.get("units", ""))
            a = a.isel({depth_dim: index})
        else:
            raise ValueError(f"{path}: source depth coordinate is required")
        if set(a.dims) != {lat_dim, lon_dim}:
            raise ValueError(f"{path}: unexpected extra dimensions {a.dims}")
        lat = np.asarray(ds[lat_dim].values, dtype=np.float64)
        lon = np.asarray(ds[lon_dim].values, dtype=np.float64)
        values = np.asarray(a.transpose(lat_dim, lon_dim).values, dtype=np.float32)
        if lat.ndim != 1 or lon.ndim != 1:
            raise ValueError("Use the latitude/longitude product; native curvilinear data need vector rotation and regridding")
        lat_order, lon_order = np.argsort(lat), np.argsort(lon % 360)
        lat, lon = lat[lat_order], (lon % 360)[lon_order]
        values = values[np.ix_(lat_order, lon_order)]
        if not (np.all(np.diff(lat) > 0) and np.all(np.diff(lon) > 0)):
            raise ValueError("Grid axes must be strictly increasing")
        return values, lat, lon, meta


def same_grid(a: np.ndarray, b: np.ndarray, label: str) -> None:
    if a.shape != b.shape or not np.allclose(a, b, atol=1e-7, rtol=0):
        raise ValueError(f"{label} coordinates do not align")


def check_units(meta: dict) -> None:
    velocity = meta["UVEL"]["units"].lower().replace(" ", "")
    if velocity not in ("m/s", "ms-1", "m.s-1", "metersecond-1", "meterssecond-1"):
        raise ValueError(f"UVEL units must be metres/second, got {velocity!r}")
    other = meta["VVEL"]["units"].lower().replace(" ", "")
    if other != velocity:
        raise ValueError(f"VVEL units {other!r} differ from UVEL {velocity!r}")
    temperature = meta["THETA"]["units"].lower().replace(" ", "")
    if temperature not in ("degc", "degree_celsius", "degreesc", "degreec", "celsius", "c"):
        raise ValueError(f"THETA units must be Celsius, got {temperature!r}")


def check_orientation(meta: dict, confirmed_geographic: bool) -> None:
    if confirmed_geographic:
        return
    for name, terms in (("UVEL", ("east", "zonal")), ("VVEL", ("north", "meridional"))):
        description = " ".join(str(meta[name]["attrs"].get(key, "")) for key in ("long_name", "standard_name", "description")).lower()
        if not any(term in description for term in terms):
            raise ValueError(f"{name} is not documented as geographic velocity in source attributes; verify orientation and pass --confirmed-geographic")


def prepare(triplets: list[dict], output: Path, *, test_grid: bool = False, confirmed_geographic: bool = False) -> dict:
    output.mkdir(parents=True, exist_ok=True)
    snapshots = []
    grid = None
    for item in triplets:
        loaded = {name: surface(Path(item[name]), name) for name in VARIABLES}
        values = {name: loaded[name][0] for name in VARIABLES}
        metas = {name: loaded[name][3] for name in VARIABLES}
        check_units(metas)
        check_orientation(metas, confirmed_geographic)
        lat, lon = loaded["THETA"][1:3]
        if not test_grid and (len(lon) != 1440 or len(lat) != 720 or
                              not np.isclose(lon[1]-lon[0], .25) or not np.isclose(lat[1]-lat[0], .25)):
            raise ValueError("Expected the 1440x720 quarter-degree ECCO2 product; refusing a coarser or different grid")
        for name in ("UVEL", "VVEL"):
            same_grid(lat, loaded[name][1], f"{name} latitude")
            same_grid(lon, loaded[name][2], f"{name} longitude")
        times = {m["time"] for m in metas.values()}
        depths = {(m["depth_value"], m["depth_units"]) for m in metas.values()}
        if len(times) != 1 or len(depths) != 1:
            raise ValueError(f"Input time/depth mismatch: {times}, {depths}")
        if grid is None:
            grid = (lat, lon)
        else:
            same_grid(grid[0], lat, "snapshot latitude")
            same_grid(grid[1], lon, "snapshot longitude")
        valid = np.isfinite(values["UVEL"]) & np.isfinite(values["VVEL"]) & np.isfinite(values["THETA"])
        # RGBA32F texels: eastward m/s, northward m/s, Celsius, valid ocean flag.
        rgba = np.zeros((*valid.shape, 4), dtype="<f4")
        for channel, name in enumerate(VARIABLES):
            rgba[..., channel] = np.where(valid, values[name], 0)
        rgba[..., 3] = valid.astype(np.float32)
        stamp = next(iter(times)).replace(":", "-").replace(" ", "T")
        filename = f"snapshot-{stamp}.bin"
        raw = rgba.tobytes(order="C")
        (output / filename).write_bytes(raw)
        snapshots.append({"time": next(iter(times)), "file": filename,
                          "sha256": hashlib.sha256(raw).hexdigest(), "ocean_cells": int(valid.sum()),
                          "source_fields": metas})
    snapshots.sort(key=lambda s: s["time"])
    if len({s["time"] for s in snapshots}) != len(snapshots):
        raise ValueError("Duplicate source time")
    lat, lon = grid
    for axis, name in ((lat, "latitude"), (lon, "longitude")):
        if not np.allclose(np.diff(axis), np.diff(axis)[0], atol=1e-5):
            raise ValueError(f"{name} grid must be regular")
    nas_sources = all("data.nas.nasa.gov/ecco/cs_510/" in entry["source_fields"][name]["global_attrs"].get("source_url", "")
                      for entry in snapshots for name in VARIABLES)
    source_url = "https://data.nas.nasa.gov/ecco/cs_510/" if nas_sources else "https://ecco.jpl.nasa.gov/drive/files/ECCO2/cube92_latlon_quart_90S90N"
    gaps = []
    for before, after in zip(snapshots, snapshots[1:]):
        elapsed = (datetime.fromisoformat(after["time"].replace("Z", "+00:00")) -
                   datetime.fromisoformat(before["time"].replace("Z", "+00:00"))).total_seconds() / 86400
        if elapsed > 3.01:
            gaps.append({"from": before["time"], "to": after["time"], "days": float(elapsed)})
    manifest = {
        "schema": 1, "status": "ready", "source": "ECCO2 Cube92 quarter-degree latitude/longitude",
        "sourceUrl": source_url,
        "averaging_period": {"duration": "P3D", "time_label": "midpoint", "source": "https://data.nas.nasa.gov/ecco/cs_510/readme.txt"} if nas_sources else None,
        "gaps": gaps,
        "grid": {"width": int(len(lon)), "height": int(len(lat)), "lon0": float(lon[0]),
                 "lat0": float(lat[0]), "dlon": float(lon[1]-lon[0]), "dlat": float(lat[1]-lat[0])},
        "encoding": {"type": "float32", "byte_order": "little", "layout": "row-major, south-to-north, west-to-east, RGBA",
                     "channels": ["eastward_m_s", "northward_m_s", "temperature_degC", "valid_ocean_0_or_1"],
                     "scale": 1, "offset": 0, "missing": "alpha=0; RGB=0"},
        "snapshots": snapshots,
    }
    (output / "manifest.json").write_text(json.dumps(manifest, indent=2, default=str) + "\n", encoding="utf-8")
    return manifest


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--inputs", required=True, type=Path, help="JSON list of {UVEL,VVEL,THETA} local file paths")
    parser.add_argument("--output", required=True, type=Path)
    parser.add_argument("--confirmed-geographic", action="store_true", help="Use only after independently verifying UVEL/VVEL are eastward/northward in this lat/lon product")
    args = parser.parse_args()
    result = prepare(json.loads(args.inputs.read_text(encoding="utf-8")), args.output, confirmed_geographic=args.confirmed_geographic)
    print(f"Prepared {len(result['snapshots'])} snapshots on {result['grid']['width']}x{result['grid']['height']} grid")


if __name__ == "__main__":
    main()
