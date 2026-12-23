# Science Visualizations

An open-source science visualization atlas designed for a 180-day publishing
series. The first published project is [Saharan Dust](projects/001-saharan-dust/README.md),
released on 23 November 2026. Explore it in the [public gallery](https://mattmullin.github.io/science-visualizations/science/).

This checkout contains the **public project package and reusable renderer**.
The private scheduling, credential and long-running worker infrastructure is
kept outside this public repository.

## Aerosols in Motion

[Explore the globe](https://mattmullin.space/aerosols/explore.html) · [Source code and setup](engines/aerosols/) · [NASA source files](engines/aerosols/NASA-source-files.csv) · [Watch the film](https://mattmullin.space/projects/aerosols-in-motion) · [Download the 4K MP4](https://mattmullin.space/aerosols/aerosols-in-motion-4k.mp4)

Follow 45 days of atmospheric transport from August 1 through September 14, 2024. The globe uses 360 three-hour averages from [NASA GMAO’s GEOS-FP archive](https://portal.nccs.nasa.gov/datashare/gmao/geos-fp/das/Y2024/), collection `tavg3_2d_aer_Nx`. Each field measures dimensionless optical thickness at 550 nm through the entire air column.

| Color | Aerosol | GEOS-FP variable |
| --- | --- | --- |
| Lavender | Dust | `DUEXTTAU` |
| Blue | Sea salt | `SSEXTTAU` |
| Orange-red | Black carbon | `BCEXTTAU` |
| Green | Sulfate | `SUEXTTAU` |

The WebGL renderer interpolates between model times and scales each color independently. Camera motion and timeline drags are scripted. This independent rendering was inspired by [GEOS Aerosols, NASA SVS #5572](https://science.nasa.gov/svs/geos-aerosols/).

## Reference workflow

```powershell
python -m venv .venv
.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
python scripts/validate.py
python -m pytest -q
python engines/dust/render.py --seconds 20 --fps 20
python scripts/build_gallery.py --base-path /science-visualizations/science/
python scripts/dashboard.py
```

Open `http://127.0.0.1:8765/` to inspect the video, source and limits.
For future unapproved candidates, the dashboard can record natural-language
feedback, reject a candidate, or **simulate** approval. Simulated approval builds a local gallery under
`output/mock-gallery/science/`. It never changes public approval status,
contacts GitHub, or publishes to X. The public gallery publishes cards only
for manifests with `approved: true`, a publication date, and a public project
URL. Approved but unpublished projects can have a deployed demo while they sit
in the seven-project buffer:

```powershell
python scripts/build_gallery.py --base-path /science-visualizations/science/
```

Static output is in `dist/science/`. The base path is configurable for a site
mounted at `/science/`; routing `mattmullin.space/science` requires a domain or
reverse-proxy setup. The GitHub Pages workflow uses the repository path by
default. No custom domain is connected yet.

## GitHub flow

The production adapter in `scripts/github_api.py` creates a candidate branch,
uploads the project package with GitHub's authenticated REST Git API, and opens
a **draft** PR. It requires `GITHUB_REPOSITORY` and a short-lived `GITHUB_TOKEN`
with repository contents and pull-request write permission. Do not put tokens
in files or the public dashboard. The adapter never merges. GitHub Actions
validate source and science on PRs, build a downloadable gallery preview, and
deploy the approved gallery on `main`. Production automation should use a
GitHub App token, because PRs created by the standard Actions `GITHUB_TOKEN`
do not trigger downstream PR workflows.

Large MP4s and scientific source datasets are excluded from Git history.
The first MP4 is stored as a GitHub Release asset; future releases need the
same external-media step before publication.
The small frozen model snapshot is committed to make the renderer reproducible.

## Release rule

Scientific and editorial review, a human PR approval, a working media URL,
and a valid public source URL are required before marking a manifest approved
and merging. No workflow posts to X. The 180 candidate ideas, seven-project
buffer target and three-candidate daily budget are in `backlog.json`. Ideas
require dataset and scientific review before production. The daily planner is
not active production automation yet.

`python scripts/generate_calendar.py` creates a 180-day calendar
starting 23 November 2026. It includes fields for PRs, reviews, media, X
performance and GitHub metrics; collection and publishing remain manual until
authenticated integrations are configured.

## Current status

The Saharan dust source snapshot, renderer, 20-second MP4, thumbnail,
documentation and interactive demo have been reproduced from a fresh checkout.
This is release 1 of 180. The external daily worker, custom domain and X
analytics still require service setup. No X post is published automatically.

