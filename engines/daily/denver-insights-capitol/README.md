# Colorado State Capitol | Denver, Colorado

[Launch the viewer](https://mattmullin.space/daily/denver-insights-capitol/index.html)

![Oblique view of the Colorado State Capitol in airborne laser returns](site/cover.jpg)

The dome appears as bands of points. Airborne instruments see the roof more readily than vertical walls. Gaps are left open. No meshes, photographs, inferred classes or simulated returns are included.

## Explore

Run `python -m http.server 8000 --directory site` here and open http://localhost:8000/index.html in a WebGL 2 browser. Drag to orbit. Shift-drag or right-drag to pan. Scroll to zoom. On touch screens use one finger to orbit and two to pan and pinch. Tap for the closest projected return within eight screen pixels. Overlapping layers are transparent, so this may select a deeper return. Heights are NAVD88 metres.

Choose Fly or scrub through the 12-second approach. Press H to hide controls or enter fullscreen. Tap the clean view to play or pause and double tap to exit. The circular arrow resets the camera.

## Data and reproduction

Data and derived imagery © U.S. Department of Transportation, ARPA-I INSIGHTS / MIT Lincoln Laboratory, June 13, 2025. [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). [Release](https://registry.opendata.aws/arpa-i-insights/) · [STAC tile selection, URLs, hashes and counts](site/source.json).

Four geiger-mode airborne LAS tiles contain 8,262,384 records. The 88 m radius around the dome retains 2,602,072 across the Capitol and its surroundings. The density slider draws a prefix of a reproducibly shuffled sequence. No reduction at 100%. Edge brightness fades over 18 m. Elevation maps blue to gold with brightness modulated by return intensity. The alternate palette maps raw intensity from 600 to 6600 with clipped endpoints. Neither view shows natural colour or calibrated reflectance. The renderer takes the brightest contribution per channel at each pixel.

Run `python build.py` with Python 3.12, NumPy 2.3.5 and curl. This downloads and verifies the four LAS files in the parent folder and recreates the seven ordered binary parts. Each little-endian record contains four unsigned 16-bit values. Subtract 32768 from XYZ, multiply by 0.01 and add origin_ft from the manifest to recover EPSG:6430 easting and northing and NAVD88 height in US survey feet. Multiply by 1200/3937 for metres. Storage resolution does not establish measurement accuracy. The fourth field is unchanged intensity.

Run `bash movie.sh` with g++ and FFmpeg with libx264 to generate a full-density silent 3840 × 2160 RGB point rendering encoded as H.264 at 30 fps and a smaller 4K delivery copy in the parent directory. The movie uses soft point footprints tuned for the export resolution. Encoding can vary by machine.
