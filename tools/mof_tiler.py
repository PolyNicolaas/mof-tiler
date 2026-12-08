"""Drive the mof-tiler app headlessly: for agents, scripts and batches of pictures.

The app runs in headless Chrome; each step calls the same API a person's clicks use
(window.mofTilerAPI; reference: docs/API.md, workflow: AGENTS.md). Files returned by
`picture`, `model`, `video`, `growthVideo` and `project.save` are written to the output folder.

Commands:
    python3 tools/mof_tiler.py help [call]        the calls, or one call in detail
    python3 tools/mof_tiler.py recipes            the ready-made recipes and what they need
    python3 tools/mof_tiler.py RECIPE --set cif=/abs/x.cif --set name=x [--out DIR]
                                                  run a recipe (a name from `recipes`, or a file)
    python3 tools/mof_tiler.py steps.json [--out DIR] [--set name=value ...]
    python3 tools/mof_tiler.py - < steps.json     steps from standard input
    python3 tools/mof_tiler.py batch CIF_DIR steps.json [--out DIR] [--tile]

Steps are a JSON list of [call, arg, ...]; a last item {"save": "file"} writes the returned
file; {name} blanks are filled from --set. The step ["screenshot", {"save": "ui.png"}] saves
the whole interface. A failing step stops the run with the app's message, e.g.
    error: step 4 ["atoms", {"style": "ballstik"}] failed: atoms(): option style "ballstik"
    is not one of "ballstick", "stick", "spacefill".

    [["openCIF", "{cif}"],
     ["cleanup", "suggested"],
     ["view", {"along": "c", "ortho": true}],
     ["picture", "png", {"w": 1960, "h": 1960, "dpi": 600, "save": "{name}.png"}]]

Python (one browser for many calls; look at results between them):
    from mof_tiler import MofTiler, ApiError
    with MofTiler() as app:
        app.call("openCIF", "/abs/path/x.cif")
        print(app.call("cleanup", "suggested"))
        app.save("picture", "png", {"w": 1600, "h": 1600}, out="x.png")

Batch: the same steps for every CIF in a folder (or a glob):
steps.json is {"before": [...], "each": [...], "after": [...]} (or just the "each" list).
In "each", {cif} is the CIF's absolute path, {name} its name, {tiles} its tiling (made with
--tile by the Julia engine, cached). Failures are reported and skipped; batch_report.tsv lists
every CIF with its net and what was saved.

Local files: absolute paths are read here and passed in; other paths are relative to app/
(put private CIFs in app/local/, which git ignores). tile() needs Julia on PATH or $JULIA.
"""
import base64, time, functools, http.server, json, os, socketserver, sys, threading

APP = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "app")
CHROME_PATHS = ("/usr/bin/google-chrome", "/usr/bin/chromium", "/usr/bin/chromium-browser",
                "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
                "/Applications/Chromium.app/Contents/MacOS/Chromium",
                r"C:\Program Files\Google\Chrome\Application\chrome.exe")
CHROME_ARGS = ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"]


class ApiError(RuntimeError):
    """A call the app refused or that failed; the message says why and what to do."""


class StepError(RuntimeError):
    """A step of a step list failed: which step, and the app's message."""


