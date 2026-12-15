/** Force-driven trunk ("Kraft-Rumpf", Patrick 15.12.2026: "die Beine stoßen
 * sich ab und dadurch ergeben sich alle anderen Bewegungen am Körper,
 * inklusive Geschwindigkeit").
 *
 * The trunk is one rigid 2D body with mass: world x, height z and pitch θ
 * (y points down, z > 0 = lower than in the stand, θ > 0 = front lower).
 * Nothing sets its position. Only two things move it:
 *
 *   - gravity,
 *   - the ground forces of the paws that stand on the floor.
 *
 * Each standing leg pushes along the line from its paw to its pivot
 * (shoulder blade or hip) and may add a horizontal push or brake (hip and
 * shoulder muscles), limited by friction (μ). A paw in the air pushes
 * nothing, so in a flight phase the body falls with g.
 *
 * How hard a leg pushes is the "Abstoß":
 *   - a half-sine over its time on the floor (ground reaction force of a
 *     running animal), sized so that over the stride the legs of each end
 *     carry its share of the weight; with a short time on the floor the push
 *     is strong and the body flies,
 *   - plus a muscle reflex that holds the pivot near its stand height
 *     (spring + damper on the leg's pivot).
 * The horizontal push brings the body to the wished speed (vSoll); paws are
 * set ahead of the body by the Raibert rule (simulation.js), so speed,
 * height, bobbing and pitch all come out of the forces.
 *
 *   const R = kraftRumpf();
 *   R.schritt(dt, beine, { vSoll, zSoll, duty, k });
 */

/** px per metre and gravity in px/s² (45 cm withers = 278 px). */
export const PX_PRO_M = 278 / .45;
export const G = 9.81 * PX_PRO_M;
/** Pivot x of hip and shoulder blade in the stand frame. */
export const HUEFTE_X = 350, SCHULTER_X = 548;
/** Centre of mass in the stand frame: 60:40 between the stand paws, at
 * about the height of the chest. */
export const SCHWERPUNKT = Object.freeze({ x: .6 * 563.5 + .4 * 351.5, y: 260 });
/** Weight share of the front end (dogs carry about 60 % on the forelegs:
 * Lee et al. 1999, Jayes & Alexander 1978). */
export const VORN_ANTEIL = .6;
/** The trunk is two masses, one over the forelegs, one over the hind legs,
 * joined by the back (Patrick's dog is no plank: the spine bends). The back
 * holds the two ends at the stand's slope like a spring (1/s²) with damping
 * (1/s). Stiff enough that walking hardly tilts, soft enough that in the
 * gallop each end rises and falls with its own legs. */
export const RUECKEN_FEDER = 220, RUECKEN_DAEMPFUNG = 14;
/** Share of a bounding push that lifts the whole trunk (the rest lifts
 * the leg's own end; Schätzung, sets how much Lenny rocks in the gallop). */
export const MITTE = .8;
/** How much of a straight strut's arc the walking trunk follows (the rest
 * the bent joints take up; dogs lift their trunk 1 to 2 cm per step). */
export const BOGEN = .4;
/** Friction of a paw on the ground (grass, dry). */
export const MU = .9;
/** Leg reflex: spring (1/s²) and damping (1/s) per standing leg on the
 * height error of its pivot. */
export const BEIN_FEDER = 900, BEIN_DAEMPFUNG = 60;
/** Speed control: share of the speed error made up per second (1/s). */
export const TEMPO_ZUG = 5;
/** … and of the speed error summed up over time (1/s²): the legs' own
 * leaning pushes a little in the trot; the muscles learn to hold against it. */
export const TEMPO_NACH = 8;
/** Standing: pull towards the place over the paws (1/s²) and damping (1/s). */
export const STAND_ZUG = 30, STAND_DAEMPFUNG = 10;
/** Strongest push of one leg, in multiples of the body weight. */
export const MAX_KRAFT = 3.2;
/** Below this speed (px/s) a trunk standing on four paws comes to rest. */
const RUHE_V = 1.5;
/** Largest internal time step, s. */
const H_MAX = 1 / 240;
/** Hard limits of the height of each end (px, + = lower than in the stand). */
export const GRENZE = Object.freeze({ z: 45 });

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;

