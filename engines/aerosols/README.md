# Aerosols in Motion

[Explore the interactive globe](https://mattmullin.space/aerosols/explore.html) · [Watch the portrait demo](https://mattmullin.space/aerosols/portrait-60.mp4) · [NASA file list](NASA-source-files.csv) · [Sample data](sample-locations.csv)

[![Aerosol plumes over a rotating Earth with the timeline below](cover.jpg)](https://mattmullin.space/aerosols/explore.html)

Spin Earth, scrub through 45 days of [NASA GEOS-FP](https://portal.nccs.nasa.gov/datashare/gmao/geos-fp/das/Y2024/) model data, and tap a location to inspect the aerosol layers. Try hiding everything except dust over the Atlantic in mid-August, then follow black carbon over South America in early September.

## Run the app

From the repository root, use Python 3.11 or later. The preview uses only the standard library.

```sh
python engines/aerosols/preview.py
```

Open [localhost on port 5196](http://127.0.0.1:5196/explore.html) in a browser with WebGL 2. The server runs the [published app source](web/) locally and downloads display textures from mattmullin.space as needed. It checks each download against [textures.json](textures.json) and keeps the files under `web/v1/`. On Windows, `py -3.11` also works in place of `python`.

To download all the web assets, including the optional NASA reference film, run `python engines/aerosols/preview.py --offline-copy` once while online. Allow about 240 MB. You can then serve the `web/` directory from a static HTTP server. The data pipeline below can regenerate the textures directly from NASA.

Drag to rotate, pinch or double-tap to zoom, and tap the layer names to toggle them. Tap Earth to pause and sample the nearest displayed grid cell. The information panel offers three playback modes. Auto starts with a lightweight overview and streams sharper grids. Native attempts full grid resolution while playing. Data saver keeps the smaller grids in motion. Pause to request the native grid in any mode.

## Find the code

| Component | Source |
| --- | --- |
| Phone and desktop app | [HTML](web/explore.html), [layout](web/style.css), [gestures and playback](web/main.js) |
| WebGL 2 globe and flat map | [Projection, sampling and color shader](web/earth.js) |
| Progressive data loading | [Background worker](web/fields.js) and [texture packer](pack_web.py) |
| NASA data preparation | [Source URLs](geos_source.py), [grid downloads](prepare.py), [native fields](fetch_native.py), [NetCDF assembly](assemble.py) |
| Scientific data explorer | [Local data server](data.py) and [browser](data.html) |
| Capture viewer | [HTML](index.html), [controls](main.js), [renderer](earth.js), [styles](style.css) |
| 4K video exports | [Portrait 60 fps](portrait.py), [landscape tour](tour.mjs), [timeline choreography](timelapse.js), [walkthrough](walkthrough.js) |
| Checks | [Web playback](check_web.mjs), [capture viewer](check.mjs), [scientific values](check_data.py) |

## Model data

The animation uses 360 three-hour means from August 1 at 01:30 UTC through September 14 at 22:30 UTC, 2024. Each GEOS-FP `tavg3_2d_aer_Nx` V01 grid contains 1,152 longitudes and 721 latitudes at 0.3125° × 0.25° spacing. The four fields describe dimensionless aerosol optical thickness at 550 nm through the entire air column.

| Color | Aerosol | Variable |
| --- | --- | --- |
| Orange-red | Black carbon | `BCEXTTAU` |
| Lavender | Dust | `DUEXTTAU` |
| Blue | Sea salt | `SSEXTTAU` |
| Green | Sulfate | `SUEXTTAU` |

The [source manifest](NASA-source-files.csv) gives start, midpoint, end and download URL for every interval. Its final eight records cover September 15, which appears in the NASA visualization metadata. They have blank viewer frame numbers. [Sample locations](sample-locations.csv) contains native values for four grid cells at all 360 viewer times.

This is model output. Column optical thickness cannot tell you how much particulate matter someone is breathing at ground level. The renderer scales each species independently and interpolates between available times. For display, the pipeline encodes `round(22 × ln(1 + 1000 × AOT))`. The web app also compresses four grayscale planes per texture and uses several grid sizes. Use the float32 NetCDF for numerical analysis.

## Regenerate the data

The following commands run from the repository root. Install dependencies in a virtual environment. Keep several GB free for the downloads, intermediate arrays and NetCDF output. The scripts can resume after an interruption.

```sh
python -m pip install -r engines/aerosols/requirements.txt
python engines/aerosols/prepare.py
python engines/aerosols/pack_web.py engines/aerosols/web/v1
```

This creates the capture grids under `engines/aerosols/public/fields/` and builds the display packs. The preview server copies the included day and night images into the web asset folder on first use. To produce the full-precision scientific subset, run the following commands.

```sh
python engines/aerosols/fetch_native.py
python engines/aerosols/assemble.py
python engines/aerosols/check_data.py
python engines/aerosols/data.py --point 20 -30 > atlantic.csv
python engines/aerosols/data.py
```

Open [the numerical viewer](http://127.0.0.1:5194/) or read `output/aerosols/data/GEOS-FP_AOT_20240801-20240914.nc4`. The assembly script verifies the saved float32 arrays against the downloads. Large generated data and movies stay out of Git.

## Render and test

Use Node.js 22, npm and installed Google Chrome for the capture tools. The npm package is local to this directory. The optional NASA film is needed for the film playback test. The model renderer works independently.

```sh
cd engines/aerosols
npm ci
npm run dev
```

Stop the development server before continuing. Run these commands from `engines/aerosols/` as needed.

```sh
# Check the web app with preview.py running in a second terminal
npm run check:web

# Prepare NASA's optional silent reference movie and test the capture build
python media.py
npm run build
npm run check

# Export the globe and equirectangular map
npm run render
npm run render -- --map

# Export the 24-second timelapse or 53-second walkthrough with NVIDIA encoding
npm run timelapse
npm run tour

# Render the vertical 2160 × 3840 interactive demo from the NetCDF
python portrait.py --interactive --proof
python portrait.py --interactive
```

The portrait renderer uses Windows, Segoe UI, ModernGL and NVIDIA H.264 encoding. Omit `--interactive` to render the version without the opening gesture tutorial. Both 24-second cuts use 60 fps. Outputs go to `output/aerosols/` at the repository root.

## Credits

Inspired by [Inside the Visualization](https://science.nasa.gov/svs/inside-the-visualization-aerosols-101/) and [GEOS Aerosols, NASA SVS #5572](https://science.nasa.gov/svs/geos-aerosols/). Model data by NASA GMAO. Reference visualization by Joseph V. Ardizzone and Helen-Nicole Kostis, with scientific consulting by Lesley Ott. The static day and night textures use Blue Marble and VIIRS Black Marble from [NASA Earthdata GIBS](https://gibs.earthdata.nasa.gov/). This independent implementation supplies the camera, interactive controls, color mapping and video choreography. The repository's [MIT license](../../LICENSE) applies to the project code. NASA data and media retain their source attribution.
