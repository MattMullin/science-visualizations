"""Download the exact source masters for cut.py. Resume and check each asset."""
import hashlib
import json
import os
from pathlib import Path
import time
import requests

ROOT = Path(__file__).resolve().parent
MEDIA = Path(os.environ.get("MEDIA", ROOT / "media")).resolve()

def sha256(path):
    h = hashlib.sha256()
    with path.open("rb") as f:
        for block in iter(lambda: f.read(4 * 1024 ** 2), b""):
            h.update(block)
    return h.hexdigest()

def fetch(asset):
    target = MEDIA / asset['file']
    partial = target.with_suffix(target.suffix + '.part')
    size = asset['bytes']
    if not target.exists():
        for attempt in range(5):
            offset = partial.stat().st_size if partial.exists() else 0
            if offset >= size:
                break
            try:
                headers = {'Range': f'bytes={offset}-'} if offset else {}
                with requests.get(asset['url'], headers=headers, stream=True, timeout=100) as r:
                    r.raise_for_status()
                    if r.status_code == 206 and not r.headers['Content-Range'].startswith(f'bytes {offset}-'):
                        raise ValueError("Unexpected byte range")
                    with partial.open("ab" if r.status_code == 206 else "wb") as out:
                        for block in r.iter_content(1024 ** 2):
                            out.write(block)
                if partial.stat().st_size == size:
                    break
            except requests.RequestException:
                if attempt == 4:
                    raise
                time.sleep(2 ** attempt)
        if partial.stat().st_size != size or sha256(partial) != asset['sha256']:
            raise ValueError(f"Check {partial} against the archive. Digest or size differs.")
        partial.replace(target)
    elif target.stat().st_size != size or sha256(target) != asset['sha256']:
        raise ValueError(f"Existing source differs. Preserving {target}.")
    print("Verified", target.name, flush=True)

if __name__ == '__main__':
    MEDIA.mkdir(exist_ok=True, parents=True)
    for asset in json.loads((ROOT/'sources.json').read_text(encoding='utf-8'))['assets']:
        if asset['used']:
            fetch(asset)
