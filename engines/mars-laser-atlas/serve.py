"""Serve the built atlas and extract original PDS FITS spectra on demand."""
from __future__ import annotations

import argparse
import json
import os
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlparse

import numpy as np
import requests
from astropy.io import fits

HERE = Path(__file__).resolve().parent
CACHE = HERE.parents[1] / ".local" / "mars-laser-atlas" / "spectra"
POINTS = {}
for catalog_path in (HERE / "public" / "data" / "catalog.json", HERE / "public" / "data" / "chemcam" / "catalog.json"):
    if catalog_path.exists():
        catalog = json.loads(catalog_path.read_text(encoding="utf-8"))
        POINTS.update({point["id"]: point for point in catalog["points"]})


def spectrum(point: dict, shot: str, insecure: bool) -> dict:
    CACHE.mkdir(parents=True, exist_ok=True)
    filename = Path(point["spectra_url"]).name
    cache = CACHE / filename
    if not cache.exists():
        response = requests.get(point["spectra_url"], timeout=90, verify=not insecure)
        response.raise_for_status()
        if point["instrument"] == "SuperCam" and not response.content.startswith(b"SIMPLE"):
            raise ValueError("PDS did not return a FITS file")
        if point["instrument"] == "ChemCam" and (not response.content or response.content.startswith(b"<!")):
            raise ValueError("PDS did not return a ChemCam CSV file")
        temp = cache.with_suffix(".part")
        temp.write_bytes(response.content)
        temp.replace(cache)
    if point["instrument"] == "ChemCam":
        data = np.loadtxt(cache, delimiter=",", comments="#")
        wave, shots = data[:, 0], data[:, 1:]
        count = shots.shape[1]
        if shot == "mean":
            intensity = np.mean(shots, axis=1)
        else:
            index = int(shot)
            if index < 0 or index >= count:
                raise ValueError("Shot index out of range")
            intensity = shots[:, index]
    else:
        with fits.open(cache, memmap=True) as hdul:
            wave = np.asarray(hdul["WAVELENGTH"].data["Wavelength"], dtype=float)
            shots = hdul["SPECTRA"].data
            count = len(shots.dtype.names)
            if shot == "mean":
                intensity = np.asarray(hdul["STATISTICS"].data["Mean"], dtype=float)
            else:
                index = int(shot)
                if index < 0 or index >= count:
                    raise ValueError("Shot index out of range")
                intensity = np.asarray(shots[f"Spectrum{index}"], dtype=float)
    valid = np.isfinite(wave) & np.isfinite(intensity) & (wave > 0)
    wave, intensity = wave[valid], intensity[valid]
    stride = max(1, len(wave) // 1800)
    wave, intensity = wave[::stride], intensity[::stride]
    return {"wavelength": np.round(wave, 3).tolist(),
            "intensity": np.round(intensity, 3).tolist(), "count": count,
            "source": point["spectra_url"]}


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(HERE / "dist"), **kwargs)

    def do_GET(self):
        parsed = urlparse(self.path)
        if parsed.path != "/api/spectrum":
            return super().do_GET()
        query = parse_qs(parsed.query)
        point = POINTS.get(query.get("id", [""])[0])
        if point is None:
            return self.send_json({"error": "Unknown catalog point"}, 404)
        try:
            result = spectrum(point, query.get("shot", ["mean"])[0], os.getenv("MARS_PDS_INSECURE") == "1")
            return self.send_json(result)
        except Exception as error:
            return self.send_json({"error": str(error)}, 502)

    def send_json(self, payload, status=200):
        body = json.dumps(payload, separators=(",", ":")).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--port", type=int, default=8768)
    args = parser.parse_args()
    print(f"Mars Laser Atlas at http://127.0.0.1:{args.port}/", flush=True)
    ThreadingHTTPServer(("127.0.0.1", args.port), Handler).serve_forever()


if __name__ == "__main__":
    main()
