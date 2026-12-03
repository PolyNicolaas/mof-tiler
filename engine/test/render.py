"""Headless render of a scene with the app viewer (same code as the interface).

usage: python render.py APP_DIR SCENE_REL_PATH OUT.png [options-json] [size]
"""
import sys, json, base64, threading, http.server, functools, socketserver
from playwright.sync_api import sync_playwright

app, scene, out = sys.argv[1], sys.argv[2], sys.argv[3]
opts = json.loads(sys.argv[4]) if len(sys.argv) > 4 else {}
size = int(sys.argv[5]) if len(sys.argv) > 5 else 900

Handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory=app)
Handler.log_message = lambda *a: None
srv = socketserver.TCPServer(("127.0.0.1", 0), Handler)
port = srv.server_address[1]
threading.Thread(target=srv.serve_forever, daemon=True).start()

with sync_playwright() as p:
    b = p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"])
    pg = b.new_page(viewport={"width": size + 300, "height": size})
    logs = []
    pg.on("console", lambda m: logs.append(m.text))
    pg.on("pageerror", lambda e: logs.append("ERR " + str(e)))
    pg.goto(f"http://127.0.0.1:{port}/index.html?scene={scene}")
    pg.wait_for_function("window.mofTiler && window.mofTiler.data", timeout=60000)
    view = opts.pop("view", None)
    pg.evaluate("o => window.mofTiler.set(o)", opts)
    if "centerType" in opts or "radius" in opts:
        pg.evaluate("() => window.mofTiler.build(true)")
    if isinstance(view, str):
        pg.evaluate("k => window.mofTiler.viewTileAxis(k)", view)
    elif view:
        pg.evaluate("d => window.mofTiler.viewAlong(d)", view)
    url = pg.evaluate("() => window.mofTiler.png(2)")
    open(out, "wb").write(base64.b64decode(url.split(",")[1]))
    for l in logs: print(l)
    b.close()
srv.shutdown()
