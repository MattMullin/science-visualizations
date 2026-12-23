"""Inspect the native GEOS-FP data from a browser or export a grid cell as CSV."""
import argparse
import csv
from functools import lru_cache
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import io
import math
import shutil
import sys
from threading import Lock
from urllib.parse import parse_qs, urlsplit

import netCDF4
import numpy as np

from geos_source import MAIN, EXTRA, HERE, DATA, LAYERS, timestamp

FILES = {path.name: path for path in (
    MAIN, EXTRA, DATA/"GEOS-FP_AOT_20240801.nc4", DATA/"NASA-source-files.csv", DATA/"sample-locations.csv")}
LOCK = Lock()


def grid_cell(lat, lon):
    if not (-90 <= lat <= 90 and -180 <= lon <= 180):
        raise ValueError("Use latitude from -90 to 90 and longitude from -180 to 180.")
    return math.floor((lat+90)*4+.5), math.floor((lon+180)/.3125+.5) % 1152


@lru_cache(maxsize=32)
def series(j, i):
    with LOCK, netCDF4.Dataset(MAIN) as f:
        f.set_auto_mask(False)
        lat, lon = float(f["lat"][j]), float(f["lon"][i])
        data = np.column_stack([f[k][:, j, i] for k in LAYERS])
    buf = io.StringIO()
    rows = csv.writer(buf)
    rows.writerow(["time_utc", "latitude", "longitude", *LAYERS])
    for k, row in enumerate(data):
        rows.writerow([timestamp(k).isoformat()+"Z", lat, lon, *[format(v, ".9g") for v in row]])
    return buf.getvalue().encode("ascii")


class Handler(BaseHTTPRequestHandler):
    def reply(self, data, mime, filename=None):
        self.send_response(200)
        self.send_header("Content-Type", mime)
        self.send_header("Content-Length", str(len(data) if isinstance(data, bytes) else data.stat().st_size))
        self.send_header("X-Content-Type-Options", "nosniff")
        if filename:
            self.send_header("Content-Disposition", f'attachment; filename="{filename}"')
        self.end_headers()
        if self.command == "HEAD":
            return
        if isinstance(data, bytes):
            self.wfile.write(data)
        else:
            with data.open("rb") as stream:
                shutil.copyfileobj(stream, self.wfile, 1024*1024)

    def do_GET(self):
        url = urlsplit(self.path)
        if url.path == "/":
            return self.reply(HERE/"data.html", "text/html; charset=utf-8")
        if url.path == "/point.csv":
            params = parse_qs(url.query)
            try:
                j, i = grid_cell(float(params["lat"][0]), float(params["lon"][0]))
            except (KeyError, ValueError):
                return self.send_error(400, "Invalid latitude or longitude")
            return self.reply(series(j, i), "text/csv", f"GEOS_{j*.25-90}_{i*.3125-180}.csv")
        path = FILES.get(url.path[1:])
        if path and path.exists():
            mime = "text/csv" if path.suffix == ".csv" else "application/x-netcdf"
            return self.reply(path, mime, path.name)
        self.send_error(404)

    do_HEAD = do_GET


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--point", nargs=2, type=float, metavar=("LAT", "LON"))
    parser.add_argument("--port", default=5194, type=int)
    args = parser.parse_args()
    if args.point:
        sys.stdout.buffer.write(series(*grid_cell(*args.point)))
    else:
        if not MAIN.exists():
            parser.error("Run fetch_native.py and assemble.py first.")
        with ThreadingHTTPServer(("127.0.0.1", args.port), Handler) as server:
            print(f"http://127.0.0.1:{args.port}/", flush=True)
            server.serve_forever()
