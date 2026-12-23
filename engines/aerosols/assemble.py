"""Write lossless CF NetCDF-4 subsets and verify them against the downloaded arrays."""
import argparse
import csv
import hashlib
import time
from datetime import timedelta

import netCDF4 as nc
import numpy as np

from geos_source import CACHE, DATA, LAYERS, MAIN, EXTRA, source, timestamp

LABELS = ["Black carbon", "Dust", "Sea salt", "Sulfate"]
SPAN = timedelta(minutes=90)


def sources():
    with (DATA / "NASA-source-files.csv").open("w", newline="") as out:
        rows = csv.writer(out)
        rows.writerow(["center_utc", "start_utc", "end_utc", "viewer_frame", "url"])
        for i in range(368):
            t = timestamp(i)
            rows.writerow([*(dt.isoformat()+"Z" for dt in (t, t-SPAN, t+SPAN)),
                           i if i < 360 else "", source(t)])


def define(f, offset, n):
    start = timestamp(offset)-SPAN
    f.title = "GEOS-FP three-hour mean aerosol optical thickness at 550 nm"
    f.institution = "NASA Global Modeling and Assimilation Office (source)"
    f.source = "GEOS.fp.asm.tavg3_2d_aer_Nx V01 (DFPT3NXAER)"
    f.references = "https://portal.nccs.nasa.gov/datashare/gmao/geos-fp/das/Y2024/"
    f.history = "Local subset from the four NASA float32 fields, concatenated along time without resampling."
    f.Conventions = "CF-1.8"
    f.time_coverage_start = start.isoformat()+"Z"
    f.time_coverage_end = (timestamp(offset+n-1)+SPAN).isoformat()+"Z"
    f.createDimension("time", n)
    f.createDimension("bounds", 2)
    f.createDimension("lat", 721)
    f.createDimension("lon", 1152)
    for key, name, axis, units, values in [
            ("lon", "longitude", "X", "degrees_east", np.arange(1152)*.3125-180),
            ("lat", "latitude", "Y", "degrees_north", np.arange(721)*.25-90),
            ("time", "time", "T", "hours since "+str(start), np.arange(n)*3+1.5)]:
        var = f.createVariable(key, "f8", (key,), fill_value=False)
        var.units, var.standard_name, var.axis = units, name, axis
        var[:] = values
    f["time"].calendar = "standard"
    f["time"].bounds = "time_bounds"
    bounds = f.createVariable("time_bounds", "f8", ("time", "bounds"), fill_value=False)
    bounds[:] = np.arange(n)[:, None]*3 + np.array([0, 3])
    for key, name in zip(LAYERS, LABELS):
        var = f.createVariable(key, "f4", ("time", "lat", "lon"), zlib=True, shuffle=True,
                               complevel=1, chunksizes=(8, 103, 96), fill_value=False)
        var.long_name = name + " extinction aerosol optical thickness at 550 nm"
        var.units = "1"
        var.cell_methods = "time: mean"


def digest(grid):
    return hashlib.sha256(np.ascontiguousarray(grid, dtype="<f4")).hexdigest()


def build(path, offset, n, wait):
    if path.exists():
        with nc.Dataset(path) as f:
            if len(f.dimensions["time"]) != n:
                raise ValueError("Unexpected time axis in "+str(path))
        return
    tmp = path.with_suffix(".partial")
    with nc.Dataset(tmp, "w", format="NETCDF4") as f:
        define(f, offset, n)
        hashes = []
        for start in range(0, n, 8):
            batch = []
            for i in range(offset+start, offset+start+8):
                src = CACHE / f"{i:03}.npy"
                deadline = time.monotonic() + wait
                while not src.exists() and time.monotonic() < deadline:
                    time.sleep(2)
                a = np.load(src, allow_pickle=False)
                if a.shape != (4, 721, 1152) or a.dtype != np.float32 or not np.isfinite(a).all():
                    raise ValueError(src)
                hashes.append(digest(a))
                batch.append(a)
            for k, name in enumerate(LAYERS):
                f[name][start:start+8] = np.stack([a[k] for a in batch])
            f.sync()
            print("Wrote", timestamp(offset+start).date(), flush=True)
    with nc.Dataset(tmp, "r") as f:
        f.set_auto_mask(False)
        for start in range(0, n, 8):
            batch = np.stack([f[k][start:start+8] for k in LAYERS], axis=1)
            if any(digest(a) != hashes[start+j] for j, a in enumerate(batch)):
                raise ValueError(f"Failed lossless check on day {start//8}")
    tmp.replace(path)
    print("Verified", path, flush=True)


def samples():
    # Four actual grid cells, one for each of several regions of interest.
    points = [(20, -30), (-10, -60), (25, 135), (0, 0)]
    with nc.Dataset(MAIN) as f, (DATA/"sample-locations.csv").open("w", newline="") as out:
        writer = csv.writer(out)
        writer.writerow(["time_utc", "latitude", "longitude", *LAYERS])
        for lat, lon in points:
            j, i = int((lat+90)*4), int((lon+180)/.3125)
            vals = np.column_stack([f[k][:, j, i] for k in LAYERS])
            for idx, row in enumerate(vals):
                writer.writerow([timestamp(idx).isoformat()+"Z", float(lat), float(lon), *[format(x, ".9g") for x in row]])


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--wait", type=int, default=0, help="Seconds to wait for each pending download")
    args = parser.parse_args()
    DATA.mkdir(parents=True, exist_ok=True)
    sources()
    build(DATA / "GEOS-FP_AOT_20240801.nc4", 0, 8, args.wait)
    build(MAIN, 0, 360, args.wait)
    samples()
    build(EXTRA, 360, 8, args.wait)
