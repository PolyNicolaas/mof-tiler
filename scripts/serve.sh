#!/usr/bin/env bash
# Open the app: serves app/ on http://localhost:${PORT:-8000} (any static server works).
set -euo pipefail
cd "$(dirname "$0")/../app"
echo "mof-tiler: http://localhost:${PORT:-8000}"
exec python3 -m http.server "${PORT:-8000}" --bind 127.0.0.1
