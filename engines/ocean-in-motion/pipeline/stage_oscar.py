"""Verify and stage NASA OSCAR numeric currents for the dataset selector."""
from __future__ import annotations

import argparse
from pathlib import Path

from stage_copernicus import stage
from quantize_oscar import compact
from make_fast_oscar import build as build_fast


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--source', type=Path, default=Path('output/oscar-packed'))
    parser.add_argument('--target', type=Path, default=Path('engines/ocean-in-motion/static/data/oscar'))
    args = parser.parse_args()
    stage(args.source, args.target, 'OSCAR_L4_OC_NRT_V2.0')
    result = compact(args.target)
    fast = build_fast(args.target, args.target / 'fast')
    print(f'Staged {len(result["snapshots"])} NASA OSCAR days and {len(fast["snapshots"])} fast preview dates')
