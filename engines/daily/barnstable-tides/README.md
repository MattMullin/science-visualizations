# Barnstable Tides

[Explore the map](https://mattmullin.space/daily/barnstable-tides/index.html) · [Open the tide clock](https://mattmullin.space/daily/barnstable-tides/clock.html) · [Watch the 4K time lapse](https://mattmullin.space/daily/barnstable-tides/film.html)

The clock and film show the entire mapped waterway from Scorton Creek across Barnstable Harbor to the eastern flats. The film advances from 4:58 AM through 10:51 AM high tide to 5:43 PM EST on December 24, 2026. A [Scorton Creek close-up](https://mattmullin.space/daily/barnstable-tides/scorton.html) follows the same cycle. The clock follows the viewer's time zone on the clock page. The map uses Cape Cod time.

The wide view uses the 4 m overview across the full 20.48 km survey window. On tall screens the tide clock rotates the shoreline so the west end is at the bottom. The clock and film fade the northern and southern limits into the background using the edge of the 8 m survey mask. This affects only display color. The terrain and coverage mask stay unchanged.

The render uses [NOAA Beach Point predictions](https://tidesandcurrents.noaa.gov/noaatidepredictions.html?id=8447335) with six-minute Boston reference predictions and USACE 2018 airborne topobathymetric LiDAR via NOAA Digital Coast. The 1 m DEM is available around Scorton Creek and 4 m and 8 m overviews cover the wider harbor. A separate surface layer uses aerial water evidence and the observed persistence of the low channel. Water extent and ripples are illustrative. The predictions do not measure local current, water depth or surge. Unsuitable for navigation or flood decisions.

See [data, uncertainties and simulation notes](waterway/README.md). Public source URLs and grid information are in [survey.json](waterway/survey.json). The Windows host is separate from this browser release.

## Rebuild the map and clock

From this directory use Python 3.11 with the standard library. The supplied processed survey tiles are sufficient to reproduce the public views. Regenerating the entire native regional survey requires additional data and packages as described in the waterway notes.

```sh
cd waterway
python tidal.py --lite
cd desktop
python build.py
cd ..
python web.py ../site
python -c "import shutil; [shutil.copyfile(p,'../site/'+p) for p in ['cover.jpg','harbor-cover.jpg']]"
cd ..
python -m http.server 8000 --bind 127.0.0.1 --directory site
```

Open http://127.0.0.1:8000/index.html. The 4K movie is generated separately.

## Render the movie

Install Google Chrome and FFmpeg with libx264, and use Node with Playwright. Start from this directory after the map build. The renderer stores 900 JPEG frames per film in cache/harbor-frames and cache/tide-frames and uses them on retries. Use an empty frame directory for a new render. Set the FFMPEG environment variable if ffmpeg is outside PATH.

```sh
npm install --no-save playwright@1.56.1
cd waterway/desktop
node movie.mjs
python encode.py
node cover.mjs
node movie.mjs --scorton
python encode.py --scorton
cd ..
python -c "import shutil; shutil.copyfile('../film/Barnstable Harbor - Full Tide Cycle - 4K.mp4','../site/barnstable-harbor-4k.mp4')"
python -c "import shutil; shutil.copyfile('../film/Scorton Creek - Barnstable Tides - 4K.mp4','../site/scorton-creek-4k.mp4')"
node test-web.mjs
```

Both films were captured at 3840 × 2160 with a device pixel ratio of 1, 30 fps, 30 seconds, no audio. The recording clock is fixed to Eastern time. Each frame samples a new prediction time. The encoder fully decodes both the master and the posting copy to verify frame count. See [harbor checksums](harbor-verified.json) and [Scorton Creek checksums](scorton-verified.json). Browser, graphics driver, fonts and encoder versions can change encoded bytes.
