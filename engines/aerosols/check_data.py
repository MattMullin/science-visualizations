"""Check the numeric download, grid bounds, point export and source manifest."""
import csv
import io
import numpy as np
import netCDF4 as nc

from data import grid_cell, series
from geos_source import DATA, MAIN, EXTRA, LAYERS, source, timestamp


def validate(path, offset, count):
    with nc.Dataset(path) as f:
        f.set_auto_mask(False)
        np.testing.assert_array_equal(f["lat"][:], np.arange(721)*.25-90)
        np.testing.assert_array_equal(f["lon"][:], np.arange(1152)*.3125-180)
        np.testing.assert_array_equal(f["time_bounds"][:, 0], np.arange(count)*3)
        np.testing.assert_array_equal(f["time_bounds"][:, 1], np.arange(1, count+1)*3)
        times = nc.num2date(f["time"][:], f["time"].units)
        for i, actual in enumerate(times):
            assert actual == timestamp(i+offset)
        for key in LAYERS:
            assert f[key].dtype == np.float32
            assert f[key].shape == (count, 721, 1152)
            assert f[key].units == "1"


if __name__ == "__main__":
    validate(MAIN, 0, 360)
    validate(EXTRA, 360, 8)
    validate(DATA/"GEOS-FP_AOT_20240801.nc4", 0, 8)
    assert grid_cell(90, 180) == (720, 0)
    assert grid_cell(-90, -180) == (0, 0)
    with (DATA/"NASA-source-files.csv").open() as file:
        files = list(csv.DictReader(file))
        assert len(files) == 368
        for i, rec in enumerate(files):
            assert rec["url"] == source(timestamp(i))
            assert rec["viewer_frame"] == (str(i) if i<360 else "")
    with (DATA/"sample-locations.csv").open() as file:
        rows = list(csv.DictReader(file))
        assert len(rows) == 4*360
    point = list(csv.DictReader(io.StringIO(series(*grid_cell(20, -30)).decode("ascii"))))
    assert len(point) == 360
    for i, row in enumerate(point):
        assert row["time_utc"] == timestamp(i).isoformat()+"Z"
        for key in LAYERS:
            assert row[key] == rows[i][key]
    original = DATA.parent/"first.nc4"
    if original.exists():
        with nc.Dataset(original) as f, nc.Dataset(MAIN) as packed:
            for key in LAYERS:
                np.testing.assert_array_equal(f[key][0], packed[key][0])
                assert np.float32(point[0][key]) == f[key][0, 440, 480]
    print("Verified grid axes, 368 UTC intervals, source URLs, variables and point export.")
