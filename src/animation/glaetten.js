/** Smooth hand-overs (Patrick 15.12.2026: "jede Bewegung muss von irgendwo
 * aus starten und losgehen, nicht von jetzt auf gleich eine Beschleunigung").
 *
 * The movement parts (gaits, poses, leap, transitions) each run smoothly on
 * their own; where one hands over to the next, a joint can change its speed
 * from one frame to the next. Muscles cannot do that. This layer watches
 * every joint in the world: when one accelerates harder than a muscle could
 * (RUCK_MAX; paws in their swing are left out of that check, their own
 * path accelerates hard by design), the displayed joints stop following the movement rigidly and
 * follow it like a critically damped spring instead (position AND speed carry
 * on, no overshoot), until they have caught up. Paws on the floor are never
 * moved (they stick); everything above them catches up within ~0,2 s.
 *
 * glaetter() → { anwenden(pose, dt) → pose }
 */

import { BEIN } from './posenfolge.js';
import { BONES, FAR_BONES } from '../skeleton/stand.js';
import { BODEN_Y } from '../poses/generator.js';

const BEINGLIED = new Set(Object.values(BEIN).flatMap(b => b.kette.slice(1)));

/** Largest acceleration a joint may have without smoothing, px/s²
 * (≈ 8 px change of speed per frame at 60 frames/s; the steady gaits reach
 * 24 000 at the swinging carpus). */
export const RUCK_MAX = 30000;
const SCHNITT = 80;          // px in one frame: a cut (start, teleport), no smoothing


/** Acceleration the hand-over itself may use, px/s² (sets its duration). */
export const UEBERGANG_BESCHL = 12000;

export function glaetter({ ruckMax = RUCK_MAX, beschl = UEBERGANG_BESCHL } = {}) {
  let R1 = null, R2 = null;   // raw world positions of the last two frames
  let dt1 = 0;                // length of the step before this one (s): steps may differ
  let D1 = null, D2 = null;   // displayed world positions of the last two frames
  // running hand-over: offsets O (displayed − raw) fading out as a Hermite
  // curve that starts with the gap in position AND speed and ends at rest
  let ueb = null;             // { O0, V0, T, t, offen: speed gap still to measure, Valt }

  function anwenden(pose, dt) {
    const wx = pose.welt?.x ?? 0;
    const R = {};
    for (const [n, j] of Object.entries(pose.joints)) if (j && Number.isFinite(j.x) && n !== 'scapulaGleit') R[n] = { x: j.x + wx, y: j.y };
    const merke = aus => {
      R2 = R1; R1 = R; D2 = D1; D1 = {}; dt1 = dt;
      for (const [n, j] of Object.entries(aus.joints)) if (R[n]) D1[n] = { x: j.x + wx, y: j.y };
      return aus;
    };
    if (!(dt > 0) || !R1) return merke(pose);
    // a cut (first frame, jump of the whole dog): start over
    if (Object.keys(R).some(n => R1[n] && Math.hypot(R[n].x - R1[n].x, R[n].y - R1[n].y) > SCHNITT)) { ueb = null; merke(pose); R2 = null; D2 = null; return pose; }
    if (R2 && D2 && dt1 > 0) {
      let a = 0;
      // speeds over each step's own length (the page steps unevenly: a tiny
      // rest step made the dog fly off, Patrick 15.12.2026)
      const h = (dt + dt1) / 2;
      for (const n in R) if (R1[n] && R2[n] && !BEINGLIED.has(n)) a = Math.max(a, Math.hypot((R[n].x - R1[n].x) / dt - (R1[n].x - R2[n].x) / dt1, (R[n].y - R1[n].y) / dt - (R1[n].y - R2[n].y) / dt1) / h);
      if (a > ruckMax) {
        // this frame: carry on as shown so far (also out of a running
        // hand-over); the new speed is measured next frame
        const O0 = {}, Valt = {};
        for (const n in R) {
          const p1 = D1[n] ?? R1[n] ?? R[n], p2 = D2[n] ?? R2[n] ?? p1;
          Valt[n] = { x: (p1.x - p2.x) / dt1, y: (p1.y - p2.y) / dt1 };
          O0[n] = BEINGLIED.has(n) ? { x: 0, y: 0 } : { x: p1.x + Valt[n].x * dt - R[n].x, y: p1.y + Valt[n].y * dt - R[n].y };
        }
        ueb = { O0, Valt, offen: true, t: 0, T: 0 };
        return merke(versetzt(pose, wx, O0));
      }
    }
    let aus = pose;
    if (ueb) {
      if (ueb.offen) {
        // speed gap = old speed − new speed of the movement; duration from the
        // larger of position and speed gap at the allowed acceleration
        ueb.V0 = {};
        let T = .12;
        for (const n in R) {
          const vn = R1[n] ? { x: (R[n].x - R1[n].x) / dt, y: (R[n].y - R1[n].y) / dt } : { x: 0, y: 0 };
          ueb.V0[n] = BEINGLIED.has(n) ? { x: 0, y: 0 } : { x: ueb.Valt[n].x - vn.x, y: ueb.Valt[n].y - vn.y };
          T = Math.max(T, 4 * Math.hypot(ueb.V0[n].x, ueb.V0[n].y) / beschl, Math.sqrt(6 * Math.hypot(ueb.O0[n].x, ueb.O0[n].y) / beschl));
        }
        ueb.T = Math.min(T, .6); ueb.offen = false;
        // the offset already moved on by one frame with the old speed gap
        for (const n in R) ueb.O0[n] = { x: ueb.O0[n].x + ueb.V0[n].x * dt, y: ueb.O0[n].y + ueb.V0[n].y * dt };
      } else ueb.t += dt;
      const s = Math.min(1, ueb.t / ueb.T), h00 = 2 * s ** 3 - 3 * s * s + 1, h10 = (s ** 3 - 2 * s * s + s) * ueb.T;
      const O = {};
      for (const n in R) {
        const o = ueb.O0[n] ?? { x: 0, y: 0 }, v = ueb.V0[n] ?? { x: 0, y: 0 };
        O[n] = BEINGLIED.has(n) ? { x: 0, y: 0 } : { x: o.x * h00 + v.x * h10, y: o.y * h00 + v.y * h10 };
      }
      aus = versetzt(pose, wx, O);
      if (s >= 1) ueb = null;
    }
    return merke(aus);
  }

  return { anwenden };
}

