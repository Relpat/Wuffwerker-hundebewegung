/** Gallop with flight phases (Patrick 15.12.2026: "echter Galopp mit
 * Flugphasen" up to about 8 m/s).
 *
 * Footfall: rotary gallop, as dogs use it at speed (Hildebrand 1977;
 * Walter & Carrier 2007, greyhounds): hind left, hind right, fore right,
 * fore left. "Near" legs are Lenny's right ones (side view from his right).
 * With a duty factor below about .3 there are two flights per stride:
 *
 *   extended flight  after the hind push-off, before the forepaws land,
 *                    the back is stretched, the legs reach out,
 *   gathered flight  after the forepaws leave, before the hind paws land,
 *                    the back is rounded, the hind legs swing far forward
 *                    under the belly (the longer flight in dogs).
 *
 * Vertical motion is physics, not a drawn curve: the front and the rear of
 * the trunk are two masses, each carried by its own pair of legs (dogs have a
 * "dynamic index" close to 1, so the two ends move nearly independently,
 * Bertram & Gutmann 2009). Each paw on the ground pushes with a half-sine
 * over its stance; the pushes of one end carry exactly its weight over the
 * stride. In the air both ends fall with g. Integrating twice over one
 * stride gives the height of hip and shoulder; the trunk pitch follows by
 * itself (croup up after the hind push, chest up after the fore push).
 *
 * The loin rounds most just before the hind paws land (gathered) and is
 * stretched most around the landing of the forepaws (extended).
 */

/** Phase offsets (clock of a leg = global phase + offset; a leg lands at
 * clock 0, so it lands at global phase 1 − offset). Lands: hind far (left)
 * .91, hind near (right) 0, fore near (right) .29, fore far (left) .39. */
export const GALOPP_OFFSETS = Object.freeze({ hindNear: 0, hindFar: .09, frontNear: .71, frontFar: .61 });

/** Gait table entry of the gallop (same fields as GAITS in gaits.js). It
 * lives only in the simulation: the on-the-spot study (gaits.js poseAt)
 * cannot show flight, the body has to travel. Slowest gallop ≈ 3 m/s; the
 * speed control takes it to 8 m/s. Stance centres: the forepaws land just
 * in front of the shoulder blade, the hind paws under the belly. `lift` is
 * high: a folded carpus needs room under the elbow. */
export const GALOPP = Object.freeze({
  label: 'Galopp', carpalFlex: 125, period: .43, stride: 803, stance: .23, lift: 55,
  center: { front: -5, hind: -20 }, hind: 0, front: .71,
  offsets: GALOPP_OFFSETS, order: 'HL → HR → VR → VL',
});

/** Gravity in px/s² (278 px = 45 cm at the withers). */
export const G_PX = 9.81 * 278 / .45;

const N = 240;
const frac = x => x - Math.floor(x);
const kurven = new Map();

/** Normalised heights (units of g·T²) of the rear and the front over one
 * stride for a duty factor, sampled at N phases (up = positive). */
function hoehen(stance) {
  const key = Math.round(stance * 200) / 200;
  if (kurven.has(key)) return kurven.get(key);
  const ende = (a, b) => {
    const f = Array.from({ length: N }, (_, i) => {
      let s = 0;
      for (const o of [GALOPP_OFFSETS[a], GALOPP_OFFSETS[b]]) {
        const q = frac(i / N + o);
        if (q < key) s += Math.sin(Math.PI * q / key);
      }
      return s;
    });
    const mittel = f.reduce((x, y) => x + y, 0) / N;
    const acc = f.map(v => v / mittel - 1);
    // v' = a, y' = v; both periodic: zero-mean velocity and height
    const v = []; let s = 0;
    for (let i = 0; i < N; i++) { s += acc[i] / N; v.push(s); }
    const vm = v.reduce((x, y) => x + y, 0) / N;
    const y = []; s = 0;
    for (let i = 0; i < N; i++) { s += (v[i] - vm) / N; y.push(s); }
    const ym = y.reduce((x, z) => x + z, 0) / N;
    return y.map(z => z - ym);
  };
  const k = { hinten: ende('hindNear', 'hindFar'), vorn: ende('frontNear', 'frontFar') };
  kurven.set(key, k);
  return k;
}

