# Pillars of Creation

[Fly into M16](https://mattmullin.space/daily/pillars-of-creation-volume/index.html)

![Opening view of the modeled pillars](desktop.png)

The tallest pillar hides a second cloud. Choose **Side view** to see all four, then orbit back until the two line up. **Observations** opens the original Hubble and Webb comparison. The black wedges are outside the Webb image footprint.

Drag to orbit, shift-drag or right-drag to pan, and scroll to zoom. On touchscreens use one finger to orbit and two to pan or pinch. Play follows a 15-second approach. Scrubbing returns you to the flight track. Press H or choose Hide for a clean view, then tap to restore.

[Mobile view](mobile.png) · [Side view in illustrative infrared](desktop-side.png)

## What comes from data

Leah Hustak and Ralf Crawford (STScI), NASA’s Universe of Learning, created the [four-cloud model](https://science.nasa.gov/asset/webb/pillars-of-creation-model-for-3d-printing/). This project uses the [positioning reference](https://science.nasa.gov/3d-resources/pillars-of-creation/) without a printing base. The relative placement and shape of 1A, 1B, 2 and 3 are science-informed estimates. See [NASA’s explanation](https://science.nasa.gov/missions/hubble/new-hubble-webb-pillars-of-creation-visualization/) and [SVS](https://svs.gsfc.nasa.gov/31274/). Earth view is an approximate perspective match. No physical distances are inferred from print units.

The STL contains 737,170 triangles. The pipeline pairs surface crossings on rays along +Y and builds a signed distance field on a 192 × 320 × 384 grid in X, Z, Y order at four cells per print unit. Multiscale turbulence displaces and modulates the density near the model. A directional sweep estimates attenuation toward an illustrative light source. The WebGL2 shader marches the volume front to back with adaptive resolution and step lengths. Infrared mode lowers extinction and changes the palette. The density, illumination, emission colors, star field, and camera path are artistic interpretations. Neither render is telescope footage or a measured 3D density map.

[Hubble and Webb observations](https://science.nasa.gov/asset/webb/pillars-of-creation-hubble-and-webb-images-side-by-side/) credited to NASA, ESA, CSA, STScI and Hubble Heritage Project. Processing by Joseph DePasquale, Anton Koekemoer and Alyssa Pagan (STScI). The site splits the published pair down the middle and JPEG encodes each half without reprojection. Hubble maps F502N, F657N and F673N to blue, green and red. Webb NIRCam program 2739 maps F090W, F187N, F200W, F335M, F444W and F470N to purple, blue, cyan, yellow, orange and red. These are assigned colors.

Source material is credited for educational use under [NASA media guidance](https://www.nasa.gov/nasa-brand-center/images-and-media/). No NASA endorsement is implied.

## Run and reproduce

Serve this directory with `python -m http.server 8154` and visit http://localhost:8154/ in a WebGL2 browser with DecompressionStream. Serve dust.gz as a binary file. The viewer also recognizes an already decompressed response.

To rebuild from NASA downloads on Linux, set P to this directory and work in a fresh scratch folder with 8 GB available RAM. The first script checks both SHA-256 values before processing. If the NASA image service re-encodes the PNG, check the new payload against the credited pair before accepting a new digest.

```sh
P=$PWD
mkdir -p ../pillars-build
cd ../pillars-build
python -m pip install numpy==2.3.5 scipy==1.17.0 pillow==13.0.0
python "$P/prepare.py"
bash "$P/render.sh"
gzip -n9c web > "$P/dust.gz"
ffmpeg -i Pillars.mp4 -frames:v 1 -vf scale=1440:810 -q:v 2 "$P/cover.jpg"
ffmpeg -v error -xerror -i Pillars.mp4 -f null -
ffprobe -v error -show_streams Pillars.mp4
sha256sum Pillars.mp4
```

The offline C++ renderer integrates 12 density samples per slab across 64 depth slabs, then composites the projected radiance and transmittance along each native 3840 × 2160 pixel ray. The path looks along +Y, so the depth order is fixed. This specialized renderer uses finer noise than the interactive shader. Its 360 frames at 24 fps are encoded directly to silent H.264. Compiler, CPU and encoder differences may affect binary hashes.

With the viewer served locally, install Playwright for Python and Chromium, then run `python "$P/test.py"` in scratch. Set CHROME to a Chromium executable if needed. The tests use desktop and emulated phone viewports, including synthetic multitouch. They do not measure physical phone performance.
