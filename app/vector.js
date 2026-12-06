// Vector output: the 3D view as flat shapes (polygons, circles, sticks, lines, text) that
// are written as SVG or PDF. The same shapes serve PNG, SVG and PDF pictures.
//
// Shapes ("prims") are plain objects in document units, y downwards:
//   {k:'poly', pts:[[x,y]..], fill, op, stroke, sw, sop}
//   {k:'circle', x, y, r, fill, op, grad}           grad: shaded like a sphere
//   {k:'stick', a:[x,y], b:[x,y], w, fill, op, grad} a bond (shaded like a cylinder)
//   {k:'line', a, b, color, w, op}
//   {k:'rect', x, y, w, h, fill, stroke, sw, op, rx}
//   {k:'text', x, y, runs, size, color, anchor, bold, halo}
//        runs: string or [{t, sup, sub, bar, it, b}]  (bar: overline, for negative Miller indices)
//   {k:'image', x, y, w, h, url}
//   {k:'group', items, tx, ty, s, clip:[x,y,w,h]}   clip in the parent's units
import * as THREE from './vendor/three.module.js';
import { LOOK } from './look.js';

// ------------------------------------------------------------ colours
const rgbOf = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255);
const hexOf = c => '#' + c.map(x => Math.round(Math.max(0, Math.min(1, x)) * 255).toString(16).padStart(2, '0')).join('');
export const mix = (a, b, t) => { const p = rgbOf(a), q = rgbOf(b); return hexOf(p.map((x, i) => x + (q[i] - x) * t)); };
export const scaleColor = (a, f) => hexOf(rgbOf(a).map(x => x * f));
export const luminance = h => { const [r, g, b] = rgbOf(h); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const sphereStops = (c, hl) => [[0, mix(c, '#ffffff', hl)], [0.4, c], [1, scaleColor(c, 0.55)]];
const stickStops = c => [[0, scaleColor(c, 0.6)], [0.32, mix(c, '#ffffff', 0.28)], [1, scaleColor(c, 0.5)]];

// ------------------------------------------------------------ scene -> shapes
// views: [{scene, camera, rect:{x,y,w,h}}] in frame units; frameW is the on-screen width the
// line widths refer to (outline widths are in screen pixels).
export function sceneToPrims(views, screenW) {
  const out = [];
  const flatAll = !!LOOK.flat;
  const L = new THREE.Vector3(...LOOK.lightDir).normalize();
  const hl = 0.15 + 0.6 * (1 - Math.min(1, LOOK.roughness));
  for (const { scene, camera, rect, clip } of views) {
    const kept = x => !clip || clip.every(pl => pl.distanceToPoint(x) >= 0);
    scene.updateMatrixWorld(true); camera.updateMatrixWorld(true);
    const first = out.length;
    const V = camera.matrixWorldInverse, VP = new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, V);
    const ortho = !!camera.isOrthographicCamera;
    const right = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0).normalize();
    const lineScale = rect.w / (screenW || rect.w);
    const tmp = new THREE.Vector4(), pv = new THREE.Vector3();
    const proj = p => {
      pv.copy(p).applyMatrix4(V);
      tmp.set(p.x, p.y, p.z, 1).applyMatrix4(VP);
      const w = tmp.w;
      return { x: rect.x + (tmp.x / w + 1) / 2 * rect.w, y: rect.y + (1 - tmp.y / w) / 2 * rect.h, z: -pv.z, ok: ortho || -pv.z > camera.near * 0.5 };
    };
    const inside = ps => {
      let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
      for (const p of ps) { if (!p.ok) return false; x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y); }
      return x1 >= rect.x && x0 <= rect.x + rect.w && y1 >= rect.y && y0 <= rect.y + rect.h;
    };
    const facing = (n, c) => {
      const nc = n.clone().transformDirection(V);
      if (ortho) return nc.z;
      const cv = c.clone().applyMatrix4(V).normalize();
      return -nc.dot(cv);
    };
    const lit = (n, color, flat) => {
      if (flat) return color;
      const nc = n.clone().transformDirection(V);
      if (nc.z < 0) nc.negate();
      return scaleColor(color, Math.min(1, 0.66 + 0.42 * Math.max(0, nc.dot(L))));
    };
    const opOf = m => (m.transparent ? m.opacity : 1);
    const colOf = m => '#' + m.color.getHexString();
    const flatOf = m => flatAll || !!m.isMeshBasicMaterial;

    scene.traverseVisible(obj => {
      if (obj.userData.vectorSkip) return;
      const m = obj.material;
      if (!m || Array.isArray(m)) return;
      const W = obj.matrixWorld;
      if (obj.isLineSegments2) {
        const s = obj.geometry.attributes.instanceStart, e = obj.geometry.attributes.instanceEnd;
        if (!s) return;
        const w = m.linewidth * lineScale;
        const color = '#' + m.color.getHexString(), op = opOf(m);
        for (let i = 0; i < s.count; i++) {
          const A3 = new THREE.Vector3(s.getX(i), s.getY(i), s.getZ(i)).applyMatrix4(W), B3 = new THREE.Vector3(e.getX(i), e.getY(i), e.getZ(i)).applyMatrix4(W);
          if (!kept(A3.clone().add(B3).multiplyScalar(0.5))) continue;
          const a = proj(A3), b = proj(B3);
          if (!inside([a, b])) continue;
          out.push({ k: 'line', a: [a.x, a.y], b: [b.x, b.y], color, w, op, z: (a.z + b.z) / 2 });
        }
        return;
      }
      if (obj.isLineSegments) {
        const P = obj.geometry.attributes.position, color = colOf(m), op = opOf(m);
        for (let i = 0; i + 1 < P.count; i += 2) {
          const A3 = new THREE.Vector3().fromBufferAttribute(P, i).applyMatrix4(W), B3 = new THREE.Vector3().fromBufferAttribute(P, i + 1).applyMatrix4(W);
          if (!kept(A3.clone().add(B3).multiplyScalar(0.5))) continue;
          const a = proj(A3), b = proj(B3);
          if (!inside([a, b])) continue;
          out.push({ k: 'line', a: [a.x, a.y], b: [b.x, b.y], color, w: 1 * lineScale, op, z: (a.z + b.z) / 2 });
        }
        return;
      }
      if (!obj.isMesh) return;
      const color = colOf(m), op = opOf(m), flat = flatOf(m);
      const g = obj.geometry;
      if (obj.isInstancedMesh) {
        const M = new THREE.Matrix4(), T = new THREE.Matrix4(), sc = new THREE.Vector3(), q = new THREE.Quaternion(), pos = new THREE.Vector3();
        if (g.type === 'SphereGeometry') {
          const r0 = g.parameters.radius;
          for (let i = 0; i < obj.count; i++) {
            obj.getMatrixAt(i, M); T.multiplyMatrices(W, M); T.decompose(pos, q, sc);
            const r = r0 * sc.x;
            if (!kept(pos)) continue;
            const c = proj(pos), edge = proj(pos.clone().addScaledVector(right, r));
            if (!c.ok) continue;
            const rp = Math.hypot(edge.x - c.x, edge.y - c.y);
            if (c.x + rp < rect.x || c.x - rp > rect.x + rect.w || c.y + rp < rect.y || c.y - rp > rect.y + rect.h) continue;
            out.push({ k: 'circle', x: c.x, y: c.y, r: rp, fill: color, op, grad: !flat, hl, z: c.z });
          }
          return;
        }
        if (g.type === 'CylinderGeometry') {
          if (!g.boundingBox) g.computeBoundingBox();
          const a0 = new THREE.Vector3(0, g.boundingBox.min.y, 0), b0 = new THREE.Vector3(0, g.boundingBox.max.y, 0);
          const r0 = g.parameters.radiusTop;
          for (let i = 0; i < obj.count; i++) {
            obj.getMatrixAt(i, M); T.multiplyMatrices(W, M); T.decompose(pos, q, sc);
            const A = a0.clone().applyMatrix4(T), B = b0.clone().applyMatrix4(T);
            if (!kept(A.clone().add(B).multiplyScalar(0.5))) continue;
            const a = proj(A), b = proj(B);
            if (!inside([a, b])) continue;
            const mid = A.clone().add(B).multiplyScalar(0.5), pm = proj(mid), pe = proj(mid.clone().addScaledVector(right, r0 * sc.x));
            const w = 2 * Math.hypot(pe.x - pm.x, pe.y - pm.y);
            if (Math.hypot(b.x - a.x, b.y - a.y) < w * 0.05) continue;
            out.push({ k: 'stick', a: [a.x, a.y], b: [b.x, b.y], w, fill: color, op, grad: !flat, z: (a.z + b.z) / 2 });
          }
          return;
        }
        // anything else instanced (unit-cell bricks): triangles of each copy
        for (let i = 0; i < obj.count; i++) { obj.getMatrixAt(i, M); T.multiplyMatrices(W, M); triangles(g, T, m); }
        return;
      }
      if (obj.userData.polys) {
        const ol = obj.userData.outline;
        for (const P of obj.userData.polys) {
          const pts = P.pts.map(p => p.clone().applyMatrix4(W));
          const n = P.n.clone().transformDirection(W);
          const c = pts.reduce((s, p) => s.add(p), new THREE.Vector3()).multiplyScalar(1 / pts.length);
          if (!kept(c)) continue;
          const f = facing(n, c);
          if (op > 0.999 && f < -1e-6 && !clip) continue;           // back of a closed solid (a cut one shows its inside)
          const pp = pts.map(proj);
          if (!inside(pp)) continue;
          const z = pp.reduce((s, p) => s + p.z, 0) / pp.length;
          const prim = { k: 'poly', pts: pp.map(p => [p.x, p.y]), fill: lit(n, color, flat), op, z };
          if (ol && ol.width > 0) Object.assign(prim, { stroke: ol.color, sw: ol.width * lineScale, sop: ol.opacity ?? 1 });
          else Object.assign(prim, { stroke: prim.fill, sw: 0.35 * lineScale, sop: op });    // hides hairline seams
          out.push(prim);
        }
        return;
      }
      triangles(g, W, m);
    });

    function triangles(g, T, m) {
      const P = g.attributes.position; if (!P) return;
      const idx = g.index, n = idx ? idx.count : P.count;
      const color = colOf(m), op = opOf(m), flat = flatOf(m), single = m.side === THREE.FrontSide;
      const A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3();
      for (let t = 0; t + 2 < n; t += 3) {
        const i0 = idx ? idx.getX(t) : t, i1 = idx ? idx.getX(t + 1) : t + 1, i2 = idx ? idx.getX(t + 2) : t + 2;
        A.fromBufferAttribute(P, i0).applyMatrix4(T); B.fromBufferAttribute(P, i1).applyMatrix4(T); C.fromBufferAttribute(P, i2).applyMatrix4(T);
        const nrm = new THREE.Vector3().subVectors(B, A).cross(new THREE.Vector3().subVectors(C, A));
        if (nrm.lengthSq() < 1e-20) continue;
        nrm.normalize();
        const cen = A.clone().add(B).add(C).multiplyScalar(1 / 3);
        if (!kept(cen)) continue;
        if (single && facing(nrm, cen) < 0) continue;
        const pp = [proj(A), proj(B), proj(C)];
        if (!inside(pp)) continue;
        const fill = lit(nrm, color, flat);
        out.push({ k: 'poly', pts: pp.map(p => [p.x, p.y]), fill, op, stroke: fill, sw: 0.35 * lineScale, sop: op, z: (pp[0].z + pp[1].z + pp[2].z) / 3 });
      }
    }
    // fog (depth cueing): colours fade to the background with depth, as on screen
    const F = scene.fog;
    if (F) {
      const fc = '#' + F.color.getHexString();
      const t = z => Math.max(0, Math.min(1, (z - F.near) / (F.far - F.near)));
      for (let i = first; i < out.length; i++) {
        const p = out[i], f = t(p.z);
        if (f <= 0) continue;
        for (const k of ['fill', 'stroke', 'color']) if (p[k]) p[k] = mix(p[k], fc, f);
      }
    }
  }
  // painter's order: far to near; a line sits just in front of the faces at its depth
  out.sort((a, b) => (b.z + (b.k === 'line' ? -1e-4 : 0)) - (a.z + (a.k === 'line' ? -1e-4 : 0)));
  for (const p of out) delete p.z;
  return out;
}

