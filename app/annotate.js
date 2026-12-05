// Labels drawn on a view: Miller indices on crystal faces, a legend (tile types, elements or
// face families), a scale bar and the cell axes. They are made as vector shapes (vector.js)
// so they stay sharp, editable text in SVG and PDF and are drawn on PNGs and the live view.
//
// A view's labels start from a "context" taken with the view's camera, in frame units:
//   { W, H,
//     faces:  [{x, y, area, hkl, color}]     crystal faces turned towards the viewer
//     axes:   [{label, dx, dy}]               cell axes on screen (unit length = in plane)
//     len:    scene units (Angstrom) per frame unit, or null when there is no length scale
//     legend: {title, items: [{color, runs, shape}]} }
import { textWidth, luminance } from './vector.js';

export const LABEL_DEFAULTS = { legend: true, scale: true, axes: false, faces: true, fontPt: 7, legendPos: 'tr' };

// (1 1̄ 0) with a bar over negative digits
export function millerRuns(hkl, open = '(', close = ')') {
  const runs = [{ t: open }];
  for (const x of hkl) runs.push(x < 0 ? { t: String(-x), bar: true } : { t: String(x) });
  runs.push({ t: close });
  return runs;
}
// '{1̄00}' style family labels from morphology.js -> runs
export function familyRuns(label) {
  const runs = [];
  for (const ch of label) {
    if (ch === '̅') { if (runs.length) runs[runs.length - 1].bar = true; continue; }
    runs.push({ t: ch });
  }
  return runs;
}
// tile symbols '[4^6.6^8]' -> 4 with superscript 6, ...
export function symbolRuns(sym) {
  const runs = [];
  const re = /(\d+)\^(\d+)|([^\^])/g;
  let m;
  while ((m = re.exec(sym))) {
    if (m[1]) { runs.push({ t: m[1] }, { t: m[2], sup: true }); } else runs.push({ t: m[3] });
  }
  return runs;
}

const AXIS_COLORS = { a: '#d62728', b: '#2ca02c', c: '#1f77b4' };

// A length in Angstrom as text: Å below 1 nm, then nm, then µm.
export function formatLength(A) {
  const nm = A / 10;
  return nm >= 1000 ? `${+(nm / 1000).toPrecision(3)} µm` : A >= 10 ? `${+nm.toPrecision(3)} nm` : `${+A.toPrecision(3)} Å`;
}
// A 'nice' length (1, 2 or 5 x 10^n Angstrom) at or below the target, and its label.
export function niceLength(target) {
  const p = Math.pow(10, Math.floor(Math.log10(target)));
  const len = [5, 2, 1].map(m => m * p).find(x => x <= target) || p;
  return { len, text: formatLength(len) };
}

