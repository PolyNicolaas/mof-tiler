#!/usr/bin/env python3
"""Click through the whole interface as a person would, and report what breaks.

Opens an example CIF through the Open step's file input, cleans it up with the button, finds
the tiling with the button (with --engine), then visits every mode and every step of the rail,
the top menus and the View/Export panels. In each open panel it works every visible control:
ticks and unticks boxes, picks each radio and select option, moves sliders, changes numbers and
colours, and presses buttons (not those that record videos or delete). After each action it
records page errors, console errors and error toasts. Screenshots of every panel go to --out.

    python3 tools/check_ui.py [--engine] [--cif app/examples/HKUST-1.cif] [--out DIR]
Exit status 1 if anything broke.
"""
import os
import time
import sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from mof_tiler import MofTiler

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
SKIP_BUTTONS = {"grRec", "vdRec", "grPlay", "vdPlay", "grStop", "vdStop", "selDelete", "computeTiling", "emptyTile"}
MODES = {"atoms": ["open", "clean", "size", "atoms", "pores", "colors", "export"],
         "net": ["nscene", "ndraw", "ncompare"],
         "tiles": ["scene", "types", "cluster", "apertures", "style"],
         "crystal": ["faces", "shapes", "surface", "grow", "cstyle"]}

CONTROLS = """(page) => {
  const root = document.querySelector(`.page[data-page="${page}"]`);
  const vis = el => el.offsetParent !== null && !el.disabled;
  const out = [];
  root.querySelectorAll('input, select, button').forEach((el, i) => {
    if (!vis(el) && !(el.type === 'radio' && el.labels?.[0]?.offsetParent)) return;
    if (el.type === 'file' || el.type === 'hidden') return;
    if (!el.dataset.uiId) el.dataset.uiId = page + '-' + i;
    out.push({ id: el.dataset.uiId, domId: el.id || '', tag: el.tagName.toLowerCase(), type: el.type || '', text: (el.textContent || el.value || '').trim().slice(0, 40),
               options: el.tagName === 'SELECT' ? [...el.options].map(o => o.value) : null, min: el.min, max: el.max, step: el.step });
  });
  return out;
}"""

ACT = """async ([uid, how, val]) => {
  const el = document.querySelector(`[data-ui-id="${uid}"]`);
  if (!el) return 'gone';
  const fire = t => el.dispatchEvent(new Event(t, { bubbles: true }));
  if (how === 'click') { (el.type === 'radio' && el.labels?.[0] ? el.labels[0] : el).click(); }
  else { el.value = val; fire('input'); fire('change'); }
  return 'ok';
}"""


