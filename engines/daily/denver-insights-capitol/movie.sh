#!/bin/bash
set -eo pipefail
g++ -O3 -march=native -std=c++17 render.cpp -o ../render
../render 0 359 1 | ffmpeg -v error -stats -f rawvideo -pix_fmt rgb24 -s 3840x2160 -r 30 -i - -an -vcodec libx264 -threads 6 -preset veryfast -crf 16 -pix_fmt yuv420p -movflags +faststart -metadata comment='Airborne LiDAR © USDOT ARPA-I INSIGHTS / MIT Lincoln Laboratory, June 2025. Cropped and false-coloured. CC BY 4.0 https://creativecommons.org/licenses/by/4.0/ https://registry.opendata.aws/arpa-i-insights/' ../Capitol.mp4
ffmpeg -v error -i ../Capitol.mp4 -an -c:v libx264 -threads 6 -preset fast -b:v 52M -maxrate 58M -bufsize 64M -pix_fmt yuv420p -movflags +faststart ../Capitol-4K.mp4
