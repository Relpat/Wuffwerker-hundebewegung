/** Leap out of sit or down, computed from forces (Kraft-Rumpf, K5;
 * Patrick 15.12.2026: "Absprung aus Kraft rechnen").
 *
 * The trunk is one rigid body from the hip to the shoulder blade with the
 * Kraft-Rumpf's weight shares (40 % over the hips, 60 % over the shoulders).
 * Nothing sets its path. It moves only by
 *
 *   - gravity,
 *   - the ground forces of the paws on the floor: both hind paws until the
 *     hind legs are straight, the forepaws as long as the pose has them on
 *     the floor. A paw only pushes (never pulls), at most MAX_KRAFT body
 *     weights, and sideways at most μ times its push (else it slips).
 *
 * How hard and in which direction the legs push is what the muscles want:
 * they aim at the leap of the approved pose (ABSPRUNG, its clock), like a
 * dog that knows where it wants to go (a tracking controller: spring and
 * damper towards the pose's trunk). Where the pose asks for more than paws
 * can give (pull, slip, too strong), the body goes its own way. With only
 * the hind paws down the push leans so that the trunk turns as in the pose;
 * the body's forward path then follows from that push.
 *
 * This part ends when the forepaws leave the floor: the run takes over
 * (simulation.js), the Kraft-Rumpf carries the body on with the speed and
 * spin these forces gave it, the hind paws push on until their legs are
 * straight, the forepaws swing out and land where the body will be.
 * (`abflug`: the hind legs got straight first.)
 *
 * Coordinates: px in the pose frame, y down, as everywhere in the rig.
 */
import { G, VORN_ANTEIL, MU, MAX_KRAFT } from './kraftrumpf.js';

/** Muscles towards the pose: spring (1/s²) and damping (1/s) for the
 * position of the trunk, the same for its turn. */
export const ZIEL_FEDER = 160, ZIEL_DAEMPFUNG = 24;
/** The forepaws stay on the floor while the trunk still has to turn by
 * more than this (rad) to reach the pose's end; the hind paws alone cannot
 * turn it without throwing it forward or spinning it (K5 finding). */
export const NICK_REST = 0;
/** A paw leaves the floor this many px before its leg is straight (the
 * forelegs earlier: the IK cannot keep a fully straight carpus on its spot). */
export const ABFLUG_RAND = 4, VORN_RAND = 14;
const H_MAX = 1 / 480;

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const winkel = (H, V) => Math.atan2(V.y - H.y, V.x - H.x);

/**
 * `ziel(t)`: the pose's trunk at its clock t (0…1): { hip, scapula, vorn }
 * (pose frame; vorn = the near forepaw while the pose has it on the floor, else null). `dauer`:
 * seconds of the pose clock. `hinten`, `vorn`: the paws on the floor at the
 * start ({x, y}; near and far stand together). `reichweite` {vorn, hinten}:
 * straight leg, pivot to paw (px).
 */
