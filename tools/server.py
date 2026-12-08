"""The app's local server: serves app/ and runs the tiling engine for the page.

    python tools/server.py [--port 8000]          (scripts/serve.sh runs this)

Endpoints (localhost only):
    GET  /api/engine          {"julia": path or null}  whether tilings can be computed here
    POST /api/tile            {"cif": text, "name": str} -> {"job": id}   start a tiling
    GET  /api/job/<id>        {"state": "running"|"done"|"failed", "seconds", "log": [...], "result": scene}
The engine caches finished tilings (engine/bin/moftiler.jl), so a structure tiled before comes
back at once. Only one tiling runs at a time; more wait their turn.
"""
import re
import http.server, json, os, shutil, socketserver, subprocess, sys, tempfile, threading, time, uuid

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
APP = os.path.join(ROOT, "app")
JULIA = os.environ.get("JULIA") or shutil.which("julia")
JOBS = {}
LOCK = threading.Lock()          # one engine run at a time
MAX_CIF = 50 * 1024 * 1024


def failure_reason(log):
    """One line saying why the engine failed, from its output (the last line is usually a stack frame)."""
    text = "\n".join(log)
    if "does not seem to be installed" in text or "not found in current path" in text or "Package " in text and "not found" in text:
        return "the engine's Julia packages are not installed: run scripts/setup.sh once (about a minute), then tile again"
    for line in log:
        if line.lstrip().startswith("ERROR:"):
            # Julia wraps the message: "ERROR: LoadError: <the reason>"
            return re.sub(r"^(?:(?:LoadError|InitError|TaskFailedException):\s*)+", "", line.strip()[len("ERROR:"):].strip())
    lines = [l for l in log if l.strip() and not l.lstrip().startswith(("@", "Stacktrace", "[", "in expression"))]
    return lines[-1].strip() if lines else "the engine failed"


def run_job(job_id, cif, name):
    job = JOBS[job_id]
    with LOCK:
        job["started"] = time.time()
        tmp = tempfile.mkdtemp(prefix="moftiler-")
        safe = "".join(c if c.isalnum() or c in "-_." else "_" for c in name)[:80] or "structure"
        path = os.path.join(tmp, safe + ".cif"); out = os.path.join(tmp, safe + ".tiles.json")
        with open(path, "w") as fh:
            fh.write(cif)
        cmd = [JULIA, "--project=" + os.path.join(ROOT, "engine"), os.path.join(ROOT, "engine", "bin", "moftiler.jl"), "cif", path, "--out", out]
        try:
            p = subprocess.Popen(cmd, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
            for line in p.stdout:
                job["log"].append(line.rstrip())
                del job["log"][:-200]
            p.wait()
            if p.returncode == 0 and os.path.exists(out):
                with open(out) as fh:
                    job["result"] = json.load(fh)
                job["state"] = "done"
            else:
                job["state"] = "failed"; job["error"] = failure_reason(job["log"])
        except Exception as e:  # julia missing, killed, ...
            job["log"].append(str(e)); job["state"] = "failed"
        finally:
            job["seconds"] = round(time.time() - job["started"], 1)
            shutil.rmtree(tmp, ignore_errors=True)


class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *a, **k):
        super().__init__(*a, directory=APP, **k)

    def log_message(self, *a):
        pass

    def send_json(self, obj, code=200):
        body = json.dumps(obj).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if self.path == "/api/engine":
            return self.send_json({"julia": JULIA})
        if self.path.startswith("/api/job/"):
            job = JOBS.get(self.path.rsplit("/", 1)[-1])
            if not job:
                return self.send_json({"error": "no such job"}, 404)
            seconds = job.get("seconds") or (round(time.time() - job["started"], 1) if job.get("started") else 0)
            return self.send_json({"state": job["state"], "seconds": seconds, "waiting": not job.get("started"),
                                   "log": job["log"][-20:], "error": job.get("error"), "result": job.get("result") if job["state"] == "done" else None})
        return super().do_GET()

    def do_POST(self):
        if self.path != "/api/tile":
            return self.send_json({"error": "not found"}, 404)
        if not JULIA:
            return self.send_json({"error": "Julia is not installed here (see README: scripts/setup.sh)"}, 503)
        n = int(self.headers.get("Content-Length", 0))
        if n > MAX_CIF:
            return self.send_json({"error": "CIF too large"}, 413)
        try:
            req = json.loads(self.rfile.read(n))
            cif, name = req["cif"], str(req.get("name", "structure"))
        except Exception:
            return self.send_json({"error": "expected {cif, name}"}, 400)
        job_id = uuid.uuid4().hex[:12]
        JOBS[job_id] = {"state": "running", "log": []}
        threading.Thread(target=run_job, args=(job_id, cif, name), daemon=True).start()
        return self.send_json({"job": job_id})


def main():
    port = int(sys.argv[sys.argv.index("--port") + 1]) if "--port" in sys.argv else int(os.environ.get("PORT", 8000))
    socketserver.ThreadingTCPServer.allow_reuse_address = True
    with socketserver.ThreadingTCPServer(("127.0.0.1", port), Handler) as srv:
        print(f"mof-tiler: http://localhost:{port}  (tiling engine: {JULIA or 'not found; tilings must be made on the command line'})", flush=True)
        srv.serve_forever()


if __name__ == "__main__":
    main()
