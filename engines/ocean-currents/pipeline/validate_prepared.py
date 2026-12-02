"""Compare prepared browser bytes with their ECCO2 surface NetCDF inputs."""
from __future__ import annotations

import argparse
import hashlib
import json
from pathlib import Path

import numpy as np
import xarray as xr
from PIL import Image


def validate(inputs: list[dict], directory: Path) -> None:
    manifest = json.loads((directory / "manifest.json").read_text(encoding="utf-8"))
    grid = manifest["grid"]
    snapshots = {snapshot["time"]: snapshot for snapshot in manifest["snapshots"]}
    for item in inputs:
        fields = {}
        for name in ("UVEL", "VVEL", "THETA"):
            with xr.open_dataset(item[name]) as ds:
                fields[name] = np.asarray(ds[name].isel(TIME=0, DEPTH_T=0).values, dtype=np.float32)
                if name == "THETA":
                    source_time = str(ds.TIME.values[0].astype("datetime64[s]")) + "Z"
        snapshot = snapshots[source_time]
        data = (directory / snapshot["file"]).read_bytes()
        if hashlib.sha256(data).hexdigest() != snapshot["sha256"]:
            raise AssertionError(f"Checksum mismatch at {source_time}")
        for visual_key in ("flow_map", "speed_map"):
            if visual_key not in snapshot:
                continue
            flow = snapshot[visual_key]
            flow_path = directory / flow["file"]
            if hashlib.sha256(flow_path.read_bytes()).hexdigest() != flow["sha256"]:
                raise AssertionError(f"Flow image checksum mismatch at {source_time}")
            with Image.open(flow_path) as visual:
                if visual.size != (2048, 1024):
                    raise AssertionError(f"Unexpected flow image size at {source_time}")
        browser = np.frombuffer(data, dtype="<f4").reshape(grid["height"], grid["width"], 4)
        valid = np.isfinite(fields["UVEL"]) & np.isfinite(fields["VVEL"]) & np.isfinite(fields["THETA"])
        if not np.array_equal(browser[..., 3] > .5, valid):
            raise AssertionError(f"Ocean mask mismatch at {source_time}")
        for channel, name in enumerate(("UVEL", "VVEL", "THETA")):
            if not np.array_equal(browser[..., channel][valid], fields[name][valid]):
                raise AssertionError(f"{name} decoding mismatch at {source_time}")
            if not np.all(browser[..., channel][~valid] == 0):
                raise AssertionError(f"{name} missing cells were not zeroed")
        # Strong northwestern Atlantic flow should generally point east;
        # its northward component can change sign as the current meanders.
        lat = grid["lat0"] + np.arange(grid["height"]) * grid["dlat"]
        lon = grid["lon0"] + np.arange(grid["width"]) * grid["dlon"]
        region = (lat[:, None] >= 30) & (lat[:, None] <= 42) & (lon[None, :] >= 280) & (lon[None, :] <= 305) & valid
        speed = np.hypot(fields["UVEL"], fields["VVEL"])
        strong = region & (speed >= .75)
        if not np.any(strong):
            raise AssertionError(f"No strong Gulf Stream cells found at {source_time}")
        mean_u = float(np.mean(fields["UVEL"][strong]))
        mean_v = float(np.mean(fields["VVEL"][strong]))
        if mean_u <= 0:
            raise AssertionError(f"Unexpected Gulf Stream direction at {source_time}: {mean_u}, {mean_v}")
        print(f"{source_time}: exact byte decoding, {int(valid.sum())} ocean cells, Gulf Stream u={mean_u:.2f} v={mean_v:.2f} m/s")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--inputs", type=Path, required=True)
    parser.add_argument("--data", type=Path, required=True)
    args = parser.parse_args()
    validate(json.loads(args.inputs.read_text(encoding="utf-8")), args.data)


if __name__ == "__main__":
    main()
