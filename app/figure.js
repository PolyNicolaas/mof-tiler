// Figure composer: views captured as panels, laid out at a journal's column width or on a
// slide, with panel letters, captions and labels; written as SVG, PDF or PNG.
import { toSVG, toPDF, svgToPng, textWidth } from './vector.js';
import { annotationPrims, LABEL_DEFAULTS } from './annotate.js';
import { LOOK } from './look.js';

const CM = 72 / 2.54;   // points per cm
// widths from the journals' author guidelines (single / double column, or slide size)
export const TARGETS = {
  acs1:     { name: 'ACS, one column (8.25 cm)', w: 8.25, letters: 'a', letterPt: 9, fontPt: 7 },
  acs2:     { name: 'ACS, two columns (17.78 cm)', w: 17.78, letters: 'a', letterPt: 9, fontPt: 7 },
  rsc1:     { name: 'RSC, one column (8.3 cm)', w: 8.3, letters: 'a', letterPt: 9, fontPt: 7 },
  rsc2:     { name: 'RSC, two columns (17.1 cm)', w: 17.1, letters: 'a', letterPt: 9, fontPt: 7 },
  nature1:  { name: 'Nature, one column (89 mm)', w: 8.9, letters: 'a', letterPt: 8, fontPt: 6 },
  nature2:  { name: 'Nature, two columns (183 mm)', w: 18.3, letters: 'a', letterPt: 8, fontPt: 6 },
  science1: { name: 'Science, one column (5.7 cm)', w: 5.7, letters: 'A', letterPt: 10, fontPt: 7 },
  science2: { name: 'Science, two columns (12.1 cm)', w: 12.1, letters: 'A', letterPt: 10, fontPt: 7 },
  science3: { name: 'Science, three columns (18.4 cm)', w: 18.4, letters: 'A', letterPt: 10, fontPt: 7 },
  cell1:    { name: 'Cell Press, one column (8.5 cm)', w: 8.5, letters: 'A', letterPt: 9, fontPt: 7 },
  cell2:    { name: 'Cell Press, two columns (17.4 cm)', w: 17.4, letters: 'A', letterPt: 9, fontPt: 7 },
  slide169: { name: 'Slide 16:9 (33.9 × 19.1 cm)', w: 33.867, h: 19.05, slide: true, letters: 'a', letterPt: 20, fontPt: 14 },
  slide43:  { name: 'Slide 4:3 (25.4 × 19.1 cm)', w: 25.4, h: 19.05, slide: true, letters: 'a', letterPt: 20, fontPt: 14 },
  custom:   { name: 'Custom width', w: 12, letters: 'a', letterPt: 9, fontPt: 7 },
};
const ASPECTS = { '1:1': 1, '4:3': 4 / 3, '3:2': 1.5, '16:9': 16 / 9, '3:4': 0.75, view: null };

export const FIG_DEFAULTS = {
  target: 'acs2', width: 17.78, columns: 2, gap: 2, aspect: '1:1',
  letters: 'a', letterBold: true, letterPt: 9, letterPos: 'outside',
  fontPt: 7, captions: true, title: '', background: 'white',
  labels: { ...LABEL_DEFAULTS, fontPt: undefined },
};

const letterText = (i, style) => {
  const ch = String.fromCharCode(97 + i);
  return style === 'A' ? ch.toUpperCase() : style === '(a)' ? `(${ch})` : style === 'a)' ? `${ch})` : style === 'none' ? '' : ch;
};

export class Figure {
  constructor() { this.o = structuredClone(FIG_DEFAULTS); this.panels = []; }
  get target() { return TARGETS[this.o.target] || TARGETS.custom; }
  panelAspect() { return ASPECTS[this.o.aspect]; }
  setTarget(key) {
    const t = TARGETS[key]; if (!t) return;
    this.o.target = key; if (key !== 'custom') this.o.width = t.w;
    this.o.letters = t.letters; this.o.letterPt = t.letterPt; this.o.fontPt = t.fontPt;
    if (t.slide) { this.o.letterPos = 'inside'; this.o.gap = 6; } else { this.o.gap = 2; }
  }
  colors() {
    const bg = this.o.background;
    if (bg === 'look') return { bg: LOOK.transparent ? null : LOOK.background, text: LOOK.text };
    if (bg === 'transparent') return { bg: null, text: '#111111' };
    return { bg: '#ffffff', text: '#111111' };
  }

