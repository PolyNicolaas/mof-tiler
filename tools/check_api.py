"""Check the agent-facing API against its description (app/ui/apiSpec.js).

    python3 tools/check_api.py [--engine] [--out DIR]

1. Every function on window.mofTilerAPI has an entry in apiSpec.js, and every entry is a call.
2. Every example in apiSpec.js (shown in help() and docs/API.md) passes the argument checks.
3. A tour that makes every call at least once, on the example files in app/examples, runs
   without errors and writes its files. tile and cagesCrystal need Julia: with --engine.
"""
import json, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from mof_tiler import MofTiler

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
CIF = os.path.abspath(os.path.join(ROOT, "app", "examples", "NU-1000-csq-net.cif"))
TOY = os.path.abspath(os.path.join(ROOT, "app", "examples", "toy-pcu.cif"))   # a tiling the engine finds
ENGINE_ONLY = {"tile", "cagesCrystal", "apertures", "net"}

# every call at least once; files are saved to --out
TOUR = [
    ["help"], ["help", "picture"], ["state"],
    ["openTiling", "examples/nun.json"],
    ["mode", "tiles"],
    ["tiles", {"shells": 1, "cutFront": True, "shrink": 0.85}],
    ["tiles", {"pack": True, "outlineColor": "tile"}],
    ["tiles", {"pack": False, "outlineColor": None}],
    ["tiles", {"poster": True}],
    ["view", {"along": "a", "ortho": True}],
    ["view", {"fit": True}],
    ["tiles", {"bevel": 0, "bulge": 0.2, "edgeWidth": 2, "shrink": 0.85}],
    ["look", {"finish": "glossy"}],
    ["view", {"tileAxis": "vertex", "ortho": True}],
    ["labels", {"legend": True, "scale": True, "fontPt": 8}],
    ["look", {"finish": "satin", "bg": "white", "palette": "okabeIto"}],
    ["see", "grey"], ["see", ""],
    ["section", {"on": True, "along": "view", "depth": 0.2}], ["section", {"on": False}],
    ["picture", "png", {"w": 800, "h": 800, "save": "tour_tiles.png"}],
    ["picture", "svg", {"w": 800, "h": 800, "save": "tour_tiles.svg"}],
    ["model", "glb", {"size": 10, "save": "tour_tiles.glb"}],
    ["methods"], ["methods", {"all": True}],
    ["project.data"],
    ["project.save", {"save": "tour.moftiler.json"}],
    ["openCIFUrl", "examples/NU-1000-csq-net.cif"],
    ["openCIF", CIF],
    ["cleanup", "suggested", {"keepH": True}],
    ["atoms", {"style": "ballstick", "hydrogens": False, "cells": [1, 1, 2], "cellEdges": True, "atomScale": 0.4, "bondRadius": 0.18, "colors": {"Zr": "#7a5cff"}, "sizes": {"Zr": 1.4}, "hiddenElements": ["C"], "bondColor": "#888888"}],
    ["atoms", {"hiddenElements": [], "bondColor": None}],
    ["pores", {"show": True, "opacity": 0.2, "colors": ["#ff8800"], "hidden": []}],
    ["pores", {"opacity": 1, "size": 0.6}],
    ["pores", {"opacity": 0.2, "size": 1}],
    ["view", {"along": "c", "ortho": True, "fit": True}],
    ["view", {"along": [1, 1, 0], "up": "c"}], ["view", {"up": None}], ["view", {"center": True}], ["view", {"center": [1.0, 2.0, 3.0]}],
    ["picture", "pdf", {"w": 900, "h": 900, "save": "tour_pores.pdf"}],
    ["openCIF", TOY, "ENGINE"], ["cleanup", "suggested", "ENGINE"],
    ["tile"],
    ["net", {"cells": [1, 1, 1], "edgeColor": "#444444", "vertexSize": 0.08}],
    ["mode", "tiles", "ENGINE"],
    ["tiles", {"shells": 1, "showAtoms": True, "atomTiles": "centre", "atomMargin": 2.0}, "ENGINE"],
    ["apertures", {"show": True, "style": "pipe", "rings": False}],
    ["apertures", {"style": "channel", "rings": True}],
    ["apertures", {"show": True, "style": "opening", "necks": True, "outer": True, "neckColor": "pore", "colors": ["#d1495b"], "hidden": []}],
    ["apertures", {"show": False}],
    ["cagesCrystal", {"across": 4, "cut": True}],
    ["openCIF", CIF, "ENGINE"],
    ["crystal", {"model": "bfdh"}],
    ["crystal", {"model": "net", "contrast": 0.8}], ["crystal", {"contrast": 1}],
    ["shapes", {"families": 3, "samples": 200, "use": 0}],
    ["shapes", {"families": 3, "samples": 200, "count": "any", "axes": "ratio"}],
    ["fitCrystal", {"areas": {"{001}": 60}}],
    ["fitCrystal", {"dims": [3, 1, 1]}],
    ["crystal", {"hidden": ["{001}"]}], ["crystal", {"hidden": []}],
    ["surface", "{001}", {"view": "tilt", "cutColor": "#00aa88"}],
    ["mode", "crystal"],
    ["video", {"seconds": 1, "fps": 6, "w": 320, "h": 240, "save": "tour_turn.mp4"}],
    ["growthVideo", {"seconds": 1, "fps": 6, "w": 320, "h": 240, "save": "tour_growth.mp4"}],
    ["growthVideo", {"seconds": 1, "fps": 4, "w": 320, "h": 240, "by": "cells", "endCells": 60, "save": "tour_growth_cells.mp4"}],
    ["growthVideo", {"seconds": 1, "fps": 4, "w": 320, "h": 240, "by": "cells", "endCells": 60, "blockShape": "box", "blockColor": "one", "save": "tour_growth_box.mp4"}],
    ["project.open", "OUT/tour.moftiler.json"],
    ["state"],
]


