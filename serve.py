#!/usr/bin/env python3
"""Minimalny serwer lokalny (tylko biblioteka standardowa Pythona 3)."""
import http.server, os, sys, threading, webbrowser

PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 8000
os.chdir(os.path.dirname(os.path.abspath(__file__)))

class Handler(http.server.SimpleHTTPRequestHandler):
    extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map,
                      ".wasm": "application/wasm", ".js": "text/javascript", ".mjs": "text/javascript"}
    def end_headers(self):
        self.send_header("Cache-Control", "no-cache")
        super().end_headers()

http.server.ThreadingHTTPServer.allow_reuse_address = True
try:
    with http.server.ThreadingHTTPServer(("127.0.0.1", PORT), Handler) as srv:
        url = f"http://localhost:{PORT}/"
        print(f"Szachy działają pod adresem {url}  (Ctrl+C kończy)")
        threading.Timer(0.6, lambda: webbrowser.open(url)).start()
        srv.serve_forever()
except KeyboardInterrupt:
    sys.exit(0)
except OSError as e:
    print(f"Nie można uruchomić serwera na porcie {PORT}: {e}\nSpróbuj: python3 serve.py 8080")
    sys.exit(1)