// ------------------------------------------------------------ text
let mctx = null;
const FONT = 'Helvetica, Arial, "Liberation Sans", sans-serif';
export function measure(t, size, bold = false, it = false) {
  if (!mctx) mctx = document.createElement('canvas').getContext('2d');
  mctx.font = `${it ? 'italic ' : ''}${bold ? 'bold ' : ''}100px ${FONT}`;
  return mctx.measureText(t).width * size / 100;
}
const asRuns = r => (typeof r === 'string' ? [{ t: r }] : r);
// pieces: [{t, x, y, size, b, it}], bars: [{x1, x2, y, w}], width
export function layoutText(p) {
  const runs = asRuns(p.runs), pieces = [], bars = [];
  let x = 0;
  for (const r of runs) {
    const size = r.sup || r.sub ? p.size * 0.7 : p.size;
    const dy = r.sup ? -0.38 * p.size : r.sub ? 0.2 * p.size : 0;
    const b = r.b ?? p.bold, w = measure(r.t, size, b, r.it);
    pieces.push({ t: r.t, x, y: dy, size, b, it: r.it });
    if (r.bar) bars.push({ x1: x + w * 0.12, x2: x + w * 0.88, y: dy - size * 0.86, w: size * 0.07 });
    x += w;
  }
  const shift = p.anchor === 'middle' ? -x / 2 : p.anchor === 'end' ? -x : 0;
  for (const q of pieces) { q.x += p.x + shift; q.y += p.y; }
  for (const q of bars) { q.x1 += p.x + shift; q.x2 += p.x + shift; q.y += p.y; }
  return { pieces, bars, width: x };
}
export const textWidth = (runs, size, bold) => layoutText({ runs, size, bold, x: 0, y: 0 }).width;

