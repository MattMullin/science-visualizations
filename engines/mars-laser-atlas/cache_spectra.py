"""Optionally cache every calibrated spectrum referenced by the atlas catalogs.

This can require tens to hundreds of GB. Without --download it reports the queue only.
"""
from __future__ import annotations

import argparse
import concurrent.futures
import json
import time
from pathlib import Path

import requests

HERE = Path(__file__).resolve().parent
CACHE = HERE.parents[1] / ".local" / "mars-laser-atlas" / "spectra"

def catalogs(mission: str):
    paths = []
    if mission in ("all", "supercam"):
        paths.append(HERE / "public" / "data" / "catalog.json")
    if mission in ("all", "chemcam"):
        paths.append(HERE / "public" / "data" / "chemcam" / "catalog.json")
    for path in paths:
        yield from json.loads(path.read_text(encoding="utf-8"))["points"]


def fetch(point: dict, insecure: bool) -> tuple[str, str | None]:
    url = point["spectra_url"]
    CACHE.mkdir(parents=True, exist_ok=True)
    target = CACHE / url.rsplit("/", 1)[-1]
    if target.exists() and target.stat().st_size:
        return url, None
    temp = target.with_suffix(target.suffix + ".part")
    for attempt in range(3):
        try:
            with requests.get(url, stream=True, timeout=120, verify=not insecure) as response:
                response.raise_for_status()
                with temp.open("wb") as handle:
                    for chunk in response.iter_content(1024 * 1024):
                        handle.write(chunk)
            with temp.open("rb") as handle:
                signature = handle.read(8)
            if temp.stat().st_size == 0:
                raise ValueError("empty archive response")
            if point["instrument"] == "SuperCam" and signature != b"SIMPLE  ":
                raise ValueError("not a FITS product")
            temp.replace(target)
            return url, None
        except Exception as error:
            temp.unlink(missing_ok=True)
            if attempt == 2:
                return url, str(error)
            time.sleep(2 ** attempt)
    return url, "retry limit"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--mission", choices=("all", "supercam", "chemcam"), default="all")
    parser.add_argument("--download", action="store_true", help="Begin the potentially very large archive transfer")
    parser.add_argument("--limit", type=int, help="Limit transfers for a smoke test")
    parser.add_argument("--workers", type=int, default=4)
    parser.add_argument("--insecure", action="store_true")
    args = parser.parse_args()
    points = list(catalogs(args.mission))
    queued = [p for p in points if not (CACHE / p["spectra_url"].rsplit("/", 1)[-1]).exists()]
    print(f"{len(points):,} catalog spectra; {len(queued):,} not yet cached")
    if not args.download:
        return
    if args.limit is not None:
        queued = queued[:args.limit]
    failures = {}
    with concurrent.futures.ThreadPoolExecutor(max_workers=max(1, min(args.workers, 16))) as pool:
        for i, (url, error) in enumerate(pool.map(lambda p: fetch(p, args.insecure), queued), 1):
            if error:
                failures[url] = error
            if i % 100 == 0 or i == len(queued):
                print(f"{i:,}/{len(queued):,} processed; {len(failures):,} failures", flush=True)
    (CACHE.parent / "download-failures.json").write_text(json.dumps(failures, indent=2), encoding="utf-8")


if __name__ == "__main__":
    main()
