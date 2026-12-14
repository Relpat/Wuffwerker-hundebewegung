/** Stage E0 – outline of a group of volumes, seen from any camera.
 *
 * Every volume is projected exactly (ellipsoid → ellipse, round cone →
 * 2D round cone). Their signed distances are merged with a smooth minimum
 * (soft joins instead of creases) on a grid, and the zero line is traced
 * with marching squares. No dependency.
 */
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
function inv3(m) {
  const [[a, b, c], [d, e, f], [g, h, i]] = m;
  const A = e * i - f * h, B = -(d * i - f * g), C = d * h - e * g, det = a * A + b * B + c * C;
  return [[A / det, -(b * i - c * h) / det, (b * f - c * e) / det], [B / det, (a * i - c * g) / det, -(a * f - c * d) / det], [C / det, -(a * h - b * g) / det, (a * e - b * d) / det]];
}
export const smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * .25; };

/** Exact distance to a 2D round cone (iq). */
function roundCone(px, py, ax, ay, bx, by, r1, r2) {
  const bax = bx - ax, bay = by - ay, l2 = bax * bax + bay * bay, rr = r1 - r2;
  if (l2 <= rr * rr + 1e-6) { // one circle contains the other
    return r1 >= r2 ? Math.hypot(px - ax, py - ay) - r1 : Math.hypot(px - bx, py - by) - r2;
  }
  const a2 = l2 - rr * rr, il2 = 1 / l2;
  const pax = px - ax, pay = py - ay, y = pax * bax + pay * bay, z = y - l2;
  const qx = pax * l2 - bax * y, qy = pay * l2 - bay * y, x2 = qx * qx + qy * qy;
  const y2 = y * y * l2, z2 = z * z * l2, k = Math.sign(rr) * rr * rr * x2;
  if (Math.sign(z) * a2 * z2 > k) return Math.sqrt(x2 + z2) * il2 - r2;
  if (Math.sign(y) * a2 * y2 < k) return Math.sqrt(x2 + y2) * il2 - r1;
  return (Math.sqrt(x2 * a2 * il2) + y * rr) * il2 - r1;
}

/** Projects volumes with camera `cam` (view.js) into 2D distance functions. */
export function project2d(vols, cam) {
  const { M, project } = cam;
  return vols.map(v => {
    if (v.type === 'cone') {
      const a = project(...v.a), b = project(...v.b);
      const ex = b.x - a.x, ey = b.y - a.y, l2 = ex * ex + ey * ey || 1;
      return { ...v, d: (a.d + b.d) / 2, bbox: [Math.min(a.x - v.ra, b.x - v.rb), Math.min(a.y - v.ra, b.y - v.rb), Math.max(a.x + v.ra, b.x + v.rb), Math.max(a.y + v.ra, b.y + v.rb)],
        sdf: (x, y) => roundCone(x, y, a.x, a.y, b.x, b.y, v.ra, v.rb),
        /** Approximate depth of the front surface (sphere at the nearest axis point). */
        depthAt: (x, y) => {
          const t = Math.max(0, Math.min(1, ((x - a.x) * ex + (y - a.y) * ey) / l2));
          const r = v.ra + (v.rb - v.ra) * t, q = Math.hypot(x - a.x - t * ex, y - a.y - t * ey);
          return q > r ? NaN : a.d + (b.d - a.d) * t - Math.sqrt(r * r - q * q);
        } };
    }
    const c = project(...v.c);
    const ax = v.axes; // semi-axes of the ellipsoid as world vectors
    // projected axes S (2x3) and shape matrix Q = S Sᵀ
    const S = ax.map(w => [M[0][0] * w[0] + M[0][1] * w[1] + M[0][2] * w[2], M[1][0] * w[0] + M[1][1] * w[1] + M[1][2] * w[2]]);
    const q11 = S.reduce((s, w) => s + w[0] * w[0], 0), q22 = S.reduce((s, w) => s + w[1] * w[1], 0), q12 = S.reduce((s, w) => s + w[0] * w[1], 0);
    const det = q11 * q22 - q12 * q12, i11 = q22 / det, i22 = q11 / det, i12 = -q12 / det;
    const tr = q11 + q22, disc = Math.sqrt(Math.max(0, tr * tr / 4 - det));
    const minR = Math.sqrt(tr / 2 - disc), ex = Math.sqrt(q11), ey = Math.sqrt(q22);
    // view-space axes Q (columns) for the depth of the front surface
    const Q = [0, 1, 2].map(i => ax.map(w => M[i][0] * w[0] + M[i][1] * w[1] + M[i][2] * w[2]));
    const Qi = inv3(Q), w1 = [Qi[0][2], Qi[1][2], Qi[2][2]], a2 = dot(w1, w1);
    return { ...v, d: c.d, bbox: [c.x - ex, c.y - ey, c.x + ex, c.y + ey],
      sdf: (x, y) => { const dx = x - c.x, dy = y - c.y; return (Math.sqrt(dx * dx * i11 + 2 * dx * dy * i12 + dy * dy * i22) - 1) * minR; },
      /** View depth of the front surface at screen point (x, y), NaN outside. */
      depthAt: (x, y) => {
        const r = [x - c.x, y - c.y, -c.d];
        const w0 = [0, 1, 2].map(i => Qi[i][0] * r[0] + Qi[i][1] * r[1] + Qi[i][2] * r[2]);
        const b = dot(w0, w1), disc = b * b - a2 * (dot(w0, w0) - 1);
        return disc < 0 ? NaN : (-b - Math.sqrt(disc)) / a2;
      } };
  });
}

