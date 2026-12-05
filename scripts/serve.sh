#!/usr/bin/env bash
# Open the app: http://localhost:${PORT:-8000}. The local server also runs the tiling engine
# for the page (Tiles > Find the tiling) when Julia is installed (scripts/setup.sh).
set -euo pipefail
cd "$(dirname "$0")/.."
exec python3 tools/server.py --port "${PORT:-8000}"
