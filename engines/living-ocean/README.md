# Living Ocean — observed and reconstructed PACE AVW

Living Ocean maps **actual numeric apparent visible wavelength (AVW)** from NASA's PACE Ocean Color Instrument. The default smooth view is a labeled **PACE-based reconstruction**; an Observed switch shows the original native composites. No values are inferred from a rendered MP4.

![Living Ocean numeric AVW globe](assets/preview.jpg)

## Run the local demo

From this directory, with Node 20+ and Python 3.9+:

```powershell
python -m pip install -r requirements.txt
npm install
npm run prepare
npm run reconstruct
npm run native
npm run dev
```

Open the Local URL printed by Vite. The numeric atlases and validation report are generated under `public/data/` and are ignored by Git. `npm run native` fetches NASA's **full 8640×4320, 4 km mapped AVW grid** for every period as eight 2160×2160 numeric tiles, rasterizes Natural Earth 1:10m land, and builds native-grid reconstructed tiles. The original NASA AVW is preserved in the Observed view. Native-quality texture detail appears when desktop playback is paused; the lighter grid keeps continuous playback responsive. Video export uses the native tiles by default. Run `npm run build` to make a static production build in `dist/` after data preparation finishes.

To refresh from NASA's current catalog:

```powershell
npm run refresh
npm run reconstruct
npm run native
npm run build
```

For a faster first download or QA, run `python prepare_real.py --limit 8`. The full command fetches every cataloged 8-day period. Failed requests are reported rather than assigned guessed values. Cached source TIFFs are under `output/real-cache/`; rerunning preparation reuses them.

## What the data means

