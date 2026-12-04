# Ocean in Motion

A two-mode public-facing ocean-current portal. **NASA Cinema** plays [NASA SVS Perpetual Ocean 2](https://svs.gsfc.nasa.gov/5505/) rendered media. **Data Explorer** animates this project's GPU particles through actual ECCO2 Cube92 velocity grids. The two modes show different years and different dimensionality.

## Run locally

From the repository root, with Node 20+ and Python 3.11:

```powershell
npm install
py -3.11 -m pip install -r engines/ocean-currents/pipeline/requirements.txt
py -3.11 engines/ocean-in-motion/pipeline/nasa_media.py --verify-media --ingest-global
py -3.11 engines/ocean-in-motion/pipeline/stage_pace.py
npm run dev:ocean-in-motion
```

Open the Local URL from Vite. `--ingest-global` downloads only NASA's 75 MB, 2048×1024 accelerated globe movie into ignored `static/nasa/`. The 70 regional 4096×2048 movies stay at NASA and load only when selected. Optionally run `py -3.11 engines/ocean-in-motion/pipeline/nasa_media.py --ingest-id level1_A_1` to cache that one regional movie under ignored `static/nasa/regions/`; set `VITE_NASA_REGIONAL_BASE_URL` to the published folder containing it. Do **not** download NASA's multi-terabyte frame archive. The prepared Data Explorer files contain 85 real global ECCO2 dates from July 2007 to July 2008 at the native 1440×720 quarter-degree resolution. The staged PACE numeric atlases add about 296 MB. Source NetCDF files stay in ignored `.local/`.

Build the static site with `npm run build:ocean-in-motion`. It writes `dist/ocean-in-motion/`; the locally ingested global movie is copied into this build. Put that directory on any static host. The host must serve MP4 with byte ranges for seeking, `.f16g`, `.q12g`, and `.q8g` as binary without recompression, WebP images, and JSON. Set suitable cache headers on versioned files. A separate data or media CDN must permit browser `GET` from the frontend origin. See `.env.example` for build-time URLs. Keep large media outside Git and publish it through object storage or a CDN, not a short-lived serverless proxy.

NASA currently sends `Access-Control-Allow-Origin: https://tempo.multiverse.music` on the global MP4 and all 70 picker movies. A browser video element can play an original regional file directly, as tested, but that CORS policy prevents a normal cross-origin WebGL video texture or canvas export. The ingestion script is therefore required for the globe film unless a CDN hosts it with the correct CORS policy. The regional player uses the original NASA URL unless a regional CDN base is configured, and preserves its 2:1 aspect ratio. It does not render regional footage on the globe, since the picker provides no verified geographic bounds. PNG and WebM capture are available for same-origin globe and Data Explorer canvases; regional movie capture is disabled. PNG stills render at up to twice the live pixel ratio, capped at 4096 pixels on the longest side and the device's texture limit. The export notice reports the actual dimensions. For larger, deterministic offline video, use the existing [frame exporter](../ocean-currents/README.md#capture-and-export) with an appropriately prepared period and FFmpeg.

## Provenance and the exact product limit

NASA's [visualization page](https://svs.gsfc.nasa.gov/5425/) and [equirectangular media page](https://svs.gsfc.nasa.gov/5505/) describe the **2021–2023 ECCO2** input and depth-aware rendered particles. The [ECCO product guide](https://ecco-group.org/products.htm) lists ECCO Cube92 through 2023 on its native 18–30 km cube-sphere grid. The public [NASA NAS quarter-degree Cube92 archive readme](https://data.nas.nasa.gov/ecco/cs_510/readme.txt), however, explicitly ends at **2019-03-31**. A range request for `UVEL.1440x720x50.20221113.nc` returned HTTP 500 on November 23, 2026; the exact 2021–2023 film input files and their native-grid rotation metadata were not found in this public regular-grid archive. This project does not claim to reproduce NASA's film.

Data Explorer uses an **older, accessible product from the same ECCO2 Cube92 family**: the NASA NAS quarter-degree, 1440×720, latitude/longitude output. Its readme states that native vectors are already rotated to geographic east/north in this derivative. It supplies 3-day mean UVEL and VVEL in m/s, THETA in °C, and 50 depth levels. This portal uses only the top layer centered at **5 m**, with **horizontal** motion. Salinity and vertical velocity were not prepared, so there are no salinity or volumetric motion controls. The frontend does not substitute ECCO V4 or procedural flow. The 2007–2008 dates must never be interpreted as aligned with NASA's 2021–2023 film.

The general [ECCO citation guidance](https://ecco-group.org/products.htm) requires the product and associated reference. Cite: ECCO Consortium, *ECCO2 Cube92*, dataset accessed November 23, 2026 from [NASA NAS](https://data.nas.nasa.gov/ecco/cs_510/), together with the product's scientific reference. NASA Cinema media credit: **NASA's Scientific Visualization Studio**. The viewer, interface, and Data Explorer particle renderer are this project's own code.

## PACE ocean color layer

The optional surface layer uses real numeric apparent visible wavelength (AVW) from the adjacent [Living Ocean PACE project](../living-ocean/README.md). It offers 118 NASA OCI Level-3 mapped 8-day periods from March 2024 through September 2026. **Observed** shows sampled AVW and its gaps. **Reconstructed** uses a trailing four-composite window and labeled PACE-derived estimates where that window has no observation. It is a visualization reconstruction, not a NASA Level-4 product. The 450–500 nm palette affects display only; clicking the ocean reports the numeric AVW value and whether it is observed or estimated.

PACE appears with OSCAR on matching dates. The current timeline selects the PACE 8-day composite containing its date; seeking or playing currents changes both layers together. **Reconstructed · smooth** synthesizes in-between days by interpolating two adjacent PACE-based reconstructions over their full 8-day interval. The globe blends their 1024×512 display atlases, and clicking reports the matching numeric AVW interpolation. These are temporal estimates, not new NASA observations; changes within an 8-day interval cannot be recovered from these composites. **Reconstructed · 8-day** holds the same reconstructed composite for direct comparison, and **Observed only** holds the original observed composite. ECCO2 covers 2007–2008 and has no simultaneous PACE observations, so its view does not show the PACE overlay. PACE does not alter particle velocity. Paused **native 4 km detail** reads eight tiles from the 8640×4320 mapped AVW grid for the selected discrete period. Showing native detail pauses the current timeline; resuming playback returns to the fast atlas.

## Recent NASA OSCAR currents

The Data Explorer dataset selector preserves ECCO2 2007–2008 and adds [NASA PO.DAAC OSCAR v2 near-real-time currents](https://podaac.jpl.nasa.gov/dataset/oscar_l4_oc_nrt_v2.0). OSCAR supplies daily eastward and northward total mixed-layer currents on a native 0.25° global grid, averaged over the top 30 m. The backdrop and particles use the same numeric velocity fields. The dropdown enables after a verified manifest is staged. With OSCAR selected, the current timeline automatically selects the matching PACE period. PACE color never drives particle motion. OSCAR has no temperature field, so the Temperature color choice is disabled for this dataset.

OSCAR is NASA funded and hosted, but its source metadata cites Copernicus altimetry and winds among its inputs. This pipeline uses NASA Earthdata access and does not require a Copernicus account. The default import is daily June 1–September 29, 2026, overlapping PACE. `--start` and `--end` extend the period. A free NASA Earthdata login in the user's `.netrc` is needed for downloads; keep credentials outside the repository and command arguments.

```powershell
py -3.11 -m venv .local/oscar-venv
.local/oscar-venv/Scripts/python.exe -m pip install numpy requests xarray h5netcdf
.local/oscar-venv/Scripts/python.exe engines/ocean-in-motion/pipeline/oscar.py
py -3.11 engines/ocean-in-motion/pipeline/stage_oscar.py
npm run build:ocean-in-motion
```

The importer resolves official daily granules through NASA CMR, checks the collection, date, coordinates, grid, and valid ocean cells, and prepares float16 gzip fields with SHA-256 checksums. The staging step then packs U/V and the ocean mask into 12-bit velocity fields (`.q12g`) on the same 0.25° grid. The maximum quantization error before GPU float16 conversion is 0.00123 m/s. For 4- and 7-day-per-second playback, `make_fast_oscar.py` creates an 8-day sampled preview with the same spatial grid and 8-bit velocities (`.q8g`). It visually interpolates between 16 real dates; velocity error relative to the daily browser fields is at most 0.021 m/s. The fast archive is about 8.6 MB versus 195 MB for all daily fields. Raw NetCDF downloads stay in ignored `.local/oscar-downloads/`; staged files are in `static/data/oscar/`. Refresh the portal after staging to enable the dropdown. The 0.25° source grid limits the physical detail even though the backdrop is shaded at screen resolution.

`pipeline/stage_pace.py` copies the observed, reconstructed, and provenance atlases from `engines/living-ocean/public/data/` into the portal's `static/pace/` and renders compact WebP display atlases from those numeric fields. Smooth mode preloads the next two 8-day images and blends the adjacent reconstructions over the full interval with a smoothstep weight. Clicked AVW values use the same temporal weight on the original numeric grids; a pixel with only one available endpoint keeps that estimate. To regenerate the numeric fields first, run `npm run prepare` and `npm run reconstruct` in `engines/living-ocean/` as described in its README. Local Vite development serves native tiles on demand from that project's existing 18 GB archive. For a deployed site, set `VITE_PACE_NATIVE_BASE_URL` to a host folder containing the native `observed/` and `reconstructed/` trees before building. Without it, the sampled PACE layer remains fully functional and the native-detail button is hidden. The native archive can also be copied to `dist/ocean-in-motion/pace-native/` and the base set to `./pace-native/` for a self-contained deployment, at the cost of roughly 18 GB extra assets.

## Rebuild the global real-data series

The existing [scientific pipeline](../ocean-currents/README.md#prepare-a-year-of-playback) performs HTTP-range surface extraction, coordinate/unit checks, mask preservation, geographic vector verification, float-grid export, source-derived flow-map generation, and half-float gzip packing. It avoids downloading the full 50-level files. Run from the repository root:

```powershell
py -3.11 engines/ocean-currents/pipeline/select_nas_period.py --start 2007-07-24 --end 2008-07-24 --output .local/portal-catalog
py -3.11 engines/ocean-currents/pipeline/nas_surface.py --files .local/portal-catalog/ecco2-period-urls.json --output .local/ecco2-surface --workers 4
py -3.11 engines/ocean-currents/pipeline/prepare.py --inputs .local/portal-catalog/ecco2-period-inputs.json --output output/portal-raw
py -3.11 engines/ocean-currents/pipeline/pack_site.py --data output/portal-raw --output output/portal-packed --numeric-only
py -3.11 engines/ocean-in-motion/pipeline/stage_global.py --source output/portal-packed --target engines/ocean-in-motion/static/data
py -3.11 engines/ocean-in-motion/pipeline/land_basemap.py
py -3.11 engines/ocean-in-motion/pipeline/coastline.py --target engines/ocean-in-motion/static/land-detail.png
```

`static/data/manifest.json` records actual dates, grid coordinates, source granules, variable attributes, missing intervals, encoding, and SHA-256 checksums. The browser grid uses the original 1440×720 quarter-degree U/V/T values, packed as float16 gzip without spatial resampling. The original float32 values remain in the local raw output. The 3-day source times are midpoints. Playback interpolates between the nearest available dates across 29 missing intervals, keeping the timeline continuous and labeling those spans as estimates. The interpolated fields are visual estimates, not new observations. Particle movement uses RK2, converts m/s into geographic degrees with latitude dependence, wraps longitude globally, and resets deterministic particles and trail history when a date is sought. Respawn breaks the previous trail. The portal offers up to 524k moving particles on desktop and 65k on narrow screens. Dense settings retain up to 65k full trails, with 12 or 8 history segments across the selected 12, 24, or 48 model-hour duration; lower settings use 24 segments. This bounds GPU memory and trail draw cost while preserving the particle count. GPU respawns use a deterministic integer hash to keep tracers dispersed after many model days. Visual density and color do not change velocity or source resolution. The live backdrop shades each screen pixel from the interpolated numeric velocity and temperature fields; a short velocity-aligned texture adds illustrative streaks, not additional measured detail. No prerendered current backdrop images are requested. The separate land basemap uses [NASA SVS Blue Marble 8K imagery](https://svs.gsfc.nasa.gov/4439/) with transparent ocean; a 4K variant serves lower-memory devices. [Natural Earth 1:10m land polygons](https://www.naturalearthdata.com/downloads/10m-physical-vectors/10m-land/) remain as a flat fallback. The camera can follow five global regions while all ocean particles remain active. The year can loop.

Run `py -3.11 -m pytest -q tests/test_ocean_currents.py tests/test_ocean_in_motion.py` for scientific encoding, masks, media-manifest integrity, and the bundled time series. Browser QA should check a known coastline in the NASA globe, regional aspect ratio and seek, model playback and date seek, mobile settings, and same-origin image capture. The globe's first load can be slower on mobile because the local NASA film is 75 MB; regional clips can be hundreds of MB to more than 1 GB and depend on the visitor's connection and device codec limits.

## Media manifest

`pipeline/nasa_media.py --verify-media` parses the [original picker HTML](https://svs.gsfc.nasa.gov/vis/a000000/a005500/a005505/PCT_flow_map_ALL_noLabels_beauty.html), confirms all 70 movie links with HTTP range requests, records file size and the observed CORS header, and crops small previews from the picker's own PNG maps. The manifest records the picker asset ID, actual URL, NASA-stated 4096×2048 dimensions, preview source, source page, and credit. Footprints, projection of the cropped movies, and exact clip-to-model time mappings remain unset because NASA's picker does not provide them. `--ingest-global` is the only option that downloads a movie. Re-run the script when NASA changes the picker.
