"""Local-only preview server. No package installation required."""
from functools import partial
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from pathlib import Path
import threading
import webbrowser
import argparse
import json
import urllib.request
import socket

class StoryHandler(SimpleHTTPRequestHandler):
    # Windows registry can map .mjs to text/plain; browsers reject ES modules.
    extensions_map = {**SimpleHTTPRequestHandler.extensions_map,
                      ".mjs": "application/javascript",
                      ".js": "application/javascript"}

    def end_headers(self):
        self.send_header('Cache-Control', 'no-store')
        super().end_headers()

class StoryServer(ThreadingHTTPServer):
    # Windows SO_REUSEADDR can silently bind two servers to the same port.
    allow_reuse_address = not hasattr(socket, 'SO_EXCLUSIVEADDRUSE')
    def server_bind(self):
        if hasattr(socket, 'SO_EXCLUSIVEADDRUSE'):
            self.socket.setsockopt(socket.SOL_SOCKET, socket.SO_EXCLUSIVEADDRUSE, 1)
        super().server_bind()

if __name__ == "__main__":
    parser=argparse.ArgumentParser()
    parser.add_argument('--port',type=int,default=8765)
    parser.add_argument('--no-browser',action='store_true')
    args=parser.parse_args()
    root=Path(__file__).resolve().parent
    address=f'http://127.0.0.1:{args.port}'
    try:
        server=StoryServer(('127.0.0.1',args.port),partial(StoryHandler,directory=str(root)))
    except OSError:
        try:
            with urllib.request.urlopen(address+'/project.json',timeout=2) as response:
                running=json.load(response)
            expected=json.loads((root/'project.json').read_text(encoding='utf-8'))
            if running.get('title')!=expected.get('title') or running.get('revision')!=expected.get('revision'):
                raise ValueError('Another project is using this port')
        except Exception:
            raise SystemExit(f'{args.port} port is already in use. Close the old server or choose --port.')
        print('Story player already running: '+address,flush=True)
        if not args.no_browser:webbrowser.open(address)
        raise SystemExit(0)
    address = "http://127.0.0.1:" + str(server.server_port)
    print("Story player: " + address + "\nStop: Ctrl+C", flush=True)
    if not args.no_browser:threading.Timer(0.5, lambda: webbrowser.open(address)).start()
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()
