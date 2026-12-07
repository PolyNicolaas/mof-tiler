#!/usr/bin/env bash
# Set up the engine: Julia packages and webGavrog's embedder (for symmetric embeddings).
set -euo pipefail
cd "$(dirname "$0")/.."
"${JULIA:-julia}" --project=engine -e 'using Pkg; Pkg.instantiate()'
if [ ! -d vendor/webGavrog ]; then
  git clone --depth 1 https://github.com/odf/webGavrog.git vendor/webGavrog
fi
cp engine/js/embedJson.js vendor/webGavrog/src/scripts/embedJson.js
# fix a variable-shadowing bug in webGavrog's face-list reader (needed to read RCSR 3dt files)
(cd vendor/webGavrog && (git apply --check ../../engine/js/patches/webgavrog-facelist.patch 2>/dev/null \
  && git apply ../../engine/js/patches/webgavrog-facelist.patch) || true)
(cd vendor/webGavrog && npm install --ignore-scripts --no-audit --no-fund \
  && echo '{"presets":[["@babel/preset-env",{"targets":{"node":"20"}}]]}' > node.babel.json \
  && npx babel src --out-dir build --copy-files --no-babelrc --config-file ./node.babel.json)
echo "setup done"
