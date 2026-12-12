// Small 3-vector and 3x3-matrix helpers on plain arrays ([x, y, z]; matrices as rows), shared by
// the geometry modules (apertures, pores, morphology, surface). three.js objects are not used
// here, so these run the same in the page and in the node checks.
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (u, v) => [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
export const norm = a => Math.hypot(a[0], a[1], a[2]);
export const unit = a => mul(a, 1 / (norm(a) || 1));
// matrix times vector, and vector times matrix
export const mv = (M, v) => [dot(M[0], v), dot(M[1], v), dot(M[2], v)];
export const vm = (v, M) => [0, 1, 2].map(j => v[0] * M[0][j] + v[1] * M[1][j] + v[2] * M[2][j]);
export const transpose = M => [0, 1, 2].map(i => [0, 1, 2].map(j => M[j][i]));
// the inverse of a 3x3 matrix (adjugate over determinant)
export function inv3(M) {
  const [a, b, c] = M, det = dot(a, cross(b, c));
  const r0 = cross(b, c), r1 = cross(c, a), r2 = cross(a, b);
  return [[r0[0] / det, r1[0] / det, r2[0] / det], [r0[1] / det, r1[1] / det, r2[1] / det], [r0[2] / det, r1[2] / det, r2[2] / det]];
}
// the fractional part, in [0, 1)
export const frac = x => x - Math.floor(x);
