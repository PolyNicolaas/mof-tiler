// mof-tiler as a desktop app: the same page as scripts/serve.sh, in its own window, with the
// tiling engine built in. Nothing is uploaded: the server listens on this computer only.
const { app, BrowserWindow, shell, Menu, dialog } = require('electron');
const path = require('path'), fs = require('fs');
const { startServer } = require('./server');

// where the parts are: inside the app when packaged, else in the repository
const RES = app.isPackaged ? process.resourcesPath : path.join(__dirname, '..');
const appDir = path.resolve(app.isPackaged ? path.join(RES, 'web') : path.join(RES, 'app'));

// The engine bundle (scripts/bundle-engine.sh) must sit where it was built, because Julia's
// precompiled packages remember that place: copy it there once (an APFS clone, instant).
function placeBundle(src) {
  const ver = fs.readFileSync(path.join(src, 'VERSION'), 'utf8').trim();
  const base = process.platform === 'darwin' ? '/Users/Shared/mof-tiler' : '/tmp/mof-tiler';
  const dst = path.join(base, 'engine-' + ver);
  const ready = path.join(dst, '.ready');
  if (fs.existsSync(ready)) { unquarantine(dst); return dst; }
  fs.mkdirSync(base, { recursive: true });
  if (fs.existsSync(dst)) fs.rmSync(dst, { recursive: true, force: true });
  const { execFileSync } = require('child_process');
  if (process.platform === 'darwin') execFileSync('/bin/cp', ['-cR', src, dst]);   // clonefile: no extra space
  else fs.cpSync(src, dst, { recursive: true });
  unquarantine(dst);
  fs.writeFileSync(ready, ver);
  return dst;
}
// A downloaded app's files carry macOS's quarantine mark, and copies keep it: the engine's
// libraries (Chemfiles, spglib, ...) then refuse to load ("could not load library"). The
// copy is the user's own, so the mark can go (once; a marker file remembers).
function unquarantine(dir) {
  if (process.platform !== 'darwin') return;
  const done = path.join(dir, '.unquarantined');
  if (fs.existsSync(done)) return;
  try {
    const { execFileSync } = require('child_process');
    // some files (Julia's sources, package files) are read-only, and xattr needs write access;
    // this copy is the user's own, so make it writable first
    execFileSync('/bin/chmod', ['-R', 'u+w', dir]);
    execFileSync('/usr/bin/xattr', ['-dr', 'com.apple.quarantine', dir]);
    fs.writeFileSync(done, '');
  } catch (e) { console.error('engine bundle: could not clear the quarantine mark:', e.message); }
}

function findEngine() {
  // the engine runs webGavrog with Node: Electron itself serves as Node for it
  const node = { MOFTILER_NODE: process.execPath, ELECTRON_RUN_AS_NODE: '1' };
  const exe = process.platform === 'win32' ? 'moftiler.exe' : 'moftiler';
  // 1. compiled with PackageCompiler (engine/build/build_app.jl), if it was
  for (const dir of [path.join(RES, 'engine'), path.join(__dirname, 'engine')]) {
    const bin = path.join(dir, 'bin', exe);
    if (fs.existsSync(bin)) return { cmd: [bin], env: { ...node, MOFTILER_WEBGAVROG: path.join(RES, 'julia-engine', 'webgavrog') }, label: 'built-in engine' };
  }
  // 2. Julia and its packages bundled with the app (scripts/bundle-engine.sh)
  for (const src of [path.join(RES, 'julia-engine'), path.join(__dirname, 'julia-engine')]) {
    if (!fs.existsSync(path.join(src, 'VERSION'))) continue;
    try {
      const B = placeBundle(src);
      const user = path.join(app.getPath('userData'), 'julia-depot');      // anything Julia writes goes here
      return { cmd: [path.join(B, 'julia', 'bin', 'julia'), '--startup-file=no', '--project=' + path.join(B, 'engine'), path.join(B, 'engine', 'bin', 'moftiler.jl')],
        env: { ...node, MOFTILER_WEBGAVROG: path.join(B, 'webgavrog'), JULIA_DEPOT_PATH: [user, path.join(B, 'depot')].join(path.delimiter), JULIA_PKG_OFFLINE: 'true' },
        label: 'built-in engine (Julia)' };
    } catch (e) { console.error('engine bundle:', e); }
  }
  // 3. Julia and the repository's engine (a development copy)
  const wg = path.join(RES, 'vendor', 'webGavrog');
  const julia = process.env.JULIA || ['/usr/local/bin/julia', '/opt/homebrew/bin/julia', path.join(require('os').homedir(), '.juliaup', 'bin', 'julia')].find(f => fs.existsSync(f));
  const script = path.join(RES, 'engine', 'bin', 'moftiler.jl');
  if (julia && fs.existsSync(script)) return { cmd: [julia, '--project=' + path.join(RES, 'engine'), script], env: { ...node, ...(fs.existsSync(wg) ? { MOFTILER_WEBGAVROG: wg } : {}) }, label: julia };
  return null;
}