def main():
    engine = "--engine" in sys.argv
    out = sys.argv[sys.argv.index("--out") + 1] if "--out" in sys.argv else os.path.join(os.environ.get("TMPDIR", "/tmp"), "mof-tiler-api")
    os.makedirs(out, exist_ok=True)
    bad = []
    with MofTiler() as app:
        info = app.page.evaluate("""async () => {
            const { API_SPEC, checkCall } = await import('/ui/apiSpec.js');
            const fns = []; const walk = (o, pre) => Object.entries(o).forEach(([k, x]) => {
                if (typeof x === 'function') fns.push(pre + k);
                else if (x && typeof x === 'object' && !Array.isArray(x)) walk(x, pre + k + '.'); });
            walk(window.mofTilerAPI, '');
            const names = API_SPEC.map(e => e.name), examples = [];
            for (const e of API_SPEC) if (e.example) { try { checkCall(e.example[0], e.example.slice(1)); } catch (err) { examples.push(e.name + ': ' + err.message); } }
            return { fns, names, examples };
        }""")
        undocumented = sorted(set(info["fns"]) - set(info["names"]))
        missing = sorted(set(info["names"]) - set(info["fns"]))
        if undocumented: bad.append(f"calls without an entry in apiSpec.js: {undocumented}")
        if missing: bad.append(f"entries in apiSpec.js that are not calls: {missing}")
        bad += [f"example does not pass its own checks: {x}" for x in info["examples"]]
        # every recipe step must pass the same checks as a call (types, allowed values)
        import glob, json as _json
        for rp in sorted(glob.glob(os.path.join(ROOT, "tools", "recipes", "*.json"))):
            steps = _json.load(open(rp))["steps"]
            steps = steps if isinstance(steps, list) else [x for part in steps.values() for x in part]
            for st in steps:
                # placeholders ("{along}") are filled in by --set: leave them out of the check
                ph = lambda x: isinstance(x, str) and x.startswith("{") and x.endswith("}") and " " not in x
                args = [{k: v for k, v in a.items() if k != "save" and not ph(v)} if isinstance(a, dict) else ("x" if ph(a) else a) for a in st[1:]]
                args = [a for a in args if a != {}]
                err = app.page.evaluate("async ([n, a]) => { const { checkCall } = await import('/ui/apiSpec.js'); try { checkCall(n, a); return null; } catch (e) { return e.message; } }", [st[0], args])
                if err: bad.append(f"recipe {os.path.basename(rp)}: {err}")
        toured = {s[0] for s in TOUR}
        untoured = sorted(set(info["names"]) - toured)
        if untoured: bad.append(f"calls the tour does not make: {untoured}")
        print(f"== {len(info['names'])} calls described, {len(info['fns'])} on the API")

        for step in TOUR:
            name = step[0]
            if "ENGINE" in step:                    # steps only for the engine part of the tour
                if not engine: continue
                step = [x for x in step if x != "ENGINE"]
            if name in ENGINE_ONLY and not engine:
                print(f"   skip {name} (needs --engine)"); continue
            step = [a.replace("OUT/", out + "/") if isinstance(a, str) else a for a in step]
            try:
                r = app.run([step], out)[0]
                if isinstance(r, dict) and set(r) == {"saved"} and not os.path.getsize(r["saved"]):
                    raise RuntimeError("empty file " + r["saved"])
                print(f"   ok   {name}")
            except Exception as e:
                bad.append(str(e)); print(f"   FAIL {e}")
                if name == "tile": break
            if name == "tile":
                sig = app.call("state")["loaded"]["signature"]
                if sig != "[4^6]": bad.append(f"toy-pcu tiling is {sig}, expected [4^6]")
                # a crystal predicted with the tiling open still comes from the structure's atoms
                src = app.call("crystal", {})["source"]
                if src != "structure": bad.append(f"crystal after tile() came from {src}, expected the structure")
                app.call("mode", "tiles")
        if app.errors: bad.append(f"page errors: {app.errors}")
    if bad:
        print("\n".join(["API check failed:"] + ["  - " + b for b in bad])); sys.exit(1)
    print("API check passed")


if __name__ == "__main__":
    main()
