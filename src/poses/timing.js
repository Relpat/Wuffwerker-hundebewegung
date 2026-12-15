/** Timing of transitions (Patrick 14.12.2026): movements should accelerate
 * and stop abruptly instead of gliding evenly, and not every body part
 * should move at the same time.
 *
 * `ablauf(t, art)` turns the clock (0…1) of a transition into the amount for
 * generatePose: a number (all parts together, generatePose smooths it) or
 * { rumpf, kopf, rute } already eased (values may overshoot 1 slightly).
 */
const clamp01 = v => Math.max(0, Math.min(1, v));

/** Accelerate until `hit`, arrive at full speed, stop hard and settle with a
 * small, quickly damped overshoot (`nach` = overshoot, e.g. .05 = 5 %). */
export function schwung(t, { hit = .78, nach = .05, potenz = 2.4 } = {}) {
  t = clamp01(t);
  if (t < hit) return (t / hit) ** potenz;
  const q = (t - hit) / (1 - hit);
  return 1 + nach * Math.sin(Math.PI * q * 1.5) * (1 - q) ** 2;
}

/** Start and end of each body part within the transition (fractions). */
export const VERSATZ = Object.freeze({ rumpf: [0, .72], kopf: [.1, .84], rute: [.2, 1] });
const teil = (t, [a, z]) => clamp01((t - a) / (z - a));

export const ARTEN = Object.freeze({
  gleichmaessig: { label: 'Gleichmäßig (bisher)', text: 'Alles gleichzeitig, sanft an und aus.' },
  schwung: { label: 'Schwung', text: 'Beschleunigt, stoppt abrupt, federt kurz nach.' },
  versatz: { label: 'Schwung mit Versatz', text: 'Rumpf führt, Kopf und Rute folgen und federn nach.' },
});

/** Energy of the dog (Patrick 15.12.2026): 0 = tired and sluggish,
 * 1 = lively. It sets how long a transition takes (within each pose's
 * `dauer: [fast, slow]` in seconds) and how snappy it is: a tired dog eases
 * in and hardly overshoots, a lively one accelerates hard and springs back. */
export const ENERGIE = Object.freeze({ min: 0, max: 1, standard: .5 });
const e01 = e => clamp01(e ?? ENERGIE.standard);
/** Duration (s) of a transition for `dauer` [fast, slow] at energy e. */
export function dauerBei(dauer = [.8, 1.4], energie) {
  const [schnell, langsam] = dauer;
  return langsam + (schnell - langsam) * e01(energie);
}

/** Amount for generatePose at clock t (0…1) of a transition. */
export function ablauf(t, art = 'versatz', energie) {
  if (art === 'gleichmaessig') return clamp01(t);
  const e = e01(energie);
  // tired: gentle start (lower power), small overshoot; lively: the opposite
  const potenz = 1.6 + 1.6 * e, k = .3 + 1.4 * e;
  if (art === 'schwung') { const v = schwung(t, { potenz, nach: .05 * k }); return { rumpf: v, kopf: v, rute: v }; }
  return {
    rumpf: schwung(teil(t, VERSATZ.rumpf), { nach: .03 * k, potenz }),
    kopf: schwung(teil(t, VERSATZ.kopf), { nach: .07 * k, potenz }),
    rute: schwung(teil(t, VERSATZ.rute), { nach: .12 * k, potenz }),
  };
}

/** Same transition backwards (pose → stand). */
export function zurueck(t, art = 'versatz', energie) {
  const a = ablauf(t, art, energie);
  return typeof a === 'number' ? 1 - a : Object.fromEntries(Object.entries(a).map(([k, v]) => [k, 1 - v]));
}
