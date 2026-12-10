"""Build a compact, provenance-preserving SuperCam map from NASA PDS products.

The point catalog contains every released SuperCam LIBS composition row. Points
are plotted at the localized rover position until target-range registration is
implemented; this is deliberately explicit in the output's location_quality.
"""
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

ROOT = Path(__file__).resolve().parents[2]
CACHE = ROOT / ".local" / "mars-laser-atlas"
OUT = Path(__file__).resolve().parent / "public" / "data"
BASE = "https://pds-geosciences.wustl.edu/m2020/"
FILES = {
    "masterlist": "urn-nasa-pds-mars2020_supercam/data_observation_log/m2020_scam_masterlist.csv",
    "moc": "urn-nasa-pds-mars2020_supercam/data_derived_spectra/supercam_libs_moc.csv",
    "calibrated_inventory": "urn-nasa-pds-mars2020_supercam/data_calibrated_spectra/collection_data_calibrated_spectra_inventory.csv",
    "places": "urn-nasa-pds-mars2020_rover_places/data_localizations/best_interp.csv",
    "dem": "urn-nasa-pds-mars2020_rover_places/data_maps/m20_orbital_dem.img",
}
OXIDES = ["SiO2", "TiO2", "Al2O3", "FeOT", "MgO", "CaO", "Na2O", "K2O"]


def fetch(key: str, insecure: bool) -> Path:
    CACHE.mkdir(parents=True, exist_ok=True)
    path = CACHE / Path(FILES[key]).name
    if path.exists() and path.stat().st_size > 0:
        return path
    temp = path.with_suffix(path.suffix + ".part")
    with requests.get(BASE + FILES[key], stream=True, timeout=90, verify=not insecure) as response:
        response.raise_for_status()
        with temp.open("wb") as handle:
            for chunk in response.iter_content(1024 * 1024):
                handle.write(chunk)
    temp.replace(path)
    return path


def table(path: Path, header: str):
    with path.open(newline="", encoding="utf-8-sig") as handle:
        reader = csv.reader(handle)
        for row in reader:
            if row and row[0] == header:
                keys = row
                break
        else:
            raise ValueError(f"Missing {header} header in {path}")
        for row in reader:
            if row:
                yield dict(zip(keys, row))


def number(value: str | None) -> float | None:
    try:
        x = float(value)
        return x if np.isfinite(x) else None
    except (ValueError, TypeError):
        return None


def build_catalog(insecure: bool) -> dict:
    master = {}
    master_by_clock = {}
    for row in table(fetch("masterlist", insecure), "sol"):
        if row.get("type", "").upper() == "LIBS":
            key = (int(row["sol"]), int(row["sclk"]))
            master[(key[0], key[1], row.get("point_number", ""))] = row
            master_by_clock[key] = row
    locations = []
    for row in table(fetch("places", insecure), "frame"):
        if row["frame"] != "ROVER" or number(row.get("sclk")) is None:
            continue
        x, y = number(row.get("dem_pixel_sample")), number(row.get("dem_pixel_line"))
        if x is not None and y is not None:
            locations.append((int(row["sclk"]), row, x, y))
    locations.sort(key=lambda value: value[0])
    clocks = [value[0] for value in locations]
    route = []
    prev = None
    for sclk, row, x, y in locations:
        point = [round(x, 2), round(y, 2), int(row["sol"])]
        if prev is None or point[:2] != prev[:2]:
            route.append(point)
            prev = point

    points = []
    missing_master = 0
    duplicate_moc = 0
    seen_moc = set()
    for row in table(fetch("moc", insecure), "cdr_fname"):
        if row["cdr_fname"].lower() in seen_moc:
            duplicate_moc += 1
            continue
        match = re.match(r"scam_(\d+)_(\d+)_.*_(\d\dp)$", row["cdr_fname"], re.I)
        if not match:
            continue
        sol, sclk, suffix = match.groups()
        point_num = str(int(suffix[:2]))
        meta = master.get((int(sol), int(sclk), point_num))
        if meta is None:
            # Some log records have a single point or use a different point index.
            meta = master_by_clock.get((int(sol), int(sclk)))
        if meta is None:
            missing_master += 1
        idx = bisect.bisect_left(clocks, int(sclk))
        candidates = locations[max(0, idx - 1): min(len(locations), idx + 1)]
        if not candidates:
            continue
        place_sclk, place, x, y = min(candidates, key=lambda item: abs(item[0] - int(sclk)))
        oxides = {key: number(row.get(key)) for key in OXIDES}
        distance = number(row.get("distance_mm"))
        points.append({
            "id": row["cdr_fname"], "rover": "Perseverance", "instrument": "SuperCam",
            "sol": int(sol), "sclk": int(sclk), "name": (meta or {}).get("targetname") or "Unnamed target",
            "point": int(point_num), "x": round(x, 2), "y": round(y, 2),
            "lat": number(place.get("planetocentric_latitude")), "lon": number(place.get("longitude")),
            "elevation": number(place.get("elevation")), "distance_m": round(distance / 1000, 2) if distance else None,
            "rover_sclk_delta": abs(place_sclk - int(sclk)),
            "location_quality": "localized rover position; target offset not yet registered",
            "oxides": oxides, "chemistry_status": "derived composition",
            "total": number(row.get("Total")),
            "spectra_url": BASE + "urn-nasa-pds-mars2020_supercam/data_calibrated_spectra/sol_" + sol.zfill(5) + "/" + row["cdr_fname"] + "01.fits",
        })
        seen_moc.add(row["cdr_fname"].lower())
    composition_count = len(points)
    seen = {point["id"].lower() for point in points}
    for line in fetch("calibrated_inventory", insecure).read_text(encoding="utf-8").splitlines():
        if "_cl1_" not in line.lower():
            continue
        stem = line.split(":data_calibrated_spectra:")[-1].split("::")[0]
        if stem.lower() in seen:
            continue
        match = re.match(r"scam_(\d+)_(\d+)_.*_(\d\dp)$", stem, re.I)
        if not match:
            continue
        sol, sclk, suffix = match.groups()
        point_num = str(int(suffix[:2]))
        meta = master.get((int(sol), int(sclk), point_num)) or master_by_clock.get((int(sol), int(sclk)))
        idx = bisect.bisect_left(clocks, int(sclk))
        candidates = locations[max(0, idx - 1): min(len(locations), idx + 1)]
        if not candidates:
            continue
        place_sclk, place, x, y = min(candidates, key=lambda item: abs(item[0] - int(sclk)))
        points.append({
            "id": stem, "rover": "Perseverance", "instrument": "SuperCam",
            "sol": int(sol), "sclk": int(sclk),
            "name": (meta or {}).get("targetname") or "Unquantified LIBS target",
            "point": int(point_num), "x": round(x, 2), "y": round(y, 2),
            "lat": number(place.get("planetocentric_latitude")), "lon": number(place.get("longitude")),
            "elevation": number(place.get("elevation")), "distance_m": None,
            "rover_sclk_delta": abs(place_sclk - int(sclk)),
            "location_quality": "localized rover position; target offset not yet registered",
            "oxides": {key: None for key in OXIDES}, "chemistry_status": "no PDS MOC estimate",
            "total": None,
            "spectra_url": BASE + "urn-nasa-pds-mars2020_supercam/data_calibrated_spectra/sol_" + sol.zfill(5) + "/" + stem + "01.fits",
        })
        seen.add(stem.lower())
    points.sort(key=lambda p: (p["sol"], p["sclk"], p["point"]))
    return {"mission": "Mars 2020", "instrument": "SuperCam LIBS", "points": points,
            "route": route, "source": {key: BASE + FILES[key] for key in ("masterlist", "moc", "places", "calibrated_inventory")},
            "join_report": {"composition_rows": composition_count, "duplicate_moc_rows": duplicate_moc,
                            "spectral_only_rows": len(points)-composition_count,
                            "total_spectrum_rows": len(points), "missing_observation_metadata": missing_master,
                            "location_method": "nearest PLACES best_interp rover clock"}}


