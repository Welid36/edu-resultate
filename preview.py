"""Run the local portal without exposing the repository over HTTP."""
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from pathlib import Path
from urllib.parse import urlsplit
from api.results import LocalHandler as handler

ROOT = Path(__file__).resolve().parent
FILES = {"index.html", "session.html", "stats.html", "top.html", "favicon.svg",
         "robots.txt", "sitemap.xml", "assets/logo.png", "css/style.css"}
for folder, pattern in (("js", "*.js"), ("fonts", "*.woff2")):
    FILES.update(p.relative_to(ROOT).as_posix() for p in (ROOT / folder).glob(pattern))


class Preview(handler, SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT), **kwargs)

    def do_GET(self):
        if urlsplit(self.path).path == "/api/results":
            return handler.do_GET(self)
        SimpleHTTPRequestHandler.do_GET(self)

    def do_POST(self):
        if urlsplit(self.path).path != "/api/results":
            return self.send_error(404)
        handler.do_POST(self)

    def send_head(self):
        path = urlsplit(self.path).path
        if path != "/" and path[1:] not in FILES:
            return self.send_error(404)
        return super().send_head()


if __name__ == "__main__":
    ThreadingHTTPServer(("127.0.0.1", 8000), Preview).serve_forever()
