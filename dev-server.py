#!/usr/bin/env python3
"""Dev server for twitter-to-discord userscript.

- Always returns 200 with fresh file contents (ignores If-Modified-Since).
- Sends aggressive no-cache headers so Tampermonkey never serves stale bytes.
- Permissive CORS so GM_xmlhttpRequest from any origin works.
- Reads file from disk on every request, so editor saves are picked up instantly.
"""
import http.server
import os
import socketserver
import sys

PORT = 8765
HOST = "127.0.0.1"


class NoCacheHandler(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header("Cache-Control", "no-store, no-cache, must-revalidate, max-age=0")
        self.send_header("Pragma", "no-cache")
        self.send_header("Expires", "0")
        self.send_header("Access-Control-Allow-Origin", "*")
        super().end_headers()

    def send_head(self):
        # Strip client's conditional-get headers so the base handler always returns 200.
        self.headers["If-Modified-Since"] = ""
        self.headers["If-None-Match"] = ""
        return super().send_head()

    def log_message(self, fmt, *args):
        sys.stderr.write(f"[{self.log_date_time_string()}] {fmt % args}\n")


class ReusableServer(socketserver.TCPServer):
    allow_reuse_address = True


def main():
    os.chdir(os.path.dirname(os.path.abspath(__file__)))
    with ReusableServer((HOST, PORT), NoCacheHandler) as httpd:
        print(f"[x2d] Serving {os.getcwd()}")
        print(f"[x2d] http://{HOST}:{PORT}/twitter-to-discord.user.js")
        print(f"[x2d] No-cache, file-read-per-request. Ctrl+C to stop.\n")
        try:
            httpd.serve_forever()
        except KeyboardInterrupt:
            print("\n[x2d] Stopped.")


if __name__ == "__main__":
    main()
