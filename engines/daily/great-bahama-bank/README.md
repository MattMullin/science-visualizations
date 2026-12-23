# ICESat-2 Bathymetry Explorer

Open **index.html** in a current browser, or serve this directory to preview the mobile layout. The app reads only local assets. No sign-in is needed for the map, exports or video.

```powershell
python -m http.server 8796 --bind 127.0.0.1
```

Visit [the local viewer](http://127.0.0.1:8796/). Tap a colored return or use the track picker. Drag on the plot or use the arrow keys to inspect a real observation. Expand the profile for horizontal zoom centered on the current observation. The information button beside Water depth opens the measurement details. The layer control can hide the satellite image, labels, grid or other tracks. Use the navigation menu on a phone to access downloads and the code.

## What the measurements mean

The snapshot covers 23–25° N and 79–77° W. The [CMR query](https://cmr.earthdata.nasa.gov/search/granules.json?short_name=ATL24&version=003&bounding_box=-79,23,-77,25&page_size=100) returned 492 granule footprints on 23 December 2026 UTC. This is a curated sample of the first orbital cycle. Eleven exact HDF5 names are pinned in `extract.py`. For geographic coverage at mobile scale, the same right beam, GT1R, was examined on each pass. RGT 0606 yielded no GT1R photons in the box. The other ten passes span 18 October through 23 December 2018. Each pass captures a different time and tide.

* The first candidate, `ATL24_20181018202112_03090101_007_01_003_01.h5`, contained 84,186 GT1R photons labeled as bathymetry in the box. Four lacked usable heights. The explorer includes 2,397 of its 84,182 usable returns.
* We required class 40, finite fields, a positive instantaneous depth, nonnegative uncertainty values and a confidence in [0, 1]. Of 1,922,358 in-box class 40 photons on GT1R, 1,920,642 passed. A class label is an algorithmic detection. Sparse returns, especially near deep water or land, may be false detections. **Do not use for navigation.**
* For each occupied 40 m bin of `x_atc`, the script sorts detections by depth and takes the lower median observation. Ties use the smaller `index_ph`. No positions or elevations are averaged. The 31,296 plotted and downloadable measurements include 307 with nonzero `quality_ph`. No interpolation, gap filling, continuous depth raster or bathymetry estimated from imagery is used. At wide scales, neighboring marks can overlap within a pixel.
* The profile uses the paired ATL24 sea surface estimate (`surface_h`) and refraction-corrected seafloor elevation (`ortho_h`) of each selected photon, in metres relative to the EGM2008 geoid. Only bottom detections are plotted. Their difference, surface minus bottom, is instantaneous water depth. No tide normalization was applied. The independently classified class 41 surface photons are omitted.
* The profile runs in acquisition order. Distance is the difference in `x_atc` from the first displayed return for that pass, converted to km. The map uses a local equirectangular projection at 24° N, with an approximate scale bar.
* Imagery is [NASA EOSDIS GIBS](https://www.earthdata.nasa.gov/data/tools/gibs) Terra MODIS corrected reflectance true color, 25 January 2022. See `manifest.json` for the WMS request, bounding box and checksum. The image extends beyond the measurement crop to give geographic context. Map colors do not encode water depth.

## Files and precision

| File | Use |
| --- | --- |
| index.html, style.css, app.js | Standalone interface, canvas rendering and controls |
| tracks.js | Gzip-compressed integer arrays encoded in base64, including each original source name |
| bank.jpg, inter.woff2 | Satellite backdrop and Inter variable font. See Inter-LICENSE.txt |
| returns.csv | The entire displayed sample. A single track can also be exported from the viewer |
| manifest.json | Search metadata, sources, counts, exclusions, data links, hashes, field order and integer scales |
| extract.py, verify.py | Rebuild and validate the snapshot |
| reveal.mp4, render.mjs | Silent 12 s vertical reveal and its renderer |
| test-ui.mjs | Chrome interaction tests for desktop and mobile layouts |

CSV granule, beam and `index_ph` identify each return. The index is zero-based in the corresponding ATL03 beam. No separate ATL03 granule was fetched. `lon_ph` and `lat_ph` are in decimal degrees (six places). `x_atc` is in metres (two places). Elevations, `depth_m`, `sigma_tvu` and `sigma_thu` are in metres (three places). The CSV depth is the difference of the rounded elevations. The readout rounds independently to centimetres. `sigma_tvu` and `sigma_thu` describe total vertical and horizontal uncertainty for the bottom photon. The vertical value is not a propagated interval for the difference between heights. Confidence is the ensemble classification score (four decimal places). `quality_ph` is the original photon quality code, with 0 nominal. `night_flag` is 1 for a solar elevation below 5°. See the [ATL24 V003 guide](https://nsidc.org/sites/default/files/documents/user-guide/atl24-v003-userguide.pdf).

## Rebuild from NASA

Use Python 3.9–3.12 with the pinned dependencies. Configure Earthdata Login for NSIDC and a private user-level netrc entry for `urs.earthdata.nasa.gov` as described by [NASA Earthdata](https://urs.earthdata.nasa.gov/documentation/for_users/data_access/python). Keep credentials outside the repository and outside any served directory. Requests uses the login entry when redirected by NASA. The manifest retains only canonical HTTPS links. Never put a signed URL or credential in a public file.

Run these commands from this directory. The default private cache is `~/.cache/atl24-bahamas`. Allow about 5 GB for the eleven original files. Pass an existing private directory with `--cache` to reuse local HDF5 files. To keep this snapshot unchanged, use `--out` with a separate directory. The script reuses an existing bank.jpg in the output directory.

```powershell
python -m pip install -r requirements.txt
python extract.py
python verify.py --cache "$HOME/.cache/atl24-bahamas"
```

Running `python verify.py` alone checks hashes, field values, sample counts, distance ordering, crop bounds and depths without the source files. With the cache, verification also looks up every original photon by index and checks all of its exported fields and class. CMR hit counts and the access date can change on later runs.

## Video and browser checks

The repository root already declares Playwright and ffmpeg-static. In a standalone copy, install the dependencies with `npm install --no-save playwright ffmpeg-static`. Use Node.js 20+ and Chrome. Set BROWSER_CHANNEL to another installed Playwright channel if needed.

```powershell
node test-ui.mjs
node render.mjs
```

The renderer steps the viewer through 288 frames at 24 fps. After the full-track reveal it zooms into the first 64 km of 0309 and follows actual samples. The output is a silent 1080 × 1920 H.264 MP4. The repository ignores MP4s. The movie is generated separately.

## Data citation

Magruder, L. A., Parrish, C. E., Perry, J., Swinski, J. P., Holwill, M., To, A., & Kief, K. (2026). [ATLAS/ICESat-2 L3A Along Track Coastal and Nearshore Bathymetry (ATL24, Version 3)](https://doi.org/10.5067/ATLAS/ATL24.003) [Data set]. Boulder, Colorado USA. NASA National Snow and Ice Data Center Distributed Active Archive Center. Accessed 23 December 2026 UTC. Subset and sampling as described above.
