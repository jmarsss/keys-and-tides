"""Start the game:  python3 serve.py   then open http://localhost:8123"""
import http.server, os, functools
class H(http.server.SimpleHTTPRequestHandler):
    def end_headers(self): self.send_header('Cache-Control', 'no-store'); super().end_headers()
os.chdir(os.path.dirname(os.path.abspath(__file__)))
print('Water Physics running at http://localhost:8123'); http.server.ThreadingHTTPServer(('127.0.0.1', 8123), H).serve_forever()