// ------------------------------------------------------------ SVG
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const f = x => (Math.round(x * 100) / 100).toString();
export function toSVG(prims, W, H, { background = null, title = 'mof-tiler figure' } = {}) {
  const defs = new Map();
  let clipN = 0;
  const grad = (kind, color, hl) => {
    const id = (kind === 's' ? `s${Math.round(hl * 100)}_` : 'k_') + color.slice(1);
    if (!defs.has(id)) {
      const st = (kind === 's' ? sphereStops(color, hl) : stickStops(color)).map(([o, c]) => `<stop offset="${o}" stop-color="${c}"/>`).join('');
      defs.set(id, kind === 's' ? `<radialGradient id="${id}" cx="0.5" cy="0.5" r="0.5" fx="0.34" fy="0.3">${st}</radialGradient>`
        : `<linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1">${st}</linearGradient>`);
    }
    return `url(#${id})`;
  };
  const opA = (op, attr = 'opacity') => (op != null && op < 0.999 ? ` ${attr}="${f(op)}"` : '');
  const body = [];
  const emit = (list, ind) => {
    for (const p of list) {
      switch (p.k) {
        case 'poly':
          body.push(`${ind}<path d="M${p.pts.map(q => f(q[0]) + ' ' + f(q[1])).join('L')}Z" fill="${p.fill}"${opA(p.op, 'fill-opacity')}` +
            (p.stroke ? ` stroke="${p.stroke}" stroke-width="${f(p.sw)}" stroke-linejoin="round"${opA(p.sop, 'stroke-opacity')}` : '') + '/>');
          break;
        case 'circle':
          body.push(`${ind}<circle cx="${f(p.x)}" cy="${f(p.y)}" r="${f(p.r)}" fill="${p.grad ? grad('s', p.fill, p.hl ?? 0.5) : p.fill}"${opA(p.op)}${p.stroke ? ` stroke="${p.stroke}" stroke-width="${f(p.sw || 0.5)}"` : ''}/>`);
          break;
        case 'stick': {
          const dx = p.b[0] - p.a[0], dy = p.b[1] - p.a[1], len = Math.hypot(dx, dy), ang = Math.atan2(dy, dx) * 180 / Math.PI;
          body.push(`${ind}<rect x="0" y="${f(-p.w / 2)}" width="${f(len)}" height="${f(p.w)}" transform="translate(${f(p.a[0])} ${f(p.a[1])}) rotate(${f(ang)})" fill="${p.grad ? grad('k', p.fill) : p.fill}"${opA(p.op)}/>`);
          break;
        }
        case 'line':
          body.push(`${ind}<line x1="${f(p.a[0])}" y1="${f(p.a[1])}" x2="${f(p.b[0])}" y2="${f(p.b[1])}" stroke="${p.color}" stroke-width="${f(p.w)}" stroke-linecap="round"${opA(p.op, 'stroke-opacity')}/>`);
          break;
        case 'rect':
          body.push(`${ind}<rect x="${f(p.x)}" y="${f(p.y)}" width="${f(p.w)}" height="${f(p.h)}"${p.rx ? ` rx="${f(p.rx)}"` : ''} fill="${p.fill || 'none'}"${opA(p.op, 'fill-opacity')}` +
            (p.stroke ? ` stroke="${p.stroke}" stroke-width="${f(p.sw || 1)}"` : '') + '/>');
          break;
        case 'text': {
          const { pieces, bars } = layoutText(p);
          const one = (q, extra) => `${ind}<text x="${f(q.x)}" y="${f(q.y)}" font-family="${esc(FONT)}" font-size="${f(q.size)}"${q.b ? ' font-weight="bold"' : ''}${q.it ? ' font-style="italic"' : ''} ${extra}>${esc(q.t.replace(/ /g, '\u00a0'))}</text>`;
          if (p.halo) {
            for (const q of pieces) body.push(one(q, `fill="none" stroke="${p.halo}" stroke-width="${f(p.size * 0.28)}" stroke-linejoin="round"`));
            for (const b of bars) body.push(`${ind}<line x1="${f(b.x1)}" y1="${f(b.y)}" x2="${f(b.x2)}" y2="${f(b.y)}" stroke="${p.halo}" stroke-width="${f(b.w + p.size * 0.28)}" stroke-linecap="round"/>`);
          }
          for (const q of pieces) body.push(one(q, `fill="${p.color}"`));
          for (const b of bars) body.push(`${ind}<line x1="${f(b.x1)}" y1="${f(b.y)}" x2="${f(b.x2)}" y2="${f(b.y)}" stroke="${p.color}" stroke-width="${f(b.w)}"/>`);
          break;
        }
        case 'image':
          body.push(`${ind}<image x="${f(p.x)}" y="${f(p.y)}" width="${f(p.w)}" height="${f(p.h)}" preserveAspectRatio="none" href="${p.url}"/>`);
          break;
        case 'group': {
          let open = '';
          if (p.clip) {
            const id = `c${++clipN}`;
            defs.set(id, `<clipPath id="${id}"><rect x="${f(p.clip[0])}" y="${f(p.clip[1])}" width="${f(p.clip[2])}" height="${f(p.clip[3])}"/></clipPath>`);
            open = ` clip-path="url(#${id})"`;
          }
          body.push(`${ind}<g${open}>`);
          body.push(`${ind} <g transform="translate(${f(p.tx || 0)} ${f(p.ty || 0)}) scale(${+(p.s ?? 1).toPrecision(6)})">`);
          emit(p.items, ind + '  ');
          body.push(`${ind} </g>`, `${ind}</g>`);
          break;
        }
      }
    }
  };
  emit(prims, ' ');
  const bg = background ? ` <rect x="0" y="0" width="${f(W)}" height="${f(H)}" fill="${background}"/>\n` : '';
  return `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${f(W)}pt" height="${f(H)}pt" viewBox="0 0 ${f(W)} ${f(H)}">\n` +
    ` <title>${esc(title)}</title>\n <desc>Made with mof-tiler</desc>\n <defs>\n  ${[...defs.values()].join('\n  ')}\n </defs>\n${bg}${body.join('\n')}\n</svg>\n`;
}

