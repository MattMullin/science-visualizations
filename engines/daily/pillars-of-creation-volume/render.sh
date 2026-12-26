#!/bin/bash
set -eo pipefail
P=$(cd "$(dirname "$0")" && pwd)
g++ -O3 -march=native -ffast-math -fopenmp "$P/movie.cpp" -o movie
./movie
ffmpeg -y -loglevel error -f rawvideo -s 5400x3200 -pix_fmt rgb24 -i sky.rgb -vf scale=3240:1920 -q:v 2 "$P/sky.jpg"
./movie 3840 0 359 | ffmpeg -loglevel error -y -f rawvideo -s 3840x2160 -pix_fmt rgb24 -framerate 24 -i - -vf scale=out_color_matrix=bt709 -pix_fmt yuv420p -colorspace bt709 -color_trc bt709 -color_primaries bt709 -c:v libx264 -threads 5 -preset veryfast -crf 15 -movflags +faststart Pillars.mp4