The source is [NASA Earthdata GIS's public PACE AVW image service](https://gis.earthdata.nasa.gov/portal/home/item.html?id=26e97ad918144076846924e9f2c20142), a time-enabled, one-band float32 raster backed by PACE OCI Level-3 mapped AOP NetCDF files. The manifest records each source file name, service raster ID, 8-day start/end dates, valid coverage, observed range, and a checksum for the prepared binary. The catalog currently offers 118 periods from March 5, 2024 through September 29, 2026; preparation discovers the current range rather than hardcoding it.

The [NASA mapped product](https://nasa.github.io/oceandata-notebooks/notebooks/oci/oci_file_structure.html) has **8640×4320 cells at about 4 km**. This is the highest-resolution ready-made *global mapped* PACE AVW product; ~1 km Level-2 data are individual orbital swaths and would require a separate global compositing pipeline. For responsive continuous playback, the app also retains a **1024×512 nearest-neighbor sample**. Both grids encode AVW as little-endian unsigned 16-bit integers in **0.1 nm** increments. A paused desktop view loads the native 4 km tiles; mobile and playing views use the lighter atlas. The globe buffers a small number of tiles and disposes old GPU textures.

The native reconstruction preserves the ~32-day average of valid **4 km PACE AVW samples** at their original grid cells. Where that window has no observation, it uses the coarser PACE-derived reconstruction as an explicitly marked estimate; these filled areas do **not** gain 4 km scientific detail. The high bit of each native reconstructed value marks an estimate, and click readouts identify it. Land at this display scale comes from [Natural Earth 1:10m land](https://www.naturalearthdata.com/about/terms-of-use/). A source tile was checked against the earlier 1024×512 sample at shared cell centers: valid AVW values and missing-data status matched exactly.

The **Observed** view shows native NASA 8-day composites. Dark ocean means no valid AVW for that period. The **Reconstructed** view averages available values from four trailing 8-day composites (~32 days), preserving those window means where they exist. It estimates missing cells with iterative rank-8 low-rank space-time completion on a 256×128 grid, upsamples the field, and adds a locally smoothed residual from the available numeric AVW. This follows the general space-time low-rank approach used in [peer-reviewed ocean-color gap-filling research](https://repository.library.noaa.gov/view/noaa/66284/noaa_66284_DS1.pdf); it is this project's own implementation and validation. This is a derived visualization estimate, **not a NASA Level-4 product** and not the exact 30-day rolling average shown by [NASA SVS 5690](https://svs.gsfc.nasa.gov/5690/). The 8-day AVW composites are averaged directly; the result is not equivalent to compositing the underlying hyperspectral reflectance before deriving AVW.

Reconstruction covers **~90% of the ocean grid** where at least one PACE AVW sample occurs anywhere in the current record. The remaining ocean cells have no PACE AVW support and stay gray, as does land. Some of those cells are in polar or persistently ice-covered regions; the app does not claim to map ocean color through ice or polar darkness. The gray land shape comes from [Natural Earth 1:110m land](https://www.naturalearthdata.com/about/terms-of-use/). The fixed display palette runs from 450 to 500 nm and clips values outside that interval; click readouts retain the numeric AVW. Color changes can reflect phytoplankton and other optically active constituents. AVW is not a direct phytoplankton concentration measurement or a true-color photograph.

The source flag alongside each reconstructed frame records `1` where the ~32-day window contains valid PACE AVW and `2` where the field was estimated. A click identifies the source category. The low-rank reconstruction fits the **entire available archive**, so early dates can use observations acquired later. It is a retrospective atlas, not a real-time reconstruction. Playback blends adjacent reconstructed fields in time; intermediate dates are **visual interpolation**, not additional satellite observations. The estimate can be less reliable in persistent gaps, along coasts, and in rapidly changing blooms. It has no per-pixel calibrated uncertainty.

### Validation

`npm run reconstruct` writes [`validation.json`](public/data/reconstructed/validation.json) with reproducible blocked holdouts. In the current source archive, withholding 24 regions of 32×32 display pixels for 12 consecutive 8-day periods and assessing their two middle dates gives **4.60 nm mean absolute error**, **−0.98 nm bias**, and **9.80 nm 90th-percentile absolute error** against 37,754 available window-composite pixels. This evaluates the *lighter* visualization grid against withheld PACE composites, not the native-grid fill or independent in-water measurements. A separate 256×128 low-rank blocked holdout has **2.53 nm mean absolute error** versus **4.10 nm** for a static location mean. Exact numbers can change after refreshing the NASA archive; rerun validation and consult the generated report.

NASA's [OCI file structure guide](https://nasa.github.io/oceandata-notebooks/notebooks/oci/oci_file_structure.html) describes the `avw` variable in nanometers and the Level-3 mapped AOP product. For precise analysis, download the full-resolution NetCDF and honor its quality information; this app is a sampled visualization.

## Controls

Playback begins after the first numeric grid loads. The Reconstructed view is the smooth default; switch to Observed to inspect native 8-day data and missing pixels. Pause on a desktop or seek to a date to load the full 4 km tiled texture. Use the timeline to scrub between periods. Settings provide period-range selection, loop, independent slow globe rotation, and reset. The bottom bar also offers play/pause, speed, camera presets, globe/map view, screenshot, and cinematic mode. Drag to rotate, scroll to zoom, and click the ocean for a numeric AVW sample with provenance. Space toggles playback; Escape exits cinematic mode.

## Deterministic export

The export command loads the native 4 km reconstructed tiles, blends adjacent dates for smooth playback, waits for each frame to render, then encodes an H.264 MP4 with FFmpeg. It includes source, date, reconstruction label, and a fixed color scale within safe margins. Use `--quality fast` if you want a quick 1024×512 texture export.

```powershell
npm run export -- --format landscape --duration 30 --camera fixed --output output/living-ocean-real-1080p.mp4
npm run export -- --format portrait --duration 30 --camera orbit --region Pacific --output output/living-ocean-real-portrait.mp4
npm run export -- --format 4k --duration 30 --camera fixed --output output/living-ocean-real-4k.mp4
```

Optional flags: `--fps 30`, `--from 2024-03-05`, `--to 2026-09-29`, `--region Atlantic|Pacific|Indian|Southern`, `--quality native|fast`, and `--keep-stills`. The first and last dates must match available composite boundaries. On Windows, the exporter uses installed Chrome or Edge; elsewhere run `npx playwright install chromium` if needed. Temporary PNG stills and finished MP4s go under ignored `output/`.

## Deployment and provenance

After `npm run prepare`, `npm run reconstruct`, `npm run native`, and `npm run build`, serve `dist/` as a static site. The generated `public/data/` atlases are copied into the build. The full native observed and reconstructed archives occupy roughly **18 GB** before build duplication; plan hosting and transfer capacity accordingly. No browser request goes to NASA during playback. The prepared data are intentionally omitted from Git and can be regenerated with the commands above.

Original code is MIT licensed under the repository [license](../../LICENSE). NASA PACE data and Natural Earth geography retain their own terms and credits. The display color palette is a visualization choice; the stored binary grids contain numerical AVW samples, not colors.
