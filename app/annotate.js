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
  // ---- panel titles (the two nets side by side): centred at the top of each half
  if (ctx.panels) {
    const n = ctx.panels.length;
    ctx.panels.forEach((runs, i) => out.push({ k: 'text', x: frame.x + frame.w * (i + 0.5) / n, y: top + fs * 1.4, runs, size: fs, anchor: 'middle', color: text }));
  }
  const B = labelBoxes(ctx, frame, o);
  // ---- scale bar
  if (B.scale) {
    const { x, y, w: L, th, text: lab } = B.scale;
    out.push({ k: 'rect', x, y: y + B.scale.h - th, w: L, h: th, fill: text });
    out.push({ k: 'text', x: x + L / 2, y: y + B.scale.h - th - fs * 0.4, runs: lab, size: fs, anchor: 'middle', color: text });
  }
  // ---- cell axes
  if (B.axes) {
    const Lx = fs * 2.6, ox = B.axes.ox, oy = B.axes.oy;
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
  if (B.legend) {
    const L = ctx.legend, row = fs * 1.4, sw = fs * 0.85, gap = fs * 0.45;
    const { x, y, w, h } = B.legend;
    if (o.background) out.push({ k: 'rect', x: x - fs * 0.4, y: y - fs * 0.3, w: w + fs * 0.8, h: h + fs * 0.4, fill: o.background, op: 0.8, rx: fs * 0.3 });
    let yy = y;
    if (L.title) { out.push({ k: 'text', x, y: yy + fs * 0.95, runs: L.title, size: fs, bold: true, color: text }); yy += row; }
    for (const it of L.items) {
      const cy = yy + row / 2;
      // a pale swatch (white H) gets a thin grey outline, so it shows on a white background
      if (it.shape === 'line') out.push({ k: 'rect', x, y: cy - fs * 0.14, w: sw, h: fs * 0.28, fill: it.color });
      else if (it.shape === 'circle') out.push({ k: 'circle', x: x + sw / 2, y: cy, r: sw / 2, fill: it.color, ...(luminance(it.color) > 0.8 ? { stroke: '#8c8c8c', sw: fs * 0.06 } : {}) });
      else out.push({ k: 'rect', x, y: cy - sw / 2, w: sw, h: sw, fill: it.color, rx: sw * 0.15, ...(luminance(it.color) > 0.8 ? { stroke: '#8c8c8c', sw: fs * 0.06 } : {}) });
      out.push({ k: 'text', x: x + sw + gap, y: cy + fs * 0.36, runs: it.runs, size: fs, color: text });
      yy += row;
    }
  }
  return out;
}

// Where the labels go in a frame: {legend, scale, axes} boxes {x, y, w, h} (null when not drawn)
export function labelBoxes(ctx, frame, o) {
  const fs = o.fontPt, m = fs * 1.1, s = frame.w / ctx.W, top = frame.y + (o.insetTop || 0), B = { legend: null, scale: null, axes: null };
  if (o.scale && ctx.len) {
    const perUnit = ctx.len / s;                         // Angstrom per document unit
    const { len, text } = niceLength(frame.w * 0.22 * perUnit);
    const L = len / perUnit, th = Math.max(0.6, fs * 0.22), h = th + fs * 1.4;
    B.scale = { x: frame.x + frame.w - m - L, y: frame.y + frame.h - m - h, w: L, h, th, text };
  }
  if (o.axes && ctx.axes) {
    const Lx = fs * 2.6, ox = frame.x + m + Lx * 0.9, oy = frame.y + frame.h - m - Lx * 0.9, r = Lx * 1.1 + fs;
    B.axes = { x: ox - r, y: oy - r, w: 2 * r, h: 2 * r, ox, oy };
  }
  if (o.legend && ctx.legend && ctx.legend.items.length) {
    const L = ctx.legend, row = fs * 1.4, sw = fs * 0.85, gap = fs * 0.45;
    const tw = Math.max(...L.items.map(it => textWidth(it.runs, fs)), L.title ? textWidth(L.title, fs, true) : 0);
    const w = sw + gap + tw, h = L.items.length * row + (L.title ? row : 0);
    const pos = o.legendPos || 'tr';
    const x = pos.includes('r') ? frame.x + frame.w - m - w - (o.insetRight || 0) : frame.x + m + (o.insetLeft || 0);
    const y = pos.includes('t') ? top + m : frame.y + frame.h - m - h - (B.scale && pos === 'br' ? fs * 2.4 : 0);
    B.legend = { x, y, w, h };
  }
  return B;
}

