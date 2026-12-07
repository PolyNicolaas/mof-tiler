// Points found again by position, within a tolerance: a face's centroid computed from two tiles
// differs in the last digits, so rounding it to a key fails when it sits on a rounding boundary
// (12.6765 -> 12.676 from one tile and 12.677 from the other). Keys are rounded to a grid and a
// lookup also tries the neighbouring cells, then compares distances.
export class PointIndex {
  // cell: grid spacing (same units as the points); tol: how close counts as the same point
  constructor(cell = 0.01, tol = 0.005) { this.cell = cell; this.tol = tol; this.map = new Map(); }
  key(p) { return p.map(x => Math.round(x / this.cell)); }
  add(p, value) {
    const k = this.key(p).join(',');
    if (!this.map.has(k)) this.map.set(k, []);
    this.map.get(k).push({ p, value });
  }
  // every value stored at (within tol of) p
  get(p) {
    const k = this.key(p), out = [];
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let c = -1; c <= 1; c++) {
      const list = this.map.get(`${k[0] + a},${k[1] + b},${k[2] + c}`);
      if (list) for (const e of list) if (Math.hypot(e.p[0] - p[0], e.p[1] - p[1], e.p[2] - p[2]) <= this.tol) out.push(e.value);
    }
    return out;
  }
  first(p) { return this.get(p)[0]; }
}
