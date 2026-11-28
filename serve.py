"""Local-only preview server. No package installation required."""
from functools import partial
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from pathlib import Path
import threading
import webbrowser

class StoryHandler(SimpleHTTPRequestHandler):
    # Windows registry can map .mjs to text/plain; browsers reject ES modules.
    extensions_map = {**SimpleHTTPRequestHandler.extensions_map,
                      ".mjs": "application/javascript",
                      ".js": "application/javascript"}

if __name__ == "__main__":
    server = ThreadingHTTPServer(("127.0.0.1", 0),
        partial(StoryHandler, directory=str(Path(__file__).resolve().parent)))
    address = "http://127.0.0.1:" + str(server.server_port)
    print("Story player: " + address + "\nStop: Ctrl+C", flush=True)
    threading.Timer(0.5, lambda: webbrowser.open(address)).start()
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()
