# Saharan dust along the CALIPSO ground track

Run npm install and npm run build to generate the offline viewer. [Source manifest](manifest.json)

The June 23, 2020 CALIPSO pass runs from 31.252° N to 12.625° N, passing over the Dominican Republic. The extended section includes 415 consecutive Level 2 profiles and their 6,225 individual Level 1B shots. Distance along the track between the first and last midpoints is about 2,113 km. The first frame starts mid-scan to show the curtain being built. The final view includes the whole section. In the interactive version, scrub all the way left to start over the Atlantic north of the plume.

Drag to orbit, Shift-drag to pan, scroll to zoom or use two fingers. Click a Level 2 cell for details. Tap Backscatter to switch to the finer Level 1B measurements. Toggle it off to return to the dust, clear-air and optional cloud layers. Use the circular arrow to restore the directed camera.

## Reading the measurements

- Warm colors show the [V5.00 Level 2 aerosol profile](https://data.nasa.gov/dataset/calipso-lidar-level-2-aerosol-profile-v5-00) 532 nm extinction coefficient in km⁻¹, only where both halves of the bin carry the dust subtype. This narrower selection excludes polluted dust and dusty marine aerosol. Log scale from 0.02 to 1.25 with smaller positive values assigned the lowest color.
- Hatched teal shows where CALIOP classified both halves as clear air with zero reported cloud and aerosol fraction. **No aerosol detected** does not establish zero dust. A dilute layer may fall below detection. Transparent gaps include other aerosol types, clouds, low energy, opacity, rejected retrievals and terrain. No missing cells were filled.
- In the layer from 1.5 to 4 km at 27.3–28.1° N, 736 of 756 bins met the clear-air screen and none met the dust screen. At 18–19° N, 749 of 924 bins met the dust screen and five met the clear-air screen. These are bin counts, not independent samples or volumetric estimates. The visible boundary is one transect through the [documented dust event](https://science.nasa.gov/earth/earth-observatory/a-dust-plume-to-remember-146913/).
- Backscatter displays total attenuated backscatter at 532 nm in km⁻¹ sr⁻¹, including air molecules, particles, clouds and instrument noise. This is **not a dust classification**. The [Level 1B grid](https://ntrs.nasa.gov/citations/20260000500) in this altitude range has one shot per nominal ~333 m along track and ~30 m vertical bins. The interactive view uses individual data values, nearest-sample rendering and a fixed asinh scale with pivot 0.001 and white at 0.05. Negative returns remain in the source and map to the lowest color. Zoom for individual samples. The overview cannot resolve 6,225 columns on a typical display.
- The Level 2 reporting grid is 5 km by about 60 m. Feature detection can use averages spanning 5, 20 or 80 km. Rendering at 3072 × 3840 pixels improves presentation without creating new measurements. Atmospheric height varies from 60× to 180× for readability. The spacecraft model, beam and pulse timing are schematic. The close-up beam follows the exaggerated curtain edge and the orbital view connects the instrument to the footprint. No off-track volume is inferred.

## Extraction and checks

NASA / CNES CALIPSO, NASA Langley ASDC, historical V5.00 reprocessing. The NASA mission ended in 2023. See [profile quality summary](https://ntrs.nasa.gov/citations/20260000776), pp. 15–16 and 25–31. The original bounding box selects this granule, then the extraction follows rows 510 through 924 in the same file, inclusive and zero-based. Profile midpoint times span 06:45:19.373 to 06:50:27.379 UTC. Manifest entries contain exact granule IDs, input hashes and source URLs.

APro and CPro must match on the full time, coordinate, altitude, profile ID and atmospheric description arrays. Level 1B shot groups match the first and last IDs and all three reported times and footprint coordinates. Spacecraft positions come from Earth-centered rotating coordinates in the Level 1B file. The actual altitude of 687.44–688.97 km agrees with the lowered orbit even though the legacy metadata range starts at 700 km. A WGS84 ellipsoid carries the geolocated slice. Geographic context uses NASA Blue Marble June 2004 relief and Black Marble 2016 night lights, separate from the 2020 observation.

The executable specification is extract.py. All layers use native altitude centers between 0 and 6 km above mean sea level. The Level 2 masks reject nonzero column low-energy flags, bins below the maximum local surface height, and bins at or below a no-signal classification or opacity flag. Clear air requires both full AVD words equal to 1, excluding restricted searches, plus both layer fractions zero. Dust requires tropospheric aerosol type 3, subtype 2, and CAD scores −100 through −21 in both halves. CPro requires cloud type 2 and CAD 21 through 100. Both require 532 nm extinction QC 0, 1 or 2, positive finite extinction within the respective 1.25 or 12 upper bounds, and uncertainty from 0 to below 99. The optional QC 0–1 filter removes 1,854 dust cells with reduced lidar ratios, which can bias the retrieval high. Cloud presence appears in white only if enabled.

For Level 1B the script checks the 532 nm and location quality flags relevant to single shots, rejects energy below 0.05 J, fill, nonfinite data and returns within 90 m of or below the local surface. It applies the Level 2 opacity stop conservatively to all 15 corresponding shots. Retained values are stored as little-endian float32 in base64, with NaN for excluded bins. The finer grid does not imply a dust retrieval at that resolution.

The build was checked against all 11,385 exported dust extinction values, 18,200 clear-air labels and 1,176,653 retained Level 1B values. Browser tests use the local file in desktop Chrome and touch emulation at 390 × 844 and 320 × 640. Physical phone hardware was not tested.

## Figure design

The three numbered views share the same measured track. The beam and ranging diagram use one illustrative clock at 10 Hz, or six frames per round trip at 60 fps. This animation speed is independent of the archived observation times and the instrument pulse rate.

The 18-second movie opens on the measured dust profile, shows lidar ranging, then labels the full transect. The two leader lines point to Level 2 profile and altitude indices (80, 45) and (272, 55) in the subset, respectively. The dust sample passes the stricter QC filter. The matched clear-air example is a non-detection. Latitude ticks are interpolated from adjacent profile centers. The logarithmic extinction scale uses the same fixed bounds throughout.

The 4K render uses locally installed Avenir Next LT Pro Regular, Bold and Italic. The offline page tries those faces, Avenir Next, Avenir, then the system fallback. No font files are redistributed. The 4K script checks all three faces before encoding. The previous version remains separate.

## Reproduction

Use Node 20.10+ with the pinned dependencies in package.json. The parent workspace already provides them. For a standalone source copy, run npm install here and install Chrome or Playwright Chromium. The processed subset and both textures are included.

```powershell
node build.mjs
node render.mjs test
node check-pulses.mjs
node render.mjs laser-preview
node render-4k.mjs laser-video
```

The movie uses the local file with ?capture&laser and deterministic frame times, 1,080 frames at 60 fps in H.264. The supplied interactive page plays without a server or login. To retrieve the original HDF4 files and rebuild assets, use Python 3.11 with requirements.txt and Earthdata Login access to ASDC via a local netrc entry for urs.earthdata.nasa.gov. Run python extract.py before the above commands. The script reuses the original pass cache in ../raw when available and otherwise creates raw here. The archive excludes credentials, the original HDF files and the movie.
