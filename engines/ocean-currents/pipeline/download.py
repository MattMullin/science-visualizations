"""Resume explicitly selected ECCO Drive files using local Earthdata credentials.

Pass a JSON list of {"url": "https://...nc", "filename": "...nc"} objects.
The archive listing and exact granule names must be inspected after login.
"""
from __future__ import annotations

import argparse
import json
import os
from pathlib import Path
from urllib.parse import urlparse

import requests


HOST = "ecco.jpl.nasa.gov"


def download(url: str, destination: Path, session: requests.Session) -> None:
    parsed = urlparse(url)
    if parsed.scheme != "https" or parsed.hostname != HOST or not parsed.path.endswith(".nc"):
        raise ValueError(f"Expected a direct HTTPS ECCO Drive NetCDF URL, got {url}")
    destination.parent.mkdir(parents=True, exist_ok=True)
    part = destination.with_suffix(destination.suffix + ".part")
    offset = part.stat().st_size if part.exists() else 0
    headers = {"Range": f"bytes={offset}-"} if offset else {}
    with session.get(url, headers=headers, stream=True, timeout=90, allow_redirects=True) as response:
        response.raise_for_status()
        if response.url.startswith("https://urs.earthdata.nasa.gov/") or "text/html" in response.headers.get("Content-Type", ""):
            raise RuntimeError("ECCO Drive returned a login page instead of a NetCDF file. Check Earthdata access.")
        if offset and response.status_code != 206:
            offset = 0  # Server ignored Range; restart cleanly rather than appending duplicate bytes.
        mode = "ab" if offset else "wb"
        with part.open(mode) as output:
            for block in response.iter_content(chunk_size=1024 * 1024):
                if block:
                    output.write(block)
    part.replace(destination)
    print(f"Downloaded {destination.name} ({destination.stat().st_size:,} bytes)")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--files", type=Path, required=True)
    parser.add_argument("--output", type=Path, default=Path(".local/ecco2-source"))
    args = parser.parse_args()
    username, password = os.getenv("EARTHDATA_USERNAME"), os.getenv("EARTHDATA_PASSWORD")
    if not username or not password:
        raise SystemExit("Set EARTHDATA_USERNAME and EARTHDATA_PASSWORD in your local environment.")
    session = requests.Session()
    session.auth = (username, password)
    session.headers["User-Agent"] = "ECCO2-ocean-current-visualizer/1.0"
    for entry in json.loads(args.files.read_text(encoding="utf-8")):
        filename = Path(entry["filename"])
        if filename.name != str(filename) or filename.suffix != ".nc":
            raise ValueError("filename must be a plain .nc basename")
        target = args.output / filename
        if target.exists():
            print(f"Already present: {target.name}")
            continue
        download(entry["url"], target, session)


if __name__ == "__main__":
    main()