class MofTiler:
    def __init__(self, app_dir=APP, width=1400, height=1000, chrome=None, progress=True):
        # progress: print what long calls are doing (videos, tilings) to stderr every few seconds
        self.app_dir, self.size, self.chrome = os.path.abspath(app_dir), (width, height), chrome
        self.progress, self._last_progress = progress, 0.0
        self.info = None                  # what the app said about the last file saved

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
        # a Chrome or Chromium already installed (MOFTILER_CHROME overrides), else Playwright's own
        # (python3 -m playwright install chromium)
        exe = self.chrome or os.environ.get("MOFTILER_CHROME") or next((p for p in CHROME_PATHS if os.path.exists(p)), None)
        self.browser = self.pw.chromium.launch(executable_path=exe, args=CHROME_ARGS) if exe else self.pw.chromium.launch(args=CHROME_ARGS)
        self.page = self.browser.new_page(viewport={"width": self.size[0], "height": self.size[1]})
        self.errors = []
        self.page.on("pageerror", lambda e: self.errors.append(str(e)))
        self.page.on("console", self._on_console)
        self.page.goto(f"http://127.0.0.1:{self.srv.server_address[1]}/index.html")
        self.page.wait_for_function("window.mofTilerAPI !== undefined", timeout=60000)
        return self

    def __exit__(self, *exc):
        self.browser.close(); self.pw.stop(); self.srv.shutdown()

    def call(self, method, *args, timeout=600000):
        """Call window.mofTilerAPI.<method>(*args); 'project.save' style names reach sub-objects.
        The driver's own step "screenshot" saves the whole interface: ["screenshot", {"save": "ui.png"}]."""
        # local files (absolute, or relative to the current folder): hand their contents to the
        # page. A one-line string that names no file is a mistyped path, not CIF text.
        def local(x):
            if not isinstance(x, str) or "\n" in x or x.lstrip().startswith(("{", "data_")): return None
            if os.path.exists(x): return os.path.abspath(x)
            if os.path.exists(os.path.join(self.app_dir, x)): return None     # the page loads it (app/examples/...)
            raise ApiError(f"{method}(): no such file: {x} (looked in {os.getcwd()} and the app folder)")
        f = local(args[0]) if args and method in ("openCIF", "openTiling", "project.open") else None
        if method == "openCIF" and f:
            args = (open(f).read(), args[1] if len(args) > 1 else os.path.basename(f))
        if method == "openCIFUrl" and args and os.path.isabs(str(args[0])):
            return self.call("openCIF", args[0], timeout=timeout)
        if method == "openTiling" and f:
            args = (json.load(open(f)),)
        if method == "project.open" and f:
            args = (open(f).read(),)
        self.page.set_default_timeout(timeout)
        try:
            return self.page.evaluate(
                """async ([path, args]) => { let o = window.mofTilerAPI, f = o;
                     for (const k of path.split('.')) { o = f; f = f?.[k]; }
                     if (typeof f !== 'function') throw new Error(`no call ${path}; help() lists the calls`);
                     return await f.apply(o, args); }""", [method, list(args)])
        except Exception as e:
            # the app's own message (it names the call and says what to do), without Playwright's wrapping
            msg = str(e).split("\n")[0]
            for pre in ("Page.evaluate: ", "Error: "):
                msg = msg[len(pre):] if msg.startswith(pre) else msg
            raise ApiError(msg) from None

    def _on_console(self, msg):
        """The app's progress lines ("[mof-tiler] Recording: frame 40 of 240 (17%) · 45 s · about
        3 min left"): printed at most every 5 s, and always when something long is done."""
        text = msg.text
        if not self.progress or not text.startswith("[mof-tiler] "):
            return
        now = time.monotonic()
        if text.startswith("[mof-tiler] done:") or now - self._last_progress >= 5:
            self._last_progress = now
            print(text, file=sys.stderr, flush=True)

    @staticmethod
    def write(result, out):
        """Write a file returned by a call ({name, type, bytes, base64}) to `out`."""
        os.makedirs(os.path.dirname(os.path.abspath(out)), exist_ok=True)
        with open(out, "wb") as fh:
            fh.write(base64.b64decode(result["base64"]))
        return out

    def save(self, method, *args, out):
        """Call a method that returns a file and write it to `out`; returns the path. What the
        app says about the file (for pictures: widthCm, heightCm, dpi, fontPt, vector) is kept
        in `self.info`."""
        r = self.call(method, *args)
        self.info = r.get("info")
        return self.write(r, out)

    def run(self, steps, out_dir="."):
        """Run a list of steps; returns the result of each (files are written, not returned).
        A failing step raises StepError naming the step and the app's message."""
        results = []
        for n, step in enumerate(steps, 1):
            if not isinstance(step, list) or not step or not isinstance(step[0], str):
                raise StepError(f"step {n} should be a list like [\"call\", arg, ...], got {json.dumps(step)}")
            try:
                results.append(self._step(step, out_dir))
            except ApiError as e:
                raise StepError(f"step {n} {json.dumps(step)[:160]} failed: {e}") from None
        return results

    def _step(self, step, out_dir):
        if True:
            method, args = step[0], list(step[1:])
            save = None
            if args and isinstance(args[-1], dict) and "save" in args[-1]:
                opts = dict(args[-1]); save = opts.pop("save")
                args = args[:-1] + [opts] if opts else args[:-1]   # {"save": ...} alone is not an option
            if method == "screenshot":
                path = os.path.join(out_dir, save or "screenshot.png")
                self.page.wait_for_timeout(300); self.page.screenshot(path=path)
                print("saved", path, flush=True); return {"saved": path}
            if save:
                path = self.save(method, *args, out=os.path.join(out_dir, save))
                print("saved", path, flush=True); return {"saved": path}
            r = self.call(method, *args)
            if method in ("help", "methods"):
                print(r)
            elif method == "state":
                print(json.dumps(r))
            return r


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
    if r.returncode == 0:
        return os.path.exists(out_json), lines[-1]
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    from server import failure_reason
    return False, failure_reason((r.stdout + "\n" + r.stderr).splitlines())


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


