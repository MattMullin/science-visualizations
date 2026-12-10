"""Build the Curiosity/ChemCam half of the Mars Laser Atlas from NASA PDS."""
from __future__ import annotations

import argparse
import bisect
import csv
import json
import re
from pathlib import Path

import numpy as np
import requests
from PIL import Image

from prepare import CACHE, OXIDES, number, table

HERE = Path(__file__).resolve().parent
OUT = HERE / "public" / "data" / "chemcam"
CHEM = "https://pds-geosciences.wustl.edu/msl/msl-m-chemcam-libs-4_5-rdr-v1/mslccm_1xxx/"
PLACES = "https://planetarydata.jpl.nasa.gov/w10n/msl/msl_places/"


def download(url: str, insecure: bool) -> Path:
    CACHE.mkdir(parents=True, exist_ok=True)
    path = CACHE / ("msl_" + url.rsplit("/", 1)[-1])
    if path.exists() and path.stat().st_size:
        return path
    temp = path.with_suffix(path.suffix + ".part")
    with requests.get(url, stream=True, timeout=120, verify=not insecure) as response:
        response.raise_for_status()
        with temp.open("wb") as handle:
            for chunk in response.iter_content(1024 * 1024):
                handle.write(chunk)
    temp.replace(path)
    return path


def build(insecure: bool) -> dict:
    index_url = CHEM + "index/libsindex.tab"
    index = {}
    with download(index_url, insecure).open(newline="", encoding="latin-1") as handle:
        for row in csv.reader(handle):
            if len(row) < 13 or row[5] != "CHEMCAM-CCS":
                continue
            index[row[3].strip().upper()] = (int(row[12]), row[1].strip())
    locations = []
    places_url = PLACES + "data_localizations/localized_interp.csv"
    for row in table(download(places_url, insecure), "frame"):
        if row["frame"] != "ROVER":
            continue
        x, y, clock = number(row.get("dem_pixel_sample")), number(row.get("dem_pixel_line")), number(row.get("sclk"))
        if x is not None and y is not None and clock is not None:
            locations.append((int(clock), row, x, y))
    locations.sort(key=lambda item: item[0])
    clocks = [item[0] for item in locations]
    route, prev = [], None
    for _, row, x, y in locations:
        point = [round(x, 2), round(y, 2), int(row["sol"])]
        if prev is None or point[:2] != prev[:2]:
            route.append(point)
            prev = point

    listing = requests.get(CHEM + "data/moc/", timeout=40, verify=not insecure)
    listing.raise_for_status()
    filenames = sorted(set(re.findall(r"moc_\d+_\d+\.csv", listing.text, re.I)))
    if not filenames:
        raise ValueError("No ChemCam MOC tables found in PDS directory")
    points, missing_index = [], 0
    for filename in filenames:
        path = download(CHEM + "data/moc/" + filename, insecure)
        for row in table(path, "File"):
            stem = row["File"].rsplit(".", 1)[0].upper()
            found = index.get(stem)
            if not found:
                missing_index += 1
                continue
            sol, folder = found
            clock_match = re.search(r"CL\d_(\d+)CCS", stem)
            if not clock_match:
                continue
            sclk = int(clock_match.group(1))
            idx = bisect.bisect_left(clocks, sclk)
            candidates = locations[max(0, idx - 1):min(len(locations), idx + 1)]
            if not candidates:
                continue
            place_sclk, place, x, y = min(candidates, key=lambda item: abs(item[0] - sclk))
            oxides = {key: number(row.get(key)) for key in OXIDES}
            sample = re.search(r"CCAM(\d{2})", stem)
            points.append({
                "id": stem, "rover": "Curiosity", "instrument": "ChemCam", "sol": sol,
                "sclk": sclk, "name": row.get("Target") or "Unnamed target",
                "point": int(sample.group(1)) if sample else 0,
                "x": round(x, 2), "y": round(y, 2),
                "lat": number(place.get("planetocentric_latitude")), "lon": number(place.get("longitude")),
                "elevation": number(place.get("elevation")),
                "distance_m": number(row.get("Distance (m)")),
                "rover_sclk_delta": abs(place_sclk - sclk),
                "location_quality": "localized rover position; target offset not yet registered",
                "oxides": oxides, "chemistry_status": "derived composition",
                "total": number(row.get("Sum of Oxides")),
                "spectra_url": CHEM + folder.lower() + stem.lower() + ".csv",
            })
    composition_count = len(points)
    seen = {point["id"] for point in points}
    for stem, (sol, folder) in index.items():
        if stem in seen:
            continue
        clock_match = re.search(r"CL\d_(\d+)CCS", stem)
        if not clock_match:
            continue
        sclk = int(clock_match.group(1))
        idx = bisect.bisect_left(clocks, sclk)
        candidates = locations[max(0, idx - 1):min(len(locations), idx + 1)]
        if not candidates:
            continue
        place_sclk, place, x, y = min(candidates, key=lambda item: abs(item[0] - sclk))
        sample = re.search(r"CCAM(\d{2})", stem)
        points.append({
            "id": stem, "rover": "Curiosity", "instrument": "ChemCam", "sol": sol,
            "sclk": sclk, "name": "Unquantified LIBS target",
            "point": int(sample.group(1)) if sample else 0,
            "x": round(x, 2), "y": round(y, 2),
            "lat": number(place.get("planetocentric_latitude")), "lon": number(place.get("longitude")),
            "elevation": number(place.get("elevation")), "distance_m": None,
            "rover_sclk_delta": abs(place_sclk - sclk),
            "location_quality": "localized rover position; target offset not yet registered",
            "oxides": {key: None for key in OXIDES}, "chemistry_status": "no PDS MOC estimate",
            "total": None, "spectra_url": CHEM + folder.lower() + stem.lower() + ".csv",
        })
    points.sort(key=lambda p: (p["sol"], p["sclk"], p["point"]))
    return {"mission": "Mars Science Laboratory", "instrument": "ChemCam LIBS",
            "points": points, "route": route,
            "source": {"index": index_url, "moc_directory": CHEM + "data/moc/", "places": places_url},
            "join_report": {"composition_rows": composition_count, "spectral_only_rows": len(points)-composition_count,
                            "total_spectrum_rows": len(points), "moc_tables": len(filenames),
                            "missing_archive_index": missing_index,
                            "location_method": "nearest PLACES localized_interp rover clock"}}


