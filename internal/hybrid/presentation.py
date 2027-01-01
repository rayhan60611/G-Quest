"""Single foreground presenter on IPv4 loopback. Run from the repository root."""
import argparse
import getpass
import json
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path
import signal
import subprocess
import sys
import warnings

from . import presenter

ROOT = Path(__file__).parent
ADDRESS = ("127.0.0.1", 8765)
HOST = "%s:%d" % ADDRESS


def view(rows):
    result = subprocess.run(
        ["node", "--import", "tsx", "internal/hybrid/view.mjs"],
        input=json.dumps(rows, allow_nan=False), capture_output=True, text=True,
        check=True, timeout=15,
    )
    return json.loads(result.stdout)


class Handler(BaseHTTPRequestHandler):
    timeout = 5

    def log_message(self, *_):
        pass

    def reply(self, body=b"", mime="text/plain", status=200):
        self.send_response(status)
        self.send_header("Content-Type", mime + "; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Content-Security-Policy",
                         "default-src 'none'; script-src 'self'; style-src 'self'; "
                         "connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'")
        self.end_headers()
        self.wfile.write(body)

    def valid_host(self):
        return self.headers.get_all("Host") == [HOST]

    def do_GET(self):
        if not self.valid_host():
            return self.reply(status=403)
        if self.path == "/":
            page = (ROOT / "index.html").read_text()
            initial = json.dumps(self.server.rules).replace("<", r"\u003c")
            return self.reply(page.replace("INITIAL_DATA", initial).encode(), "text/html")
        if self.path in ("/screen.js", "/screen.css"):
            mime = "text/javascript" if self.path.endswith(".js") else "text/css"
            return self.reply((ROOT / self.path[1:]).read_bytes(), mime)
        self.reply(status=404)

    def do_POST(self):
        if (not self.valid_host() or self.headers.get_all("Origin") != ["http://" + HOST]
                or self.headers.get_all("X-GreenQuest") != ["present"]
                or self.headers.get("Sec-Fetch-Site", "same-origin") != "same-origin"
                or self.headers.get_all("Content-Length") != ["0"]
                or "Transfer-Encoding" in self.headers):
            return self.reply(status=403)
        if self.path not in ("/local", "/cloud"):
            return self.reply(status=404)
        result = self.server.rules
        try:
            rows = presenter.request(self.path[1:], self.server.token)
            if rows:
                result = view(rows)
        except (ValueError, subprocess.SubprocessError):
            pass
        self.reply(json.dumps(result).encode(), "application/json")


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--cloud", action="store_true", help="Prompt for optional academic token")
    args = parser.parse_args()
    signal.signal(signal.SIGALRM, presenter.cancel)
    # End the session even during a request (the CLI treats Ctrl+C as fallback).
    signal.signal(signal.SIGINT, lambda *_: sys.exit(0))
    with HTTPServer(ADDRESS, Handler) as server:
        server.rules = view(None)
        server.token = ""
        if args.cloud:
            if not sys.stdin.isatty():
                parser.error("Use a trusted interactive terminal")
            with warnings.catch_warnings():
                warnings.simplefilter("error", getpass.GetPassWarning)
                server.token = getpass.getpass("Academic token (hidden, blank disables cloud): ")
        print("Open http://" + HOST + "/   Ctrl+C to end", flush=True)
        server.serve_forever()


if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        pass
