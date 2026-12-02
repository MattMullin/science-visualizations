# Ocean in Motion

A high-resolution, interactive map and globe of [NASA Scientific Visualization Studio's Perpetual Ocean 2](https://svs.gsfc.nasa.gov/5479/) ECCO2 flow render. The viewer plays one continuous model year, November 13, 2022–November 13, 2023, at 4096 × 2048 and 30 frames per second. The user can scrub by date, pan and zoom the map, rotate the globe, choose a region, and save a frame.

This is NASA's **all-depth “beauty” render**. White indicates shallower flow, and darker blue indicates deeper flow. It is a pre-rendered scientific visualization, not a numeric velocity field. The web UI uses NASA's `dates_SOS.txt` frame dates (every second entry for the 30 fps one-minute edition) to label the timeline. `src/studio-dates.ts` contains those day indices. The one-year segment ends at video frame 1615.

NASA's original one-minute 4096 × 2048 movie is MPEG-4 Part 2, which does not play reliably in modern browsers. The staged copy is trimmed to the one-year period and transcoded to H.264 at the original 4096 × 2048, 30 fps. `pipeline/stage_studio.py` records NASA's URL and original SHA-256 alongside the staged video. Credit NASA Scientific Visualization Studio and Greg Shirah's team, as the source page requests.

## Build

Download [the 4K beauty movie](https://svs.gsfc.nasa.gov/vis/a000000/a005400/a005479/ocean_flow_beauty_1min_025Mbps_4096x204830p_sos.mp4) to `output/nasa-svs-5479-beauty-4096.mp4`. The original SHA-256 is `3270df3cd5f48d5e73dd18e39c9e61f924343d9d549ef27102cc4ce1d16b7b70`. With FFmpeg:

```powershell
ffmpeg -i output/nasa-svs-5479-beauty-4096.mp4 -frames:v 1 -update 1 output/nasa-svs-first.jpg -y
ffmpeg -i output/nasa-svs-5479-beauty-4096.mp4 -t 53.9 -c:v libx264 -preset fast -crf 26 -maxrate 28M -bufsize 56M -pix_fmt yuv420p -movflags +faststart -an output/nasa-studio-2022-2023-4096-final.mp4 -y
npm install
npm run build:ocean:studio
```

`stage_studio.py` splits the browser movie into 16 MiB files to fit the Site host's per-file limit. Its service worker reconstructs standard HTTP byte-range responses, so native video playback and seeking still work. Serve `dist/ocean-currents` over localhost or HTTPS; `npx vite preview --host 127.0.0.1` from `engines/ocean-currents` is suitable. The video chunks live in the static build, so the site does not depend on NASA hosting during playback.

The earlier surface-velocity preparation and flow-map pipeline files remain in `pipeline/` for the 2007 numerical experiment. The current interface plays the newer, all-depth NASA render instead.
