# Bathymetric LiDAR Atlas

Explore measured elevations across five US coastal regions, including a paired reef study. Open [the atlas](https://mattmullin.space/daily/bathymetric-lidar-atlas/index.html) or serve this folder with `python -m http.server 5276 --bind 127.0.0.1` and visit [the local viewer](http://127.0.0.1:5276/index.html). It runs in a recent WebGL 2 browser with DecompressionStream. No build step or API key is required.

Drag to orbit, Shift-drag or use the four arrows to pan, and scroll or pinch to zoom. N looks straight down with grid north up. The circular arrow restores the initial camera, water and true vertical scale. Tap the wave to reveal or restore water. Hover or tap for a nearby grid sample. Select Survey for dates, attribution, the water reference and original files. The five locations have URL fragments `#dry`, `#looe`, `#maui`, `#bear` and `#vineyard`. The Vineyard selector also opens `#nantucket`.

## What the colors mean

The atlas uses published digital elevation models (DEMs). The terrain contains gridded elevations, including any interpolation already in the providers’ products. Dark gaps mark missing data. No triangle with a missing vertex is drawn. The viewer adds no bathymetry outside coverage. Slopes are emphasized with multiscale hillshade. Land and water colors are elevation tints. The sliders control a rendered water plane and illustrative surface reflections. A fixed plane can also cover low, disconnected land. The color scale saturates near its endpoints. Consult the sample readout for elevation, including values outside that color range.

Elevations are in metres relative to each displayed datum. The horizontal scale bar uses map metres at the screen's horizontal axis. Vertical scale starts at 1×. Precision of readout and spacing of grid cells do not imply measurement accuracy. Water removal is illustrative. Do not use the atlas for navigation, water depth, tides or inundation forecasts.

| Crop | Acquisition and source | Published spacing | Vertical reference and illustrative plane |
| --- | --- | --- | --- |
| Garden Key and Bush Key | [NOAA NGS](https://www.fisheries.noaa.gov/inport/item/48371), 14–23 March 2015 | 1 m | NAVD88 GEOID12B, −0.266 m |
| Looe Key | [USGS Yates et al. 2019](https://doi.org/10.5066/P9JTOOMB), USACE December 2004 and NOAA July–November 2016 | 0.955829504 and 1 m, paired at 2 m by USGS | NAVD88 GEOID12B, −0.266 m |
| Mākena, Maui | [USACE NCMP](https://www.fisheries.noaa.gov/inport/item/64845), 16 October–25 November 2013 | 1 m nominal, 0.00000899928° | Local mean sea level, 0 m |
| North Manitou Island, Sleeping Bear Dunes | [NOAA](https://www.fisheries.noaa.gov/inport/item/66544), 31 August and 3 September 2021 | 2 m | NAVD88 GEOID18, +177 m illustrative |
| Edgartown Harbor and Great Point | [NOAA NGS](https://www.fisheries.noaa.gov/inport/item/51268), 4 October–1 November 2016 | 1 m | NAVD88 GEOID12B, −0.116 m |

Florida and Massachusetts use 1983–2001 regional mean sea level proxies from [Key West](https://api.tidesandcurrents.noaa.gov/mdapi/prod/webapi/stations/8724580/datums.json?units=metric) and [Woods Hole](https://api.tidesandcurrents.noaa.gov/mdapi/prod/webapi/stations/8447930/datums.json?units=metric), respectively. Each uses published MSL minus NAVD88 relative to station datum. Dry Tortugas metadata includes a processing reference to MLLW. The distributed NOAA DEM description and NAVD88 G12B filename identify the selected product as NAVD88. No additional MLLW shift was applied. The Maui product already includes its local adjustment. Its geographic cells use separate east and north metre scales calculated at the crop centre on GRS80. The Massachusetts catalogue mentions IMG and NAD83(2011). The current bulk delivery is GeoTIFF. Its compound WKT names that realization but embeds a generic NAD83 UTM 19N horizontal definition. Both are retained. Lake Michigan’s [48 Ludington hourly observations](https://api.tidesandcurrents.noaa.gov/api/prod/datagetter?product=hourly_height&application=atlas&begin_date=20210831&end_date=20210903&datum=IGLD&station=9087023&time_zone=gmt&units=metric&format=json) across both UTC survey dates averaged 177.024 m IGLD85. The visualization places an approximate plane at +177 m NAVD88 without a local datum transformation. No gauge value is represented as the local instantaneous water level.

### Looe Key

The 2004 and 2016 buttons use the paired RASTERVA_1 and RASTERVALU fields from the [USGS release](https://coastal.er.usgs.gov/data-release/doi-P9JTOOMB/). The builder reads the DBF point coordinates and checks both years against their original clipped rasters. The crop contains 1,009,232 published pairs. USGS removed edge-effect areas and an outlier before publication. The Change button colors the 2016 mesh by published Diff_m, later minus earlier. Orange indicates a decrease and turquoise an increase. Gray masks absolute differences up to the study's 0.212 m combined vertical error threshold. This screen does not establish significance at any particular sample or identify the cause of any change. No intermediate dates are interpolated.

## Reproduction

The viewer needs only the HTML, CSS, JS, the two terrain shaders and data directory. Run these commands from this folder in an isolated Python 3.11 environment with curl available.

```sh
python -m pip install -r requirements.txt
python scripts/fetch.py
python scripts/build.py
python scripts/film.py --preview
python scripts/standalone.py
```

The first two scripts download official indexes, VRTs, metadata, the single Dry Tortugas raster, USGS study files and only the needed tiles from the other NOAA surveys. Keep the raw cache outside the release. The preview command regenerates thumbnails. The optional standalone command embeds all datasets into one local HTML file. The hosted viewer loads only the chosen grid and small previews.

[atlas.json](data/atlas.json) supplies crop coordinates, input names, actual ranges, horizontal and vertical references, output hashes and exact transforms. [sources.json](data/sources.json) supplies URLs, bytes and SHA-256 checksums for raster inputs, archives, VRTs and gauge responses. Affine coefficients are ordered a,b,c,d,e,f, with x = a·column + b·row + c and y = d·column + e·row + f at pixel corners. NOAA offsets are zero-based VRT columns and rows. Looe offsets use the northwest USGS point lattice origin. Gzip grids contain row-major little-endian int16 elevations in centimetres followed by a byte per sample for hillshade. Change contains signed millimetres with masked differences set to zero and no hillshade band. The missing sentinel is −32768 in every layer.

### Film and verification

Use a desktop OpenGL 3.3 context and FFmpeg with libx264. Set FFMPEG to the executable path if needed. For captions, set ATLAS_FONT and ATLAS_BOLD to local TrueType paths when Segoe UI is unavailable. No fonts are distributed.

```sh
python scripts/film.py
python scripts/encode.py
node scripts/test.mjs http://127.0.0.1:5276/index.html
node scripts/test.mjs file
```

The render uses the same GLSL and grids as the viewer. Five six-second shots render directly at 3840 × 2160, 30 frames/s, without audio. The film labels each vertical scale. The encoding script writes a smaller H.264 copy, five separate clips, a contact sheet and a full-decode verification manifest. Browser tests require Node, Playwright and Chrome, with the local server running for the URL test. Install Playwright with `npm install --no-save playwright@1.56.1` in an isolated copy. The test checks desktop and simulated mobile controls, data loading, frame changes, comparison modes and WebGL errors.

### Credits and use

Code follows the repository MIT license. The underlying public federal data retain their source terms. NOAA Office for Coastal Management, Digital Coast and NGS, USACE JALBTCX, NOAA CO-OPS and USGS provided the data. Credit Kimberly K. Yates, David G. Zawada, Kelly A. Murphy and Stephanie R. Arsenault (2019), *Seafloor elevation change from 2004 to 2016 at Looe Key, Florida Keys*, USGS data release, DOI 10.5066/P9JTOOMB. The USGS release identifies its data as public domain and requests attribution and metadata. NOAA lists no access restrictions and cautions against critical use. Conditions may have changed. No agency endorsement is implied.