// an SVG drawn into a PNG of w x h pixels
export function svgToPng(svg, w, h) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
    img.onload = () => {
      const c = document.createElement('canvas'); c.width = w; c.height = h;
      c.getContext('2d').drawImage(img, 0, 0, w, h);
      URL.revokeObjectURL(url);
      resolve(c.toDataURL('image/png'));
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('could not draw the SVG')); };
    img.src = url;
  });
}

// ------------------------------------------------------------ PDF
// A small PDF 1.4 writer: paths, gradients (shadings), transparency, images and the
// standard Helvetica fonts (text stays editable text).
const WIN = { 'Å': 0xc5, 'µ': 0xb5, 'μ': 0xb5, '×': 0xd7, '°': 0xb0, '–': 0x96, '—': 0x97, '·': 0xb7, 'é': 0xe9, 'ö': 0xf6, 'ü': 0xfc, 'ä': 0xe4, '±': 0xb1, '’': 0x92, '‘': 0x91, '“': 0x93, '”': 0x94, '²': 0xb2, '³': 0xb3, '¹': 0xb9, 'Ø': 0xd8, '⊥': 0x5e };
const pdfHex = s => '<' + [...s].map(ch => { const c = ch.charCodeAt(0); const b = c < 128 ? c : WIN[ch] ?? (c >= 0xa0 && c < 0x100 ? c : 0x3f); return b.toString(16).padStart(2, '0'); }).join('') + '>';
const n4 = x => (Math.round(x * 1000) / 1000).toString();
const rgbOp = (h, op) => rgbOf(h).map(n4).join(' ') + ' ' + op;