  // positions of every panel, in points
  layout() {
    const o = this.o, t = this.target;
    const W = o.width * CM, slide = !!t.slide;
    const margin = slide ? 0.9 * CM : 0;
    const gap = o.gap / 10 * CM;
    const n = Math.max(1, Math.min(o.columns, this.panels.length || 1));
    const outsideLetter = o.letterPos === 'outside' && o.letters !== 'none' ? o.letterPt * 1.25 : 0;
    const titleH = slide && o.title ? o.fontPt * 2.6 : 0;
    const capH = o.captions && this.panels.some(p => p.caption) ? o.fontPt * 1.7 : 0;
    const rows = [];
    for (let i = 0; i < this.panels.length; i += n) rows.push(this.panels.slice(i, i + n));
    const innerW = W - 2 * margin;
    let colW = (innerW - (n - 1) * gap) / n;
    const invSum = rows.reduce((s, r) => s + Math.max(...r.map(p => 1 / p.aspect)), 0);
    const fixed = rows.length * (outsideLetter + capH) + Math.max(0, rows.length - 1) * gap;
    let H;
    if (slide) {
      H = t.h * CM;
      const avail = H - 2 * margin - titleH;
      if (invSum > 0) colW = Math.min(colW, (avail - fixed) / invSum);
    }
    const used = n * colW + (n - 1) * gap;
    const x0 = margin + (innerW - used) / 2;
    const placed = [];
    let y = margin + titleH;
    const contentH = invSum * colW + fixed;
    if (slide) y += Math.max(0, (H - 2 * margin - titleH - contentH) / 2);
    rows.forEach((r, ri) => {
      const rowH = Math.max(...r.map(p => colW / p.aspect));
      r.forEach((p, ci) => {
        const h = colW / p.aspect;
        placed.push({ p, x: x0 + ci * (colW + gap), y: y + outsideLetter + (rowH - h) / 2, w: colW, h, rowTop: y, rowH, capY: y + outsideLetter + rowH });
      });
      y += outsideLetter + rowH + capH + (ri < rows.length - 1 ? gap : 0);
    });
    if (!slide) H = Math.max(y + margin, 10);
    return { W, H, placed, titleH, margin };
  }

  // the whole figure as vector shapes; raster panels are embedded images
  prims() {
    const o = this.o, L = this.layout(), { text } = this.colors();
    const out = [];
    if (this.target.slide && o.title) out.push({ k: 'text', x: L.margin, y: L.margin + o.fontPt * 1.6, runs: o.title, size: o.fontPt * 1.6, bold: true, color: text });
    L.placed.forEach(({ p, x, y, w, h, rowTop, capY }, i) => {
      if (p.render === 'vector' && p.prims) out.push({ k: 'group', items: p.prims, s: w / p.W, tx: x, ty: y, clip: [x, y, w, h] });
      else out.push({ k: 'image', x, y, w, h, url: p.raster });
      out.push(...annotationPrims(p.ctx, { x, y, w, h }, { ...LABEL_DEFAULTS, ...o.labels, fontPt: o.fontPt, text, background: this.colors().bg || (LOOK.transparent ? null : LOOK.background),
        insetLeft: o.letterPos === 'inside' && o.letters !== 'none' ? o.letterPt * 1.6 : 0 }));
      const lt = letterText(i, o.letters);
      if (lt) {
        const ly = o.letterPos === 'outside' ? rowTop + o.letterPt * 0.95 : y + o.letterPt * 1.05;
        const lx = o.letterPos === 'outside' ? x : x + o.letterPt * 0.3;
        out.push({ k: 'text', x: lx, y: ly, runs: lt, size: o.letterPt, bold: o.letterBold, color: text });
      }
      if (o.captions && p.caption) out.push({ k: 'text', x: x + w / 2, y: capY + o.fontPt * 1.15, runs: p.caption, size: o.fontPt, anchor: 'middle', color: text });
    });
    return { prims: out, W: L.W, H: L.H };
  }
  svg() { const { prims, W, H } = this.prims(); return toSVG(prims, W, H, { background: this.colors().bg }); }
  async pdf() { const { prims, W, H } = this.prims(); return toPDF(prims, W, H, { background: this.colors().bg }); }
  async png(dpi = 600) {
    const { prims, W, H } = this.prims();
    const w = Math.round(W / 72 * dpi), h = Math.round(H / 72 * dpi);
    return { url: await svgToPng(toSVG(prims, W, H, { background: this.colors().bg }), w, h), w, h };
  }
  // the methods paragraphs of the panels, labelled by panel letter (identical ones merged)
  methods() {
    const by = new Map();
    this.panels.forEach((p, i) => { if (p.methods) { if (!by.has(p.methods)) by.set(p.methods, []); by.get(p.methods).push(letterText(i, this.o.letters === 'none' ? 'a' : this.o.letters)); } });
    return [...by].map(([t, ls]) => `Panel${ls.length > 1 ? 's' : ''} ${ls.join(', ')}: ${t}`).join('\n\n');
  }
  sizeText() { const { W, H } = this.layout(); return `${(W / CM).toFixed(2)} × ${(H / CM).toFixed(2)} cm`; }
}

