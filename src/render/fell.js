/** Coat edge that sticks to the body (Patrick 14.12.2026).
 *
 * The old edge (formen.js `wolke`) put curls at equal distance along the
 * whole outline, counted from its first point. When the pose changed, every
 * curl slid along the outline, and on thin parts (tail, lower legs) the big
 * curls read as a string of beads.
 *
 * Here every curl is anchored to one outline segment at a fixed fraction of
 * it: the number of curls per segment comes from a reference outline (the
 * stand), so a curl stretches with the skin instead of sliding. The curl
 * size follows the body part (small on the tail and the lower legs).
 * Pads standing on the floor stay flat.
 *
 * Styles:
 *   locken   small round curls (as Lenny's head on wuffwerker.de),
 *   straehnen  pointed tufts leaning in the direction the hair grows
 *              (back and down), irregular in length.
 */
import { flaeche } from './formen.js';

const r1 = v => Math.round(v * 10) / 10;
const STEPS = 12;
const SOHLE = 4;
/** Deterministic 0…1 per curl (same curl, same value in every frame). */
const zufall = i => { const x = Math.sin(i * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };

/** Points of one segment (from its start point), with arc lengths. */
function segmentPoints(from, [op, ...a]) {
  if (op === 'L') return [from, { x: a[0], y: a[1] }];
  const pts = [from];
  for (let i = 1; i <= STEPS; i++) {
    const t = i / STEPS, q = 1 - t;
    pts.push({
      x: q * q * q * from.x + 3 * q * q * t * a[0] + 3 * q * t * t * a[2] + t * t * t * a[4],
      y: q * q * q * from.y + 3 * q * q * t * a[1] + 3 * q * t * t * a[3] + t * t * t * a[5],
    });
  }
  return pts;
}

/** Segments of a contour: [{pts, len, index}] (M starts, Z closes). */
function segments(cmds) {
  const out = [];
  let from, start;
  cmds.forEach((c, index) => {
    if (c[0] === 'M') { from = start = { x: c[1], y: c[2] }; return; }
    if (c[0] === 'Z') {
      if (Math.hypot(from.x - start.x, from.y - start.y) > .5) out.push(seg([from, start], index));
      return;
    }
    const pts = segmentPoints(from, c);
    out.push(seg(pts, index));
    from = pts[pts.length - 1];
  });
  return out;
}
function seg(pts, index) {
  const acc = [0];
  for (let i = 1; i < pts.length; i++) acc.push(acc[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y));
  return { pts, acc, len: acc[acc.length - 1], index };
}
/** Point at arc fraction f (0…1) of a segment. */
function at({ pts, acc, len }, f) {
  const d = f * len;
  let i = 1;
  while (i < acc.length - 1 && acc[i] < d) i++;
  const k = (d - acc[i - 1]) / ((acc[i] - acc[i - 1]) || 1);
  return { x: pts[i - 1].x + (pts[i].x - pts[i - 1].x) * k, y: pts[i - 1].y + (pts[i].y - pts[i - 1].y) * k };
}

/** Layout of the curls from the reference outline: per segment how many
 * curls, how big, or flat (on the floor). `groesse(segment)` → spacing in px
 * (0 = flat). Cached per reference. */
const LAYOUTS = new WeakMap();
export function fellLayout(ref, groesse) {
  let l = LAYOUTS.get(ref);
  if (l) return l;
  l = segments(ref).map(s => {
    const mitte = at(s, .5);
    const g = groesse({ index: s.index, mitte, start: s.pts[0], ende: s.pts[s.pts.length - 1] });
    return g > 0 ? Math.max(1, Math.round(s.len / g)) : 0;
  });
  LAYOUTS.set(ref, l);
  return l;
}

/** Skin does not crease into a point: sharp inward corners of the skinned
 * outline (flank fold, tail root, folded hind leg) are pulled towards the
 * line between their neighbours, a few times, so the coat bridges the fold
 * like skin over a gap (Patrick 14.12.2026). Convex parts stay as they are. */
export function straffen(anker, sign, { runden = 6, grenze = .2 } = {}) {
  let a = anker.map(x => ({ ...x }));
  const n = a.length;
  for (let r = 0; r < runden; r++) {
    const neu = a.map((q, i) => {
      if (q.flach) return q;
      const p = a[(i - 1 + n) % n].p, c = a[(i + 1) % n].p;
      const ux = q.p.x - p.x, uy = q.p.y - p.y, vx = c.x - q.p.x, vy = c.y - q.p.y;
      const lu = Math.hypot(ux, uy) || 1, lv = Math.hypot(vx, vy) || 1;
      const knick = (ux * vy - uy * vx) / (lu * lv) * sign; // < 0: inward corner
      if (knick > -grenze) return q;
      const m = { x: (p.x + c.x) / 2, y: (p.y + c.y) / 2 };
      return { ...q, p: { x: q.p.x + (m.x - q.p.x) * .6, y: q.p.y + (m.y - q.p.y) * .6 } };
    });
    a = neu;
  }
  return a;
}

/** Coat outline as SVG path data. `layout` from fellLayout (same command
 * structure as `cmds`). Curls bulge outwards in either winding direction. */
const clamp01 = v => Math.max(0, Math.min(1, v));

export function fellKante(cmds, layout, { stil = 'locken', richtung = [-1, .6], boden } = {}) {
  const segs = segments(cmds);
  // anchors: [point, isCurlStart] – flat segments contribute their corners only
  let anker = [];
  segs.forEach((s, i) => {
    const n = layout[i] ?? 1;
    // a sole follows its own curve (rounded at heel and toes, Patrick
    // 15.12.2026: "wie Hufen"), so it gets a few points instead of a chord
    if (!n) { for (let k = 0; k < SOHLE; k++) anker.push({ p: at(s, k / SOHLE), flach: true }); return; }
    for (let k = 0; k < n; k++) anker.push({ p: at(s, k / n), flach: false, id: s.index * 31 + k });
  });
  // Lying on the floor: no curls below the floor, the coat lies flat on it.
  if (Number.isFinite(boden)) {
    anker = anker.map(a => ({ ...a, p: { x: a.p.x, y: Math.min(a.p.y, boden) } }));
  }
  // counter-clockwise input: curls bulge to the other side
  const sign = flaeche(anker.map(a => [a.p.x, a.p.y])) < 0 ? -1 : 1;
  anker = straffen(anker, sign);
  const [hx, hy] = richtung, hl = Math.hypot(hx, hy);
  let d = `M${r1(anker[0].p.x)} ${r1(anker[0].p.y)}`;
  for (let i = 0; i < anker.length; i++) {
    const a = anker[i], b = anker[(i + 1) % anker.length];
    const dx = b.p.x - a.p.x, dy = b.p.y - a.p.y, len = Math.hypot(dx, dy);
    // (very short curls stay arcs too, so frames keep the same commands)
    // Flat segments are the soles. On the floor they stay straight; a lifted
    // paw gets a rounded sole (Patrick 15.12.2026: lifted hind paws looked
    // flat and angular). Always an arc, so frames keep the same commands.
    if (a.flach) {
      const hoch = Number.isFinite(boden) ? boden - Math.max(a.p.y, b.p.y) : 0;
      const sag = Math.min(len * .25, 5) * clamp01((hoch - 1) / 10);
      const r = sag > .05 ? Math.min(len * 50, (len * len / 4 + sag * sag) / (2 * sag)) : len * 50;
      d += `A${r1(r)} ${r1(r)} 0 0 ${sign > 0 ? 1 : 0} ${r1(b.p.x)} ${r1(b.p.y)}`;
      continue;
    }
    // On the floor: the curl would bulge into the ground, so it lies flat
    // (still an arc, nearly straight, so the path keeps its commands).
    const unten = -dx / len * sign > .5; // outward normal points down
    if (Number.isFinite(boden) && unten && Math.max(a.p.y, b.p.y) >= boden - len * .6) {
      const r = r1(len * 50);
      d += `A${r} ${r} 0 0 ${sign > 0 ? 1 : 0} ${r1(b.p.x)} ${r1(b.p.y)}`;
      continue;
    }
    if (stil === 'locken') {
      const r = r1(len * (.6 + .12 * zufall(a.id)));
      d += `A${r} ${r} 0 0 ${sign > 0 ? 1 : 0} ${r1(b.p.x)} ${r1(b.p.y)}`;
      continue;
    }
    // tuft: tip outside the edge, leaning with the hair, bent like a hair
    const tx = dx / len, ty = dy / len, nx = ty * sign, ny = -tx * sign; // outward normal
    const lehne = (tx * hx + ty * hy) / hl; // > 0: hair runs towards b
    const h = len * (.35 + .3 * zufall(a.id));
    const f = .5 + .45 * lehne;
    const tip = { x: a.p.x + dx * f + nx * h + tx * len * .5 * lehne, y: a.p.y + dy * f + ny * h + ty * len * .5 * lehne };
    const c1 = { x: a.p.x + nx * h * .55 + dx * .1, y: a.p.y + ny * h * .55 + dy * .1 };
    const c2 = { x: b.p.x + nx * h * .35 - dx * .05, y: b.p.y + ny * h * .35 - dy * .05 };
    d += `Q${r1(c1.x)} ${r1(c1.y)} ${r1(tip.x)} ${r1(tip.y)}Q${r1(c2.x)} ${r1(c2.y)} ${r1(b.p.x)} ${r1(b.p.y)}`;
  }
  return d + 'Z';
}
