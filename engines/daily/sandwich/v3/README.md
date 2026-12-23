# Your town in 3D · Massachusetts

Open **Town Maker.html** in a current Chrome or Edge browser, enter a Massachusetts city or town and choose a match. **Build my map** gets public terrain and images directly from USGS. The search index includes all 351 municipalities, including islands and multipart boundaries. Villages are grouped under their municipality. Building needs internet access and WebGL 2. No account or server setup is required.

**Play** makes a short orbit and moves directly overhead. Watch for a ridge or depression, then follow the same spot through the two dissolves. Drag the divider for a closer comparison, or tap the terrain to read elevation. Two fingers pan and zoom. **Map** flattens the perspective and **Border** hides both raster layers.

**Save HTML** keeps a self-contained interactive copy for offline use. **Save PNG** captures the current view. **Save clip** records a silent 19-second tour at the browser canvas resolution in MP4 or WebM, where supported. Keep the tab visible and steady for the recording. Both image and browser video exports omit the interface. Use the local renderer below for a full 4K master with credits and legend.

## Sandwich edition

Open **sandwich.html** offline or play **Sandwich - Nadir - 4K.mp4**. The camera moves through roughly 35 degrees of azimuth and reaches nadir at 7.8 s as vertical exaggeration falls from 4× to 1×. Elevation dissolves into the aerial image at 9–11.6 s and back at 14.4–17 s. Geometry, scale and framing stay fixed throughout both dissolves. The interactive manual height range is 1–8×.

The full-resolution edition uses spring 2021 [MassGIS bare-earth LiDAR](https://www.mass.gov/info-details/massgis-data-lidar-terrain-data), [MassDEP water polygons](https://www.mass.gov/info-details/massgis-data-massdep-hydrography-125000) and [USDA NAIP](https://planetarycomputer.microsoft.com/dataset/naip) imagery from August 22, 2023. The 0.5 m in-town elevation samples were averaged to 2.5 m cells in UTM zone 19N. Elevation is in feet relative to NAVD88. The aerial and terrain layers use different acquisition dates. Trees and buildings are visible only in the photo. Colors, lighting and sidewalls are illustrative. See **Data & controls → Source manifest** for the source tiles.

## Town Maker data

[MassGIS municipal polygons](https://www.mass.gov/info-details/massgis-data-municipalities) are simplified by one projected metre for display. The application requests a floating-point [USGS 3DEP elevation grid](https://elevation.nationalmap.gov/arcgis/rest/services/3DEPElevation/ImageServer) and [USDA/USGS orthoimagery](https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer) on a matching Web Mercator grid, masks both to the polygon and scales horizontal distances at the town center. Grid spacing varies with town size. The mesh has a coarser sampling interval than the shaded surface. The small Sandwich preview is from the dedicated edition. Building Sandwich through the general tool uses the same USGS services as other towns and gives a coarser map.

Source dates and native resolution vary. No single LiDAR flight is inferred. Edge extensions are used for texture filtering only. Areas with missing elevation remain masked. The tool stops if coverage is below 75% or an image request fails. End colors can include extreme values beyond the labeled limits. Probe readings retain the underlying samples subject to quantization. Water elevations give no information about depth. For display only. The manifest records the requested URLs, grid, coverage, boundaries and min/max elevations.

## Rebuild

Use Node.js 20+, Chrome and the packages listed in package.json. Run the following in this v3 directory. The included towns.gz and sample.webp allow the builder to be bundled offline once dependencies are installed. Regenerate the towns.gz index with Python and GeoPandas using towns.py.

~~~powershell
npm install
node makerbuild.mjs
node checkmaker.mjs Boston Chelsea Amherst Sandwich
~~~

To render a map saved by Town Maker at 3840 × 2160 and 30 fps, pass the file you generated and a fresh output path. The renderer refuses to overwrite footage.

~~~powershell
node export.mjs "qa/Boston MA.html" "Boston - 4K.mp4"
~~~

To reconstruct the dedicated Sandwich edition from raw public sources, use the included Python scripts from the parent directory. The data downloads can be large. The scripts verify the original survey coverage and will stop if the upstream index no longer matches. The recorded file list is in manifest-v2.json.

~~~powershell
Set-Location ..
python -m pip install -r requirements.txt
python index.py
python fetch.py
python crop.py
python process.py
python aerial.py
Set-Location v3
node build.mjs
node test.mjs
node export.mjs
node make-preview.mjs
python towns.py
node makerbuild.mjs
~~~

Three.js is distributed under the MIT license. See THREE-LICENSE.txt. The project uses public agency data and carries the relevant agency credits with each map.
