# Weather → Food
## The summer corn stopped growing

After running the build, open **Weather-Food.html** directly in a browser. This self-contained edition works offline. The map, time series, typefaces, Ask and evidence notes are embedded. External links to originals need a connection. No account, installation or server is required to explore.

Select a place on the map, choose a layer and drag the timeline. The map keeps the same camera across chapters. Use Space to play or pause when the page has focus, the arrow keys to step, Home and End for the limits, F for fullscreen and Escape to close a sheet. The timeline plays the current layer only. Select Markets to explore calendar months independently of the weather week.

Use **Ask** for questions such as “Compare Sangamon County yields”, “Illinois condition on August 5, 2012”, “How much of Iowa was in severe drought on August 7?” or “Corn price in June 2012”. Specify which state for a shared county name, or enter a five-digit FIPS. Weekly questions use the displayed week when no date is supplied. Weather answers describe the selected cell.

### How to read this case

- **Weather** uses [NASA POWER](https://registry.opendata.aws/nasa-power/) daily MERRA-2 fields. The [Zarr metadata](https://nasa-power.s3.us-west-2.amazonaws.com/merra2/temporal/power_merra2_daily_temporal_lst.zarr/.zmetadata) specify local solar time, °C for T2M_MAX, mm/day for PRECTOTCORR and a dimensionless GWETROOT. These daily products already have the required units. The 17 × 16 native grid covers both states. Colors clip to their outline. Each value is the count of days reaching 35°C, accumulated precipitation or mean relative root-zone saturation for the seven days through Sunday. Wetness is distinct from volumetric water content. Each normal averages those exact calendar windows in 1981–2010. A missing day invalidates the window. No downscaling, hourly estimates, crop masks or field estimates are used.
- **Drought** maps the [U.S. Drought Monitor archive](https://droughtmonitor.unl.edu/Data/shapefiles_m/) for the preceding Tuesday. The U.S. Drought Monitor is jointly produced by the National Drought Mitigation Center at the University of Nebraska–Lincoln, USDA and NOAA. The app unions D2, D3 and D4 polygons before computing percentages of total mapped area in EPSG:5070, using [Census 2018 generalized boundaries](https://github.com/topojson/us-atlas). Simplification for display follows calculation. The two state series differed from official D2+ figures by at most 0.02 percentage points across 28 checks. The map offers context given overlapping climate inputs.
- **Land** reads the original [Crop Progress releases](https://esmis.nal.usda.gov/publication/crop-progress/2012-08-06) for 14 Sundays from June 3 through September 2, 2012. Good and excellent are summed. The 18-state figure weights the prior year's planted area. The final report was published Tuesday, September 4. County and state survey values come from the pinned [AgML NASS archive](https://huggingface.co/datasets/Project-AgML/usda_nass_crop_statistics/tree/0773bd22d8507b0029e4ed27e4e05faa3c2fbad2), using all production practices for corn grain. Annual yield uses harvested acres. Of 201 counties, 5 lack separate records for 2011 and 12 for 2012. All are in Illinois. No “Other Counties” aggregates were distributed, and absence alone does not establish a suppression reason. The “stopped growing” headline describes crop stress across the region. The measurements do not define a physiological growth stop.
- **Markets** uses [ERS Feed Grains Yearbook](https://www.ers.usda.gov/data-products/feed-grains-database/feed-grains-yearbook-tables) tables 9, 1 and 4. The national price chart shows nominal monthly farm receipts per bushel, January 2012 through August 2013. Each dot is a reported month. Lines connect successive observations. [Season averages](https://www.ers.usda.gov/amber-waves/2014/november/higher-corn-returns-changes-corn-farm-dynamics) use September through August. December 1, 2012 stocks and August 2013 ending stocks describe different dates. The [January 11, 2013 NASS release](https://www.nass.usda.gov/newsroom/archive/2013/01-11-2013) supplies contemporaneous U.S. comparisons. Its 123.4 bu/acre yield differs from the later ERS historical estimate of about 123.1. The market chapter is retrospective. Its dated release remains visible while scrubbing earlier months.
- [ERS weather attribution](https://www.ers.usda.gov/data-products/charts-of-note/76883) compares 2012 with expected U.S. yield. Comparing one harvest to the next answers a different question. Trend, irrigation, planting and harvested acreage mix also matter. Demand, inventories, exports and other market forces can affect prices. This case offers no shortage forecast or independently identified causal estimate.

### Evidence and local queries

See **data/manifest.json** for units, valid dates, input URLs, timestamps and checksums. Each weekly survey has its original report URL. All grid observations inherit the source, native coordinates, local solar time and period in weather.json. The date on an annual or monthly record is its observation period. A retrieval timestamp records file acquisition, distinct from a publication date. Input files are cached locally during regeneration. The distribution ZIP excludes raw caches and installed dependencies.

Ask uses a limited English grammar and deterministic queries. Inspect window.foodTools in a browser console, including county_yield('17167', 2012), drought_area('19', '2012-08-07'), price('2012-08') and compare('17', 'yield', 2011, 2012). Results retain units and evidence keys. Unsupported wording can require rephrasing. No paid or remote inference is enabled. The optional **local-intent.js** developer adapter is disabled. When deliberately imported in the served source edition, interpret(question, installedModelName, window.foodTools, window.storyState) lets a local Ollama model select a metric from a fixed list. Only the deterministic tools return numbers and explanations. No model was installed to test this optional path.

### Reproduce the build

Use Python 3.11 with curl on PATH and Node.js 22 or newer. Run these commands in a fresh copy of this folder. Raw files are reused when present. Future source revisions can change checksums or fail the explicit version and vintage checks.

```sh
python -m pip install -r requirements.txt
python scripts/downloads.py
python scripts/geography.py
python scripts/markets.py
python scripts/reports.py
python scripts/harvest.py
python scripts/power.py
python scripts/verify.py
python qa/review-data.py
python scripts/verify.py
npm install
npx playwright install chromium
npm run build
npm test
node qa/review-ui.mjs
npm run capture

```

The second verification includes the independent checks in the manifest. For development, serve the folder on loopback with `python -m http.server 8020 --bind 127.0.0.1` and open [the source edition](http://127.0.0.1:8020/). The automated tests launch their own temporary loopback server and also load the standalone file with networking disabled. CHROME_BIN can specify a local browser executable.

D3, US Atlas, Inter and Newsreader notices are in vendor/. Drought maps are adaptations of the archived polygons. See the [U.S. Drought Monitor credits](https://droughtmonitor.unl.edu/About/Permission.aspx).