// ------------------------------------------------------------ the composer page
export function mountComposer(fig, root, { capture, download, toast, withBusy, withDpi }) {
  const $ = s => root.querySelector(s);
  const targetOpts = Object.entries(TARGETS).map(([k, t]) => `<option value="${k}">${t.name}</option>`).join('');
  root.innerHTML = `
  <div class="fig-head"><h2>Figure</h2><span class="hint" id="fgSize"></span><span class="spacer"></span>
    <button class="btn" id="fgAdd" title="Add the current view as the next panel">+ Add current view</button>
    <button class="btn" id="fgMethods" title="A methods paragraph for each panel, for the supporting information">Methods text</button>
    <button class="btn" data-x="svg">SVG</button><button class="btn" data-x="pdf">PDF</button>
    <button class="btn primary" data-x="png">PNG</button>
    <button class="panel-x" id="fgClose" aria-label="Close the figure" title="Close (Esc)"><svg class="ic" viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></button></div>
  <div class="fig-body">
    <div class="fig-side">
      <section class="card"><h3>Size</h3>
        <label class="stack"><span>For</span><select id="fgTarget">${targetOpts}</select></label>
        <label class="field"><span>Width (cm)</span><input id="fgWidth" type="number" min="3" max="60" step="0.05"></label>
        <label class="field"><span>Columns</span><input id="fgCols" type="number" min="1" max="6"></label>
        <label class="field"><span>Gap (mm)</span><input id="fgGap" type="number" min="0" max="30" step="0.5"></label>
        <label class="field"><span>Panel shape</span><select id="fgAspect"><option value="1:1">Square</option><option value="4:3">4:3</option><option value="3:2">3:2</option><option value="16:9">16:9</option><option value="3:4">Portrait 3:4</option><option value="view">As the view</option></select></label>
        <label class="stack" id="fgTitleRow"><span>Slide title</span><input id="fgTitle" type="text" placeholder="optional"></label>
        <div class="hint">Panel shape applies to views added from now on (Retake updates a panel).</div>
      </section>
      <section class="card"><h3>Letters and text</h3>
        <label class="field"><span>Panel letters</span><select id="fgLetters"><option value="a">a, b, c</option><option value="A">A, B, C</option><option value="(a)">(a), (b)</option><option value="a)">a), b)</option><option value="none">None</option></select></label>
        <label class="field"><span>Letter size (pt)</span><input id="fgLetterPt" type="number" min="5" max="48" step="0.5"></label>
        <label class="field"><span>Letters</span><select id="fgLetterPos"><option value="outside">Above the panel</option><option value="inside">In the corner</option></select></label>
        <label class="check"><input type="checkbox" id="fgBold"> Bold letters</label>
        <label class="field"><span>Label size (pt)</span><input id="fgFontPt" type="number" min="4" max="40" step="0.5"></label>
        <label class="check"><input type="checkbox" id="fgCaptions"> Captions under panels</label>
        <label class="field"><span>Background</span><select id="fgBg"><option value="white">White</option><option value="transparent">Transparent</option><option value="look">As in Look</option></select></label>
      </section>
      <section class="card"><h3>Labels on panels</h3>
        <label class="check"><input type="checkbox" data-l="legend"> Legend (tiles, elements, faces)</label>
        <label class="check"><input type="checkbox" data-l="faces"> Miller indices on crystal faces</label>
        <label class="check"><input type="checkbox" data-l="scale"> Scale bar</label>
        <label class="check"><input type="checkbox" data-l="axes"> Cell axes</label>
        <label class="field"><span>Legend</span><select id="fgLegendPos"><option value="tr">Top right</option><option value="tl">Top left</option><option value="br">Bottom right</option><option value="bl">Bottom left</option></select></label>
      </section>
      <section class="card"><h3>Panels</h3><div id="fgPanels" class="fg-panels"></div>
        <div class="hint">Vector panels stay sharp at any size and can be edited in Illustrator or Inkscape; image panels keep the exact 3D shading (rendered at 2400 px wide).</div></section>
      <section class="card"><h3>PNG</h3><label class="field"><span>Resolution</span><select id="fgDpi"><option>300</option><option selected>600</option><option>1200</option></select></label></section>
    </div>
    <div class="fig-preview" id="fgPreview"></div>
  </div>`;
  const o = fig.o;
  const sync = () => {
    $('#fgTarget').value = o.target; $('#fgWidth').value = o.width; $('#fgWidth').disabled = o.target !== 'custom';
    $('#fgCols').value = o.columns; $('#fgGap').value = o.gap; $('#fgAspect').value = o.aspect;
    $('#fgTitle').value = o.title; $('#fgTitleRow').hidden = !fig.target.slide;
    $('#fgLetters').value = o.letters; $('#fgLetterPt').value = o.letterPt; $('#fgLetterPos').value = o.letterPos; $('#fgBold').checked = o.letterBold;
    $('#fgFontPt').value = o.fontPt; $('#fgCaptions').checked = o.captions; $('#fgBg').value = o.background;
    root.querySelectorAll('[data-l]').forEach(c => (c.checked = !!o.labels[c.dataset.l]));
    $('#fgLegendPos').value = o.labels.legendPos || 'tr';
  };
  let pending = 0;
  const refresh = () => {
    cancelAnimationFrame(pending);
    pending = requestAnimationFrame(() => {
      const box = $('#fgPreview');
      if (!fig.panels.length) { box.innerHTML = '<div class="fig-empty"><b>No panels yet</b><span>Set up a view (atoms, net, tiles, crystal or a surface), then <b>+ Add current view</b>. Each added view becomes the next panel.</span></div>'; $('#fgSize').textContent = ''; return; }
      box.innerHTML = fig.svg().replace(/^<\?xml[^>]*>\s*/, '');
      const s = box.querySelector('svg'); s.removeAttribute('width'); s.removeAttribute('height');
      $('#fgSize').textContent = fig.sizeText();
    });
  };
  const listPanels = () => {
    const box = $('#fgPanels'); box.innerHTML = '';
    fig.panels.forEach((p, i) => {
      const row = document.createElement('div'); row.className = 'fg-panel';
      const lt = letterText(i, o.letters === 'none' ? 'a' : o.letters);
      row.innerHTML = `<img src="${p.thumb || p.raster}" alt=""><div class="fg-meta"><b>${lt}</b> <span class="hint">${p.name}</span>` +
        `${p.across ? `<span class="hint mono" title="Width of the panel at the structure's scale">${p.across}</span>` : ''}` +
        `<input type="text" placeholder="Caption" value="${(p.caption || '').replace(/"/g, '&quot;')}">` +
        `<span class="row" style="gap:4px"><select title="How the panel is drawn"><option value="vector"${p.prims ? '' : ' disabled'}>Vector</option><option value="image">Image</option></select>` +
        `<button class="btn mini" data-a="up" title="Move earlier">↑</button><button class="btn mini" data-a="down" title="Move later">↓</button>` +
        `<button class="btn mini" data-a="retake" title="Replace with the current view">Retake</button><button class="btn mini warnbtn" data-a="del" title="Remove">✕</button></span></div>`;
      const [cap] = row.querySelectorAll('input'), sel = row.querySelector('select');
      sel.value = p.render;
      cap.oninput = () => { p.caption = cap.value; refresh(); };
      sel.onchange = () => { p.render = sel.value; refresh(); };
      row.querySelectorAll('[data-a]').forEach(b => (b.onclick = async () => {
        const a = b.dataset.a;
        if (a === 'up' && i > 0) [fig.panels[i - 1], fig.panels[i]] = [fig.panels[i], fig.panels[i - 1]];
        if (a === 'down' && i < fig.panels.length - 1) [fig.panels[i + 1], fig.panels[i]] = [fig.panels[i], fig.panels[i + 1]];
        if (a === 'del') fig.panels.splice(i, 1);
        if (a === 'retake') { const np = await capture(fig.panelAspect()); if (np) { np.caption = p.caption; fig.panels[i] = np; } }
        listPanels(); refresh();
      }));
      box.appendChild(row);
    });
  };
  const num = (sel, key, f = Number) => ($(sel).oninput = () => { o[key] = f($(sel).value); refresh(); });
  $('#fgTarget').onchange = () => { fig.setTarget($('#fgTarget').value); sync(); listPanels(); refresh(); };
  num('#fgWidth', 'width'); num('#fgGap', 'gap'); num('#fgLetterPt', 'letterPt'); num('#fgFontPt', 'fontPt');
  $('#fgCols').oninput = () => { o.columns = Math.max(1, +$('#fgCols').value || 1); refresh(); };
  $('#fgAspect').onchange = () => { o.aspect = $('#fgAspect').value; };
  $('#fgTitle').oninput = () => { o.title = $('#fgTitle').value; refresh(); };
  $('#fgLetters').onchange = () => { o.letters = $('#fgLetters').value; listPanels(); refresh(); };
  $('#fgLetterPos').onchange = () => { o.letterPos = $('#fgLetterPos').value; refresh(); };
  $('#fgBold').onchange = () => { o.letterBold = $('#fgBold').checked; refresh(); };
  $('#fgCaptions').onchange = () => { o.captions = $('#fgCaptions').checked; refresh(); };
  $('#fgBg').onchange = () => { o.background = $('#fgBg').value; refresh(); };
  $('#fgLegendPos').onchange = () => { o.labels.legendPos = $('#fgLegendPos').value; refresh(); };
  root.querySelectorAll('[data-l]').forEach(c => (c.onchange = () => { o.labels[c.dataset.l] = c.checked; refresh(); }));
  $('#fgAdd').onclick = async () => { const p = await capture(fig.panelAspect()); if (p) { fig.panels.push(p); listPanels(); refresh(); } };
  $('#fgClose').onclick = () => { root.hidden = true; };
  $('#fgMethods').onclick = async () => {
    const t = fig.methods(); if (!t) { toast('Add a view first.'); return; }
    try { await navigator.clipboard.writeText(t); toast('Methods text copied; also saved as figure-methods.txt', 4000); } catch { toast('Saved figure-methods.txt'); }
    download(t, 'figure-methods.txt', 'text/plain');
  };
  root.addEventListener('keydown', e => { if (e.key === 'Escape') root.hidden = true; });
  root.querySelectorAll('[data-x]').forEach(b => (b.onclick = () => {
    if (!fig.panels.length) { toast('Add a view first.'); return; }
    const kind = b.dataset.x;
    withBusy(`Writing the figure (${kind.toUpperCase()})`, async () => {
      if (kind === 'svg') download(fig.svg(), 'figure.svg', 'image/svg+xml');
      else if (kind === 'pdf') download(await fig.pdf(), 'figure.pdf', 'application/pdf');
      else { const dpi = +$('#fgDpi').value; const { url, w, h } = await fig.png(dpi); download(withDpi(url, dpi), 'figure.png', 'image/png'); toast(`figure.png, ${w} × ${h} px at ${dpi} dpi`); }
    });
  }));
  sync(); listPanels(); refresh();
  return { refresh: () => { sync(); listPanels(); refresh(); } };
}
