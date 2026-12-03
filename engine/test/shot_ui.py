"""Screenshot the full interface with a CIF loaded. usage: shot_ui.py APP CIF_REL OUT.png [js-to-run]"""
import sys, threading, http.server, functools, socketserver
from playwright.sync_api import sync_playwright
app, cif, out = sys.argv[1:4]; js = sys.argv[4] if len(sys.argv) > 4 else None
H = functools.partial(http.server.SimpleHTTPRequestHandler, directory=app); H.log_message = lambda *a: None
srv = socketserver.TCPServer(("127.0.0.1", 0), H); threading.Thread(target=srv.serve_forever, daemon=True).start()
with sync_playwright() as p:
    b = p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"])
    pg = b.new_page(viewport={"width": 1400, "height": 900})
    logs = []; pg.on("pageerror", lambda e: logs.append("ERR " + str(e))); pg.on("console", lambda m: m.type == "error" and logs.append(m.text))
    pg.goto(f"http://127.0.0.1:{srv.server_address[1]}/index.html?cif={cif}" + (("&panel=" + sys.argv[5]) if len(sys.argv) > 5 else ""))
    pg.wait_for_function("window.mofTilerUI && window.mofTilerUI.structure", timeout=180000)
    if js: pg.evaluate(js)
    pg.wait_for_timeout(500)
    pg.screenshot(path=out)
    for l in logs: print(l)
    b.close()
srv.shutdown()
