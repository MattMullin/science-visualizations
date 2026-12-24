# Bennu · OSIRIS-REx laser altimetry

[Explore Bennu](https://mattmullin.space/bennu) · [Radial elevation](https://mattmullin.space/bennu?elevation) · [Replay a scan](https://mattmullin.space/bennu-viewer/flight/index.html)

[![A laser point cloud and radial elevation on Bennu](site/cover.jpg)](https://mattmullin.space/bennu)

A WebGL 2 viewer by Matt Mullin for Daily Science Visualizations. Drag to orbit, pinch or scroll to zoom, and use two fingers or right-drag to pan. Switch the light to see how boulders cast shadows. Choose **Elevation** and tap a rock to measure its height. **Places** includes a higher-resolution Nightingale tile and a spacecraft replay.

## Explore the terrain in 3D

[Open Osprey](https://mattmullin.space/bennu?osprey) · [Try a 5 cm patch](https://mattmullin.space/bennu?terrain)

Zoom into the globe or select **Places → Explore at center**. Each patch uses one of 800 [OLA v21 public terrain models](https://sbnarchive.psi.edu/pds4/orex/orex.altimetry/data_derived_altimetry_lidar_tileset_models/global_tileset_models/OLAv21_05cm/). The viewer tests the nearest tile intersections, displays one roughly 50 m square patch at a time and returns to the globe when you zoom out. Edges, steep slopes, missing coverage and archive outages can limit exploration. On a failed request the current surface remains in view.

[terrain.mjs](terrain.mjs) accepts only identifiers from [the catalog](site/catalog.js). It requests the FITS header and the three body-fixed position planes from NASA PDS, converts kilometres to metres, rounds coordinates to 2 mm, then delta-encodes and compresses them. The browser builds 2 million triangles from the original 1,002,001 posted vertices. A 5 cm grid describes the derived terrain sampling. The point spacing, beam footprint and vertical accuracy of individual measurements differ.

**PolyCam** projects [NASA’s panchromatic global mosaic](site/atlas/index.json) onto the measured relief. The source image is 31,417 × 15,709 pixels with about 5 cm per pixel at the equator. The browser requests only neighboring WebP sections from a set of 128. It uses body-fixed longitude and latitude. Different source shape models, illumination, terrain slopes and camera registration can produce offsets. Missing polar coverage and edges expose the shaded mesh.

The blue ring marks Osprey, the backup sample site. The [1 cm SPO v54 product](https://sbnarchive.psi.edu/pds4/orex/orex.altimetry/data_derived_altimetry_tag_digital_terrain_models/tag_products/TAG_SPOv54/) uses the same combined terrain technique as Nightingale. [Osprey camera fits](osprey-poses.json) project 35 calibrated May 26, 2020 frames over about 99.8% of its grid. Only Nightingale has a collection event and comparison slider.

## Nightingale up close

[Explore the 1 cm grid](https://mattmullin.space/bennu?nightingale&cm) · [Compare PolyCam photographs](https://mattmullin.space/bennu?compare) · [Watch touchdown](https://mattmullin.space/bennu?touchdown)

The 1 cm view uses the [PDS SPO v54 combined terrain model](https://sbnarchive.psi.edu/pds4/orex/orex.altimetry/data_derived_altimetry_tag_digital_terrain_models/tag_products/TAG_SPOv54/). It combines laser measurements with stereophotoclinometry. All 1,002,001 vertices remain. Grid spacing is 1 cm over roughly 10 × 10 metres. It does not imply independent centimetre resolution or accuracy. The gold ring tracks rounded coordinates. Its size has no physical meaning.

[Rebuild the close-up](nightingale.mjs) with Node and curl. The script verifies original files by SHA-256, reads body-fixed XYZ from FITS planes 4–6, converts km to metres, subtracts the reference origin and packs coordinates in 0.5 mm steps. The viewer constructs two faces per cell in grid order. Elevation uses the same radius datum as the wider views.

The overlay uses 33 [calibrated PolyCam reflectance frames](https://sbnarchive.psi.edu/pds4/orex/orex.ocams/data_calibrated/recon_c/) from March 3, 2020. [Camera coefficients](polycam-poses.json) give camera XYZ in metres and a fitted matrix for each exposure. For each surface point, multiply the row vector (XYZ − camera) by the matrix and divide the first two components by the third to get zero-based FITS column and row. The coefficients are derived registration estimates for visualization, not official SPICE kernels.

The fit started with [NAIF trajectory and camera kernels](https://naif.jpl.nasa.gov/pub/naif/ORX/kernels/) including orx_200226_200331_200316_od234-N_v1.bsp, orx_sc_red_200303_v02.bc, orx_struct_polycam_v02.bc, orx_ocams_v07.ti, orx_v15.tf and bennu_v17.tpc. Camera coordinates were adjusted by a 2D affine fit maximizing local contrast correlation with the illuminated terrain and its relative albedo. The supplied coefficients freeze the fit for reproducible projection. The resulting map samples each triangle at three intervals per side per grid step. It masks occlusions approximately, gives more weight to frame interiors, and stretches reflectance with a square root. Features can shift near steep faces and seams. Uncovered areas use relief shading. Choose **Relight** for simulated lighting without photographs.

The comparison uses [NASA's released before and after photographs](https://www.nasa.gov/solar-system/nasas-osiris-rex-leaves-its-mark-on-asteroid-bennu/) in their original framing. Viewing and illumination differ. The [SamCam footage](https://svs.gsfc.nasa.gov/13745/) is a silent square crop of the contact sequence at the release playback speed. Neither is a second LiDAR survey. See the [manifest](site/manifest.json) for attribution and dates.

## Run the app

For streaming terrain, run `node serve.mjs` with Node 20 or later and open [the full viewer](http://127.0.0.1:8731/bennu/). Run `node check-area.mjs` after installing dependencies with BENNU_URL set to that address. The production route uses [the same handler](terrain.mjs) at /bennu/terrain/[id] and resolves the catalog import from the static viewer folder.

The static version includes the globe, both 1 cm sites and the Nightingale 5 cm model. It can run without the archive endpoint. The ready-to-serve app lives in [site](site). From this directory, run the command below and open [the local viewer](http://127.0.0.1:8731/). No build or API key is needed.

```sh
python -m http.server 8731 --bind 127.0.0.1 --directory site
```

Use [the map](http://127.0.0.1:8731/?elevation) or [the flight scene](http://127.0.0.1:8731/flight/). Press H to hide controls, F for fullscreen and R to reset the globe. The globe also accepts E for elevation, L for the light direction and Space for a flyby.

## Work with mission data

- **Global terrain** comes from the [NASA SVS OLA v21 Poisson surface](https://science.nasa.gov/svs/asteroid-bennu-3d-models/). The original model has 17,866,836 triangles. [mesh.mjs](mesh.mjs) checks the source hash, transform, orientation and dimensions, converts kilometres to metres and builds two simplified meshes with meshoptimizer. [surface.py](surface.py) derives a field of surface normals from the full model. The browser simulates lighting. [Geometry and processing record](site/manifest.json).
- **Radial elevation** is the distance to the model origin minus 244.605 m, the radius of a sphere with this model’s volume. The reference highlights the equatorial ridge. It is independent of gravity. A tap samples simplified triangles and the displayed precision is not a statement of accuracy. Coordinates use +Z north and east longitude from +X toward +Y.
- **Nightingale** uses a separate [NASA PDS regional terrain tile](https://arcnav.psi.edu/urn%3Anasa%3Apds%3Aorex.altimetry%3Adata_derived_altimetry_lidar_tileset_models). The source grid spacing is 5 cm. The close-up has its own color range, the same height reference and a rectangular data boundary. The marker projects the [rounded sampling coordinates](https://link.springer.com/article/10.1007/s11214-022-00887-2) onto the active mesh and hides behind terrain. It marks an approximate area. Select its label to zoom in or [go directly to the site](https://mattmullin.space/bennu?nightingale). **5 cm** preserves all 1,002,001 grid vertices and 2,000,000 triangles (positions rounded to 2 mm). The lower-right bar measures projected distance. Grid spacing differs from laser footprint and vertical accuracy.
- **Individual returns** are available from [NASA PDS Orbital B calibrated L2A v21](https://sbnarchive.psi.edu/pds4/orex/orex.ola_v5_0/data_calibrated_l2a_v21/orbit_b/). Start with [the label for scan 04000](https://sbnarchive.psi.edu/pds4/orex/orex.ola_v5_0/data_calibrated_l2a_v21/orbit_b/20190701_ola_scil2Aid04000_v002.xml) and [flight.py](flight.py). The replay samples every ninth accepted return plus the last, giving 348,226 points. The virtual camera and visible laser illustrate the observation. Vehicle positions and pointing combine data from the table and [NAIF](https://naif.jpl.nasa.gov/pub/naif/ORX/kernels/). The [NASA spacecraft model](https://science.nasa.gov/resource/osiris-rex-3d-model/) is adapted for the mapping configuration. [Flight sources and checks](site/flight/sources.json).
- **Survey movie** uses a separate reconstruction. The 892 scans span July 1 through August 5, 2019. Fourteen short windows per scan yield 1,124,227 accepted samples. The lasting cloud is a subset of 1.8 million vertices of the published model. Estimated scan footprints and repeat visits determine when points appear. The timeline varies in speed and omits individual occlusions. The closing shot blends two [PolyCam maps](https://science.nasa.gov/svs/asteroid-bennu-3d-models/) on the OLA shape. See [Seabrook et al.](https://doi.org/10.3847/PSJ/aca011) for the mission processing.

## Rebuild or test

For the optional build tools, use Node 20+, Python 3.9–3.11, curl, and an installed Chrome. Run commands from this directory. The Python rebuild downloads large mission products and needs several GB of memory. The original downloads and finished movies are excluded from Git.

```sh
npm ci
node check-all.mjs
```

The checks use a temporary loopback server, exercise desktop and emulated phone controls, regenerate offline HTML and check the spacecraft replay. To regenerate the underlying assets instead, install the Python requirements in a virtual environment, then run in order.

```sh
python -m pip install -r requirements.txt
node mesh.mjs
python surface.py
python tile.py
node tile.mjs
python elevation.py
node nightingale.mjs
node nightingale.mjs --osprey
node catalog.mjs
# Install rasterio for Python before rebuilding the photo tiles
node atlas.mjs
python flight.py
npm run offline
```

For the optional 41-second film, first complete the rebuild above. The survey sampler downloads byte ranges from 892 tables. Run the following on a machine with hardware WebGL and plenty of free storage.

```sh
python survey-get.py
python survey-ck.py
python survey-prepare.py
python survey-ocams.py
python survey-registration.py
node survey-capture.mjs --4k
python survey-check.py --4k
```

Drop the 4K flag from both commands for 1080p. The capture and desktop checks use Playwright. The lighting, enlarged dots, false colors and time compression are illustrative.

## Credits

NASA / University of Arizona / CSA / York University / MDA. NASA SVS model by Kel Elkins. NASA VTAD, NASA PDS Small Bodies Node and NASA/JPL NAIF. PolyCam imagery from the OSIRIS-REx team. The repository [license](../../LICENSE) covers our code. Mission products and third-party components retain their respective terms and attribution. [Three.js](site/vendor/three-LICENSE.txt) · [meshoptimizer](site/vendor/meshopt-license.md).