def terrain(insecure: bool) -> dict:
    url = PLACES + "data_maps/msl_orbital_dem.img"
    path = download(url, insecure)
    shape, offset = (14791, 6741), 53928
    if path.stat().st_size != offset + shape[0] * shape[1] * 4:
        raise ValueError("Unexpected MSL DEM size; inspect its PDS4 XML label")
    image = np.memmap(path, dtype=">f4", mode="r", offset=offset, shape=shape)
    sample = np.asarray(image[::10, ::10], dtype=np.float32)
    valid = np.isfinite(sample) & (sample > -10000) & (sample < 10000)
    low, high = np.percentile(sample[valid], [1, 99])
    heights = np.where(valid, sample, low)
    scaled = np.uint16(np.clip((heights - low) / (high - low), 0, 1) * 65535)
    OUT.mkdir(parents=True, exist_ok=True)
    scaled.astype("<u2").tofile(OUT / "terrain.bin")
    gy, gx = np.gradient(heights)
    shade = np.clip(.72 + (-gx * .018 - gy * .03), .35, 1.2)
    tone = np.clip((heights - low) / (high - low), 0, 1)
    rgb = np.stack((150 + 78 * tone, 75 + 76 * tone, 48 + 50 * tone), axis=-1) * shade[..., None]
    rgb[~valid] = [23, 22, 25]
    Image.fromarray(np.uint8(np.clip(rgb, 0, 255))).save(OUT / "relief.jpg", quality=86)
    return {"width": sample.shape[1], "height": sample.shape[0], "native_width": shape[1],
            "native_height": shape[0], "stride": 10, "low": float(low), "high": float(high), "source": url}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--insecure", action="store_true")
    parser.add_argument("--skip-terrain", action="store_true")
    args = parser.parse_args()
    if args.insecure:
        requests.packages.urllib3.disable_warnings()
    catalog = build(args.insecure)
    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / "catalog.json").write_text(json.dumps(catalog, separators=(",", ":")), encoding="utf-8")
    if not args.skip_terrain:
        (OUT / "terrain.json").write_text(json.dumps(terrain(args.insecure)), encoding="utf-8")
    print(json.dumps(catalog["join_report"], indent=2))


if __name__ == "__main__":
    main()
