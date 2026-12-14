/** Stage E4 – curls fixed to the body.
 *
 * Until E3 the curly edge was drawn along the 2D outline (formen.js wolke),
 * spaced from the outline's first point. When the dog turned, every curl
 * slid along the edge. Here every curl is a small sphere on the surface of
 * a body volume: it turns with the body, and the bumpy edge is simply the
 * outline of body + curls. Curls are laid out per volume, in the same order
 * in every frame (Fibonacci points on ellipsoids, rings on round cones).
 */
const GOLD = Math.PI * (3 - Math.sqrt(5));
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const norm = a => { const l = Math.hypot(...a) || 1; return a.map(v => v / l); };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/** Curl radius (px) for a volume of typical radius `r`. */
export const lockenRadius = r => clamp(.38 * r, 7, 14);
/** Curls sit this much of their radius inside the volume surface. */
const EINSINKEN = .45;
/** Distance between curl centres in curl radii (bigger = deeper notches). */
const ABSTAND = 1.8;

/** Curls of posed volumes: [{group, p: [x, y, z], r}]. */
export function curlsFor(vols) {
  const out = [];
  for (const v of vols) {
    if (v.type === 'ell') {
      const len = v.axes.map(a => Math.hypot(...a));
      const r = lockenRadius(Math.min(...len.slice(0, 2)) * (v.group.startsWith('ear') ? .5 : 1));
      const [a, b, c] = len, p = 1.6;
      const area = 4 * Math.PI * (((a * b) ** p + (a * c) ** p + (b * c) ** p) / 3) ** (1 / p);
      const n = clamp(Math.round(area / (ABSTAND * r) ** 2), 8, 400);
      for (let i = 0; i < n; i++) {
        const y = 1 - (2 * i + 1) / n, rad = Math.sqrt(1 - y * y), t = GOLD * i;
        const u = [Math.cos(t) * rad, y, Math.sin(t) * rad];
        const s = [0, 1, 2].map(k => v.axes[0][k] * u[0] + v.axes[1][k] * u[1] + v.axes[2][k] * u[2]);
        const d = norm(s), m = Math.hypot(...s) - r * EINSINKEN;
        out.push({ group: v.group, bart: v.bart, p: [v.c[0] + d[0] * m, v.c[1] + d[1] * m, v.c[2] + d[2] * m], r });
      }
    } else {
      const ax = [v.b[0] - v.a[0], v.b[1] - v.a[1], v.b[2] - v.a[2]], L = Math.hypot(...ax), e = norm(ax);
      let ref = Math.abs(e[2]) < .9 ? [0, 0, 1] : [0, 1, 0];
      const u = norm(cross(e, ref)), w = cross(e, u);
      const r = lockenRadius(Math.min(v.ra, v.rb));
      const rings = Math.max(1, Math.round(L / (ABSTAND * .9 * r)));
      for (let j = 0; j <= rings; j++) {
        const t = j / rings, R = v.ra + (v.rb - v.ra) * t - r * EINSINKEN;
        const n = Math.max(5, Math.round(2 * Math.PI * R / (ABSTAND * r)));
        for (let i = 0; i < n; i++) {
          const ph = 2 * Math.PI * (i + (j % 2) * .5) / n, c = Math.cos(ph), s = Math.sin(ph);
          out.push({ group: v.group, bart: v.bart, p: [0, 1, 2].map(k => v.a[k] + ax[k] * t + (u[k] * c + w[k] * s) * R), r });
        }
      }
    }
  }
  return out;
}

/** Adds projected curls (circles) to a field on grid `g` (hard union). */
export function stampCurls(f, g, curls) {
  const { x0, y0, cell, nx, ny } = g;
  for (const c of curls) {
    const i0 = Math.max(0, Math.floor((c.x - c.r - x0) / cell)), i1 = Math.min(nx - 1, Math.ceil((c.x + c.r - x0) / cell) + 1);
    const j0 = Math.max(0, Math.floor((c.y - c.r - y0) / cell)), j1 = Math.min(ny - 1, Math.ceil((c.y + c.r - y0) / cell) + 1);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const d = Math.hypot(x0 + i * cell - c.x, y0 + j * cell - c.y) - c.r, k = j * nx + i;
      if (d < f[k]) f[k] = d;
    }
  }
}
