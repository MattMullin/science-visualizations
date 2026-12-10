"""Index NASA PDS RMI mosaics by the LIBS observation sequence, without downloading images."""
from __future__ import annotations

import argparse
import json
import re
from collections import defaultdict
from pathlib import Path

import requests

HERE = Path(__file__).resolve().parent
HOST = "https://pds-geosciences.wustl.edu"
CHEM = "/msl/msl-m-chemcam-libs-4_5-rdr-v1/mslccm_1xxx/extras/rmi_mosaics/"
SUPER = "/m2020/urn-nasa-pds-mars2020_supercam/data_special_rmi/"


def get(url: str, insecure: bool) -> str:
    response = requests.get(url, timeout=90, verify=not insecure)
    response.raise_for_status()
    return response.text


def build_chemcam(insecure: bool) -> dict[str, list[dict[str, str]]]:
    index = defaultdict(list)
    listing = get(HOST + CHEM, insecure)
    for path in re.findall(r'href="([^"]+\.png)"', listing, re.I):
        filename = path.rsplit("/", 1)[-1]
        match = re.fullmatch(r"(\d{4})_crm_(ccam\d{5})_(.+)\.png", filename, re.I)
        if not match:
            continue
        sol, sequence, target = match.groups()
        key = f"{int(sol)}:{sequence.lower()}"
        index[key].append({"target": target.lower(), "url": HOST + path})
    return dict(index)


def build_supercam(insecure: bool) -> dict[str, list[dict[str, str]]]:
    index = defaultdict(list)
    inventory = get(HOST + SUPER + "collection_data_special_rmi_inventory.csv", insecure)
    for row in inventory.splitlines():
        if "_aft_rgb_" not in row:
            continue
        stem = row.split(":")[-3]
        match = re.match(r"ascam_sol(\d{4})_(scam\d{5})_", stem, re.I)
        if not match:
            continue
        sol, sequence = match.groups()
        suffix = stem.split("_aft_rgb_", 1)[1]
        target = suffix[4:-1].strip("_").lower()
        key = f"{int(sol)}:{sequence.lower()}"
        index[key].append({"target": target, "url": HOST + SUPER + f"sol_{int(sol):05d}/" + stem + "01.png"})
    return dict(index)


def main(insecure: bool) -> None:
    for mission, builder, path in (
        ("chemcam", build_chemcam, HERE / "public" / "data" / "chemcam" / "rmi-images.json"),
        ("supercam", build_supercam, HERE / "public" / "data" / "rmi-images.json"),
    ):
        records = builder(insecure)
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(json.dumps(records, separators=(",", ":")), encoding="utf-8")
        print(f"{mission}: {sum(map(len, records.values())):,} NASA image links across {len(records):,} observation sequences -> {path}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--insecure", action="store_true", help="Disable TLS certificate verification for an intercepting local proxy")
    main(parser.parse_args().insecure)