/** Sampling grid covering all shapes (px cell size, margin for the blend). */
export function makeGrid(shapes, { cell = 3, k = 14 } = {}) {
  const pad = k + 2 * cell;
  const x0 = Math.min(...shapes.map(s => s.bbox[0])) - pad, y0 = Math.min(...shapes.map(s => s.bbox[1])) - pad;
  const x1 = Math.max(...shapes.map(s => s.bbox[2])) + pad, y1 = Math.max(...shapes.map(s => s.bbox[3])) + pad;
  return { x0, y0, cell, k, nx: Math.ceil((x1 - x0) / cell) + 1, ny: Math.ceil((y1 - y0) / cell) + 1 };
}

/** Smooth-union distance field of `shapes` on grid `g` (inside < 0). */
export function fieldOn(g, shapes) {
  const { x0, y0, cell, k, nx, ny } = g;
  const f = new Float32Array(nx * ny);
  for (let j = 0; j < ny; j++) {
    const y = y0 + j * cell;
    for (let i = 0; i < nx; i++) {
      const x = x0 + i * cell;
      let d = 1e9;
      for (const s of shapes) {
        // cheap skip: far outside the bounding box cannot change the result
        if (x < s.bbox[0] - k || x > s.bbox[2] + k || y < s.bbox[1] - k || y > s.bbox[3] + k) continue;
        d = smin(d, s.sdf(x, y), k);
      }
      f[j * nx + i] = d;
    }
  }
  return f;
}

/** Closed outlines (point lists, clockwise on screen) of a field. */
export const contours = (f, g) => march(f, g.nx, g.ny, g.x0, g.y0, g.cell);

/** Closed outlines of the union of 2D shapes. `cell` = grid size in px,
 * `k` = blend width in px. */
export function outline(shapes, { cell = 3, k = 14 } = {}) {
  if (!shapes.length) return [];
  const g = makeGrid(shapes, { cell, k });
  return contours(fieldOn(g, shapes), g);
}

function march(f, nx, ny, x0, y0, cell) {
  const v = (i, j) => f[j * nx + i];
  const pt = new Map(); // edge id → point
  const edgePoint = (id, i0, j0, i1, j1) => {
    if (!pt.has(id)) { const a = v(i0, j0), b = v(i1, j1), t = a / (a - b); pt.set(id, [x0 + (i0 + (i1 - i0) * t) * cell, y0 + (j0 + (j1 - j0) * t) * cell]); }
    return id;
  };
  const next = new Map();
  for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const a = v(i, j), b = v(i + 1, j), c = v(i + 1, j + 1), d = v(i, j + 1);
    const code = (a < 0 ? 8 : 0) | (b < 0 ? 4 : 0) | (c < 0 ? 2 : 0) | (d < 0 ? 1 : 0);
    if (code === 0 || code === 15) continue;
    const T = () => edgePoint(`h${i},${j}`, i, j, i + 1, j), R = () => edgePoint(`v${i + 1},${j}`, i + 1, j, i + 1, j + 1);
    const Bm = () => edgePoint(`h${i},${j + 1}`, i, j + 1, i + 1, j + 1), L = () => edgePoint(`v${i},${j}`, i, j, i, j + 1);
    // segments oriented so the inside lies on the right (clockwise on screen)
    const seg = (p, q) => next.set(p, q);
    const centre = (a + b + c + d) / 4;
    switch (code) {
      case 1: seg(L(), Bm()); break;
      case 2: seg(Bm(), R()); break;
      case 3: seg(L(), R()); break;
      case 4: seg(R(), T()); break;
      case 5: if (centre < 0) { seg(L(), T()); seg(R(), Bm()); } else { seg(L(), Bm()); seg(R(), T()); } break;
      case 6: seg(Bm(), T()); break;
      case 7: seg(L(), T()); break;
      case 8: seg(T(), L()); break;
      case 9: seg(T(), Bm()); break;
      case 10: if (centre < 0) { seg(T(), R()); seg(Bm(), L()); } else { seg(T(), L()); seg(Bm(), R()); } break;
      case 11: seg(T(), R()); break;
      case 12: seg(R(), L()); break;
      case 13: seg(R(), Bm()); break;
      case 14: seg(Bm(), L()); break;
    }
  }
  const loops = [];
  const seen = new Set();
  for (const start of next.keys()) {
    if (seen.has(start)) continue;
    const loop = [];
    let id = start;
    while (id !== undefined && !seen.has(id)) { seen.add(id); loop.push(pt.get(id)); id = next.get(id); }
    if (loop.length > 6) loops.push(loop);
  }
  return loops;
}