async function deflate(bytes) {
  const cs = new CompressionStream('deflate');
  const stream = new Blob([bytes]).stream().pipeThrough(cs);
  return new Uint8Array(await new Response(stream).arrayBuffer());
}
async function imagePixels(url) {
  const img = new Image(); img.src = url; await img.decode();
  const c = document.createElement('canvas'); c.width = img.naturalWidth; c.height = img.naturalHeight;
  const ctx = c.getContext('2d'); ctx.drawImage(img, 0, 0);
  const d = ctx.getImageData(0, 0, c.width, c.height).data;
  const rgb = new Uint8Array(c.width * c.height * 3), a = new Uint8Array(c.width * c.height);
  let opaque = true;
  for (let i = 0, j = 0, k = 0; i < d.length; i += 4) { rgb[j++] = d[i]; rgb[j++] = d[i + 1]; rgb[j++] = d[i + 2]; a[k++] = d[i + 3]; if (d[i + 3] < 255) opaque = false; }
  return { w: c.width, h: c.height, rgb, alpha: opaque ? null : a };
}

export async function toPDF(prims, W, H, { background = null, title = 'mof-tiler figure' } = {}) {
  const enc = new TextEncoder();
  const objs = [];                         // Uint8Array per object (1-based ids)
  const add = parts => { objs.push(parts); return objs.length; };
  const reserve = () => { objs.push(null); return objs.length; };
  const dictObj = s => enc.encode(s);
  const streamObj = async (dict, bytes, compress = true) => {
    const data = compress ? await deflate(bytes) : bytes;
    const head = enc.encode(`<< ${dict}${compress ? ' /Filter /FlateDecode' : ''} /Length ${data.length} >>\nstream\n`);
    const tail = enc.encode('\nendstream');
    const out = new Uint8Array(head.length + data.length + tail.length);
    out.set(head); out.set(data, head.length); out.set(tail, head.length + data.length);
    return out;
  };
  const gstates = new Map(), shadings = new Map(), images = new Map();
  const gs = op => {
    const k = n4(op);
    if (!gstates.has(k)) gstates.set(k, { name: `GA${gstates.size}`, op });
    return `/${gstates.get(k).name} gs`;
  };
  const shading = (kind, color, hl) => {
    const k = kind + color + (kind === 's' ? Math.round(hl * 100) : '');
    if (!shadings.has(k)) shadings.set(k, { name: `Sh${shadings.size}`, kind, stops: kind === 's' ? sphereStops(color, hl) : stickStops(color) });
    return '/' + shadings.get(k).name;
  };
  // collect images
  const walk = list => { for (const p of list) { if (p.k === 'image' && !images.has(p.url)) images.set(p.url, { name: `Im${images.size}` }); if (p.k === 'group') walk(p.items); } };
  walk(prims);

  const c = [];
  c.push(`1 0 0 -1 0 ${n4(H)} cm`, '1 J 1 j');
  if (background) c.push(`${rgbOp(background, 'rg')}`, `0 0 ${n4(W)} ${n4(H)} re f`);
  const pathPoly = pts => pts.map((q, i) => `${n4(q[0])} ${n4(q[1])} ${i ? 'l' : 'm'}`).join(' ') + ' h';
  const pathCircle = (x, y, r) => {
    const k = 0.5523 * r;
    return `${n4(x + r)} ${n4(y)} m ${n4(x + r)} ${n4(y + k)} ${n4(x + k)} ${n4(y + r)} ${n4(x)} ${n4(y + r)} c ` +
      `${n4(x - k)} ${n4(y + r)} ${n4(x - r)} ${n4(y + k)} ${n4(x - r)} ${n4(y)} c ` +
      `${n4(x - r)} ${n4(y - k)} ${n4(x - k)} ${n4(y - r)} ${n4(x)} ${n4(y - r)} c ` +
      `${n4(x + k)} ${n4(y - r)} ${n4(x + r)} ${n4(y - k)} ${n4(x + r)} ${n4(y)} c h`;
  };
  const fontOf = (b, it) => (b ? (it ? '/F4' : '/F2') : it ? '/F3' : '/F1');
  const emit = list => {
    for (const p of list) {
      switch (p.k) {
        case 'poly': {
          c.push('q');
          if (p.op < 0.999 || (p.stroke && (p.sop ?? 1) < 0.999)) c.push(gs(Math.min(p.op ?? 1, p.sop ?? 1)));
          c.push(rgbOp(p.fill, 'rg'));
          if (p.stroke) c.push(rgbOp(p.stroke, 'RG'), `${n4(p.sw)} w`);
          c.push(pathPoly(p.pts) + (p.stroke ? ' B' : ' f'), 'Q');
          break;
        }
        case 'circle':
          c.push('q');
          if (p.op < 0.999) c.push(gs(p.op));
          if (p.grad) c.push(pathCircle(p.x, p.y, p.r) + ' W n', `${n4(2 * p.r)} 0 0 ${n4(2 * p.r)} ${n4(p.x - p.r)} ${n4(p.y - p.r)} cm`, `${shading('s', p.fill, p.hl ?? 0.5)} sh`);
          else c.push(rgbOp(p.fill, 'rg'), pathCircle(p.x, p.y, p.r) + ' f');
          if (p.stroke) c.push(rgbOp(p.stroke, 'RG'), `${n4(p.sw || 0.5)} w`, pathCircle(p.x, p.y, p.r) + ' S');
          c.push('Q');
          break;
        case 'stick': {
          const dx = p.b[0] - p.a[0], dy = p.b[1] - p.a[1], len = Math.hypot(dx, dy), co = dx / len, si = dy / len;
          c.push('q');
          if (p.op < 0.999) c.push(gs(p.op));
          c.push(`${n4(co)} ${n4(si)} ${n4(-si)} ${n4(co)} ${n4(p.a[0])} ${n4(p.a[1])} cm`);
          if (p.grad) c.push(`0 ${n4(-p.w / 2)} ${n4(len)} ${n4(p.w)} re W n`, `${n4(len)} 0 0 ${n4(p.w)} 0 ${n4(-p.w / 2)} cm`, `${shading('k', p.fill)} sh`);
          else c.push(rgbOp(p.fill, 'rg'), `0 ${n4(-p.w / 2)} ${n4(len)} ${n4(p.w)} re f`);
          c.push('Q');
          break;
        }
        case 'line':
          c.push('q');
          if (p.op < 0.999) c.push(gs(p.op));
          c.push(rgbOp(p.color, 'RG'), `${n4(p.w)} w`, `${n4(p.a[0])} ${n4(p.a[1])} m ${n4(p.b[0])} ${n4(p.b[1])} l S`, 'Q');
          break;
        case 'rect':
          c.push('q');
          if (p.op != null && p.op < 0.999) c.push(gs(p.op));
          if (p.fill) c.push(rgbOp(p.fill, 'rg'));
          if (p.stroke) c.push(rgbOp(p.stroke, 'RG'), `${n4(p.sw || 1)} w`);
          c.push(`${n4(p.x)} ${n4(p.y)} ${n4(p.w)} ${n4(p.h)} re ${p.fill && p.stroke ? 'B' : p.fill ? 'f' : 'S'}`, 'Q');
          break;
        case 'text': {
          const { pieces, bars } = layoutText(p);
          const draw = (q, mode) => `BT ${fontOf(q.b, q.it)} ${n4(q.size)} Tf ${mode} Tr 1 0 0 -1 ${n4(q.x)} ${n4(q.y)} Tm ${pdfHex(q.t)} Tj ET`;
          c.push('q');
          if (p.halo) {
            c.push(rgbOp(p.halo, 'RG'), `${n4(p.size * 0.28)} w`);
            for (const q of pieces) c.push(draw(q, 1));
            for (const b of bars) c.push(`${n4(b.w + p.size * 0.28)} w ${n4(b.x1)} ${n4(b.y)} m ${n4(b.x2)} ${n4(b.y)} l S`);
          }
          c.push(rgbOp(p.color, 'rg'), rgbOp(p.color, 'RG'));
          for (const q of pieces) c.push(draw(q, 0));
          for (const b of bars) c.push(`0 J ${n4(b.w)} w ${n4(b.x1)} ${n4(b.y)} m ${n4(b.x2)} ${n4(b.y)} l S`);
          c.push('Q');
          break;
        }
        case 'image':
          c.push('q', `${n4(p.w)} 0 0 ${n4(-p.h)} ${n4(p.x)} ${n4(p.y + p.h)} cm`, `/${images.get(p.url).name} Do`, 'Q');
          break;
        case 'group':
          c.push('q');
          if (p.clip) c.push(`${n4(p.clip[0])} ${n4(p.clip[1])} ${n4(p.clip[2])} ${n4(p.clip[3])} re W n`);
          c.push(`${n4(p.s ?? 1)} 0 0 ${n4(p.s ?? 1)} ${n4(p.tx || 0)} ${n4(p.ty || 0)} cm`);
          emit(p.items);
          c.push('Q');
          break;
      }
    }
  };
  emit(prims);

  // objects
  const catalog = reserve(), pages = reserve(), page = reserve();
  const fonts = ['Helvetica', 'Helvetica-Bold', 'Helvetica-Oblique', 'Helvetica-BoldOblique']
    .map(name => add(dictObj(`<< /Type /Font /Subtype /Type1 /BaseFont /${name} /Encoding /WinAnsiEncoding >>`)));
  const gsRefs = [...gstates.values()].map(g => `/${g.name} ${add(dictObj(`<< /Type /ExtGState /ca ${n4(g.op)} /CA ${n4(g.op)} >>`))} 0 R`);
  const shRefs = [...shadings.values()].map(s => {
    const fn = (a, b) => `<< /FunctionType 2 /Domain [0 1] /C0 [${rgbOf(a).map(n4).join(' ')}] /C1 [${rgbOf(b).map(n4).join(' ')}] /N 1 >>`;
    const [s0, s1, s2] = s.stops;
    const func = `<< /FunctionType 3 /Domain [0 1] /Functions [${fn(s0[1], s1[1])} ${fn(s1[1], s2[1])}] /Bounds [${s1[0]}] /Encode [0 1 0 1] >>`;
    const coords = s.kind === 's' ? '[0.34 0.3 0 0.5 0.5 0.5]' : '[0 0 0 1]';
    return `/${s.name} ${add(dictObj(`<< /ShadingType ${s.kind === 's' ? 3 : 2} /ColorSpace /DeviceRGB /Coords ${coords} /Function ${func} /Extend [true true] >>`))} 0 R`;
  });
  const imRefs = [];
  for (const [url, im] of images) {
    const px = await imagePixels(url);
    let smask = '';
    if (px.alpha) smask = ` /SMask ${add(await streamObj(`/Type /XObject /Subtype /Image /Width ${px.w} /Height ${px.h} /ColorSpace /DeviceGray /BitsPerComponent 8`, px.alpha))} 0 R`;
    imRefs.push(`/${im.name} ${add(await streamObj(`/Type /XObject /Subtype /Image /Width ${px.w} /Height ${px.h} /ColorSpace /DeviceRGB /BitsPerComponent 8${smask}`, px.rgb))} 0 R`);
  }
  const content = add(await streamObj('', enc.encode(c.join('\n'))));
  const info = add(dictObj(`<< /Title ${pdfHex(title)} /Producer (mof-tiler) /Creator (mof-tiler) >>`));
  objs[catalog - 1] = dictObj(`<< /Type /Catalog /Pages ${pages} 0 R >>`);
  objs[pages - 1] = dictObj(`<< /Type /Pages /Kids [${page} 0 R] /Count 1 >>`);
  objs[page - 1] = dictObj(`<< /Type /Page /Parent ${pages} 0 R /MediaBox [0 0 ${n4(W)} ${n4(H)}] /Contents ${content} 0 R ` +
    `/Resources << /Font << /F1 ${fonts[0]} 0 R /F2 ${fonts[1]} 0 R /F3 ${fonts[2]} 0 R /F4 ${fonts[3]} 0 R >> ` +
    `/ExtGState << ${gsRefs.join(' ')} >> /Shading << ${shRefs.join(' ')} >> /XObject << ${imRefs.join(' ')} >> >> ` +
    `/Group << /S /Transparency /CS /DeviceRGB >> >>`);

  // file
  const chunks = [enc.encode('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n')];
  let off = chunks[0].length;
  const offsets = [];
  objs.forEach((o, i) => {
    const head = enc.encode(`${i + 1} 0 obj\n`), tail = enc.encode('\nendobj\n');
    offsets.push(off);
    chunks.push(head, o, tail); off += head.length + o.length + tail.length;
  });
  const xref = `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` + offsets.map(o => String(o).padStart(10, '0') + ' 00000 n \n').join('') +
    `trailer\n<< /Size ${objs.length + 1} /Root ${catalog} 0 R /Info ${info} 0 R >>\nstartxref\n${off}\n%%EOF\n`;
  chunks.push(enc.encode(xref));
  const total = chunks.reduce((s, x) => s + x.length, 0), out = new Uint8Array(total);
  let p = 0; for (const x of chunks) { out.set(x, p); p += x.length; }
  return out;
}

