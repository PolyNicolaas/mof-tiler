# The desktop app (macOS)

`mof-tiler.app` is the same app as `scripts/serve.sh` in its own window, with the tiling
engine built in: no Python, Julia or Node.js to install. Pictures, models, videos and project
files are saved where you choose. Nothing is uploaded: the app's server listens on your own
computer only.

## Install

1. Download `mof-tiler-<version>-arm64.dmg` from the repository's
   [Releases](https://github.com/PolyNicolaas/mof-tiler/releases) page (Apple Silicon Macs:
   M1 and later), or from the latest run of the **desktop** workflow under Actions.
2. Open it and drag **mof-tiler** to **Applications**.
3. The first time, **right-click mof-tiler → Open**, then **Open** in the dialog. The app is
   not signed with an Apple Developer ID, so macOS asks once; after that it opens normally.
   If macOS says the app "is damaged", the download was quarantined: run
   `xattr -dr com.apple.quarantine /Applications/mof-tiler.app` once in Terminal.

On first launch the app puts its tiling engine in `/Users/Shared/mof-tiler/` (an instant copy
on APFS that takes no extra disk space): Julia's precompiled packages must sit where they were
built. The first tiling then takes about half a minute while the engine loads; finished tilings
are kept in `~/.cache/mof-tiler`, shared with the command-line engine, and open at once.

### If the app does not start

1. Clear the download mark: `xattr -dr com.apple.quarantine /Applications/mof-tiler.app`,
   then open it again.
2. Quit any copy still running and remove the engine an earlier build placed:
   `pkill -f mof-tiler; sudo rm -rf /Users/Shared/mof-tiler` (the app places it again on its
   next start). Each build has its own engine folder (`engine-<version>-<commit>`); builds
   before 11 December 2026 used `engine-<version>`, so a newer build of the same version
   could pick up an older engine.
3. Still nothing: start it from Terminal, `/Applications/mof-tiler.app/Contents/MacOS/mof-tiler`,
   and read the last lines it prints (include them when you report the problem).

If a tiling fails with `could not load library …/depot/artifacts/…` (versions before 0.1.0 of
7 December 2026 left macOS's download quarantine on the engine's libraries), run once:

```bash
xattr -dr com.apple.quarantine /Users/Shared/mof-tiler
```

## Build it

The workflow `.github/workflows/desktop.yml` builds the `.dmg` on GitHub's macOS runners:

```bash
git tag v0.1.0 && git push origin v0.1.0     # builds, self-tests and attaches the .dmg to a release
```

or Actions → desktop → Run workflow (the `.dmg` is then an artifact of the run). It takes about
half an hour, most of it precompiling the engine's packages.

On a Mac yourself, after `scripts/setup.sh` (Julia and Node.js installed):

```bash
desktop/scripts/bundle-engine.sh                          # Julia + the engine's packages, precompiled (~10 min)
cd desktop && npm install && npx electron-builder --mac   # desktop/dist/mof-tiler-*.dmg
```

For development, `cd desktop && npm install && npm start` runs the app from the repository; it
uses `desktop/engine` if it has been compiled, else Julia and `engine/bin/moftiler.jl`.

## How it is put together

| Part | What it is |
|---|---|
| `desktop/main.js` | The window (Electron), downloads saved through a save dialog, links opened in the browser |
| `desktop/server.js` | The page's local server (the same endpoints as `tools/server.py`), on a free port of 127.0.0.1 |
| `desktop/scripts/bundle-engine.sh` | Julia, the engine's code and its packages precompiled, and webGavrog, built at `/Users/Shared/mof-tiler/engine-<version>-<commit>` (one per build) and copied into the app (`Resources/julia-engine`) |
| `engine/build/build_app.jl` | Optional: compiles the engine with PackageCompiler into one program (`desktop/engine`, used first when present). Needs more than 7 GB of memory, so the workflow bundles Julia instead |
| webGavrog | The symmetric embedder, run with Electron's own Node.js (`ELECTRON_RUN_AS_NODE`) |
| Self-test | `MOFTILER_SELFTEST=dir mof-tiler.app/Contents/MacOS/mof-tiler` opens an example, finds its tiling, saves a screenshot and `selftest.json`, and quits; the workflow runs it on every build |

The app's folder `app/local/` (licensed CIFs) is never packaged.

To sign and notarize with an Apple Developer ID instead of ad hoc, add the certificate and
notarization secrets to the repository (electron-builder: `CSC_LINK`, `CSC_KEY_PASSWORD`,
`APPLE_ID`, `APPLE_APP_SPECIFIC_PASSWORD`, `APPLE_TEAM_ID`) and set `mac.identity` in
`desktop/package.json` to the certificate's name.
