// Shared pieces of the page: the viewer, shared state (S), element lookup, messages, the busy badge, the background worker.
import { restoreLook } from '../look.js';
import { Viewer } from '../viewer.js';

// state shared by several parts of the page
export const S = {
  busyDepth: 0,
  opened: { structure: 0, tiling: 0 },   // when each was last opened: the newer one feeds the crystal
  mode: 'atoms',
  openStep: null,
  st: null,
  sel: new Set(),
  elementColors: {},
  labelsReady: false,
  nTypeColors: {},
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
export const toast = (t, ms = 2500) => {
  $('toast').textContent = t; $('toast').hidden = false;
  clearTimeout(toast.t); toast.t = setTimeout(() => ($('toast').hidden = true), ms);
};
export const download = (data, name, type) => {
  const a = document.createElement('a');
  a.href = String(data).startsWith('data:') ? data : URL.createObjectURL(new Blob([data], { type }));
  a.download = name; a.click();
};
// ------------------------------------------------------------ working indicator and the background worker
let busyStart = 0, busyTimer = null;
export function busy(msg) {
  if (!S.busyDepth++) {
    busyStart = performance.now();
    busyTimer = setInterval(() => { $('busyTime').textContent = `${((performance.now() - busyStart) / 1000).toFixed(0)} s`; }, 500);
    $('busyTime').textContent = '';
  }
  $('busyMsg').textContent = msg; $('busy').hidden = false; document.body.classList.add('is-busy');
}
export const progress = msg => { $('busyMsg').textContent = msg; };
export function done() {
  if (--S.busyDepth > 0) return;
  S.busyDepth = 0; clearInterval(busyTimer);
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
export const idle = async () => { await nextFrame(); while (S.busyDepth > 0) await new Promise(r => setTimeout(r, 50)); await nextFrame(); };
export const fileOut = async f => ({ name: f.name, type: f.type, bytes: (f.data.size ?? f.data.length), base64: await b64(f.data) });