// ------------------------------------------------------------ canvas (labels on video frames)
// Draws flat shapes (no gradients, images or groups) onto a 2D canvas context.
export function drawPrims(g, prims) {
  for (const p of prims) {
    g.save();
    g.globalAlpha = p.op ?? 1;
    switch (p.k) {
      case 'poly': g.beginPath(); p.pts.forEach((q, i) => (i ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1]))); g.closePath(); g.fillStyle = p.fill; g.fill();
        if (p.stroke) { g.strokeStyle = p.stroke; g.lineWidth = p.sw; g.stroke(); } break;
      case 'circle': g.beginPath(); g.arc(p.x, p.y, p.r, 0, 2 * Math.PI); g.fillStyle = p.fill; g.fill();
        if (p.stroke) { g.strokeStyle = p.stroke; g.lineWidth = p.sw || 0.5; g.stroke(); } break;
      case 'line': g.beginPath(); g.moveTo(p.a[0], p.a[1]); g.lineTo(p.b[0], p.b[1]); g.strokeStyle = p.color; g.lineWidth = p.w; g.lineCap = 'round'; g.stroke(); break;
      case 'rect': g.beginPath(); if (g.roundRect && p.rx) g.roundRect(p.x, p.y, p.w, p.h, p.rx); else g.rect(p.x, p.y, p.w, p.h);
        if (p.fill) { g.fillStyle = p.fill; g.fill(); } if (p.stroke) { g.globalAlpha = 1; g.strokeStyle = p.stroke; g.lineWidth = p.sw || 1; g.stroke(); } break;
      case 'text': {
        const { pieces, bars } = layoutText(p);
        for (const q of pieces) {
          g.font = `${q.it ? 'italic ' : ''}${q.b ? 'bold ' : ''}${q.size}px ${FONT}`;
          if (p.halo) { g.strokeStyle = p.halo; g.lineWidth = p.size * 0.28; g.lineJoin = 'round'; g.strokeText(q.t, q.x, q.y); }
          g.fillStyle = p.color; g.fillText(q.t, q.x, q.y);
        }
        for (const b of bars) { g.beginPath(); g.moveTo(b.x1, b.y); g.lineTo(b.x2, b.y); g.strokeStyle = p.color; g.lineWidth = b.w; g.stroke(); }
        break;
      }
    }
    g.restore();
  }
}
