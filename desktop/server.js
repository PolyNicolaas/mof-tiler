// The app's local server inside the desktop app: serves the page and runs the tiling engine,
// as tools/server.py does for scripts/serve.sh (same endpoints, same answers).
//   GET  /api/engine     {julia: what runs the engine, or null}
//   POST /api/tile       {cif, name} -> {job}
//   GET  /api/job/<id>   {state, seconds, waiting, log, error, result}
const http = require('http'), fs = require('fs'), path = require('path'), os = require('os');
const { spawn } = require('child_process'), crypto = require('crypto');

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.cif': 'chemical/x-cif', '.cgd': 'text/plain', '.wasm': 'application/wasm', '.woff2': 'font/woff2', '.ico': 'image/x-icon', '.md': 'text/plain' };

// one line saying why the engine failed (the last line of its output is usually a stack frame)
function failureReason(log) {
  const text = log.join('\n');
  if (/does not seem to be installed|not found in current path/.test(text)) return "the engine's Julia packages are not installed: run scripts/setup.sh once, then tile again";
  // Julia wraps the message: "ERROR: LoadError: <the reason>"
  for (const l of log) { const t = l.trim(); if (t.startsWith('ERROR:') && t.slice(6).trim()) return t.slice(6).trim().replace(/^(?:(?:LoadError|InitError|TaskFailedException):\s*)+/, ''); }
  const rest = log.filter(l => l.trim() && !/^\s*(@|Stacktrace|\[|in expression)/.test(l));
  return rest.length ? rest[rest.length - 1].trim() : 'the engine failed';
}

// engine: {cmd: [program, ...args before 'cif'], env, label}
function startServer({ appDir, engine }) {
  const jobs = new Map(), queue = [];
  let running = false;
  const next = () => {
    if (running || !queue.length) return;
    running = true;
    const { id, cif, name } = queue.shift(), job = jobs.get(id);
    job.started = Date.now(); job.waiting = false;
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'moftiler-'));
    const safe = (name.replace(/[^\w.-]/g, '_').slice(0, 80)) || 'structure';
    const cifPath = path.join(tmp, safe + '.cif'), out = path.join(tmp, safe + '.tiles.json');
    fs.writeFileSync(cifPath, cif);
    const [prog, ...pre] = engine.cmd;
    let p;
    try { p = spawn(prog, [...pre, 'cif', cifPath, '--out', out], { env: { ...process.env, ...engine.env } }); }
    catch (e) { job.log.push(String(e)); finish(); return; }
    // whole lines only (output arrives in pieces that can split a line)
    const part = { out: '', err: '' };
    const push = l => { if (l.trim()) job.log.push(l); if (job.log.length > 200) job.log.splice(0, job.log.length - 200); };
    const take = k => d => { const lines = (part[k] + String(d)).split('\n'); part[k] = lines.pop(); lines.forEach(push); };
    p.stdout.on('data', take('out')); p.stderr.on('data', take('err'));
    p.on('error', e => { job.log.push(String(e)); });
    p.on('close', code => {
      push(part.out); push(part.err);
      if (code === 0 && fs.existsSync(out)) { job.result = JSON.parse(fs.readFileSync(out, 'utf8')); job.state = 'done'; }
      finish(code);
    });
    function finish() {
      if (job.state !== 'done') { job.state = 'failed'; job.error = failureReason(job.log); }
      job.seconds = (Date.now() - job.started) / 1000;
      fs.rmSync(tmp, { recursive: true, force: true });
      running = false; next();
    }
  };
  const send = (res, code, obj) => { const b = JSON.stringify(obj); res.writeHead(code, { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(b) }); res.end(b); };
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://localhost');
    if (url.pathname === '/api/engine') return send(res, 200, { julia: engine ? engine.label : null });
    if (url.pathname.startsWith('/api/job/')) {
      const job = jobs.get(url.pathname.split('/').pop());
      if (!job) return send(res, 404, { error: 'no such job' });
      const seconds = job.seconds ?? (job.started ? (Date.now() - job.started) / 1000 : 0);
      return send(res, 200, { state: job.state, seconds, waiting: !job.started, log: job.log.slice(-20), error: job.error || null, result: job.state === 'done' ? job.result : null });
    }
    if (url.pathname === '/api/tile' && req.method === 'POST') {
      if (!engine) return send(res, 503, { error: 'the tiling engine is not part of this build' });
      const chunks = []; let n = 0;
      req.on('data', c => { n += c.length; if (n > 50e6) req.destroy(); else chunks.push(c); });
      req.on('end', () => {
        let body; try { body = JSON.parse(Buffer.concat(chunks)); } catch { return send(res, 400, { error: 'expected {cif, name}' }); }
        const id = crypto.randomBytes(6).toString('hex');
        jobs.set(id, { state: 'running', log: [], waiting: true });
        queue.push({ id, cif: String(body.cif), name: String(body.name || 'structure') }); next();
        send(res, 200, { job: id });
      });
      return;
    }
    // the page's files (nothing outside appDir)
    let rel = decodeURIComponent(url.pathname); if (rel.endsWith('/')) rel += 'index.html';
    const file = path.normalize(path.join(appDir, rel));
    if (!file.startsWith(appDir)) { res.writeHead(403); return res.end(); }
    fs.readFile(file, (err, data) => {
      if (err) { res.writeHead(404); return res.end('not found'); }
      res.writeHead(200, { 'Content-Type': TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream' }); res.end(data);
    });
  });
  return new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve({ server, port: server.address().port })));
}

module.exports = { startServer, failureReason };
