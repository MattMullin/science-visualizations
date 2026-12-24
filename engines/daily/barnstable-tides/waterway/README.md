# Barnstable Tides

Open either generated tide file in a WebGL 2 browser. The map opens on the main harbor. Select Full harbor to see the whole extent. Tap a tide, drag the chart, or play one day in 30 seconds. Now resumes the time in Barnstable. The full file includes 1, 2, 4 and 8 m grid levels. The compact file includes 4 and 8 m levels. The separate Full Waterway viewer provides a vertical scale control and an illustrative water opacity slider.

## Scorton Creek in East Sandwich

Select **Scorton Creek** or open the file with #scorton. The previous marsh layer stopped inland of this inlet. A local observer reports that water persists even at the lowest tides. To show that connection, scorton.py traces a continuous channel between Cape Cod Bay and the Route 6A crossing, using only valid cells below −0.30 m NAVD88 in the 4 m overview. It prefers deeper ground and water detected on both 2023 and 2025 NAIP dates. Of 1,409 trace cells on the 2 m display grid, 1,340 match that image test. The two images do not establish the full range of tidal conditions.

The display smooths the trace, tapers its width near banks and checks connectivity after eroding two display cells from each side. Neither the 2018 survey nor the 16 m replay has been altered. Local water level, exact wetted width, discharge, speed, slack and reversal times remain unknown. The tide clock still references Beach Point or the selected Town Pier observation. The ripples illustrate tidal exchange. For historical context see the [Massachusetts Estuaries Project Scorton Creek report](https://www.mass.gov/doc/scorton-creek-estuarine-system-sandwich-ma-2015/download).

Run `node test-scorton.mjs` for the compact edition and add `--full` for the full edition. The offline test previews the lowest saved Beach Point event in 2025–29, on March 31, 2029 at 11:09 UTC (−0.612 m MLLW), then checks the layer switch, high water and replay on two viewport sizes.

After testing both versions, run `python check-scorton.py` to verify a connected blue water path in the rendered screenshots. The same low tide with mapped channels turned off serves as a negative control.

## Great Marshes tidal creeks

Select **Marsh channels** or use the #creeks fragment. Under About, switch **Show mapped channel water** off to see what the elevation models alone resolve. The overlay is enabled by default in Now, preview and replay. A black gap in the original 2018 DEM often represents a water surface with no bottom return. The surface layer never inserts terrain or supplies synthetic bathymetry to the solver.

The classification uses four [USDA NAIP](https://planetarycomputer.microsoft.com/dataset/naip) quadrangles on each of August 22, 2023 and July 4, 2025. The native image spacings are 30 cm and 60 cm. Both use 2.4 m overviews registered to a 2 m display grid. See aerial.json for the eight public COG URLs, source transforms and hashes. Vegetation and open water differ in green and near-infrared brightness. The classifier uses a normalized green versus near-infrared difference of at least 0.13 in 2023 and 0.11 in 2025, with limited edge tolerance and connectivity tests described in creeks.py. In a 4.0 × 2.3 km western check area, both dates passed that test in 96,543 of 101,036 two-metre display cells within selected enclosed gaps of the 4 m DEM overview. Adjacent display cells are correlated. This is a surface cross-check, not an estimate of the fraction of time that creeks hold water.

Channel corridors use both dates plus nearby mapped banks. Enclosed gaps can receive a small display margin on missing mesh triangles so coarse tiles do not leave black fringes. A flat outside a creek corridor needs repeated aerial and low-tide Sentinel evidence to receive the supplemental teal tint. Neither source proves continuous submergence. The surface can be wider than the true low-water channel. NoData remains in the downloadable survey and in the solver. The map reports an unknown bed over mapped gaps. The historical image side of the swipe remains satellite imagery.

Subtle ripples follow shortest paths through the western mask, reversing with the sign of the tide change. Timing uses the displayed prediction or the modeled main harbor curve. Motion is illustrative and has no measured velocity or branch-specific timing. Turn the layer off for a direct comparison. Calculating real currents through these gaps requires channel cross sections and synchronized field observations.

Both HTML editions and the archive contain the computed mask. To regenerate it from the original COGs, install the usual dependencies and requests, then run the commands below after flats.py. Internet access is required to retrieve the imagery. Signed access URLs are transient and excluded from the archive.

```sh
python -m pip install requests
python aerial.py
python creeks.py
python tidal.py --lite
node test-creeks.mjs
```

## Experimental flow replay

Choose **Flow replay** to scrub a fixed simulation of December 24, 2026 in Eastern Standard Time. The optional #flow fragment opens the same mode. Press Play for a full day in roughly 35 seconds. The three curves show simulated water-surface elevation in feet NAVD88. Tap a name to move to that area. The headline always shows the main channel. Back to Now restores the ordinary tide viewer, which remains a separate estimate.

### Numerical model

This independent GPU solver uses two-dimensional depth-averaged shallow-water equations with gravity 9.80665 m/s² and Manning drag. It is distinct from OpenFOAM and from the RMA-2 study. A first-order finite volume step uses hydrostatic reconstruction following [Audusse et al.](https://publications.imp.fu-berlin.de/478/1/file_2004_siam.pdf), local Lax–Friedrichs interface flux, and a semi-implicit drag update. Unit discharges point east and south. The step is 0.4 s on a 16 m grid (1280 × 448). Dry cells suppress momentum below 1 mm. The model checks the Courant sum, negative depths and nonfinite levels. Over 666,000 updates the largest sampled volume balance residual was 0.092% of initial water volume, after accounting for boundary exchange. A one-hour still-water check on a 32 m grid held surface elevation to within 0.1 mm.

The grid averages 4 m overview cells only where all source samples are valid. Missing cells and the outermost ring act as walls. Depth is initialized to the boundary elevation on connected terrain and zero elsewhere. A prescribed elevation reservoir occupies submerged cells deeper than −2.5 m NAVD88 along the northern survey edge and upper sides in the first 1500 m. Its momentum is reset to zero. This simplified boundary can reflect waves. Its forcing uses the Beach Point prediction referenced to NAVD88 as an offshore proxy, interpolated from one-minute samples. No observations or satellite classes force the simulation. The model starts December 22 at 03:00 UTC with a 50-hour lead-in. The final day begins December 24 at 05:00 UTC. Output is saved at 5-minute intervals in 289 maps quantized in 0.02 m steps. Dry and missing model cells have code 0. Other values give (code − 126) × 0.02 m NAVD88. The viewer clips each surface to the finer terrain and shades likely wet flats separately.

Friction values follow the ranges in the [2017 Massachusetts Estuaries Project, Table V-6](https://www.mass.gov/doc/barnstable-and-dennis-ma-june-2017/download#page=141). An approximate rule assigns 0.020 to open water, 0.030 to creek zones, and 0.050 or 0.070 to elevated marsh zones. The exact spatial rules are in flow.py. They are not mapped vegetation measurements. The model omits wind setup, pressure, surge, freshwater, infiltration, culverts, wave runup, explicit turbulent viscosity, bed evolution and Coriolis. NoData and averaging can close narrow flow paths. The gauge input, satellite mask and simplified pool rule have no effect on the computed stage fields.

### Field comparison

The independent mean-tide tests use a 745-minute sinusoid from −4.9 to +5.1 ft NAVD88 based on the study's mean low and high values. The table compares the last complete cycle against the study's 2015 record (Tables V-1 through V-3). The lag is the phase of the fundamental harmonic relative to the simulated bay channel. It differs from the clock time of the minimum. Sensor coordinates were not reproduced exactly. Samples come from nearby channel areas, snapping to deep cells within a fixed search radius. The sampling choices are recorded by run in report.json. This is a plausibility check across different years and forcing conditions, not a calibration or a prediction of error for one particular tide.

| Case | Main low, ft NAVD | Bass Hole low, ft NAVD | Main lag, min | Bass Hole lag, min |
|---|---:|---:|---:|---:|
| 2015 field summary | −4.90 | −1.90 | 18.0 | 47.1 |
| 32 m | −4.62 | +0.12 | 24.7 | 45.3 |
| 16 m | −4.72 | −0.34 | 23.5 | 47.8 |
| 8 m | −4.67 | −0.47 | 27.2 | 46.4 |

The 16 m run overestimates Bass Hole mean low by about 1.56 ft. The 8 m run also retains excess water. No offset was added to disguise that discrepancy. Stronger validation needs synchronized stage records, updated creek cross sections and better treatment of narrow passages. This experiment is unsuitable for boating or flood planning.

### Reproduce the flow calculations

The supplied output is ready to view without a GPU solver. To rerun it, install the listed Python dependencies and use an OpenGL 4.3 compute-capable driver. The tested renderer was an NVIDIA GeForce RTX 2080 Ti. The supplied 4 m tiles suffice for all four experiments. Numerical rounding may differ by GPU.

```sh
python boundary.py
python flow.py --mode rest --dx 32 --summary-only
python flow.py --mode mean --dx 32 --summary-only
python flow.py --mode mean --dx 16 --summary-only
python flow.py --mode mean --dx 8 --cycles 2 --summary-only
python flow.py --mode dec24 --dx 16
python check-flow.py
python tidal.py --lite
node test-replay.mjs
```

## Method for Now and tide previews

- [NOAA CO-OPS Beach Point, station 8447335](https://tidesandcurrents.noaa.gov/noaatidepredictions.html?id=8447335) supplies high and low predictions relative to mean lower low water. These are astronomical predictions. The [subordinate station offsets](https://api.tidesandcurrents.noaa.gov/mdapi/prod/webapi/stations/8447335/tidepredoffsets.json) specify Boston 8443970 as the reference, with high and low delays of 11 and 30 minutes and unity height ratios. The app interpolates each half-cycle using the normalized shape of Boston’s six-minute predicted curve, aligned to the published local high and low times and heights. This interpolation is an estimate made by the app. The clock runs in America/New_York, using GMT internally.
- The app checks NOAA when opened, hourly, and on reconnect. Now updates every 15 seconds. A local copy of NOAA’s GMT event predictions covers 2025 through 2029. Offline, the app uses half-cosine interpolation between those events. No curve is extrapolated beyond the available paired predictions.
- NOAA VDatum at Beach Point (41.7217° N, 70.285° W) gives 0 m MLLW = −1.732 m NAVD88, with reported uncertainty 0.117 m. See datum.json for the exact request parameters and result. The displayed tide in feet is relative to MLLW, while terrain readouts in metres use NAVD88.
- [USACE NCMP East Coast 2018](https://www.fisheries.noaa.gov/inport/item/55882/full-list) via NOAA Digital Coast provides 1 m topobathymetric DEMs. The state survey spanned 9 May through 27 August. The cropped rectangle is 20,480 by 7,168 m in NAD83(2011) UTM 19N. The DEM preserves missing coverage. Lower resolution blocks require all source cells to be valid. Each terrain tile overlaps its neighbor by one sample. The manifest lists the 135 source rasters, coordinates, hashes and processing details.
- The wetting screen considers paths to a submerged channel seed using four-neighbor connectivity on the 1 m grid, for levels from −2.5 to +2.5 m NAVD88 in 0.1 m increments. Additional barriers apply when access requires a higher band than local terrain alone. Coarser grids retain the lowest connection level within each block. This is a simplified connectivity test. It does not model hydraulic resistance, storm surge, wave run-up, creek timing, impoundment or culverts. Missing data may block real connections. Marsh channels and sandbars can move. Shading, colors and water ripples are illustrative.

## Why the flats may still look wet

The [Massachusetts Estuaries Project](https://www.mass.gov/doc/barnstable-and-dennis-ma-june-2017/download) measured mean low water at −4.9 ft NAVD in the main harbor and −1.9 ft at Bass Hole during its 2015 study (Table V-1). These short records are local comparisons. They do not justify raising the tide everywhere or setting a fixed limit for the open flats.

The map estimates retention in depressions when the preceding predicted high reached their spill elevation. For a cell with a surveyed path to the inlet, the first connected 10 cm threshold supplies an upper bound for the lowest outlet. The estimated pool is held one step below it until the sea overtakes that level. This assumes negligible loss after separation and does not model flow, rainfall, seepage, wind or local lag. No pools are inferred for areas without a known outlet. An example in the eastern channel is around source column 16400, row 3800. The first connected threshold there is about −0.7 m NAVD88. That gives a modeled retained level near −0.8 m even if the inlet is at −1.79 m. This is a terrain estimate, not a sensor observation.

Compare low tide opens the eastern flats. Drag the slider to compare a 10 m Sentinel-2 image at 11:41:48 EDT on 16 August 2025 against the predicted 11:47 EDT low at Beach Point (0.195 m MLLW, −1.537 m NAVD88). The two sides share camera, coverage mask and grid alignment. The actual elevation when the satellite passed is unknown.

Contains modified Copernicus Sentinel data (2025, 2026) via [Sentinel-2 COGs on AWS](https://registry.opendata.aws/sentinel-2-l2a-cogs/). Three 20 m Level‑2A scene classification rasters acquired within 16 minutes of predicted lows provide a historical color cue. Class 6 on at least two dates indicates likely wet flats. In the 2.3 × 1.6 km eastern sample rectangle, 7,175 of 9,200 cells met that criterion. This is neither a depth estimate nor a validation of the present shoreline. Wet sand, mixed pixels and shallow water are difficult to distinguish. The tint uses a 1.4-pixel Gaussian radius to avoid sharp classification edges, with an elevation fade from +0.10 to +0.55 m. Eastern shading also uses August image brightness. No terrain values come from Sentinel. See flats.json for source URLs, exact windows in UTM 19N, dates, files and hashes. WGS84 and NAD83(2011) UTM grids are aligned by easting and northing, with possible small datum differences relative to a 10 m pixel.

## Town Pier measurements

Choose Town Pier gauge, then open the [station dashboard](https://dashboard.hohonu.io/station/hohonu-41/Town-Pier-Barnstable-Harbor-Barnstable-MA). Enter the observed level, units and displayed age. Manual timestamps are approximate to the minute. Hohonu’s station datum table updated 20 December 2026 lists NAVD88 at −3.709 m and MLLW at −5.370 m relative to the sensor. An observation in local ft MLLW becomes metres NAVD88 by multiplying by 0.3048 and subtracting 1.661. Prefer direct NAVD88 when available. Recheck the offset if the station datum table changes. The live chart opens separately because local file pages cannot frame Hohonu’s chart.

The [API](https://hohonu.readme.io/reference/viewwaterlevel) requires [station authorization](https://hohonu.readme.io/reference/authentication-1). In Automatic updates enter the authorized Hohonu key for hohonu-41. This client sends it only in the Authorization header to Hohonu, keeps it in page memory and clears it on disconnect or reload. It requests UTC intervals every two minutes while visible, validates station ID and metric NAVD88 metadata and accepts only recent observations passing the level 2 rollup. No operational key is included. Tests use intercepted API fixtures. A successful authenticated response has not been verified.

In Now mode a recent pier reading sets the uniform map elevation directly, with no extrapolation. A gold dot marks the reading against the Beach Point curve after alignment in NAVD88. The displayed difference compares two locations at the observation time. It includes spatial variability and prediction errors. An observation expires at 15 minutes, checked every 15 seconds and on return. Unsupported, expired or missing readings fall back to predictions. The station cannot measure the whole harbor. Preview and playback always show predictions. The mapped range is −2.5 to +2.5 m NAVD88. Unsuitable for navigation or flood decisions.

## Rebuild

Use Python 3.11 with curl on PATH and run from this folder in an isolated environment. The cache is created one level up. Allow several GB of memory for the native grid. The source archive includes 4 m and 8 m data, enough to rebuild the compact file immediately with the Python standard library.

```sh
python tidal.py --lite
python -m pip install -r requirements.txt
python flats.py
python build.py
python wet.py
python tidal.py
python package.py
```

The base engine is in app.js and the surface shaders. The tides edition adds tides.js, tides.html, dock.html and tides.css using tidal.py. Full standalone outputs go to the parent folder. The compact archive reuses the supplied native-grid connectivity computation for its overviews. The source data remain subject to the original provider terms and use limitations. Credit NOAA CO-OPS, NOAA NGS VDatum, NOAA Digital Coast and USACE NCMP. There is no agency endorsement.

With Node, Chrome and Playwright installed, use these commands to exercise the actual local HTML files at desktop width and 390 px.

```sh
node test-tide.mjs --lite
node test-tide.mjs --lite --offline
node test-tide.mjs
node test-gauge.mjs
node test-flats.mjs
node test-flats.mjs --full
node test.mjs
```
