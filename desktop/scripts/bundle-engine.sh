#!/usr/bin/env bash
# Put the tiling engine into the desktop app: Julia itself, the engine's packages precompiled,
# the engine's code and the webGavrog embedder, in desktop/julia-engine (packaged as
# Resources/julia-engine).
#
#   desktop/scripts/bundle-engine.sh            (after scripts/setup.sh; the workflow runs it)
#
# Precompiled packages remember where Julia was when they were compiled, so the bundle is built
# at a fixed place, /Users/Shared/mof-tiler/engine-<version>-<commit> (macOS) or /tmp/mof-tiler/engine-
# <version>-<commit>, and the app puts a copy there on first launch (an instant clone on APFS).
set -euo pipefail
cd "$(dirname "$0")/../.."
# the version and the commit: each build gets its own engine folder, so an app never picks up
# an engine left there by an earlier build with the same version number
VER="$(node -p "require('./desktop/package.json').version")-$(git rev-parse --short=7 HEAD 2>/dev/null || date +%s)"
JV=${JULIA_VERSION:-1.11.7}
case "$(uname -s)-$(uname -m)" in
  Darwin-arm64)  URL="https://julialang-s3.julialang.org/bin/mac/aarch64/${JV%.*}/julia-$JV-macaarch64.tar.gz"; BASE=/Users/Shared/mof-tiler ;;
  Darwin-x86_64) URL="https://julialang-s3.julialang.org/bin/mac/x64/${JV%.*}/julia-$JV-mac64.tar.gz"; BASE=/Users/Shared/mof-tiler ;;
  Linux-x86_64)  URL="https://julialang-s3.julialang.org/bin/linux/x64/${JV%.*}/julia-$JV-linux-x86_64.tar.gz"; BASE=/tmp/mof-tiler ;;
  *) echo "no Julia download for $(uname -s)-$(uname -m)"; exit 1 ;;
esac
P="$BASE/engine-$VER"
echo "== building the engine bundle in $P"
mkdir -p "$BASE"; [ -d "$P" ] && mv "$P" "$P.old.$$"
mkdir -p "$P/julia" "$P/engine" "$P/webgavrog"
curl -fsSL "$URL" | tar -xz -C "$P/julia" --strip-components 1
cp -R engine/src engine/bin engine/Project.toml engine/Manifest.toml "$P/engine/"
JULIA_DEPOT_PATH="$P/depot" "$P/julia/bin/julia" --project="$P/engine" -e 'using Pkg; Pkg.instantiate(); Pkg.precompile(); using MofTiler'
# what the app does not need at run time
rm -rf "$P/depot/registries" "$P/depot/logs" "$P/depot/scratchspaces" "$P/julia/share/doc" "$P/julia/share/man"
cp -R vendor/webGavrog/build vendor/webGavrog/node_modules vendor/webGavrog/package.json "$P/webgavrog/"
echo "$VER" > "$P/VERSION"
# into the app's sources (the workflow packages desktop/julia-engine)
rm -rf desktop/julia-engine && mkdir -p desktop/julia-engine && cp -R "$P/." desktop/julia-engine/
echo "== engine bundle: $(du -sh desktop/julia-engine | cut -f1)"