/** `beine`: the standing legs: { id, vorn, paw: {x, y} (world), pivot: {x, y}
 * (stand frame), laenge (stand length pivot–pad), reichweite (px), s (0…1
 * progress of the stance, null = standing still) }.
 * `o`: { vSoll (px/s), duty (share of the stride on the floor), halt,
 * xSoll (stand place), zSoll (px lower, both ends), bodenRest (s the
 * paws on the floor still stand), luft (s from then until the next paw lands) }. */
export function kraftRumpf({ x = 0, vx = 0 } = {}) {
  // ends: h = hind (hip), f = front (shoulder blade); z + = lower
  const S = { x, vx, zh: 0, vzh: 0, zf: 0, vzf: 0, fehler: 0 };
  let kraefte = [];
  const ENDE = { vorn: { z: 'zf', v: 'vzf', m: VORN_ANTEIL }, hinten: { z: 'zh', v: 'vzh', m: 1 - VORN_ANTEIL } };

  function kraft(s, beine, o) {
    const out = [];
    // How much of the weight comes as a push per stride (flight possible)
    // instead of being shared by the paws on the floor at every moment:
    // walking (long time on the floor) shares, running and galloping push.
    // (standing, halt: the paws share the weight and the legs are struts)
    const flug = o.halt ? 0 : clamp((.55 - o.duty) / .3, 0, 1);
    // geometry of each standing leg; a straight leg pushes no more
    const beinDaten = beine.map(b => {
      const E = ENDE[b.vorn ? 'vorn' : 'hinten'];
      const piv = { x: s.x + b.pivot.x, y: b.pivot.y + s[E.z] };
      const dx = piv.x - b.paw.x, dy = piv.y - b.paw.y, L = Math.hypot(dx, dy);
      const gew = b.s == null ? 1 : .15 + Math.sin(Math.PI * clamp(b.s, 0, 1));
      return { b, E, piv, dx, dy, L, gew, kann: L < b.reichweite - 1 && dy < -1 };
    });
    // Bounding: the push that the legs on the floor must give, all together,
    // so that the body leaves them with the upward speed that carries it
    // through the coming flight and lands it at its height again
    // (Raibert's hopping thrust, solved for this support phase).
    const zM = (s.zh + s.zf) / 2, vzM = (s.vzh + s.vzf) / 2, zZiel = o.zSoll || 0;
    const T = Math.max(.03, o.bodenRest ?? .1), luft = o.luft ?? 0;
    const vAb = luft > .005 ? (zZiel - zM - G * luft * luft / 2) / luft : 0;
    const schub = clamp(G + (vzM - vAb) / T, 0, MAX_KRAFT * G);
    const gewAlle = beinDaten.filter(d => d.kann).reduce((a, d) => a + d.gew * d.E.m, 0);
    let last = 0;
    const fyEnde = { vorn: 0, hinten: 0 };
    for (const d of beinDaten) {
      const { b, E, piv, dx, dy } = d;
      if (!d.kann) { out.push({ ...b, fy: 0, fx: 0, piv }); continue; }
      // shared: the end's weight over its standing paws, weighted by where
      // each is in its stance (a paw just set down or about to lift carries little)
      const gewEnde = beinDaten.filter(q => q.kann && q.E === E).reduce((a, q) => a + q.gew, 0);
      const geteilt = E.m * G * d.gew / gewEnde;
      const stoss = schub * d.gew * E.m / gewAlle;
      const ff = lerp(geteilt, stoss, flug);
      // Reflex on the height of the pivot. Walking: the wished height is
      // that of a straight strut over the paw (the body vaults over its
      // legs, highest when the leg is upright); bounding: the stand height.
      const strut = b.paw.y - Math.sqrt(Math.max(0, b.laenge ** 2 - dx * dx));
      const soll = lerp(lerp(b.pivot.y, strut, BOGEN), b.pivot.y, flug) + zZiel;
      const vy = s[E.v];
      const reflex = E.m * (1 - .7 * flug) * (BEIN_FEDER * (piv.y - soll) + BEIN_DAEMPFUNG * vy);
      const fv = clamp(ff + reflex, 0, MAX_KRAFT * G);
      // The push runs along the leg: its vertical part fv brings a
      // horizontal part (braking while the paw is ahead of the pivot,
      // pushing once it is behind). Aiming it at the centre of mass instead
      // made the gallop 12 % too fast (hind paws far behind push too hard).
      out.push({ ...b, fy: -fv, fx: fv * dx / -dy, piv, ende: E === ENDE.vorn ? 'vorn' : 'hinten' });
      last += fv;
    }
    // horizontal push or brake (muscles), shared by load, friction-limited
    const wunsch = o.halt
      ? STAND_ZUG * ((o.xSoll ?? s.x) - s.x) - STAND_DAEMPFUNG * s.vx
      : TEMPO_ZUG * (o.vSoll - s.vx) + TEMPO_NACH * s.fehler;
    let fx = 0;
    for (const f of out) {
      if (!f.fy) continue;
      const anteil = -f.fy / last;
      // the leg's own line of push (braking ahead of the pivot, pushing
      // behind it) counts in the bounding gaits; walking, standing or
      // starting, the muscles hold the legs as struts and set the speed
      f.fxGes = clamp(f.fx * flug + anteil * wunsch, -MU * -f.fy, MU * -f.fy);
      fx += f.fxGes;
      // Bounding: dogs aim the ground force near the centre of mass
      // (Walter & Carrier 2007, gallop), so a push lifts both ends by their
      // mass instead of tipping the trunk over; a little of it stays with
      // the leg's own end (the trunk rocks)
      const mitte = MITTE * flug;
      fyEnde[f.ende] += f.fy * (1 - mitte);
      fyEnde.vorn += f.fy * mitte * ENDE.vorn.m;
      fyEnde.hinten += f.fy * mitte * ENDE.hinten.m;
    }
    // the back holds both ends at the stand's slope
    const ruecken = RUECKEN_FEDER * (s.zf - s.zh) + RUECKEN_DAEMPFUNG * (s.vzf - s.vzh);
    return {
      fx, out,
      ah: G + (fyEnde.hinten + ruecken) / ENDE.hinten.m,
      af: G + (fyEnde.vorn - ruecken) / ENDE.vorn.m,
    };
  }

  function schritt(dt, beine, o) {
    // Standing still on four planted paws: once the trunk has settled,
    // static friction and the locked joints hold it (no endless creeping).
    const still = o.halt && beine.length === 4 && beine.every(b => b.s == null);
    if (still && (S.ruht || (Math.abs(S.vx) < RUHE_V && Math.abs(S.vzh) < RUHE_V && Math.abs(S.vzf) < RUHE_V && Math.abs((o.xSoll ?? S.x) - S.x) < .5))) {
      S.ruht = true; S.vx = S.vzh = S.vzf = 0; S.fehler = 0;
      kraefte = kraft(S, beine, o).out;
      return S;
    }
    S.ruht = false;
    const n = Math.max(1, Math.ceil(dt / H_MAX)), h = dt / n;
    for (let i = 0; i < n; i++) {
      const F = kraft(S, beine, o);
      // semi-implicit Euler
      // summed only at a steady wished speed (speeding up or braking it would wind up)
      S.fehler = o.halt ? 0 : o.stetig === false ? S.fehler * (1 - 2 * h) : clamp(S.fehler + (o.vSoll - S.vx) * h, -150, 150);
      S.vx += F.fx * h; S.vzh += F.ah * h; S.vzf += F.af * h;
      S.x += S.vx * h; S.zh += S.vzh * h; S.zf += S.vzf * h;
      kraefte = F.out;
    }
    // guard rails (the tests check they are never reached)
    for (const [z, v] of [['zh', 'vzh'], ['zf', 'vzf']]) if (Math.abs(S[z]) > GRENZE.z) { S[z] = clamp(S[z], -GRENZE.z, GRENZE.z); S[v] = 0; S.anschlag = true; }
    return S;
  }

  return {
    schritt,
    /** State; z = mean height, th = pitch (rad, + = front lower). */
    get zustand() { return { ...S, z: (S.zh + S.zf) / 2, th: Math.atan2(S.zf - S.zh, SCHULTER_X - HUEFTE_X) }; },
    get kraefte() { return kraefte; },
    setze(werte) { Object.assign(S, werte); },
    /** Offsets of hip and shoulder (px, down = +) for trunkPose. */
    rumpf: () => ({ hipY: S.zh, shoulderY: S.zf }),
  };
}
