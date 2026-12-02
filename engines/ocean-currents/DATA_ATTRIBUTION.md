# Dataset attribution

The repository includes one 2007-07-24 12:00 UTC global surface snapshot derived from **ECCO2 Cube92 quarter-degree latitude/longitude** UVEL, VVEL, and THETA files on the [NASA Advanced Supercomputing data portal](https://data.nas.nasa.gov/ecco/cs_510/). The [NAS readme](https://data.nas.nasa.gov/ecco/cs_510/readme.txt) documents the grid, fields, units, vertical levels, and 3-day averaging. The snapshot manifest records the exact source granule URLs, original metadata, surface depth, timestamp, and prepared-file SHA-256. Source files were accessed 23 November 2026.

The larger ten-snapshot period is prepared locally and excluded from Git. Prepared ECCO2 data are separate from the MIT-licensed application code. The [ECCO Consortium citation guidance](https://ecco-group.org/products.htm) gives this dataset citation format:

The map and globe's colorful flow images are derived streamlines from each source snapshot's UVEL/VVEL direction, colored by its THETA field. They are visual illustrations of the model fields; the separate binary grids retain the original numeric values for particle advection and validation.

> ECCO Consortium. [Product Release Year]. [Product Name]. Dataset accessed [YYYY-MM-DD] from [url/or ftp site of data access].

The land outline is Natural Earth 1:110m public-domain geometry.
