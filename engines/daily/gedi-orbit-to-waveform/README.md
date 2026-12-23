# GEDI · Orbit to waveform

A 37-second interactive film follows the station’s Kibō exposed facility, four alternating laser beams, an airborne lidar plot and an observed GEDI return at Big Sur, California. The NASA granules and airborne survey are separate acquisitions. The orbital sequence is an illustration.

## Run

Serve the included **web** folder with `python -m http.server 8099 --bind 127.0.0.1 --directory web` and open [the viewer](http://127.0.0.1:8099/). WebGL 2 is required. No login is needed for the included data. Drag to orbit. Scroll or pinch to zoom. Pick a chapter, scrub, change speed or switch footprints. Pause on the waveform to inspect individual samples by touch or pointer.

Use Node 20 or newer. `npm ci` installs the renderer and build tools. `npm run build` bundles the web app and produces a self-contained GEDI.html for offline use. For browser automation install Chromium with `npx playwright install chromium` or use an installed Google Chrome. Run `npm test` for desktop and 390 px touch checks. Set VIEWER_URL to check a different hosted entry point. The launch flags in render.mjs target Windows and Direct3D 11. On other platforms omit --use-angle=d3d11.

`node render.mjs preview` saves review frames. `npm run film` renders 1,110 distinct frames at 3840 × 2160, 30 fps. Each WebGL frame and its typography are composited on a native UHD canvas. JPEG frames at quality 0.967 feed FFmpeg directly. The silent H.264 master uses 4:2:0 BT.709, CRF 15 and fast start. Set FFMPEG to an existing executable to override ffmpeg-static. `node check.mjs` decodes the entire MP4, checks geometry, codec, duration and frame count, then writes checksums and a contact sheet.

## Data and provenance

[Asset URLs and input hashes](web/data/sources.json) · [Shot metadata and all corrected ADC samples](web/data/shots.json)

NASA LP DAAC, GEDI [L1B V003](https://data.nasa.gov/dataset/gedi-l1b-geolocated-waveform-data-global-footprint-level-v003) and [L2A V003](https://data.nasa.gov/dataset/gedi-l2a-elevation-and-height-metrics-data-global-footprint-level-v003), orbit 3562, 30 July 2019. Exact HDF5 links are in the manifest. NASA Earthdata Login is required to access the original granules.

| Shot number | Beam | UTC | L2A latitude, longitude | Start index (1-based) | Samples | RH98 |
|---|---|---|---|---:|---:|---:|
| 35620100300247437 | BEAM0001 | 07:05:26.427333 | 36.250922, −121.790956 | 53568081 | 994 | 41.00 m |
| 35620000300252137 | BEAM0000 | 07:05:26.538911 | 36.252534, −121.783171 | 56650901 | 1033 | 36.73 m |
| 35620000300252126 | BEAM0000 | 07:05:26.447998 | 36.256300, −121.788364 | 56635281 | 767 | 5.84 m |

The files use **rxwaveform** for corrected received samples, in ADC counts. This is the recorded L1B series including its noise floor, with no fit, smoothing, baseline subtraction or power calibration applied here. The **rx_sample_start_index** field starts at 1. The observed stride is 1,420 positions including padding. Only **rx_sample_count** values are plotted. Shot numbers are stored as strings to preserve all digits. prepare.py independently locates each number in both products, matches beam and transmit time, verifies geolocation against the bin endpoints, requires both L2A release flags and algorithm-run flag equal 1, and rejects degraded, stale or clipped observations. Transmit time uses the GEDI epoch 2018-01-01 00:00:00 UTC plus delta_time. The GPS−UTC difference stayed at 18 seconds over this interval.

The vertical axis linearly interpolates WGS84 ellipsoid elevations from elevation_bin0 to elevation_lastbin and subtracts L2A elev_lowestmode. Zero is a ground estimate. Negative heights include samples below this reference. Higher returns arrive earlier. The sample readout measures delay from the beginning of the receive window. A 1 ns delay increment corresponds to cΔt/2 ≈ 0.1499 m of range. Pulse width, slope and receiver response limit resolution. RH98 comes from L2A rh[98] and describes a processed energy percentile. Integrating the plotted counts directly would include the noise floor. For the first shot, altitude_instrument is 414,597 m, the outgoing path is approximately 2.16° from vertical locally, and twice the bin-zero bounce offset is about 2.766 ms.

**USGS 3DEP** [CA_FEMA_Z4_B2_2018](https://usgs-lidar-public.s3.us-west-2.amazonaws.com/CA_FEMA_Z4_B2_2018/ept.json). The 1 km EPSG:3310 clip bounds are [−160800, −195083, −159800, −194083]. L2A lowest-mode centers in WGS84 and airborne XY in EPSG:3857 are projected into this common horizontal frame. USGS classes 1 and 2 are retained, with all points inside 55 m and a seeded sample out to 155 m. A clip edge can truncate the outer context. Each nominal 12.5 m radius is complete. Plot binaries are little-endian int16 centimeters, with four values per point (east, up, south, local height or −100 for ground). Up is relative to the median of 15 nearest USGS ground points at the center. Color height uses five nearest ground neighbors. This preserves local slope without equating USGS and GEDI vertical datums. All axes use the same local scale. Elevated points do not identify individual trees or scattering paths.

The three footprints contain 4,995, 5,232 and 2,356 airborne points. Their 2018 class-1 height percentiles are 35.28, 47.06 and 23.16 m using the local ground estimator above. The third footprint has a low GEDI RH98 despite taller airborne points. Date, location uncertainty, terrain and different estimators preclude a direct change claim. The airborne volume is independent of the waveform. The chart and cloud use separate display scales.

## Spacecraft and optics

The historical [NASA VTAD station GLB](https://science.nasa.gov/resource/international-space-station-3d-model/) contains a Kibō exposed platform mesh and a simplified aft payload block without a named GEDI assembly. The reconstruction covers that block at the third aft site from the module, local platform X ≈ 3.284 m. The station axes are +X port, +Z forward, −Y nadir. See [NASA’s EFU diagram, page 32](https://explorers.larc.nasa.gov/APSMEX/pdf_files/5_2014_Astro_Exp_PPC_ISSAccommodation_Jules.pdf#page=32) and [NASA’s account of the April 2024 return to EFU-6](https://www.nasa.gov/blogs/stationreport/2024/04/23/iss-daily-summary-report-4-23-2024/). No verified public GEDI flight CAD was located. The 80 cm receiver, white blanket, exposed gold insulation, grapple, transmitter ports and fasteners follow [UMD GEDI photos and diagrams](https://gedi.umd.edu/mission/technology/) with estimated exterior details. Only original procedural instrument geometry is distributed. Surface textures on the station are JPEG recompressions of the source atlases. Meshoptimizer compresses the geometry.

NASA EOSDIS GIBS, Terra MODIS corrected reflectance, 30 July 2019, supplies daylight Earth context. A regional crop is mapped to an illustrative limb with shader lighting and edge reflection. This is a cinematic approach, without ephemeris registration or an attempt to recreate the nighttime flyover. The schematic uses three 1,064 nm Nd:YAG lasers at 242 shots/s each, two full-power beams and one split pair. Each of four beams alternates between two ground tracks. Nominal spacing is 60 m along track and 600 m across, over 4.2 km. Amber strokes make invisible near-infrared light visible. Beam angles, spacing in flight, display timing, grid markers and vertical scattering guides are illustrative. The schematic grid transitions to the selected measured plot. [UMD specifications](https://gedi.umd.edu/instrument/specifications/).

NASA media are credited under [NASA’s educational media guidelines](https://www.nasa.gov/nasa-brand-center/images-and-media/). No agency endorsement is implied. [USGS 3DEP products are available without use restrictions](https://www.usgs.gov/3dep-product-news). UMD images are reference only. See [software licenses](web/notices.txt).

## Rebuild all display data

Use Python 3.11 with `pip install -r requirements.txt`. Configure standard Earthdata Login netrc access for urs.earthdata.nasa.gov outside this project. Run `python fetch.py` for the two specified HDF5 granules and station model, then `python prepare.py` for the MODIS crop, clipping of intersecting USGS EPT nodes and shot extraction. A local full-density LAZ already clipped to the bounds above can be supplied as the first argument to prepare.py. Run `npm run station` followed by `npm run build`. Keep cache and any login material out of the release.
