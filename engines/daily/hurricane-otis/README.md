# Hurricane Otis — 42 hours of rain
A vertical visualization of actual NASA/JAXA Global Precipitation Measurement (GPM) Integrated Multi-satellitE Retrievals for GPM (IMERG) precipitation estimates, 2023 October 23 18:00 UTC through October 25 12:00 UTC.

## Data and methods
- [NASA GPM IMERG](https://gpm.nasa.gov/data/imerg): blended satellite-derived precipitation estimates on the nominal 0.1° grid, updated at 30-minute intervals.
- [NASA Earthdata GIBS](https://www.earthdata.nasa.gov/data/tools/gibs): public WMS layer `IMERG_Precipitation_Rate_30min`, EPSG:4326; exact URLs, SHA-256 and timestamps of all 85 images in [manifest.json](manifest.json). The retrieved bytes are **the official binned visual product, not original numeric HDF5 granules**. A custom ordered color scale is mapped to the published GIBS RGB value intervals from the [NASA colormap](https://gibs.earthdata.nasa.gov/colormaps/v1.3/GPM_Precipitation_Rate.xml); transparent pixels (<0.1 mm/h or unavailable) remain transparent. No inferred values, artificial motion, spatial data fusion or filled gaps; screen resampling is visual only. The background uses NASA Blue Marble shaded relief and bathymetry, desaturated to emphasize the field. This is surface rain rate, not cloud height or wind speed.
- [NOAA NHC best-track report](https://www.nhc.noaa.gov/data/tcr/EP182023_Otis.pdf), table 1: 55 kt at 06:00 UTC Oct 24 and 145 kt at 03:00 UTC Oct 25, 21 elapsed hours. Wind classification is separate from the precipitation visual.
- Attribution: NASA Earthdata GIBS; NASA/JAXA GPM and the IMERG science team; NASA Blue Marble; NOAA National Hurricane Center. Refer to original data use and attribution documentation.
  
## Reproduce
Install Python 3 with Pillow and NumPy, and FFmpeg with libx264.
```sh
python -m pip install numpy Pillow
python fetch.py
python render.py
python pack.py
```
The native 1080 × 1920, 24 fps silent H.264 MP4 is written to `output/hurricane-otis-vertical.mp4`; each observed 30-minute product holds for 7 frames. No interpolated synthetic data times. The final frame holds approximately one second. The standalone offline explorer is `output/hurricane-otis-explorer.html`; open it in any modern browser. Serve `web/` over HTTP for the modular explorer (`python -m http.server 8765 --directory web`). Scrub, step and play actual times. The data manifest makes the source replayable. Generated cache, MP4 and standalone HTML are not committed to Git. Source PNGs and rendered JPEGs are small and reproducible.

## Review
Candidate only, not an approved public catalog entry. The full video and offline explorer are private review deliverables until released.
