"""Render the crystal-growth video headlessly with the app (same code as the interface).

usage: python growth_video.py APP_DIR SCENE_OR_CIF_REL_PATH OUT.mp4 [options-json] [WxH]
options: growth options (see app/growth.js GROWTH_DEFAULTS) plus
         "rates": {"111": 1, "100": 0.6, ...} (multipliers by family) and "model": "bfdh"|"net"
"""
import sys, os, json, base64, shutil, subprocess, tempfile, threading, http.server, functools, socketserver
from playwright.sync_api import sync_playwright

app, scene, out = sys.argv[1], sys.argv[2], sys.argv[3]
opts = json.loads(sys.argv[4]) if len(sys.argv) > 4 else {}
W, H = (int(x) for x in (sys.argv[5] if len(sys.argv) > 5 else "1920x1080").split("x"))
rates = opts.pop("rates", {}); model = opts.pop("model", "bfdh")
look = {k: opts.pop(k) for k in ("finish", "bg", "palette") if k in opts}
H_ = functools.partial(http.server.SimpleHTTPRequestHandler, directory=app); H_.log_message = lambda *a: None
srv = socketserver.TCPServer(("127.0.0.1", 0), H_); port = srv.server_address[1]
threading.Thread(target=srv.serve_forever, daemon=True).start()
tmp = tempfile.mkdtemp()
with sync_playwright() as p:
    b = p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"])
    pg = b.new_page(viewport={"width": 1600, "height": 900})
    errs = []; pg.on("pageerror", lambda e: errs.append(str(e)))
    if scene.lower().endswith(".cif"):
        # a structure (no tiling): the video starts with unit cells
        pg.goto(f"http://127.0.0.1:{port}/index.html")
        pg.set_input_files('#cif', os.path.join(app, scene))
        pg.wait_for_function("document.querySelector('#busy').hidden && !document.querySelector('#chip').hidden", timeout=180000)
    else:
        pg.goto(f"http://127.0.0.1:{port}/index.html?scene={scene}")
        pg.wait_for_function("window.mofTiler && window.mofTiler.data", timeout=60000)
    pg.click('button.mode[data-mode="crystal"]')
    pg.wait_for_function("window.mofTilerCrystal.get() && window.mofTilerCrystal.get().areas", timeout=120000)
    if look:
        # the same Look panel controls a person would use
        pg.evaluate("() => document.querySelector('button.step[data-step=look]').click()")
        if "finish" in look: pg.evaluate("v => { const r = document.querySelector(`input[name=finish][value=${v}]`); r.checked = true; r.dispatchEvent(new Event('change')); }", look["finish"])
        if "bg" in look: pg.evaluate("v => { const r = document.querySelector(`input[name=bg][value=${v}]`); r.checked = true; r.dispatchEvent(new Event('change')); }", look["bg"])
        if "palette" in look:
            pg.select_option('#lkPalette', look["palette"]); pg.evaluate("() => document.getElementById('lkApply').click()")
    if model != "bfdh":
        pg.evaluate("m => { const r = document.querySelector(`input[name=cryModel][value=${m}]`); r.checked = true; r.dispatchEvent(new Event('change')); }", model)
    for lab, m in rates.items():
        pg.evaluate("([l, m]) => window.mofTilerCrystal.setRate(l, m)", [lab, m])
    info = pg.evaluate("o => window.mofTilerGrowth.make(o)", opts)
    n = info["frames"]
    for k in range(n):
        url = pg.evaluate("([k, w, h]) => window.mofTilerGrowth.frame(k, w, h)", [k, W, H])
        open(os.path.join(tmp, f"f{k:05d}.png"), "wb").write(base64.b64decode(url.split(",")[1]))
        if k % 30 == 0: print(f"frame {k}/{n}", flush=True)
    b.close()
srv.shutdown()
fps = opts.get("fps", 30)
subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-framerate", str(fps), "-i", os.path.join(tmp, "f%05d.png"),
                "-c:v", "libx264", "-preset", "veryfast", "-crf", "18", "-pix_fmt", "yuv420p", out], check=True)
shutil.rmtree(tmp)
print("wrote", out, "errors:", errs)