def build_terrain(insecure: bool) -> dict:
    path = fetch("dem", insecure)
    if path.stat().st_size != 118400 + 5740 * 14800 * 4:
        raise ValueError("Unexpected PDS DEM size; inspect its XML label before reading")
    image = np.memmap(path, dtype=">f4", mode="r", offset=118400, shape=(5740, 14800))
    # Ten native pixels per output pixel. Ignore no-data values during reduction.
    sample = np.asarray(image[::10, ::10], dtype=np.float32)
    valid = np.isfinite(sample) & (sample > -10000) & (sample < 10000)
    if not valid.any():
        raise ValueError("DEM contains no valid elevations")
    low, high = np.percentile(sample[valid], [1, 99])
    heights = np.where(valid, sample, low)
    scaled = np.uint16(np.clip((heights - low) / (high - low), 0, 1) * 65535)
    OUT.mkdir(parents=True, exist_ok=True)
    Image.fromarray(scaled).save(OUT / "terrain.png")
    scaled.astype("<u2").tofile(OUT / "terrain.bin")
    # Relief texture is derived solely from the archive DEM.
    gy, gx = np.gradient(heights)
    shade = np.clip(0.72 + (-gx * 0.018 - gy * 0.03), 0.35, 1.2)
    tone = np.clip((heights - low) / (high - low), 0, 1)
    rgb = np.stack((150 + 78 * tone, 75 + 76 * tone, 48 + 50 * tone), axis=-1) * shade[..., None]
    rgb[~valid] = [23, 22, 25]
    Image.fromarray(np.uint8(np.clip(rgb, 0, 255))).save(OUT / "relief.jpg", quality=86)
    return {"width": sample.shape[1], "height": sample.shape[0], "native_width": 14800,
            "native_height": 5740, "stride": 10, "low": float(low), "high": float(high),
            "source": BASE + FILES["dem"]}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--insecure", action="store_true", help="Allow local TLS interception with an untrusted certificate")
    parser.add_argument("--skip-terrain", action="store_true")
    args = parser.parse_args()
    if args.insecure:
        requests.packages.urllib3.disable_warnings()
    catalog = build_catalog(args.insecure)
    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / "catalog.json").write_text(json.dumps(catalog, separators=(",", ":")), encoding="utf-8")
    if not args.skip_terrain:
        (OUT / "terrain.json").write_text(json.dumps(build_terrain(args.insecure)), encoding="utf-8")
    print(json.dumps(catalog["join_report"], indent=2))


if __name__ == "__main__":
    main()