// Make room for the labels: when the drawing (ctx.content, in ctx units) runs under the legend,
// scale bar or axes, shrink it and slide it into the free part of the frame. Returns the move
// {s, dx, dy} in ctx units (q -> (q - C) s + C + d, C the frame centre), or null when not needed.
export function makeRoom(ctx, frame, o) {
  if (!ctx?.content || o.makeRoom === false) return null;
  const k = frame.w / ctx.W, pad = o.fontPt * 0.5;
  const boxes = Object.values(labelBoxes(ctx, frame, o)).filter(Boolean)
    .map(b => [b.x - pad, b.y - pad, b.x + b.w + pad, b.y + b.h + pad]);
  const { box: [c0, c1, c2, c3], n, cells } = ctx.content;
  const R = [frame.x + c0 * k, frame.y + c1 * k, frame.x + c2 * k, frame.y + c3 * k];
  // a label box hits the drawing where it covers a drawn cell of the mask (drawing at rect r)
  const hits = r => {
    const sx = (r[2] - r[0]) / n, sy = (r[3] - r[1]) / n;
    return boxes.some(b => {
      if (!(r[0] < b[2] && r[2] > b[0] && r[1] < b[3] && r[3] > b[1])) return false;
      if (!cells) return true;
      const i0 = Math.max(0, Math.floor((b[0] - r[0]) / sx)), i1 = Math.min(n - 1, Math.floor((b[2] - r[0]) / sx));
      const j0 = Math.max(0, Math.floor((b[1] - r[1]) / sy)), j1 = Math.min(n - 1, Math.floor((b[3] - r[1]) / sy));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) if (cells[j * n + i]) return true;
      return false;
    });
  };
  if (!hits(R)) return null;
  const Cx = frame.x + frame.w / 2, Cy = frame.y + frame.h / 2, rw = R[2] - R[0], rh = R[3] - R[1];
  // keep a margin of `pad` from the frame, unless the drawing already ran past the edge there
  const m0 = Math.max(pad, 0.03 * Math.min(frame.w, frame.h));
  const bx0 = R[0] < frame.x ? R[0] : frame.x + m0, by0 = R[1] < frame.y ? R[1] : frame.y + m0;
  const bx1 = R[2] > frame.x + frame.w ? R[2] : frame.x + frame.w - m0, by1 = R[3] > frame.y + frame.h ? R[3] : frame.y + frame.h - m0;
  for (let s = 0.98; s >= 0.45; s -= 0.02) {
    const w = rw * s, h = rh * s, cx0 = Cx + ((R[0] + R[2]) / 2 - Cx) * s, cy0 = Cy + ((R[1] + R[3]) / 2 - Cy) * s;
    let best = null;
    const N = 16;
    for (let i = 0; i <= N; i++) for (let j = 0; j <= N; j++) {
      const x = bx0 + (bx1 - bx0 - w) * i / N, y = by0 + (by1 - by0 - h) * j / N;
      if (bx1 - bx0 < w || by1 - by0 < h || hits([x, y, x + w, y + h])) continue;
      const d = Math.hypot(x + w / 2 - cx0, y + h / 2 - cy0);
      if (!best || d < best.d) best = { d, cx: x + w / 2, cy: y + h / 2 };
    }
    if (best) return { s, dx: (best.cx - cx0) / k, dy: (best.cy - cy0) / k };
  }
  return null;
}
// the label context after the drawing moved by t (makeRoom)
export function movedCtx(ctx, t) {
  if (!t) return ctx;
  const Cx = ctx.W / 2, Cy = ctx.H / 2, X = x => (x - Cx) * t.s + Cx + t.dx, Y = y => (y - Cy) * t.s + Cy + t.dy;
  return { ...ctx, len: ctx.len && ctx.len / t.s,
    content: ctx.content && { ...ctx.content, box: [X(ctx.content.box[0]), Y(ctx.content.box[1]), X(ctx.content.box[2]), Y(ctx.content.box[3])] },
    faces: ctx.faces && ctx.faces.map(f => ({ ...f, x: X(f.x), y: Y(f.y), pts: f.pts && f.pts.map(([x, y]) => [X(x), Y(y)]), area: f.area * t.s * t.s })) };
}
// A view in a frame with its labels: the drawing (vector prims in ctx units, or an image),
// moved clear of the labels when they would cover it.
export function labelledView(ctx, frame, o, { prims = null, url = null, background = null } = {}) {
  const t = makeRoom(ctx, frame, o), k = frame.w / ctx.W, s = t ? t.s : 1;
  const tx = frame.x + k * (t ? ctx.W / 2 * (1 - s) + t.dx : 0), ty = frame.y + k * (t ? ctx.H / 2 * (1 - s) + t.dy : 0);
  const clip = [frame.x, frame.y, frame.w, frame.h], out = [];
  if (background && t) out.push({ k: 'rect', x: frame.x, y: frame.y, w: frame.w, h: frame.h, fill: background });
  if (prims) out.push({ k: 'group', items: prims, s: k * s, tx, ty, clip });
  else if (url) out.push(t ? { k: 'group', items: [{ k: 'image', x: 0, y: 0, w: ctx.W, h: ctx.H, url }], s: k * s, tx, ty, clip } : { k: 'image', ...{ x: frame.x, y: frame.y, w: frame.w, h: frame.h }, url });
  const labels = annotationPrims(movedCtx(ctx, t), frame, o);
  return { prims: [...out, ...labels], labels, move: t };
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
