"""Run the published mobile viewer with Python 3.11+ and no package installs."""
import argparse
import hashlib
import json
import shutil
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Lock
from urllib.parse import urlsplit
from urllib.request import urlopen

HERE = Path(__file__).resolve().parent
WEB = HERE / "web"
ASSETS = WEB / "v1"
REMOTE = "https://mattmullin.space/aerosols/v1/"
HASHES = json.loads((HERE / "textures.json").read_text(encoding="utf8"))
LOCKS = {name: Lock() for name in HASHES}


def asset(name):
    """Prefer local rebuilds. Check downloaded packs before caching them."""
    if name not in HASHES or Path(name).name != name:
        raise ValueError("Unknown asset")
    path = ASSETS / name
    with LOCKS[name]:
        if path.is_file():
            return
        if name in {"day.jpg", "night.jpg"}:
            shutil.copyfile(HERE / "public" / name, path)
            return
        tmp = path.with_suffix(path.suffix + ".part")
        try:
            with urlopen(REMOTE + name, timeout=45) as response, tmp.open("wb") as output:
                shutil.copyfileobj(response, output)
            with tmp.open("rb") as source:
                if hashlib.file_digest(source, "sha256").hexdigest() != HASHES[name]:
                    raise ValueError("Asset changed: " + name)
            tmp.replace(path)
        finally:
            tmp.unlink(missing_ok=True)


class Preview(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(WEB), **kwargs)

    def send_head(self):
        route = urlsplit(self.path).path
        if route == "/":
            self.path = "/explore.html"
        elif route == "/projects/aerosols-in-motion":
            self.send_response(302)
            self.send_header("Location", "https://mattmullin.space" + route)
            self.end_headers()
            return None
        elif route.startswith("/v1/"):
            name = route[4:]
            if name not in HASHES:
                self.send_error(404)
                return None
            try:
                asset(name)
            except (OSError, ValueError) as exc:
                self.log_error("Cannot load %s: %s", name, exc)
                self.send_error(502, "Cannot load texture")
                return None
        return super().send_head()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--port", type=int, default=5196)
    parser.add_argument("--offline-copy", action="store_true", help="Download all assets and exit")
    args = parser.parse_args()
    ASSETS.mkdir(exist_ok=True)
    if args.offline_copy:
        from concurrent.futures import ThreadPoolExecutor
        with ThreadPoolExecutor(4) as pool:
            for i, name in enumerate(pool.map(asset, HASHES), 1):
                if i % 25 == 0:
                    print(i, "of", len(HASHES), flush=True)
        print("Offline viewer ready in", WEB)
    else:
        with ThreadingHTTPServer(("127.0.0.1", args.port), Preview) as server:
            print(f"http://127.0.0.1:{server.server_port}/explore.html", flush=True)
            try:
                server.serve_forever()
            except KeyboardInterrupt:
                pass
