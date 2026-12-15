/** Spring layer (Patrick 15.12.2026: "Federn für Rute, Hals, Kopf").
 *
 * The movement itself (gaits, poses, transitions) is unchanged. On top, the
 * loose parts that hang on the body follow it with inertia instead of
 * sticking to it rigidly: every point of the tail and the neck is a small
 * mass in the world, pulled by a damped spring to where the movement puts
 * it, and held on its bone (lengths never change). When the body brakes, the
 * tail swings on and comes back; when it leaps, the head stays behind for a
 * moment. Legs and spine get no springs (paws stick, muscles hold the back).
 *
 * The ears are drawn by the head (lennyKopf): they get one angle, an extra
 * swing driven by the acceleration of the head (+ = back).
 *
 * federSchicht() → { anwenden(pose, dt) → pose with sprung joints and welt.ohr }
 */

/** Per chain: the points (first = anchor, follows exactly), stiffness k in
 * 1/s² per moving point (smaller = softer, lags more) and damping ratio zeta
 * (1 = no overshoot, below 1 = a little swing back). Estimates, tuned by eye. */
export const FEDERN = Object.freeze({
  rute: { kette: ['tailRoot', 'tail1', 'tail2', 'tail3', 'tail4', 'tail5', 'tailTip'], k: [420, 300, 220, 160, 120, 95], zeta: .5, maxGrad: 35 },
  hals: { kette: ['withers', 'neckBase', 'neckMid', 'occiput'], k: [900, 650, 480], zeta: .75, maxGrad: 14, mit: ['nose', 'jaw', 'chin'] },
});
/** Ears: stiffness, damping, swing per acceleration (deg per px/s²), limit. */
export const OHR = Object.freeze({ k: 160, zeta: .45, proBeschl: .012, maxGrad: 22 });
/** A target that jumps further than this (px) in one step is a cut: no swing. */
const SPRUNG = 60;

const winkel = (a, b) => Math.atan2(b.y - a.y, b.x - a.x);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
const dreh = (p, um, w) => {
  const c = Math.cos(w), s = Math.sin(w), x = p.x - um.x, y = p.y - um.y;
  return { x: um.x + c * x - s * y, y: um.y + s * x + c * y };
};

export function federSchicht({ federn = FEDERN, ohr = OHR } = {}) {
  let zustand = null;           // { chain: [{x, y, vx, vy}] } in the world
  let ohrW = 0, ohrV = 0, kopfV = null, kopfP = null;

  function anwenden(pose, dt) {
    const wx = pose.welt?.x ?? 0;
    const J = pose.joints;
    const ziel = n => ({ x: J[n].x + wx, y: J[n].y });
    const neu = { ...J };
    const start = !zustand || !(dt > 0);
    if (start) zustand = {};
    for (const [name, f] of Object.entries(federn)) {
      if (!f.kette.every(n => J[n])) continue;
      const Z = f.kette.map(ziel);
      let S = zustand[name];
      if (start || !S || f.kette.some((n, i) => Math.hypot(Z[i].x - S[i].zx, Z[i].y - S[i].zy) > SPRUNG)) {
        S = zustand[name] = Z.map(z => ({ x: z.x, y: z.y, vx: 0, vy: 0, zx: z.x, zy: z.y }));
      }
      Object.assign(S[0], { x: Z[0].x, y: Z[0].y, zx: Z[0].x, zy: Z[0].y });
      for (let i = 1; i < Z.length; i++) {
        const s = S[i], k = f.k[i - 1], c = 2 * f.zeta * Math.sqrt(k);
        if (dt > 0) {
          // damping against the target's own speed: moving evenly, the part
          // is exactly in place; only changes of speed make it lag or swing
          const zvx = (Z[i].x - s.zx) / dt, zvy = (Z[i].y - s.zy) / dt;
          s.vx += (k * (Z[i].x - s.x) + c * (zvx - s.vx)) * dt;
          s.vy += (k * (Z[i].y - s.y) + c * (zvy - s.vy)) * dt;
          s.x += s.vx * dt; s.y += s.vy * dt;
        }
        // keep the bone: length as in the movement, direction within maxGrad of it
        const L = Math.hypot(Z[i].x - Z[i - 1].x, Z[i].y - Z[i - 1].y);
        const wz = winkel(Z[i - 1], Z[i]);
        const w = wz + clamp(wrap(winkel(S[i - 1], s) - wz), -f.maxGrad * Math.PI / 180, f.maxGrad * Math.PI / 180);
        const x = S[i - 1].x + Math.cos(w) * L, y = S[i - 1].y + Math.sin(w) * L;
        s.x = x; s.y = y; s.zx = Z[i].x; s.zy = Z[i].y;
      }
      f.kette.forEach((n, i) => { if (i) neu[n] = { x: S[i].x - wx, y: S[i].y }; });
      // the head follows the last neck bone: turned and moved with it
      if (f.mit) {
        const n = f.kette.length, a = Z[n - 2], b = Z[n - 1];
        const d = wrap(winkel(S[n - 2], S[n - 1]) - winkel(a, b));
        for (const m of f.mit) {
          if (!J[m]) continue;
          const q = dreh(ziel(m), b, d);
          neu[m] = { x: q.x + S[n - 1].x - b.x - wx, y: q.y + S[n - 1].y - b.y };
        }
      }
    }
    // ears: driven by the head's acceleration (forward → back)
    let ohrGrad = 0;
    if (J.occiput) {
      const p = { x: J.occiput.x + wx, y: J.occiput.y };
      if (start || !kopfP || Math.hypot(p.x - kopfP.x, p.y - kopfP.y) > SPRUNG) { kopfP = p; kopfV = { x: 0, y: 0 }; ohrW = 0; ohrV = 0; }
      else if (dt > 0) {
        const v = { x: (p.x - kopfP.x) / dt, y: (p.y - kopfP.y) / dt };
        const ax = (v.x - kopfV.x) / dt, ay = (v.y - kopfV.y) / dt;
        const c = 2 * ohr.zeta * Math.sqrt(ohr.k);
        // forward acceleration swings the ear back, a drop (ay > 0) lifts it a little
        ohrV += (-ohr.k * ohrW - c * ohrV + ohr.k * ohr.proBeschl * clamp(ax - .5 * ay, -4000, 4000)) * dt;
        ohrW = clamp(ohrW + ohrV * dt, -ohr.maxGrad, ohr.maxGrad);
        kopfV = v; kopfP = p;
      }
      ohrGrad = ohrW;
    }
    return { ...pose, joints: neu, welt: { ...(pose.welt || {}), ohr: ohrGrad } };
  }

  return { anwenden, zuruecksetzen: () => { zustand = null; kopfP = null; } };
}
