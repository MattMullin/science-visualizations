"""GEOS-FP archive identifiers and UTC time axis."""
from datetime import datetime, timedelta
from pathlib import Path

HERE = Path(__file__).resolve().parent
DATA = HERE.parents[1] / "output" / "aerosols" / "data"
CACHE = DATA.parent / "native-cache"
START = datetime(2024, 8, 1, 1, 30)
LAYERS = ["BCEXTTAU", "DUEXTTAU", "SSEXTTAU", "SUEXTTAU"]
ROOT = "https://portal.nccs.nasa.gov/datashare/gmao/geos-fp/das/"
MAIN = DATA / "GEOS-FP_AOT_20240801-20240914.nc4"
EXTRA = DATA / "GEOS-FP_AOT_20240915.nc4"


def source(t):
    return ROOT + t.strftime("Y%Y/M%m/D%d/GEOS.fp.asm.tavg3_2d_aer_Nx.%Y%m%d_%H%M.V01.nc4")


def timestamp(i):
    return START + timedelta(hours=3*i)