/** Applies the hand-over offsets O (px) to trunk, neck and tail. A leg is
 * carried along by its pivot (shoulder blade, hip): fully at the top, fading
 * to the paw, which moves with it only as far as it is off the floor
 * (a standing paw stays exactly where it is; bones stretch by at most the
 * offset for the short time of the hand-over). */
function versetzt(pose, wx, O) {
  const J = { ...pose.joints };
  for (const [n, o] of Object.entries(O)) if (J[n] && !BEINGLIED.has(n) && (o.x || o.y)) J[n] = { x: J[n].x + o.x, y: J[n].y + o.y };
  // bones keep their length (Patrick 15.12.2026: skin like rubber otherwise)
  knochenTreu(J, pose.joints, { beine: false });
  for (const d of Object.values(BEIN)) { const k = d.kette[0]; if (J[k]) O = { ...O, [k]: { x: J[k].x - pose.joints[k].x, y: J[k].y - pose.joints[k].y } }; }
  for (const d of Object.values(BEIN)) {
    const k = d.kette, op = O[k[0]];
    if (!op || !(op.x || op.y) || !J[d.pfote]) continue;
    const frei = Math.max(0, Math.min(1, (BODEN_Y - 9 - J[d.pfote].y) / 15));
    const ip = k.indexOf(d.pfote);
    for (let i = 1; i < k.length; i++) {
      const g = i >= ip ? frei : 1 - (1 - frei) * i / ip;
      J[k[i]] = { x: J[k[i]].x + op.x * g, y: J[k[i]].y + op.y * g };
    }
  }
  return { ...pose, joints: J };
}

const KINDER = (() => { const k = {}; for (const [a, b] of [...BONES, ...FAR_BONES]) (k[a] ||= []).push(b); return k; })();
const WURZELN = (() => { const e = new Set([...BONES, ...FAR_BONES].map(b => b[1])); return [...new Set([...BONES, ...FAR_BONES].map(b => b[0]))].filter(n => !e.has(n)); })();

/** Rebuilds trunk, neck and tail from the roots so that every bone has its
 * length from `roh` again; directions come from the moved joints `J`.
 * Leg joints below the pivots are left alone (they follow their pivot).
 * Changes `J` in place. */
