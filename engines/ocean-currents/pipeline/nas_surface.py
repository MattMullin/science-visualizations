"""Fetch only surface slabs from NASA NAS ECCO2 Cube92 NetCDF3 granules.

The public NASA mirror serves uncompressed NetCDF3 and supports HTTP byte ranges.
This reader preserves coordinate, variable and global attributes in small local
NetCDF subsets for prepare.py. It refuses unexpected layout or response lengths.
"""
from __future__ import annotations

import argparse
import concurrent.futures
import hashlib
import io
import json
import struct
import time
from pathlib import Path
from urllib.parse import urlparse

import numpy as np
import requests
import xarray as xr


BASE = "https://data.nas.nasa.gov/ecco/cs_510/"
DTYPES = {1: ">i1", 2: "S1", 3: ">i2", 4: ">i4", 5: ">f4", 6: ">f8"}
DIM_NAMES = {
    "lat": ("LATITUDE_T", "LATITUDE", "lat", "latitude"),
    "lon": ("LONGITUDE_T", "LONGITUDE", "lon", "longitude"),
    "depth": ("DEPTH_T", "DEPTH", "depth"),
    "time": ("TIME", "time"),
}


def range_get(session: requests.Session, url: str, start: int, size: int) -> bytes:
    if size <= 0:
        raise ValueError("Empty byte range")
    # The NAS portal currently sends a prefix beginning at byte zero even for a
    # nonzero Range start, while advertising the requested Content-Range. Fetch
    # the required prefix and slice it locally to avoid trusting that header.
    end = start + size + 4096
    for attempt in range(6):
        try:
            response = session.get(url, headers={"Range": f"bytes=0-{end}"}, timeout=90)
            response.raise_for_status()
            if response.status_code != 206 or not response.headers.get("Content-Range", "").startswith("bytes 0-"):
                raise ValueError(f"Source did not honor byte range at {start}: HTTP {response.status_code}")
            if len(response.content) < start + size:
                raise ValueError(f"Unexpected byte-range length {len(response.content)}, need {start + size}")
            return response.content[start:start + size]
        except (requests.RequestException, ValueError) as exc:
            if attempt == 5:
                raise
            print(f"Retrying {Path(urlparse(url).path).name} byte range after {type(exc).__name__}", flush=True)
            time.sleep(min(2 ** attempt, 8))
    raise AssertionError("unreachable")


class Header:
    def __init__(self, data: bytes):
        self.stream = io.BytesIO(data)
        magic = self.stream.read(4)
        if magic not in (b"CDF\x01", b"CDF\x02"):
            raise ValueError("Expected classic NetCDF3 source")
        self.version = magic[-1]
        self.num_records = self.u32()
        self.dimensions = self.dimension_list()
        self.global_attrs = self.attributes()
        self.variables = self.variable_list()

    def u32(self) -> int:
        value = self.stream.read(4)
        if len(value) != 4:
            raise ValueError("Incomplete NetCDF header")
        return struct.unpack(">I", value)[0]

    def padded(self, length: int) -> bytes:
        data = self.stream.read(length)
        self.stream.read((-length) % 4)
        if len(data) != length:
            raise ValueError("Incomplete NetCDF header")
        return data

    def name(self) -> str:
        return self.padded(self.u32()).decode("ascii")

    def list_count(self, expected: int) -> int:
        tag, count = self.u32(), self.u32()
        if tag == 0 and count == 0:
            return 0
        if tag != expected:
            raise ValueError(f"Unexpected NetCDF header tag {tag}")
        return count

    def dimension_list(self) -> list[tuple[str, int]]:
        return [(self.name(), self.u32()) for _ in range(self.list_count(10))]

    def attributes(self) -> dict:
        attrs = {}
        for _ in range(self.list_count(12)):
            name, kind, count = self.name(), self.u32(), self.u32()
            if kind not in DTYPES:
                raise ValueError(f"Unsupported NetCDF attribute type {kind}")
            raw = self.padded(count * np.dtype(DTYPES[kind]).itemsize)
            if kind == 2:
                value = raw.decode("utf-8", "replace").rstrip("\0")
            else:
                values = np.frombuffer(raw, dtype=DTYPES[kind]).astype(np.dtype(DTYPES[kind]).newbyteorder("="))
                value = values.item() if count == 1 else values.tolist()
            attrs[name] = value
        return attrs

    def variable_list(self) -> dict:
        variables = {}
        for _ in range(self.list_count(11)):
            name = self.name()
            dims = [self.dimensions[self.u32()][0] for _ in range(self.u32())]
            attrs = self.attributes()
            kind, vsize = self.u32(), self.u32()
            begin = struct.unpack(">Q", self.stream.read(8))[0] if self.version == 2 else self.u32()
            if kind not in DTYPES:
                raise ValueError(f"Unsupported NetCDF variable type {kind}")
            variables[name] = {"dims": dims, "attrs": attrs, "dtype": DTYPES[kind], "vsize": vsize, "begin": begin}
        return variables


