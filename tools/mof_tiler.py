"""Drive the mof-tiler app headlessly: for agents, scripts and batch figures.

The app runs in headless Chrome; each step calls the same API a person's clicks use
(window.mofTilerAPI, see docs/FIGURES.md). Files returned by `picture` and `figure.export`
are written to the output folder.

Python:
    from mof_tiler import MofTiler
    with MofTiler() as app:
        app.call("openTiling", "examples/nun.json")
        app.call("labels", {"legend": True, "scale": True})
        app.save("picture", "pdf", {"w": 2400, "h": 2400}, out="nun.pdf")

Command line, a JSON list of steps ([method, arg, ...]); "save": "file" writes the returned file:
    python tools/mof_tiler.py steps.json [--out DIR] [--set name=value ...]
    [["openTiling", "examples/nun.json"],
     ["view", {"tileAxis": "vertex", "ortho": true}],
     ["figure.add", {"caption": "nun tiling"}],
     ["figure.export", "pdf", {"save": "fig1.pdf"}]]

Batch: the same steps for every CIF in a folder (or a glob), one browser for all:
    python tools/mof_tiler.py batch CIF_DIR steps.json [--out DIR] [--tile]
steps.json is {"before": [...], "each": [...], "after": [...]} (or just the "each" list).
In "each", {cif} is the CIF's absolute path, {name} its name, {tiles} its tiling (made with
--tile by the Julia engine, cached, so repeated runs are quick). Failures are reported and
skipped. A report, batch_report.tsv, lists every CIF with its net and what was saved.

Local files: paths are relative to the app folder (put private CIFs in app/local/, which git ignores),
or absolute paths, which are read here and passed in as text.
"""
import base64, functools, http.server, json, os, socketserver, sys, threading

APP = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "app")
CHROME_ARGS = ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"]


class MofTiler:
    def __init__(self, app_dir=APP, width=1400, height=1000, chrome=None):
        self.app_dir, self.size, self.chrome = os.path.abspath(app_dir), (width, height), chrome

    def __enter__(self):
        from playwright.sync_api import sync_playwright
        # the app's own server (tools/server.py): files, and the tiling engine for tile()
        sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
        import server
        server.APP = self.app_dir
        handler = server.Handler
        self.srv = socketserver.ThreadingTCPServer(("127.0.0.1", 0), handler)
        threading.Thread(target=self.srv.serve_forever, daemon=True).start()
        self.pw = sync_playwright().start()
        exe = self.chrome or next((p for p in ("/usr/bin/google-chrome", "/usr/bin/chromium") if os.path.exists(p)), None)
        self.browser = self.pw.chromium.launch(executable_path=exe, args=CHROME_ARGS) if exe else self.pw.chromium.launch(args=CHROME_ARGS)
        self.page = self.browser.new_page(viewport={"width": self.size[0], "height": self.size[1]})
        self.errors = []
        self.page.on("pageerror", lambda e: self.errors.append(str(e)))
        self.page.goto(f"http://127.0.0.1:{self.srv.server_address[1]}/index.html")
        self.page.wait_for_function("window.mofTilerAPI !== undefined", timeout=60000)
        return self

    def __exit__(self, *exc):
        self.browser.close(); self.pw.stop(); self.srv.shutdown()

    def call(self, method, *args, timeout=600000):
        """Call window.mofTilerAPI.<method>(*args); 'figure.add' style names reach sub-objects.
        The driver's own step "screenshot" saves the whole interface: ["screenshot", {"save": "ui.png"}]."""
        # absolute local files: hand their contents to the page
        if method == "openCIF" and args and os.path.isabs(str(args[0])) and os.path.exists(args[0]):
            args = (open(args[0]).read(), os.path.basename(args[0]))
        if method == "openCIFUrl" and args and os.path.isabs(str(args[0])):
            return self.call("openCIF", args[0], timeout=timeout)
        if method == "openTiling" and args and isinstance(args[0], str) and os.path.isabs(args[0]):
            args = (json.load(open(args[0])),)
        self.page.set_default_timeout(timeout)
        return self.page.evaluate(
            """async ([path, args]) => { let o = window.mofTilerAPI, f = o;
                 for (const k of path.split('.')) { o = f; f = f[k]; }
                 if (typeof f !== 'function') throw new Error('no API call ' + path);
                 return await f.apply(o, args); }""", [method, list(args)])

    def save(self, method, *args, out):
        """Call a method that returns a file and write it to `out`."""
        r = self.call(method, *args)
        os.makedirs(os.path.dirname(os.path.abspath(out)), exist_ok=True)
        with open(out, "wb") as fh:
            fh.write(base64.b64decode(r["base64"]))
        return out

    def run(self, steps, out_dir="."):
        """Run a list of steps; returns the result of each (files are written, not returned)."""
        results = []
        for step in steps:
            method, args = step[0], list(step[1:])
            save = None
            if args and isinstance(args[-1], dict) and "save" in args[-1]:
                opts = dict(args[-1]); save = opts.pop("save"); args[-1] = opts
            if method == "screenshot":
                path = os.path.join(out_dir, save or "screenshot.png")
                self.page.wait_for_timeout(300); self.page.screenshot(path=path)
                results.append({"saved": path}); print("saved", path, flush=True)
            elif save:
                path = self.save(method, *args, out=os.path.join(out_dir, save))
                results.append({"saved": path}); print("saved", path, flush=True)
            else:
                r = self.call(method, *args)
                results.append(r)
                if method in ("help", "methods"):
                    print(r)
        return results


