"""Discover matching public ECCO2 granules in a requested date range."""
from __future__ import annotations

import argparse
import concurrent.futures
import json
import re
from datetime import date
from pathlib import Path

import requests


BASE = "https://data.nas.nasa.gov/ecco/cs_510/"
FIELDS = ("UVEL", "VVEL", "THETA")


def listing(field: str) -> dict[str, str]:
    url = f"{BASE}{field}.nc/"
    response = requests.get(url, timeout=120)
    response.raise_for_status()
    pattern = re.compile(rf'(/ecco/cs_510/{field}\.nc/({field}\.1440x720x50\.(\d{{8}})\.nc))')
    return {match.group(3): "https://data.nas.nasa.gov" + match.group(1)
            for match in pattern.finditer(response.text)}


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--start", type=date.fromisoformat, required=True)
    parser.add_argument("--end", type=date.fromisoformat, required=True)
    parser.add_argument("--output", type=Path, default=Path(".local"))
    args = parser.parse_args()
    if args.start > args.end:
        raise SystemExit("--start must be before --end")
    with concurrent.futures.ThreadPoolExecutor(max_workers=3) as pool:
        catalog = dict(zip(FIELDS, pool.map(listing, FIELDS)))
    common = sorted(set.intersection(*(set(catalog[field]) for field in FIELDS)))
    selected = [day for day in common if args.start <= date.fromisoformat(f"{day[:4]}-{day[4:6]}-{day[6:]}") <= args.end]
    if not selected:
        raise SystemExit("No matching UVEL/VVEL/THETA triplets in the selected period")
    args.output.mkdir(parents=True, exist_ok=True)
    urls = [catalog[field][day] for day in selected for field in FIELDS]
    inputs = [{field: str(Path(".local/ecco2-surface") / f"{field}.1440x720x50.{day}.surface.nc")
               for field in FIELDS} for day in selected]
    (args.output / "ecco2-period-urls.json").write_text(json.dumps(urls, indent=2) + "\n")
    (args.output / "ecco2-period-inputs.json").write_text(json.dumps(inputs, indent=2) + "\n")
    print(f"Selected {len(selected)} matched timestamps from {selected[0]} to {selected[-1]}")
    print("Dates:", ", ".join(selected))


if __name__ == "__main__":
    main()
