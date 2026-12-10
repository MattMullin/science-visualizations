# Mars Laser Spectrum API

The public read-only endpoint is deployed at <https://mars-laser-spectrum-api.matwmullin.chatgpt.site>. The worker source is [`index.js`](index.js). It accepts a PDS calibrated LIBS FITS or CSV URL, retrieves the original archive product, and returns a mean spectrum or one laser shot as JSON for the static Mars Laser Atlas. Requests are restricted to the PDS Geosciences host and allowed archive paths.

The service runs separately from GitHub Pages because Pages cannot execute the Python spectrum parser used for local development. The atlas build sets `VITE_MARS_API_BASE` to this endpoint. The PDS remains the source of record; plotted element lines are reference wavelengths, not automatic identifications.
