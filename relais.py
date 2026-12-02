"""DBPower TP08 — relais HTTP local facultatif, sans dépendance Python externe (port 8766)."""
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from urllib.request import build_opener, ProxyHandler, HTTPRedirectHandler, Request
from pathlib import Path
import json
import os
import sys
import threading
import time
import webbrowser

UPSTREAM = "http://192.168.0.254:5000/data"
STATIC = {"/", "/index.html", "/tp08.js", "/acquisition.js", "/manifest.webmanifest", "/sw.js",
          "/assets/logo-tiin.png", "/assets/logo-tocqueville.png", "/assets/icon-192.png",
          "/assets/icon-512.png", "/assets/icon-maskable-512.png", "/assets/apple-touch-icon.png"}
lock = threading.Lock()
last_request = float("-inf")
cached_response = None


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None


opener = build_opener(ProxyHandler({}), NoRedirect())


def read_bank():
    global last_request, cached_response
    with lock:
        if cached_response is not None and time.monotonic() - last_request < 1:
            return cached_response
        last_request = time.monotonic()
        try:
            request = Request(UPSTREAM, headers={"Cache-Control": "no-cache"}, method="GET")
            with opener.open(request, timeout=2.5) as reply:
                body = reply.read(65537)
            if len(body) > 65536:
                raise ValueError("Réponse trop longue")
            json.loads(body)
            cached_response = (200, body)
        except (OSError, ValueError) as error:
            cached_response = (502, json.dumps({"error": str(error)}).encode("utf-8"))
        return cached_response


class Handler(SimpleHTTPRequestHandler):
    def do_GET(self):
        if self.path == "/api/data":
            code, body = read_bank()
            self.send_response(code)
            self.send_header("Content-Type", "application/json")
            self.send_header("Cache-Control", "no-store")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)
        elif self.path in STATIC:
            super().do_GET()
        else:
            self.send_error(404)

    def do_HEAD(self):
        if self.path in STATIC:
            super().do_HEAD()
        else:
            self.send_error(404)


if __name__ == "__main__":
    os.chdir(Path(__file__).resolve().parent)
    with ThreadingHTTPServer(("127.0.0.1", 8766), Handler) as server:
        if "--no-browser" not in sys.argv:
            threading.Timer(.5, lambda: webbrowser.open("http://127.0.0.1:8766/")).start()
        print("DBPower TP08 : http://127.0.0.1:8766/ - Ctrl+C pour arrêter", flush=True)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass

