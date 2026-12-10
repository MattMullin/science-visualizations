# Mars Laser Atlas

The [portfolio version](https://mattmullin.github.io/science-visualizations/science/apps/mars-laser-atlas/) is a static Vite build in `gallery/apps/mars-laser-atlas/`. It requests calibrated spectra from the [public spectrum service](../../services/mars-spectrum-api/README.md), which retrieves original products from NASA PDS on demand. RMI images are linked directly from PDS. Build the deployable version with `VITE_MARS_API_BASE=https://mars-laser-spectrum-api.matwmullin.chatgpt.site` in the environment before running `npm run build`.

An interactive, 3D map of publicly released LIBS spectra from the Curiosity and Perseverance rovers. The current PDS releases yield **14,321 indexed SuperCam spectra** and **31,838 indexed ChemCam spectra**. Derived oxide compositions are available for 13,164 SuperCam and 31,713 ChemCam spectra. Each mission has its own terrain scene derived from its PLACES orbital digital elevation model. Click a point to retrieve the original calibrated FITS or CSV product and view its mean spectrum or individual laser shots.

## Build the real data

The two preparers download the derived LIBS oxide tables, archive observation/index data, localized rover tracks, and PLACES DEMs. They write compact point catalogs and terrain assets into `public/data`. Source archives are cached under `.local/mars-laser-atlas` and ignored by Git.

```powershell
py -3.11 -m pip install numpy Pillow requests astropy
py -3.11 engines/mars-laser-atlas/prepare.py
py -3.11 engines/mars-laser-atlas/prepare_chemcam.py
py -3.11 engines/mars-laser-atlas/prepare_image_index.py
Push-Location engines/mars-laser-atlas
npm ci
npm run build
Pop-Location
py -3.11 engines/mars-laser-atlas/serve.py
```

Open `http://127.0.0.1:8768/`. Use the rover selector to switch between Jezero and Gale. If a local TLS-intercepting proxy makes Python certificate validation fail, run all three preparers with `--insecure` and set `MARS_PDS_INSECURE=1` for the spectrum server.

## Featured science targets

The sidebar and labeled map pins highlight three published targets per mission: SuperCam's AEGIS_0910A, Chignik, and Rainbow Curve, and ChemCam's Elk, Buckskin, and Indianola. Each entry opens a specific matching PDS LIBS observation, its oxide estimate, the calibrated spectrum and individual shots, and a link to the research. These are curated examples, not an automated ranking of mineral discoveries. The accompanying notes distinguish the plotted LIBS chemistry from findings that also require infrared spectroscopy, imagery, or other instruments; the Indianola boron report is not inferred from the oxide panel.

The image index contains NASA PDS Remote Micro-Imager mosaic links, joined by mission sol and observation sequence in the LIBS and image filenames. The app requests the image from the NASA server only when an observation is selected; no image archive is shipped with the app. A target-name check resolves repeated sequences; if no confident match is indexed, the panel says so. This joins 30,922 of 31,838 ChemCam spectra and 13,644 of 14,321 SuperCam spectra to an image link in the current release, about 96.5% combined. The annotated mosaics can show multiple laser points on the same target. The six featured image URLs live in `src/featured_media.json` as a fallback if the generated image index is absent. The spectrum's element-line guide marks representative reference emission wavelengths from the [NIST Atomic Spectra Database](https://www.nist.gov/pml/atomic-spectra-database). These markers are teaching aids, not automated peak assignments or mineral identifications.

The map catalogs are complete locally. Each calibrated spectrum is fetched and cached when clicked, so the first page load does not require a very large archive transfer. To cache every calibrated spectrum referenced by the two catalogs, first inspect the queue, then explicitly start the transfer. This can consume tens to hundreds of GB and take a long time:

```powershell
py -3.11 engines/mars-laser-atlas/cache_spectra.py
py -3.11 engines/mars-laser-atlas/cache_spectra.py --download --workers 4
```

For Vite development, run the Python server and `npm run dev` from `engines/mars-laser-atlas` in separate terminals. Vite proxies `/api/spectrum` to port 8768.

## Scientific interpretation

- The catalogs represent **indexed calibrated LIBS spectra**, not every raw observation of every instrument mode. Each indexed row has an archive spectrum link with individual shot spectra, retrieved on demand. Entries without a derived composition appear gray. Four ChemCam composition rows lack a matching CCS entry in the PDS index and are reported by the preparer but omitted from the map. The SuperCam MOC table repeats nine identical product rows; the importer deduplicates them.
- The map marker is the **localized rover position** at the observation clock. The target is typically metres away. Target-direction and range registration is still needed for a surveyed laser spot location.
- The color shows derived major-element **oxide weight percentage**, not identified mineral abundance. The glow has a small visual radius and does not imply chemistry in unsampled terrain.
- Each orbital DEM is sampled at one of every ten native pixels for interactive display. The source DEMs stay in the local cache.

## NASA PDS sources

- [SuperCam archive](https://pds-geosciences.wustl.edu/missions/mars2020/supercam.htm)
- [Mars 2020 rover PLACES archive](https://pds-geosciences.wustl.edu/missions/mars2020/places.htm)
- [ChemCam archive](https://pds-geosciences.wustl.edu/missions/msl/chemcam.htm)
- [MSL rover PLACES archive](https://pds.nasa.gov/ds-view/pds/viewBundle.jsp?identifier=urn%3Anasa%3Apds%3Amsl_places)

The importer records the exact PDS URLs in the catalog and terrain metadata.