def read_values(session: requests.Session, url: str, header: Header, name: str, indices: dict[str, int] | None = None) -> np.ndarray:
    variable = header.variables[name]
    shape = [size or header.num_records for dim in variable["dims"] for key, size in header.dimensions if key == dim]
    if not shape:
        shape = [1]
    indices = indices or {}
    start_element = 0
    stride = 1
    for dim, size in reversed(list(zip(variable["dims"], shape))):
        if dim in indices:
            start_element += indices[dim] * stride
        stride *= size
    trailing = list(zip(variable["dims"], shape))
    while trailing and trailing[0][0] in indices:
        trailing.pop(0)
    if any(dim in indices for dim, _ in trailing):
        raise ValueError("Only leading dimensions can be sliced into one contiguous range")
    count = int(np.prod([size for _, size in trailing])) if trailing else 1
    byte_size = np.dtype(variable["dtype"]).itemsize
    raw = range_get(session, url, variable["begin"] + start_element * byte_size, count * byte_size)
    result = np.frombuffer(raw, dtype=variable["dtype"]).copy()
    return result.reshape([size for _, size in trailing] or [1])


def subset(url: str, output: Path, session: requests.Session) -> dict:
    parsed = urlparse(url)
    if parsed.scheme != "https" or parsed.netloc != "data.nas.nasa.gov" or not parsed.path.startswith("/ecco/cs_510/") or not parsed.path.endswith(".nc"):
        raise ValueError("Expected a direct NASA NAS ECCO2 NetCDF URL")
    head = range_get(session, url, 0, 65536)
    header = Header(head)
    stem = Path(parsed.path).name.split(".")[0]
    if stem not in ("UVEL", "VVEL", "THETA") or stem not in header.variables:
        raise ValueError(f"Unexpected field {stem}")
    variable = header.variables[stem]
    dims = variable["dims"]
    named = {kind: next((d for d in DIM_NAMES[kind] if d in dims), None) for kind in DIM_NAMES}
    if any(value is None for value in named.values()) or dims != [named["time"], named["depth"], named["lat"], named["lon"]]:
        raise ValueError(f"Unexpected field dimensions {dims}")
    sizes = dict(header.dimensions)
    if sizes[named["lat"]] != 720 or sizes[named["lon"]] != 1440 or sizes[named["time"]] != 1:
        raise ValueError(f"Unexpected quarter-degree grid/time shape: {sizes}")
    coords = {}
    for dim in dims:
        if dim not in header.variables:
            raise ValueError(f"Missing coordinate variable {dim}")
        values = read_values(session, url, header, dim)
        if dim == named["depth"]:
            values = values[:1]
        coords[dim] = xr.DataArray(values, dims=(dim,), attrs=header.variables[dim]["attrs"])
    data = read_values(session, url, header, stem, {named["time"]: 0, named["depth"]: 0})
    output.parent.mkdir(parents=True, exist_ok=True)
    attrs = dict(variable["attrs"])
    field = xr.DataArray(data[np.newaxis, np.newaxis], dims=dims, attrs=attrs)
    dataset = xr.Dataset({stem: field}, coords=coords, attrs={**header.global_attrs,
        "source_url": url, "source_granule": Path(parsed.path).name,
        "source_readme_url": "https://data.nas.nasa.gov/ecco/cs_510/readme.txt",
        "source_averaging_period": "3-day mean centered on source time",
        "source_surface_byte_offset": variable["begin"],
        "source_surface_byte_length": data.nbytes,
        "source_surface_sha256": hashlib.sha256(data.tobytes()).hexdigest()})
    dataset.to_netcdf(output, engine="scipy")
    return {"variable": stem, "output": str(output), "source": url, "surface_bytes": data.nbytes,
            "dimensions": sizes, "variable_attrs": attrs, "coordinate_attrs": {dim: coords[dim].attrs for dim in dims},
            "global_attrs": header.global_attrs}


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--files", type=Path, required=True, help="JSON list of verified source URLs")
    parser.add_argument("--output", type=Path, default=Path(".local/ecco2-surface"))
    parser.add_argument("--workers", type=int, default=2)
    args = parser.parse_args()
    if not 1 <= args.workers <= 8:
        raise SystemExit("--workers must be between 1 and 8")
    urls = json.loads(args.files.read_text(encoding="utf-8"))

    def one(url: str) -> dict | None:
        destination = args.output / (Path(urlparse(url).path).name.replace(".nc", ".surface.nc"))
        if destination.exists():
            print(f"Already present: {destination.name}", flush=True)
            return None
        result = subset(url, destination, requests.Session())
        print(f"Extracted {result['variable']} surface from {Path(urlparse(url).path).name}", flush=True)
        return result

    with concurrent.futures.ThreadPoolExecutor(max_workers=args.workers) as pool:
        results = [result for result in pool.map(one, urls) if result]
    if results:
        (args.output / "extraction.json").write_text(json.dumps(results, indent=2, default=str) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