export function absprungPhysik({ ziel, dauer, hinten, vorn, reichweite }) {
  const mH = 1 - VORN_ANTEIL, mV = VORN_ANTEIL;
  const A = ziel(0);
  const d = Math.hypot(A.scapula.x - A.hip.x, A.scapula.y - A.hip.y);
  const I = mH * (mV * d) ** 2 + mV * (mH * d) ** 2;
  const S = { cx: mH * A.hip.x + mV * A.scapula.x, cy: mH * A.hip.y + mV * A.scapula.y, vx: 0, vy: 0, phi: winkel(A.hip, A.scapula), w: 0 };
  const phiEnde = winkel(ziel(1).hip, ziel(1).scapula);
  let zeit = 0, ende = false, vornAm = !!vorn, abflug = false, kraefte = { hinten: null, vorn: null };

  const punkte = s => {
    const ex = Math.cos(s.phi), ey = Math.sin(s.phi);
    const H = { x: s.cx - mV * d * ex, y: s.cy - mV * d * ey }, V = { x: s.cx + mH * d * ex, y: s.cy + mH * d * ey };
    const vel = P => ({ x: s.vx - s.w * (P.y - s.cy), y: s.vy + s.w * (P.x - s.cx) });
    return { H, V, vH: vel(H), vV: vel(V) };
  };
  // the pose's trunk as a rigid body (centre, turn) and its speeds
  const soll = t => { const z = ziel(clamp(t, 0, 1)); return { cx: mH * z.hip.x + mV * z.scapula.x, cy: mH * z.hip.y + mV * z.scapula.y, phi: winkel(z.hip, z.scapula), vorn: z.vorn }; };
  let vornP = vorn;
  const dphi = (p, q) => Math.atan2(Math.sin(q - p), Math.cos(q - p));
  const ableitung = t => {
    const e = .004, a = soll(t - e), b = soll(t), c = soll(t + e), k = 1 / (e * dauer);
    return {
      ...b,
      vx: (c.cx - a.cx) * k / 2, vy: (c.cy - a.cy) * k / 2, w: dphi(a.phi, c.phi) * k / 2,
      ax: (c.cx - 2 * b.cx + a.cx) * k * k, ay: (c.cy - 2 * b.cy + a.cy) * k * k, al: (dphi(b.phi, c.phi) - dphi(a.phi, b.phi)) * k * k,
    };
  };

  /** Ground forces (per unit body mass) for the pose at clock t. */
  function kraft(s, t) {
    const { H, V } = punkte(s), z = ableitung(t);
    // what the muscles want: the pose's acceleration plus the way back to it
    const ax = z.ax + ZIEL_FEDER * (z.cx - s.cx) + ZIEL_DAEMPFUNG * (z.vx - s.vx);
    const ay = z.ay + ZIEL_FEDER * (z.cy - s.cy) + ZIEL_DAEMPFUNG * (z.vy - s.vy);
    const T = I * (z.al + ZIEL_FEDER * dphi(s.phi, z.phi) + ZIEL_DAEMPFUNG * (z.w - s.w));
    // the ground has to give F = m (a − g)
    const Fx = ax, Fy = ay - G;
    const hx = H.x - s.cx, hy = H.y - s.cy, vx = V.x - s.cx, vy = V.y - s.cy;
    const h = { x: 0, y: 0 };
    let v = null;
    if (vornAm) {
      // both ends on the floor: the hind paws take the forward push, the
      // weight is shared so that the trunk turns as wished
      // T = hx·fh − hy·Fx + vx·(Fy − fh)
      const nenner = hx - vx;
      const fh = Math.abs(nenner) > 1 ? (T + hy * Fx - vx * Fy) / nenner : Fy * mH;
      h.x = Fx; h.y = Math.min(0, fh); v = { x: 0, y: Math.min(0, Fy - fh) };
    } else {
      // hind paws alone: they lift as wished and aim the push at the centre
      // of mass (Walter & Carrier 2007), so the trunk keeps its spin; the
      // forward push follows from that lean
      h.y = Math.min(0, Fy);
      h.x = Math.abs(hy) > 5 ? hx * h.y / hy : 0;
    }
    // a paw pushes, never pulls; friction; strongest push
    const grenze = f => {
      f.x = clamp(f.x, MU * f.y, -MU * f.y);
      const n = Math.hypot(f.x, f.y), cap = MAX_KRAFT * G;
      if (n > cap) { f.x *= cap / n; f.y *= cap / n; }
      return f;
    };
    grenze(h); if (v) grenze(v);
    let fx = h.x, fy = G + h.y, tq = hx * h.y - hy * h.x;
    if (v) { fx += v.x; fy += v.y; tq += vx * v.y - vy * v.x; }
    return { fx, fy, tq, h, v, vorn: z.vorn };
  }

  /** Advances the body by dt. Returns false once the hind paws have left. */
  function schritt(dt) {
    if (abflug || ende) return false;
    const n = Math.max(1, Math.ceil(dt / H_MAX)), h = dt / n;
    for (let i = 0; i < n; i++) {
      zeit += h;
      const t = zeit / dauer;
      const F = kraft(S, t);
      S.vx += F.fx * h; S.vy += F.fy * h; S.w += F.tq / I * h;
      S.cx += S.vx * h; S.cy += S.vy * h; S.phi += S.w * h;
      kraefte = { hinten: F.h, vorn: F.v };
      const { H, V } = punkte(S);
      // the forepaws leave the floor when the pose lifts them and the trunk
      // has (nearly) turned as far as it will, or when the leg is straight
      // (on the floor they go where the pose steps them: lying forearms walk out)
      if (F.vorn) vornP = F.vorn;
      if (vornAm && ((!F.vorn && Math.abs(dphi(S.phi, phiEnde)) < NICK_REST) || Math.hypot(V.x - vornP.x, V.y - vornP.y) >= reichweite.vorn - VORN_RAND)) vornAm = false;
      if (Math.hypot(H.x - hinten.x, H.y - hinten.y) >= reichweite.hinten - ABFLUG_RAND) { abflug = true; break; }
      // (the pose is over with all paws still down: the run takes over)
      if (t >= 1) { ende = true; break; }
    }
    return !abflug && !ende;
  }

  return {
    schritt,
    get zeit() { return zeit; },
    /** Clock of the pose (0…1). */
    get t() { return clamp(zeit / dauer, 0, 1); },
    get abflug() { return abflug; },
    /** The pose's clock has run out. */
    get ende() { return ende; },
    get vornAm() { return vornAm; },
    /** Where the forepaws stand (pose frame). */
    get vornPfote() { return vornP; },
    get kraefte() { return kraefte; },
    /** Hip and scapula (pose frame), their velocities (px/s), turn and spin. */
    get zustand() { return { ...punkte(S), phi: S.phi, w: S.w, vx: S.vx, vy: S.vy, d }; },
  };
}