// Labels for a view placed at frame {x, y, w, h} (document units, e.g. points).
// o: {legend, scale, axes, faces, fontPt, text, halo, background, legendPos, inset}
export function annotationPrims(ctx, frame, o) {
  const out = [];
  if (!ctx) return out;
  const s = frame.w / ctx.W, fs = o.fontPt, m = fs * 1.1;
  const text = o.text || '#111111';
  const top = frame.y + (o.insetTop || 0);
  // ---- Miller indices on the faces
  if (o.faces && ctx.faces) {
    for (const f of ctx.faces) {
      const runs = millerRuns(f.hkl);
      const tw = textWidth(runs, fs), area = f.area * s * s;
      if (area < tw * fs * 3.2) continue;
      // only where the whole label (with a margin) lies inside the face as seen
      if (f.pts) {
        const P = f.pts.map(([x, y]) => [x * s, y * s]), cx = f.x * s, cy = f.y * s, hw = tw / 2 + fs * 0.3, hh = fs * 0.75;
        const box = [[cx - hw, cy - hh], [cx + hw, cy - hh], [cx + hw, cy + hh], [cx - hw, cy + hh], [cx, cy - hh], [cx, cy + hh]];
        if (!box.every(q => insidePolygon(q, P))) continue;
      }
      const dark = luminance(f.color) > 0.5;
      out.push({ k: 'text', x: frame.x + f.x * s, y: frame.y + f.y * s + fs * 0.36, runs, size: fs, anchor: 'middle', color: dark ? '#111111' : '#ffffff' });
    }
  }
  // ---- scale bar
  if (o.scale && ctx.len) {
    const perUnit = ctx.len / s;                         // Angstrom per document unit
    const { len, text: lab } = niceLength(frame.w * 0.22 * perUnit);
    const L = len / perUnit, th = Math.max(0.6, fs * 0.22);
    const x1 = frame.x + frame.w - m, y = frame.y + frame.h - m;
    out.push({ k: 'rect', x: x1 - L, y: y - th, w: L, h: th, fill: text });
    out.push({ k: 'text', x: x1 - L / 2, y: y - th - fs * 0.4, runs: lab, size: fs, anchor: 'middle', color: text });
  }
  // ---- cell axes
  if (o.axes && ctx.axes) {
    const Lx = fs * 2.6;
    const ox = frame.x + m + Lx * 0.9, oy = frame.y + frame.h - m - Lx * 0.9;
    const lw = Math.max(0.4, fs * 0.1);
    for (const ax of ctx.axes) {
      const col = AXIS_COLORS[ax.label] || text;
      const r = Math.hypot(ax.dx, ax.dy);
      if (r < 0.12) {
        // along the line of sight: a dot at the origin, label beside it
        out.push({ k: 'circle', x: ox, y: oy, r: fs * 0.22, fill: col });
        out.push({ k: 'text', x: ox + fs * 0.45, y: oy - fs * 0.3, runs: [{ t: ax.label, it: true }], size: fs, color: col });
        continue;
      }
      const ux = ax.dx / r, uy = ax.dy / r, L = Lx * r;
      const ex = ox + ux * L, ey = oy + uy * L, hs = fs * 0.42;
      out.push({ k: 'line', a: [ox, oy], b: [ex - ux * hs * 0.6, ey - uy * hs * 0.6], color: col, w: lw });
      out.push({ k: 'poly', pts: [[ex, ey], [ex - ux * hs - uy * hs * 0.45, ey - uy * hs + ux * hs * 0.45], [ex - ux * hs + uy * hs * 0.45, ey - uy * hs - ux * hs * 0.45]], fill: col });
      out.push({ k: 'text', x: ex + ux * fs * 0.75, y: ey + uy * fs * 0.75 + fs * 0.35, runs: [{ t: ax.label, it: true }], size: fs, anchor: 'middle', color: col });
    }
  }
  // ---- legend
  if (o.legend && ctx.legend && ctx.legend.items.length) {
    const L = ctx.legend, row = fs * 1.4, sw = fs * 0.85, gap = fs * 0.45;
    const tw = Math.max(...L.items.map(it => textWidth(it.runs, fs)), L.title ? textWidth(L.title, fs, true) : 0);
    const w = sw + gap + tw, h = L.items.length * row + (L.title ? row : 0);
    const pos = o.legendPos || 'tr';
    const x = pos.includes('r') ? frame.x + frame.w - m - w : frame.x + m + (o.insetLeft || 0);
    const y = pos.includes('t') ? top + m : frame.y + frame.h - m - h - (o.scale && ctx.len && pos === 'br' ? fs * 2.4 : 0);
    if (o.background) out.push({ k: 'rect', x: x - fs * 0.4, y: y - fs * 0.3, w: w + fs * 0.8, h: h + fs * 0.4, fill: o.background, op: 0.8, rx: fs * 0.3 });
    let yy = y;
    if (L.title) { out.push({ k: 'text', x, y: yy + fs * 0.95, runs: L.title, size: fs, bold: true, color: text }); yy += row; }
    for (const it of L.items) {
      const cy = yy + row / 2;
      if (it.shape === 'line') out.push({ k: 'rect', x, y: cy - fs * 0.14, w: sw, h: fs * 0.28, fill: it.color });
      else if (it.shape === 'circle') out.push({ k: 'circle', x: x + sw / 2, y: cy, r: sw / 2, fill: it.color });
      else out.push({ k: 'rect', x, y: cy - sw / 2, w: sw, h: sw, fill: it.color, rx: sw * 0.15 });
      out.push({ k: 'text', x: x + sw + gap, y: cy + fs * 0.36, runs: it.runs, size: fs, color: text });
      yy += row;
    }
  }
  return out;
}

// point in polygon (even-odd rule)
function insidePolygon([x, y], P) {
  let inside = false;
  for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
    const [xi, yi] = P[i], [xj, yj] = P[j];
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