async function createWindow() {
  const engine = findEngine();
  const { port } = await startServer({ appDir, engine });
  const win = new BrowserWindow({ width: 1440, height: 900, minWidth: 900, minHeight: 600, title: 'mof-tiler', backgroundColor: '#ffffff',
    webPreferences: { contextIsolation: true, sandbox: true } });
  // files the page saves (pictures, models, videos, projects): ask where, as a browser would
  win.webContents.session.on('will-download', (e, item) => {
    const where = dialog.showSaveDialogSync(win, { defaultPath: path.join(app.getPath('downloads'), item.getFilename()) });
    if (where) item.setSavePath(where); else item.cancel();
  });
  // links leave the app for the browser
  win.webContents.setWindowOpenHandler(({ url }) => { shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e, url) => { if (!url.startsWith(`http://127.0.0.1:${port}/`)) { e.preventDefault(); shell.openExternal(url); } });
  await win.loadURL(`http://127.0.0.1:${port}/`);
  if (process.env.MOFTILER_SELFTEST) selfTest(win, engine);
}

// MOFTILER_SELFTEST=out-dir: open an example, find its tiling, save a screenshot and a report,
// quit (exit 0 when it worked). The build workflow runs it on the packaged app.
async function selfTest(win, engine) {
  const out = process.env.MOFTILER_SELFTEST, report = { engine: engine?.label || null };
  const js = code => win.webContents.executeJavaScript(code);
  try {
    await js(`new Promise(r => { const t = setInterval(() => { if (window.mofTilerAPI) { clearInterval(t); r(); } }, 100); })`);
    const cif = fs.readFileSync(path.join(appDir, 'examples', 'toy-pcu.cif'), 'utf8');
    report.open = await js(`window.mofTilerAPI.openCIF(${JSON.stringify(cif)}, 'toy-pcu').then(s => s.structure.atoms)`);
    report.cleanup = await js(`window.mofTilerAPI.cleanup('suggested').then(r => r.edits.length)`);
    if (engine) {
      const t0 = Date.now();
      report.signature = await js(`window.mofTilerAPI.tile().then(s => s.loaded.signature)`);
      report.tileSeconds = (Date.now() - t0) / 1000;
      await js(`window.mofTilerAPI.mode('tiles')`);
    }
    await new Promise(r => setTimeout(r, 1500));
    fs.mkdirSync(out, { recursive: true });
    fs.writeFileSync(path.join(out, 'selftest.png'), (await win.capturePage()).toPNG());
    report.ok = !!report.open && (!engine || report.signature === '[4^6]');
  } catch (e) { report.error = String(e); report.ok = false; }
  fs.writeFileSync(path.join(out, 'selftest.json'), JSON.stringify(report, null, 1));
  console.log('selftest', JSON.stringify(report));
  app.exit(report.ok ? 0 : 1);
}

Menu.setApplicationMenu(Menu.buildFromTemplate([
  ...(process.platform === 'darwin' ? [{ role: 'appMenu' }] : []),
  { role: 'editMenu' }, { role: 'viewMenu' }, { role: 'windowMenu' },
  { role: 'help', submenu: [{ label: 'mof-tiler on GitHub', click: () => shell.openExternal('https://github.com/PolyNicolaas/mof-tiler') }] },
]));
app.whenReady().then(createWindow);
app.on('window-all-closed', () => app.quit());
