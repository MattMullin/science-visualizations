"""Stage the browser-compatible NASA SVS 5479 one-year 4K render."""
from __future__ import annotations

import argparse
import hashlib
import json
from pathlib import Path

NASA_URL = ('https://svs.gsfc.nasa.gov/vis/a000000/a005400/a005479/'
            'ocean_flow_beauty_1min_025Mbps_4096x204830p_sos.mp4')
SOURCE_SHA256 = '3270df3cd5f48d5e73dd18e39c9e61f924343d9d549ef27102cc4ce1d16b7b70'
CHUNK_SIZE = 16 * 1024 * 1024
VIDEO_NAME = 'nasa-ocean-2022-2023-4096.mp4'

SERVICE_WORKER = r"""
const TOTAL = __TOTAL__;
const CHUNK_SIZE = __CHUNK_SIZE__;
const PARTS = __PARTS__;
self.addEventListener('install', event => event.waitUntil(self.skipWaiting()));
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));
self.addEventListener('fetch', event => {
  if (new URL(event.request.url).pathname.endsWith('/nasa-ocean-2022-2023-4096.mp4')) {
    event.respondWith(serve(event.request));
  }
});
async function serve(request) {
  const match = /^bytes=(\d+)-(\d*)$/.exec(request.headers.get('Range') || '');
  const start = match ? Number(match[1]) : 0;
  const end = match && match[2] ? Math.min(TOTAL-1, Number(match[2])) : TOTAL-1;
  if (start >= TOTAL || end < start) {
    return new Response(null, {status:416, headers:{'Content-Range':`bytes */${TOTAL}`}});
  }
  const headers = {
    'Content-Type':'video/mp4', 'Accept-Ranges':'bytes',
    'Content-Length':String(end-start+1), 'Cache-Control':'public, max-age=86400'
  };
  if (match) headers['Content-Range'] = `bytes ${start}-${end}/${TOTAL}`;
  if (request.method === 'HEAD') return new Response(null,{status:match?206:200,headers});
  let cursor = start;
  const stream = new ReadableStream({
    async pull(controller) {
      if (cursor > end) { controller.close(); return; }
      const index = Math.floor(cursor / CHUNK_SIZE);
      const response = await fetch(new URL(PARTS[index], self.registration.scope));
      if (!response.ok) { controller.error(new Error(`Video part ${index} failed: ${response.status}`)); return; }
      const bytes = new Uint8Array(await response.arrayBuffer());
      const from = cursor - index * CHUNK_SIZE;
      const to = Math.min(bytes.length, end - index * CHUNK_SIZE + 1);
      controller.enqueue(bytes.subarray(from, to));
      cursor = index * CHUNK_SIZE + to;
    }
  });
  return new Response(stream,{status:match?206:200,headers});
}
"""


def stage(video: Path, poster: Path, dist: Path) -> None:
    if not (dist / 'index.html').is_file():
        raise FileNotFoundError('Build the frontend before staging the NASA render')
    if not video.is_file() or video.stat().st_size < 100_000_000:
        raise FileNotFoundError('Missing full-resolution browser-compatible video')
    if not poster.is_file():
        raise FileNotFoundError('Missing NASA poster frame')
    (dist / VIDEO_NAME).unlink(missing_ok=True)
    parts = []
    digests = []
    with video.open('rb') as source:
        for index in range((video.stat().st_size + CHUNK_SIZE - 1) // CHUNK_SIZE):
            name = f'nasa-ocean-part-{index:02d}.bin'
            payload = source.read(CHUNK_SIZE)
            (dist / name).write_bytes(payload)
            parts.append(name)
            digests.append(hashlib.sha256(payload).hexdigest())
    for stale in dist.glob('nasa-ocean-part-*.bin'):
        if stale.name not in parts:
            stale.unlink()
    (dist / 'nasa-ocean-poster.jpg').write_bytes(poster.read_bytes())
    worker = (SERVICE_WORKER.replace('__TOTAL__', str(video.stat().st_size))
              .replace('__CHUNK_SIZE__', str(CHUNK_SIZE))
              .replace('__PARTS__', json.dumps(parts)))
    (dist / 'ocean-sw.js').write_text(worker, encoding='utf-8')
    meta = {
        'source': NASA_URL,
        'source_sha256': SOURCE_SHA256,
        'browser_video_sha256': hashlib.sha256(video.read_bytes()).hexdigest(),
        'chunk_size': CHUNK_SIZE, 'chunks': dict(zip(parts, digests)),
        'source_studio_page': 'https://svs.gsfc.nasa.gov/5479/',
        'source_dates': 'https://svs.gsfc.nasa.gov/vis/a000000/a005400/a005479/dates_SOS.txt',
        'frame_range': [0, 1615], 'frame_rate': 30,
        'period': ['2022-11-13', '2023-11-13'],
        'resolution': [4096, 2048],
        'description': 'ECCO2 all-depth rendered flow; white is shallow, darker blue is deeper',
    }
    (dist / 'studio-source.json').write_text(json.dumps(meta, indent=2) + '\n', encoding='utf-8')
    print(f"Staged 4096x2048 NASA render ({video.stat().st_size:,} bytes)")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--video', type=Path, required=True)
    parser.add_argument('--poster', type=Path, required=True)
    parser.add_argument('--dist', type=Path, required=True)
    args = parser.parse_args()
    stage(args.video, args.poster, args.dist)


if __name__ == '__main__':
    main()
