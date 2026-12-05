#!/usr/bin/env bash
# Checks to run before pushing (CI runs the same):
#   scripts/check.sh            app: syntax and imports, CIF reading, a headless run of the app
#   scripts/check.sh --engine   also the engine's tilings of reference nets (Julia, ~15 min)
set -euo pipefail
cd "$(dirname "$0")/.."
OUT="${OUT:-${TMPDIR:-/tmp}/mof-tiler-check}"
echo "== app files"; node tools/check_app.mjs
echo "== CIF reading"; node engine/test/test_structure.mjs app/examples/*.cif
echo "== recipes parse"; for r in tools/recipes/*.json; do python3 -c "import json,sys; d=json.load(open(sys.argv[1])); assert {\"about\",\"needs\",\"steps\"} <= set(d), sys.argv[1]" "$r"; done
echo "== the app, headless (figures in $OUT)"; python3 tools/mof_tiler.py tools/smoke.json --out "$OUT" | grep -v "^127.0.0.1"
for f in nun.png nun.svg figure.pdf figure.png turntable.mp4 model.stl model.glb smoke.moftiler.json interface.png; do
  [ -s "$OUT/$f" ] || { echo "missing $OUT/$f"; exit 1; }
done
if [ "${1:-}" = "--engine" ]; then
  echo "== engine"; julia --project=engine engine/test/runtests.jl
fi
echo "all checks passed"