export function knochenTreu(J, roh, { beine = true } = {}) {
  const vorher = Object.fromEntries(Object.values(BEIN).map(d => [d.kette[0], J[d.kette[0]] && { ...J[d.kette[0]] }]));
  const besuch = n => {
    for (const c of KINDER[n] || []) {
      if (BEINGLIED.has(c) || !J[c] || !roh[c] || !J[n] || !roh[n]) continue;
      const L = Math.hypot(roh[c].x - roh[n].x, roh[c].y - roh[n].y);
      const dx = J[c].x - J[n].x, dy = J[c].y - J[n].y, l = Math.hypot(dx, dy) || 1;
      J[c] = { x: J[n].x + dx / l * L, y: J[n].y + dy / l * L };
      besuch(c);
    }
  };
  for (const r of WURZELN) besuch(r);
  // the legs hang on their pivots: moved along with them
  if (beine) for (const d of Object.values(BEIN)) {
    const a = vorher[d.kette[0]], b = J[d.kette[0]];
    if (!a || !b || (a.x === b.x && a.y === b.y)) continue;
    // as in versetzt: a standing paw stays, the leg above it bends along
    const k = d.kette, ip = k.indexOf(d.pfote), frei = J[d.pfote] ? Math.max(0, Math.min(1, (BODEN_Y - 9 - J[d.pfote].y) / 15)) : 1;
    for (let i = 1; i < k.length; i++) if (J[k[i]]) {
      const g = i >= ip ? frei : 1 - (1 - frei) * i / ip;
      J[k[i]] = { x: J[k[i]].x + (b.x - a.x) * g, y: J[k[i]].y + (b.y - a.y) * g };
    }
  }
  return J;
}

/** Skin corrections (pose-space folds, see animated-contour.js) change
 * with the movement: at a hand-over (pose → gait, gait → pose, end of a
 * pose blend) one set ends and another begins in a single frame, and the
 * skin jumped in or out (Patrick 15.12.2026: "wie Gummi"). When the weight
 * of any correction jumps by more than HAUT_SPRUNG, the corrections shown
 * last frame cross-fade into the new ones over HAUT_ZEIT seconds; a fixed
 * point among the old ones moves with the joint next to it. */
export const HAUT_ZEIT = .25, HAUT_SPRUNG = .08;
export function hautGlaetter() {
  let alt = [], altGewicht = null, altJ = null, alte = null, g = 1;
  const schluessel = c => c.point ? `${c.cmd}@p` : `${c.cmd}:${c.from ?? ''}:${c.to ?? ''}:${c.t ?? ''}:${c.dy ?? 0}`;
  const gewichte = list => {
    const m = new Map();
    for (const c of list) m.set(schluessel(c), (m.get(schluessel(c)) || 0) + (c.weight ?? 1));
    return m;
  };
  const naechster = (J, q) => {
    let best = null, bd = Infinity;
    for (const [n, j] of Object.entries(J)) if (j && Number.isFinite(j.x)) { const d = Math.hypot(j.x - q.x, j.y - q.y); if (d < bd) { bd = d; best = n; } }
    return best;
  };
  // old corrections follow the skeleton: fixed points move with their joint
  const mitziehen = (list, J) => list.map(c => {
    if (!c.point || !altJ) return c;
    const n = naechster(altJ, c.point);
    return n && J[n] ? { ...c, point: { x: c.point.x + J[n].x - altJ[n].x, y: c.point.y + J[n].y - altJ[n].y } } : c;
  });
  return {
    anwenden(p, dt) {
      const J = p.joints, neu = p.correctives || [], gw = gewichte(neu);
      if (alte) alte = mitziehen(alte, J);
      if (altGewicht) {
        let sprung = false;
        for (const k of new Set([...gw.keys(), ...altGewicht.keys()])) if (Math.abs((gw.get(k) || 0) - (altGewicht.get(k) || 0)) > HAUT_SPRUNG) { sprung = true; break; }
        // start (again) from what was shown last frame
        if (sprung) { alte = mitziehen(alt, J); g = 0; }
      }
      altGewicht = gw;
      g = Math.min(1, g + dt / HAUT_ZEIT);
      if (g >= 1) alte = null;
      const e = g * g * (3 - 2 * g);
      const out = alte ? [...alte.map(c => ({ ...c, weight: (c.weight ?? 1) * (1 - e) })), ...neu.map(c => ({ ...c, weight: (c.weight ?? 1) * e }))].filter(c => c.weight > 1e-3) : neu;
      alt = out;
      altJ = Object.fromEntries(Object.entries(J).map(([n, q]) => [n, q && Number.isFinite(q.x) ? { x: q.x, y: q.y } : q]));
      return out.length ? { ...p, correctives: out } : p;
    },
  };
}
