// Shared pieces of the page: the viewer, shared state (S), element lookup, messages, the busy badge, the background worker.
import { restoreLook } from '../look.js';
import { Viewer } from '../viewer.js';

// state shared by several parts of the page
export const S = {
  busyDepth: 0,
  mode: 'atoms',
  openStep: null,
  st: null,
  sel: new Set(),
  elementColors: {},
  elementSizes: {},       // ball size per element, times the usual
  labelsReady: false,
  nTypeColors: {},
  hiddenElements: new Set(),   // elements not drawn
  poreColors: null,     // per pore kind (default PORE_COLORS); poreHidden: kinds not drawn
  poreHidden: new Set(),
  apColors: null,       // per window kind (default APERTURE_COLORS)
  onPoresChanged: null, // set by apertures.js (the necks draw the pores)
  cams: {},             // the camera of each mode as last left (project files)
  restoreCams: null,    // cameras to put back from a project, by mode
  pendingCrystal: null, // a project's crystal rates, colours and surface, applied when Crystal opens
  tsel: new Set(),
  cry: null,
  viewKind: 'shape',
  surf: null,
  growth: null,
  sectionBase: null,
};

restoreLook();
export const v = new Viewer(document.getElementById('view'));
window.mofTiler = v;            // headless rendering and the agent drive this object
export const $ = id => document.getElementById(id);
// tile symbols for the screen: [4^6.6^8] -> [4⁶.6⁸] (plain text, so menus and messages can show it)
const SUP = '⁰¹²³⁴⁵⁶⁷⁸⁹';
export const sym = s => String(s ?? '').replace(/\^(\d+)/g, (_, d) => [...d].map(c => SUP[+c]).join(''));
export const toast = (t, ms = 2500) => {
  $('toast').textContent = sym(t); $('toast').hidden = false;
  clearTimeout(toast.t); toast.t = setTimeout(() => ($('toast').hidden = true), ms);
};
export const download = (data, name, type) => {
  const a = document.createElement('a');
  a.href = String(data).startsWith('data:') ? data : URL.createObjectURL(new Blob([data], { type }));
  a.download = name; a.click();
};
// ------------------------------------------------------------ working indicator and the background worker
let busyStart = 0, busyTimer = null;
// The working badge: what is happening, a bar, the time so far and, when the fraction done is
// known, about how long is left. The same lines go to the console as "[mof-tiler] …", so the
// headless driver can show them (tools/mof_tiler.py prints them every few seconds).
let busyFrac = null, busyStepStart = 0, lastLog = 0;
const fmtTime = s => (s < 90 ? `${Math.round(s)} s` : `${Math.round(s / 60)} min`);
function showTime() {
  const t = (performance.now() - busyStart) / 1000;
  const st = (performance.now() - busyStepStart) / 1000;
  // time left from the rate since this stage started (after a few percent, so it settles)
  const left = busyFrac > 0.03 && busyFrac < 1 ? ` · about ${fmtTime(st / busyFrac * (1 - busyFrac))} left` : '';
  $('busyTime').textContent = `${fmtTime(t)}${left}`;
  return left;
}
function logProgress(force = false) {
  const now = performance.now();
  if (!force && now - lastLog < 1000) return;
  lastLog = now;
  const left = showTime();
  console.info(`[mof-tiler] ${$('busyMsg').textContent}${busyFrac != null ? ` (${Math.round(busyFrac * 100)}%)` : ''} · ${$('busyTime').textContent || '0 s'}`);
}
function setFrac(f) {
  busyFrac = f == null ? null : Math.max(0, Math.min(1, f));
  $('busyBar').classList.toggle('unknown', busyFrac == null);
  $('busyFill').style.width = busyFrac == null ? '' : `${(busyFrac * 100).toFixed(1)}%`;
}
export function busy(msg) {
  if (!S.busyDepth++) {
    busyStart = busyStepStart = performance.now();
    busyTimer = setInterval(() => { showTime(); logProgress(); }, 500);
    $('busyTime').textContent = '';
  }
  setFrac(null);
  $('busyMsg').textContent = msg; $('busy').hidden = false; document.body.classList.add('is-busy');
}
// progress(message, fraction): fraction 0–1 when known (frames done / frames), else leave it out
export const progress = (msg, frac) => {
  if (frac != null && (busyFrac == null || frac < busyFrac)) busyStepStart = performance.now();  // a new stage
  $('busyMsg').textContent = msg; setFrac(frac); logProgress(frac != null && frac >= 1);
};
export function done() {
  if (--S.busyDepth > 0) return;
  S.busyDepth = 0; clearInterval(busyTimer);
  if (performance.now() - busyStart > 2000) console.info(`[mof-tiler] done: ${$('busyMsg').textContent} · ${fmtTime((performance.now() - busyStart) / 1000)}`);
  $('busy').hidden = true; document.body.classList.remove('is-busy');
}
export const nextFrame = () => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
// show the badge, let it paint, then do the work
export async function withBusy(msg, fn) {
  busy(msg); await nextFrame();
  try { return await fn(); } finally { done(); }
}
const worker = new Worker(new URL('../worker.js', import.meta.url), { type: 'module' });
// a worker that cannot start (blocked, missing) fails its jobs, and callers fall back to the page
worker.onerror = e => { e.preventDefault?.(); for (const [, j] of jobs) j.reject(new Error('Worker unavailable')); jobs.clear(); workerOk = false; };
let workerOk = true;
const jobs = new Map(); let jobId = 0;
worker.onmessage = e => {
  const j = jobs.get(e.data.id); if (!j) return;
  if (e.data.progress) { progress(e.data.progress); return; }
  jobs.delete(e.data.id);
  e.data.error ? j.reject(new Error(e.data.error)) : j.resolve(e.data.result);
};
export const inWorker = (task, payload) => new Promise((resolve, reject) => {
  if (!workerOk) return reject(new Error('Worker unavailable'));
  const id = ++jobId; jobs.set(id, { resolve, reject }); worker.postMessage({ id, task, ...payload });
});
export const labelList = (l, n = 8) => l.slice(0, n).join(', ') + (l.length > n ? ` … (+${l.length - n})` : '');

// files as base64 (for the API), and waiting until slow work is finished
export const b64 = async data => {
  const blob = data instanceof Blob ? data : new Blob([data]);
  const buf = new Uint8Array(await blob.arrayBuffer());
  let s = ''; for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode(...buf.subarray(i, i + 0x8000));
  return btoa(s);
};
// wait until the work in progress is done (above S.idleFloor: work that calls API steps itself,
// as opening a project does, holds its own badge meanwhile)
export const idle = async () => { await nextFrame(); while (S.busyDepth > (S.idleFloor || 0)) await new Promise(r => setTimeout(r, 50)); await nextFrame(); };
export const fileOut = async f => ({ name: f.name, type: f.type, bytes: (f.data.size ?? f.data.length), ...(f.info ? { info: f.info } : {}), base64: await b64(f.data) });
// a message goes on click, and when you change stage
$('toast').addEventListener('click', () => ($('toast').hidden = true));
new MutationObserver(() => ($('toast').hidden = true)).observe(document.body, { attributes: true, attributeFilter: ['data-mode'] });
