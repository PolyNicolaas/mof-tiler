#!/usr/bin/env bash
# Checks to run before pushing (CI runs the same):
#   scripts/check.sh            app: syntax and imports, CIF reading, docs in step with the code,
#                               crystal shapes against published results,
#                               a headless run, the docs' links and examples, every API call
#   scripts/check.sh --engine   also tile() on a test structure and the engine's tilings of
#                               reference nets (Julia, ~15 min)
#   scripts/check.sh --ui       also click through every panel and control of the interface
#                               (tools/check_ui.py, ~10 min; with Julia it also finds a tiling)
set -euo pipefail
cd "$(dirname "$0")/.."
OUT="${OUT:-${TMPDIR:-/tmp}/mof-tiler-check}"
echo "== app files"; node tools/check_app.mjs
echo "== CIF reading"; node engine/test/test_structure.mjs app/examples/*.cif
echo "== suggested clean-up matches each example CIF's own formula"; node engine/test/test_cleanup.mjs
echo "== API reference in step with app/ui/apiSpec.js"; node tools/gen_api_docs.mjs --check
echo "== settings reference in step with app/index.html"; python3 tools/gen_settings_docs.py --check
echo "== crystal shapes against the literature (Wang 2000 thresholds)"; node tools/check_morphology.mjs
echo "== windows: puckered rings measured the same whatever node comes first"; node tools/check_apertures.mjs
echo "== recipes parse"; for r in tools/recipes/*.json; do python3 -c "import json,sys; d=json.load(open(sys.argv[1])); assert {\"about\",\"needs\",\"steps\"} <= set(d), sys.argv[1]" "$r"; done
echo "== the app, headless (pictures in $OUT)"; python3 tools/mof_tiler.py tools/smoke.json --out "$OUT" | grep -v "^127.0.0.1"
for f in nun.png nun.svg crystal.pdf turntable.mp4 model.stl model.glb smoke.moftiler.json interface.png; do
  [ -s "$OUT/$f" ] || { echo "missing $OUT/$f"; exit 1; }
done
echo "== known MOF habits from the default growth-rate model"; python3 tools/check_habits.py | grep -v "^127.0.0.1"
echo "== the docs: links, and the examples marked to run"; python3 tools/check_docs.py --out "$OUT/docs" | grep -E "^(==|   (ok|FAIL)|docs check|  - )"
API_FLAG=""; [ "${1:-}" = "--engine" ] && API_FLAG="--engine"
echo "== every API call (tools/check_api.py)"; python3 tools/check_api.py $API_FLAG --out "$OUT/api" | grep -E "^(==|   (ok|FAIL|skip)|API check|  - )"
if [ "${1:-}" = "--engine" ]; then
  echo "== engine"; julia --project=engine engine/test/runtests.jl
fi
if [ "${1:-}" = "--ui" ]; then
  UI_FLAG=""; command -v "${JULIA:-julia}" >/dev/null && UI_FLAG="--engine"
  echo "== the interface, every control (tools/check_ui.py)"; python3 tools/check_ui.py $UI_FLAG --out "$OUT/ui" | grep -E "^(==|  - )"
fi
echo "all checks passed"