const lies = (arr, phase) => {
  const x = frac(phase) * N, i = Math.floor(x), t = x - i;
  return arr[i % N] * (1 - t) + arr[(i + 1) % N] * t;
};

/** Share of the two-mass pitch that stays: the trunk is one body, so the
 * difference between rear and front is damped to a pitch of about ±6°
 * (estimate; the pure two-mass model gives ±12°, more than filmed dogs). */
export const NICKEN = .5;
/** Trunk lower than in the stand, px (at full speed). */
export const SENKUNG = 16;

/** Phase of the strongest rounding of the loin (just before the hind paws land). */
export const RUND_PHASE = .92;
/** Loin, thoracolumbar spine and pelvis rounding at full speed (degrees, ± around the stand). */
export const RUECKEN = Object.freeze({ lende: 9, ruecken: 4, becken: 4 });

/** Trunk of the gallop: hip and shoulder offsets in px (positive = down,
 * as in body.js) and the back's rounding in radians. `phase` is the stride
 * phase, or { hinten, vorn } read from the legs themselves: while a gait
 * changes into the gallop the legs find their order only gradually, and
 * each end of the trunk must rise and fall with its own legs.
 * `staerke` 0…1 scales the back (slow gallop → fast gallop). */
export function galoppRumpf(phase, { stance, period, staerke = 1 }) {
  // phases of each end: one number, or one per leg ([a, b]); the end takes
  // the mean of what its legs say (no jump when the two disagree)
  const liste = x => typeof x === 'number' ? [x] : x;
  const ph = liste(typeof phase === 'number' ? phase : phase.hinten), pv = liste(typeof phase === 'number' ? phase : phase.vorn);
  const mittel = (ps, f) => ps.reduce((a, q) => a + f(q), 0) / ps.length;
  const k = hoehen(stance), gT2 = G_PX * period * period;
  const rund = mittel(ph, q => Math.cos(2 * Math.PI * (q - RUND_PHASE))) * (.6 + .4 * staerke);
  const DEG = Math.PI / 180;
  const h = mittel(ph, q => lies(k.hinten, q)), v = mittel(pv, q => lies(k.vorn, q)), c = (h + v) / 2;
  // a galloping dog runs lower than it stands (legs reach further)
  const tief = SENKUNG * (.5 + .5 * staerke);
  return {
    hipY: tief - gT2 * (c + NICKEN * (h - c)),
    shoulderY: tief - gT2 * (c + NICKEN * (v - c)),
    lumbar: RUECKEN.lende * DEG * rund,
    thoracolumbar: RUECKEN.ruecken * DEG * rund,
    tuck: RUECKEN.becken * DEG * rund,
  };
}

/** Early peak of the paw's lift in the gallop swing (as HIND_FRUEH in
 * gaits.js): a paw that leaves far behind the body is snatched up at once. */
export const GALOPP_FRUEH = .6;

/** Swing of a paw in the world, 0 → 1 over the swing clock u. In the gallop
 * the body travels far more than the paw's sweep while the paw is in the
 * air; a smooth S-curve would leave the paw far behind the body after
 * lift-off and far ahead before touchdown, out of reach. A galloping dog
 * whips the paw forward instead: its world speed rises from 0 within the
 * first share `a` of the swing, stays, and drops to 0 within the last share
 * (smooth ramps, speed continuous, no jump at lift-off or touchdown). */
export const SCHWUNG_RAMPE = .05;
export function peitsche(u, a = SCHWUNG_RAMPE) {
  const F = z => z * z * z - z * z * z * z / 2;
  const vc = 1 / (1 - a);
  if (u <= 0) return 0;
  if (u >= 1) return 1;
  if (u < a) return vc * a * F(u / a);
  if (u > 1 - a) return 1 - vc * a * F((1 - u) / a);
  return vc * (a / 2 + (u - a));
}

/** Stride phase a leg says the gallop is at (its clock − its gallop offset). */
export const beinPhase = (uhr, bein) => frac(uhr - GALOPP_OFFSETS[bein]);