def _fill(x, values):
    if isinstance(x, str):
        for k, v in values.items():
            x = x.replace("{" + k + "}", v)
        return x
    if isinstance(x, list):
        return [_fill(y, values) for y in x]
    if isinstance(x, dict):
        return {_fill(k, values): _fill(v, values) for k, v in x.items()}
    return x


def tile_cif(cif, out_json, julia=None):
    """Run the engine on one CIF (cached by the engine); returns (ok, message)."""
    import subprocess
    julia = julia or os.environ.get("JULIA", "julia")
    root = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
    r = subprocess.run([julia, "--project=" + os.path.join(root, "engine"), os.path.join(root, "engine", "bin", "moftiler.jl"), "cif", cif, "--out", out_json],
                       capture_output=True, text=True)
    lines = (r.stdout.strip().splitlines() or [""])
    return r.returncode == 0 and os.path.exists(out_json), (lines[-1] if r.returncode == 0 else (r.stderr.strip().splitlines() or ["failed"])[-1])


def batch(src, steps, out_dir=".", tile=False):
    import glob
    cifs = sorted(glob.glob(os.path.join(src, "*.cif")) if os.path.isdir(src) else glob.glob(src))
    if not cifs:
        raise SystemExit(f"no CIFs in {src}")
    plan = steps if isinstance(steps, dict) else {"each": steps}
    os.makedirs(out_dir, exist_ok=True)
    rows = []
    with MofTiler() as app:
        app.run(plan.get("before", []), out_dir)
        for cif in cifs:
            name = os.path.splitext(os.path.basename(cif))[0]
            values = {"cif": os.path.abspath(cif), "name": name, "tiles": ""}
            row = {"cif": name, "net": "", "saved": [], "error": ""}
            try:
                if tile:
                    tj = os.path.abspath(os.path.join(out_dir, name + ".tiles.json"))
                    ok, msg = tile_cif(os.path.abspath(cif), tj)
                    row["net"] = msg
                    if ok:
                        values["tiles"] = tj
                    else:
                        print(f"{name}: no tiling ({msg})", flush=True)
                each = _fill(plan["each"], values)
                if not values["tiles"]:
                    # without a tiling, skip the steps that need one
                    each = [s for s in each if s[0] not in ("openTiling", "tiles", "cagesCrystal") and "" not in s[1:]]
                res = app.run(each, out_dir)
                row["saved"] = [r["saved"] for r in res if isinstance(r, dict) and "saved" in r]
            except Exception as e:  # keep going with the next CIF
                row["error"] = str(e).splitlines()[0][:200]
                print(f"{name}: failed: {row['error']}", flush=True)
            rows.append(row)
        app.run(_fill(plan.get("after", []), {"name": "batch"}), out_dir)
        errors = app.errors
    with open(os.path.join(out_dir, "batch_report.tsv"), "w") as fh:
        fh.write("cif\ttiling\tsaved\terror\n")
        for r in rows:
            fh.write(f"{r['cif']}\t{r['net']}\t{' '.join(os.path.basename(x) for x in r['saved'])}\t{r['error']}\n")
    print(f"{sum(not r['error'] for r in rows)} of {len(rows)} CIFs done; report: {os.path.join(out_dir, 'batch_report.tsv')}")
    if errors:
        print("page errors:", errors, file=sys.stderr)
    return rows


if __name__ == "__main__":
    if len(sys.argv) < 2:
        print(__doc__); sys.exit(1)
    out = sys.argv[sys.argv.index("--out") + 1] if "--out" in sys.argv else "."
    # --set name=value fills {name} in the steps (e.g. --set cif=/path/to/structure.cif)
    values = dict(sys.argv[i + 1].split("=", 1) for i, x in enumerate(sys.argv) if x == "--set")
    if sys.argv[1] == "batch":
        batch(sys.argv[2], json.load(open(sys.argv[3])), out, tile="--tile" in sys.argv)
        sys.exit(0)
    steps = json.load(open(sys.argv[1])) if sys.argv[1] != "-" else json.load(sys.stdin)
    if isinstance(steps, dict):          # a recipe: {"about": ..., "needs": {...}, "steps": [...]}
        values = {**steps.get("needs", {}), **values}
        missing = [k for k, v in values.items() if v in (None, "")]
        if missing:
            raise SystemExit(f"this recipe needs --set {' --set '.join(m + '=...' for m in missing)}")
        steps = steps["steps"]
    steps = _fill(steps, {k: str(v) for k, v in values.items()})
    with MofTiler() as app:
        app.run(steps, out)
        if app.errors:
            print("page errors:", app.errors, file=sys.stderr)
