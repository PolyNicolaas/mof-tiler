#!/usr/bin/env bash
# Set up the engine: Julia packages and webGavrog's embedder (for symmetric embeddings).
set -euo pipefail
cd "$(dirname "$0")/.."
julia --project=engine -e 'using Pkg; Pkg.instantiate()'
if [ ! -d vendor/webGavrog ]; then
  git clone --depth 1 https://github.com/odf/webGavrog.git vendor/webGavrog
fi
cp engine/js/embedJson.js vendor/webGavrog/src/scripts/embedJson.js
(cd vendor/webGavrog && npm install --ignore-scripts --no-audit --no-fund)
echo "setup done"