def main():
    engine = "--engine" in sys.argv
    cif = sys.argv[sys.argv.index("--cif") + 1] if "--cif" in sys.argv else os.path.join(ROOT, "app", "examples", "HKUST-1.cif")
    out = sys.argv[sys.argv.index("--out") + 1] if "--out" in sys.argv else os.path.join(os.environ.get("TMPDIR", "/tmp"), "mof-tiler-ui")
    os.makedirs(out, exist_ok=True)
    problems, seen = [], set()
    with MofTiler(progress=False) as app:
        page = app.page
        errs = []
        page.on("pageerror", lambda e: errs.append(f"page error: {e}"))
        page.on("console", lambda m: m.type == "error" and errs.append(f"console: {m.text}"))

        def settle(ms=150):
            page.evaluate("() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))")
            page.wait_for_timeout(ms)
            for _ in range(600):                       # wait while the busy badge is up
                if page.evaluate("() => document.getElementById('busy')?.hidden !== false"): break
                page.wait_for_timeout(100)

        def check(where):
            toast = page.evaluate("() => { const t = document.getElementById('toast'); return t && !t.hidden ? t.textContent : '' }")
            bad = list(errs); errs.clear()
            if toast and any(w in toast.lower() for w in ("error", "failed", "cannot", "undefined", "is not", "null")): bad.append(f"toast: {toast}")
            for b in bad:
                key = (where.split(" ·")[0], b[:120])
                if key not in seen: seen.add(key); problems.append(f"{where}: {b}")

        def step(name):
            # open the step's panel (a second click on an open step would close it)
            if page.evaluate(f"() => document.querySelector('.page[data-page=\"{name}\"]')?.hidden !== false"):
                page.click(f'.step[data-step="{name}"]'); settle()

        def work_panel(mode, name):
            step(name)
            page.screenshot(path=os.path.join(out, f"{mode}_{name}.png"))
            controls = page.evaluate(CONTROLS, name)
            for c in controls:
                if c["domId"] in SKIP_BUTTONS: continue
                where = f"{mode} → {name} · {c['tag']}#{c['domId'] or c['text']}"
                try:
                    if c["type"] == "checkbox":
                        page.evaluate(ACT, [c["id"], "click", None]); settle(); check(where)
                        page.evaluate(ACT, [c["id"], "click", None]); settle(); check(where)
                    elif c["type"] == "radio":
                        page.evaluate(ACT, [c["id"], "click", None]); settle(); check(where)
                    elif c["tag"] == "select":
                        for o in c["options"][:6]:
                            page.evaluate(ACT, [c["id"], "set", o]); settle(); check(where + f" = {o}")
                        page.evaluate(ACT, [c["id"], "set", c["options"][0]]); settle()
                    elif c["type"] == "range":
                        lo, hi = float(c["min"] or 0), float(c["max"] or 1)
                        for x in (lo, hi, (lo + hi) / 2):
                            page.evaluate(ACT, [c["id"], "set", str(x)]); settle(60); check(where + f" = {x}")
                    elif c["type"] == "number":
                        lo = c["min"] or "1"
                        page.evaluate(ACT, [c["id"], "set", str(int(float(lo)) + 1)]); settle(); check(where)
                        page.evaluate(ACT, [c["id"], "set", str(int(float(lo)))]); settle(); check(where)
                    elif c["type"] == "color":
                        page.evaluate(ACT, [c["id"], "set", "#336699"]); settle(60); check(where)
                    elif c["tag"] == "button":
                        page.evaluate(ACT, [c["id"], "click", None]); settle(300); check(where)
                        # a button may have opened another panel or a menu: go back
                        step(name)
                except Exception as e:  # noqa
                    problems.append(f"{where}: driver: {str(e).splitlines()[0][:160]}")
            page.screenshot(path=os.path.join(out, f"{mode}_{name}_after.png"))

        # ---- open and clean up through the interface
        page.click('.mode[data-mode="atoms"]'); settle()
        step("open")
        page.set_input_files("#cif", cif); settle(800); check("open CIF")
        step("clean")
        page.screenshot(path=os.path.join(out, "atoms_clean_first.png"))
        if page.is_visible("#suggestBtn"): page.click("#suggestBtn"); settle(500); check("clean-up")
        if engine:
            page.click('.mode[data-mode="tiles"]'); settle(); step("scene")
            page.click("#computeTiling")
            for _ in range(1200):
                if page.evaluate("() => !!window.mofTiler.data"): break
                page.wait_for_timeout(250)
            settle(500); check("find the tiling")
            if not page.evaluate("() => !!window.mofTiler.data"): problems.append("find the tiling: no tiling after 5 min")
            else:
                # the windows-and-necks path a person takes, each click timed: a hang here once stalled
                # a click-through (ZIF-1), so a real one fails the check and says at which click
                page.click('.mode[data-mode="tiles"]'); settle(); step("apertures")
                for what, sel in (("show the windows", "#apShow"), ("join pores to windows (necks)", "#apNecks"),
                                  ("necks off", "#apNecks"), ("windows off", "#apShow")):
                    t0 = time.time()
                    try:
                        page.evaluate(f"() => document.querySelector('{sel}').click()")
                        page.wait_for_function("() => document.getElementById('busy')?.hidden !== false", timeout=120000)
                        page.evaluate("() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))")
                        check(f"apertures path · {what}")
                        if time.time() - t0 > 60: problems.append(f"apertures path · {what}: took {time.time() - t0:.0f} s")
                    except Exception as e:  # noqa
                        page.screenshot(path=os.path.join(out, "apertures_path_stuck.png"))
                        problems.append(f"apertures path · {what}: no answer after {time.time() - t0:.0f} s ({str(e).splitlines()[0][:80]})")
                        break
        for mode, steps in MODES.items():
            page.click(f'.mode[data-mode="{mode}"]'); settle(400); check(f"mode {mode}")
            page.screenshot(path=os.path.join(out, f"{mode}.png"))
            for name in steps + ["look"]:
                work_panel(mode, name)
        # ---- the top bar's menus: each item that does not open a file dialog
        items = page.evaluate("""() => [...document.querySelectorAll('.mitem')].map((b, i) => { b.dataset.uiId = 'menu-' + i; return { id: b.dataset.uiId, domId: b.id, text: b.textContent.trim().slice(0, 40) }; })""")
        for it in items:
            if any(w in it["text"] for w in ("Open", "Load")): continue
            page.evaluate("""(uid) => { const b = document.querySelector(`[data-ui-id="${uid}"]`); const m = b.closest('.menu, details, [data-menu]'); if (m && m.tagName === 'DETAILS') m.open = true; b.click(); }""", it["id"])
            settle(400); check(f"menu · {it['text']}")
        page.screenshot(path=os.path.join(out, "end.png"))
    print(f"== {len(problems)} problems; screenshots in {out}")
    for p in problems: print("  -", p)
    sys.exit(1 if problems else 0)


if __name__ == "__main__":
    main()