RECIPES = os.path.join(os.path.dirname(os.path.abspath(__file__)), "recipes")


def list_recipes():
    for f in sorted(os.listdir(RECIPES)):
        if f.endswith(".json"):
            d = json.load(open(os.path.join(RECIPES, f)))
            needs = " ".join(f"--set {k}=" + ("..." if v in (None, "") else str(v)) for k, v in d.get("needs", {}).items())
            print(f"{f[:-5]:10} {d.get('about', '')}\n{'':10} needs: {needs}\n")


def main(argv):
    if len(argv) < 2 or argv[1] in ("-h", "--help"):
        print(__doc__); return 0
    if argv[1] == "recipes":
        list_recipes(); return 0
    if argv[1] == "help":                   # the app's own description of its calls
        with MofTiler() as app:
            print(app.call("help", *argv[2:3])); return 0
    out = argv[argv.index("--out") + 1] if "--out" in argv else "."
    # --set name=value fills {name} in the steps (e.g. --set cif=/path/to/structure.cif)
    values = dict(argv[i + 1].split("=", 1) for i, x in enumerate(argv) if x == "--set")
    if argv[1] == "batch":
        batch(argv[2], json.load(open(argv[3])), out, tile="--tile" in argv); return 0
    src = argv[1]
    if src != "-" and not os.path.exists(src) and os.path.exists(os.path.join(RECIPES, src + ".json")):
        src = os.path.join(RECIPES, src + ".json")          # a recipe by name: mof_tiler.py pores ...
    steps = json.load(open(src)) if src != "-" else json.load(sys.stdin)
    if isinstance(steps, dict):          # a recipe: {"about": ..., "needs": {...}, "steps": [...]}
        values = {**steps.get("needs", {}), **values}
        missing = [k for k, v in values.items() if v in (None, "")]
        if missing:
            print(f"this recipe needs --set {' --set '.join(m + '=...' for m in missing)}", file=sys.stderr); return 2
        steps = steps["steps"]
    steps = _fill(steps, {k: str(v) for k, v in values.items()})
    with MofTiler() as app:
        try:
            app.run(steps, out)
        except StepError as e:
            print(f"error: {e}", file=sys.stderr); return 1
        finally:
            if app.errors:
                print("page errors:", app.errors, file=sys.stderr)
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
