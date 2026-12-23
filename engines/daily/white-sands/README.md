# The Moving Desert | White Sands LiDAR

Run the offline build below, then open **The Moving Desert.html** in a WebGL 2 browser. The downloadable manifest, terrain, lighting and renderer are embedded. Only external credit links need a connection. The same app is available as a modular source build through index.html over localhost.

[Data manifest](data/manifest.json)

## Explore

- Drag to orbit. Shift-drag, right-drag or use two fingers to pan. Pinch or scroll to zoom. R resets the camera.
- Select survey dates or use the arrow keys. Change shows later minus earlier in the selected pair. Choose Swipe and drag the divider between the two surfaces.
- Use Draw transect and tap A and B across a ridge. Trace the plot to read horizontal distance, UTM coordinates and aligned elevations on all three dates. Example loads the profile in the film. Redraw starts a new line.
- F or the expand icon opens clean capture. Tap, press F again or exit fullscreen to restore controls. Clean capture hides the divider and overlays. The 3D view uses 4× vertical exaggeration. The profile always reports real metres.

## Observations and limits

A single square kilometre of gypsum dunes occupies UTM easting 382000–383000 and northing 3633000–3634000. All three LAZ headers span this tile. The footprint lies inside [NPS Land Resources Division](https://services1.arcgis.com/fBc8EJBxQRMcHlei/arcgis/rest/services/NPS_Land_Resources_Division_Boundary_and_Tract_Data_Service/FeatureServer) boundary and federal fee polygons by at least 3.745 km. The crop is in the eastern dune field, away from the western co-use area, highway and developed road corridor. The hillshade shows dunes and interdunes without obvious buildings or roads. The [park compendium](https://www.nps.gov/whsa/learn/management/superintendentscompendium.htm) describes restrictions. This is a historical terrain visualization and makes no representation of current visitor access.

Gary Kocurek, University of Texas at Austin, PI. NCALM airborne LiDAR funded by NSF, distributed by OpenTopography under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). White Sands National Monument, NM, Lidar Survey of Dune Fields. This adaptation crops, screens, registers, grids, quantizes and shades the data.

| Flight | Archive | Campaign density | Points in tile | Raw occupied cells |
|---|---|---:|---:|---:|
| 24 Jan 2009 | [10.5069/G9Q23X5P](https://doi.org/10.5069/G9Q23X5P) | 4.19/m² | 4,609,885 | 998,992 |
| 26 Sep 2009 | [10.5069/G9ZK5DMD](https://doi.org/10.5069/G9ZK5DMD) | 5.63/m² | 6,057,901 | 999,958 |
| 6 Jun 2010 | [10.5069/G97D2S2D](https://doi.org/10.5069/G97D2S2D) | 4.62/m² | 5,084,832 | 999,618 |

The manifest records the exact object keys, checksums, header values, classifications, reference cells and parameters. All 15,752,618 returns are class 1. No class 2 ground returns are available. Last-return selection, morphological opening and residual screening reduce vegetation and noise. Sand is inferred from dune morphology. Sparse vegetation and other artifacts may survive. The terrain is a screened surface estimate.

The archive reports NAD83 (CORS96) UTM 13N, EPSG 26913, and NAVD88 GEOID03, EPSG 5703, in metres. The inputs share that grid system. A Gaussian-weighted local plane estimates height at each 1 m cell centre. Identical support, slope and conditioning rules apply to every date. The intersection after registration retains 995,982 cells. Missing values never enter the profiles or comparisons. Grid spacing and centimetre storage precision do not establish survey accuracy.

### Registration

Low, gently sloping flats common to all dates are assumed stable. A 100 m checkerboard separates fitting and checking. The mask in cache/controls.npy records 1 for fit, 2 for check and 0 elsewhere. Correlation of local terrain detail estimates horizontal offsets. Aligning to January adds 0.313 m to September heights and subtracts 0.078 m from June heights. The full corrections are in the manifest. Independent geodetic controls were unavailable.

| Held-out pair | Horizontal block residual p95 | Absolute height residual p95 |
|---|---:|---:|
| Jan–Sep | 0.307 m | 0.050 m |
| Sep–Jun | 0.419 m | 0.070 m |
| Jan–Jun | 0.400 m | 0.100 m |

Height checks use 87,146 withheld cells. Horizontal checks use 30 or 31 sufficiently textured blocks. The change view colors only absolute differences above 0.60 m, using the worst vertical residual plus 0.9 times the worst horizontal residual and a 0.10 m margin, rounded upward to a decimetre. This empirical rule cannot fully characterize errors on migrating slopes. Blue means surface lowering and rust means a rise. These observations alone do not measure sediment flux.

### The example

The film and Example use an 80 m eastward line. The 5-sample smoothed local crest lies about 31, 40 and 45 m from A on the three dates. The apparent along-line shift is 14 m with a ±2 m sampling, alignment and smoothing allowance. See the manifest for the peak test. The allowance excludes crest misidentification and orientation effects. A single transect cannot establish a field-wide rate. The movie moves the camera over January, then cuts between snapshots at one fixed camera before showing the signed change. No intermediate terrain is generated.

## Rebuild and verify

Use Python 3.11 with requirements.txt in a private environment and run from this directory. The acquisition step lists each public bucket prefix and checks the footprint against both NPS layers before retrieving one indexed tile per survey. Cache files are reused on subsequent runs. Only the three selected LAZ objects total about 31 MB.

```
python scripts/acquire.py
python scripts/process.py
python scripts/light.py
python scripts/check.py
python -m http.server 8736 --bind 127.0.0.1
```

The app vendors Three.js under its [MIT license](vendor/three-LICENSE). Node build and QA scripts can use the workspace's existing esbuild 0.25.12, Playwright 1.65.1 and ffmpeg-static 5.3.0. The checks use installed Chrome on Windows or Playwright Chromium. In a second terminal from this directory with the server running, use the following commands.

```
node scripts/offline.mjs
node scripts/check.mjs
node scripts/film.mjs
```

The tests compare nine cell elevations with corrected raw neighbourhood medians, verify common support and checksums, exercise the app at 1440 × 900 and 390 × 844 in Chrome, and load the single-file copy with networking disabled. The 390 px check emulates a touch device. No physical handset was tested. The film is a silent H.264 1920 × 1080 MP4, 30 fps, 480 frames. Use the --proof flag on the film script to inspect stills in cache.
