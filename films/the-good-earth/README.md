# The Good Earth — 1968–2026

[Watch the film](https://mattmullin.space/projects/the-good-earth) · [Edit timeline](timeline.csv) · [Source manifest](sources.json) · [English captions](The_Good_Earth.en.srt)

An independent 82-second documentary edit by Matt Mullin. An Apollo 8 astronaut holds a handwritten “Home Movies” card toward the camera. The cut lands on an Artemis II astronaut holding the mission emblem. The voices that follow are Bill Anders, Victor Glover and Frank Borman.

## Rebuild

Use Python 3.9–3.12 on a 64-bit machine with 20 GB free. From this directory in a new Python environment, run the following commands.

```sh
python -m pip install -r requirements.txt
python fetch.py
python cut.py --preview
python cut.py
python delivery.py
```

The downloader retrieves the 15 inputs marked `used` in the manifest, about 15.1 GB. It verifies SHA-256 before accepting a file and supports interrupted downloads where the server permits ranges. The other entries document research and audition material. Set environment variables `MEDIA` and `OUT` to override the default local folders `media` and `out`. The English SRT beside this README is timed to both releases. Copy it alongside the player file or load it as an external subtitle track.

The render uses the FFmpeg binary from imageio-ffmpeg. CPU encoding is the default. For the production settings use `python cut.py --nvenc` followed by `python delivery.py --nvenc` with a compatible NVIDIA GPU. The finishing machine used Windows, Python 3.9, OpenCV 4.5.5, NumPy 1.26.4, Pillow 11.3 and FFmpeg 7.1. The install list uses a newer compatible OpenCV wheel. Set `SERIF` and `SANS` to local font paths if necessary. The poster and titles use Baskerville Old Face and Segoe UI Semibold, with DejaVu fallbacks. Font files are not redistributed. Different encoders, fonts and library builds may change pixels or bytes.

## Picture and sound

- The masters are `The_Good_Earth_4K.mp4` and `The_Good_Earth_1080p.mp4`, 2,460 progressive frames each at 30 fps. The poster is a 3840 × 2160 PNG. The preview is 960 × 540. The delivery script makes a lower-bitrate UHD transfer in `drive/` and a smaller 1080p stream and WebVTT captions in `web/`.
- In [timeline.csv](timeline.csv), times are seconds from zero. Dissolves start on the incoming edit and use the outgoing handle. [cut.py](cut.py) contains the camera positions for photographs, the gain and fade values and all title timings.
- The first countdown comes from the [Apollo Flight Journal launch recording](https://apollojournals.org/afj/ap08fj/01launch_ascent.html). At the rocket match cut the sound switches to NASA Kennedy’s Artemis II launch feed. Alternate camera angles are edited for continuity.
- Anders and Borman come from [Goddard’s 40 MB QuickTime broadcast](https://nssdc.gsfc.nasa.gov/planetary/lunar/apollo8_xmas.html), checked against the [ninth orbit journal](https://apollojournals.org/afj/ap08fj/21day4_orbit9.html). Glover’s transmission comes from JSC’s [flight day six recording](https://images.nasa.gov/details/jsc2026m000073_ArtemisIIFlightDay6Highlights_NoLowerThirds). [NASA’s audio library](https://www.nasa.gov/artemisaudio/) also documents his message. The sources are edited excerpts, not a live exchange. The dedication counts the calendar years 1968 and 2026.
- Audio is 48 kHz mono AAC. The analog broadcast has gentle band limiting and 5 dB FFT noise reduction. Each excerpt has a fixed gain. The final greeting plays alone. No score, voice synthesis or artificial launch effects.
- The [NASA archival reel](https://images.nasa.gov/details/HD%20049%20Mercury_Gemini_Apollo_Resource%20Reel%201) retains its built-in side mattes. Light denoising, restrained color adjustment and Lanczos scaling preserve the source cadence through frame selection. The 4K raster contains mixed-resolution material.
- The Earth sequence aligns [AS08-14-2383](https://images.nasa.gov/details/as08-14-2383) and [art002e021219](https://images.nasa.gov/details/art002e021219), followed by [art002e009280b](https://images.nasa.gov/details/art002e009280b) in landscape sensor orientation. Reframing and moves across stills are editorial. The final [moonlit Earth](https://images.nasa.gov/details/art002e000192) was photographed during the outbound leg. The sequence follows the voices rather than flight chronology.
- The [recovered television recording](https://www.honeysucklecreek.net/msfn_missions/Apollo_8_mission/apollo8_video.html) and the isolated [SVS Earthrise reconstruction](https://science.nasa.gov/svs/earthrise-in-4k/) were reviewed for reference. Neither appears in the edit.

## Attribution and verification

Imagery and recordings courtesy of NASA, including NASA HQ, Johnson Space Center, Kennedy Space Center and Goddard Space Flight Center. Earthrise by William Anders. Orion Mission Evaluation Room footage by NASA/Rad Sinyak. Apollo 8 launch loop courtesy of John Stoll via the Apollo Flight Journal. The [manifest](sources.json) records credits, URLs, identifiers, technical details, selection status and checksums.

The selected material is NASA mission imagery and agency audio used for informational purposes under the [NASA media guidelines](https://www.nasa.gov/nasa-brand-center/images-and-media/). No NASA endorsement is implied. The repository license does not grant rights to NASA identifiers, third-party materials, fonts or personal likenesses. Any promotional use needs separate review.

The final masters were decoded end to end. Integrated loudness measured approximately −18.2 LUFS, with a true peak near −1.8 dBTP. To check a new export with a system FFmpeg, run the following command and confirm 2,460 frames and 82 seconds.

```sh
ffmpeg -xerror -nostats -i out/The_Good_Earth_4K.mp4 -af ebur128=peak=true -f null -
```
