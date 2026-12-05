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
    python tools/mof_tiler.py steps.json [--out DIR]
    [["openTiling", "examples/nun.json"],
     ["view", {"tileAxis": "vertex", "ortho": true}],
     ["figure.add", {"caption": "nun tiling"}],
     ["figure.export", "pdf", {"save": "fig1.pdf"}]]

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
        handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory=self.app_dir)
        handler.log_message = lambda *a: None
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
        """Call window.mofTilerAPI.<method>(*args); 'figure.add' style names reach sub-objects."""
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
            if save:
                path = self.save(method, *args, out=os.path.join(out_dir, save))
                results.append({"saved": path}); print("saved", path, flush=True)
            else:
                r = self.call(method, *args)
                results.append(r)
                if method in ("help", "methods"):
                    print(r)
        return results


if __name__ == "__main__":
    if len(sys.argv) < 2:
        print(__doc__); sys.exit(1)
    out = sys.argv[sys.argv.index("--out") + 1] if "--out" in sys.argv else "."
    steps = json.load(open(sys.argv[1])) if sys.argv[1] != "-" else json.load(sys.stdin)
    with MofTiler() as app:
        app.run(steps, out)
        if app.errors:
            print("page errors:", app.errors, file=sys.stderr)
