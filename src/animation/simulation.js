/** Stage S1/S2 – connected movement (Patrick 15.12.2026).
 *
 * The gaits of gaits.js run on the spot: the paws slide back in the body
 * frame and the dog never gets anywhere. That is enough for one gait, but a
 * change of gait or a stop needs the ground: a paw on the ground stays where
 * it was set down until it is lifted (Patrick: "Pfoten kleben"), and a stop
 * is only possible when the last steps end under the body.
 *
 * This module therefore moves the dog through a world:
 *
 *   - the body travels at `tempo` px/s (world x grows to the right),
 *   - a paw in stance is fixed in the world (its toe tip during roll-off),
 *   - a swing starts where the paw lifted and ends at the spot that lies
 *     `reach` in front of the leg's stance centre at the moment of touchdown,
 *     with zero world speed at both ends (identical to pawPath at constant
 *     speed, see the note on pawPath),
 *   - every gait value (period, duty factor, lift, phase offsets, centres,
 *     trunk motion, tail) is a weighted mix of the gaits, so one gait melts
 *     into the next within about one and a half strides,
 *   - each leg has its own phase clock, which is pulled gently (±25 %)
 *     towards the gait's offset; a leg never jumps in its cycle,
 *   - stride = speed × period, so a slower dog takes shorter steps by itself.
 *
 * Stopping (S2): the speed falls to zero over HALT_ZEIT seconds, the steps get
 * shorter, the paws land closer and closer to their stand spots. A paw that
 * still stands more than HALT_TOLERANZ px off its spot when the body has
 * stopped takes one more small step (dogs square up the same way). The dog
 * stands when all four paws are home.
 *
 *   const sim = simulation();
 *   sim.befehl('trot');           // 'stand' | 'walk' | 'trot' | 'run' | 'pace'
 *   const pose = sim.schritt(dt); // pose like poseAt + pose.welt
 */
import { JOINTS, FAR_BIND as DEFAULT_FAR_BIND } from '../skeleton/stand.js';
import { FRONT, HIND, solveFront, solveHind } from '../skeleton/limbs.js';
import { begrenzeGelenke, pruefeGelenke } from '../skeleton/gelenke.js';
import { GAITS as STUDIE, ROLL, ROLL_MAX, HIND_HUB, HIND_FRUEH, placeLimbs, gangAbschluss } from './gaits.js';
import { TORSO_PARAMS, trunkPose } from './body.js';
import { tailAt, tailAngles } from './tail.js';
import { posedTrunk } from './assemble.js';
import { pose as presetPose } from '../poses/presets.js';
import { ablauf, zurueck } from '../poses/timing.js';
import { BODEN_Y, generatePose } from '../poses/generator.js';
import { verbinde, mischeZweige, BEIN } from './posenfolge.js';
import { federSchicht } from './federn.js';
import { glaetter, knochenTreu, hautGlaetter } from './glaetten.js';
import { GALOPP, GALOPP_FRUEH, SENKUNG, galoppRumpf, peitsche, beinPhase } from './galopp.js';
import { kraftRumpf, TEMPO_ZUG, G as G_PX, VORN_ANTEIL, HUEFTE_X, SCHULTER_X } from './kraftrumpf.js';
import { absprungPhysik } from './absprung.js';

/** Gaits of the simulation: the study table plus the gallop (galopp.js). */
const GAITS = Object.freeze({ ...STUDIE, gallop: GALOPP });

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const smooth = x => { const t = clamp(x, 0, 1); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a + (b - a) * t;
const lerpP = (a, b, t) => ({ x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t) });
const frac = x => x - Math.floor(x);
/** Signed phase difference in (-.5, .5]. */
const wrap = x => x - Math.round(x);

export const GAENGE = Object.freeze(['walk', 'trot', 'run', 'gallop', 'pace']);
export const BEINE = Object.freeze(['hindNear', 'frontNear', 'hindFar', 'frontFar']);
const VORN = k => k.startsWith('front');
const FERN = k => k.endsWith('Far');

/** Seconds for one gait to melt into the next, in periods of the slower one. */
export const WECHSEL_PERIODEN = 1.5;
/** Seconds from full speed to standing body (S2), and back. */
export const HALT_ZEIT = 1.6;
export const ANLAUF_ZEIT = 1.0;
/** A paw this far (px) from its stand spot steps once more after the stop. */
export const HALT_TOLERANZ = 8;
/** Strongest pull of a swinging leg's clock towards its gait offset (share of the rate). */
export const KOPPLUNG = .4;
/** … with the Kraft-Rumpf a swing lasts at least this long (s) unless its
 * own gait is quicker, a paw's roll-off at least ROLL_ZEIT s. */
export const SCHWUNG_MIN = .18, ROLL_ZEIT = .05;
/** With the Kraft-Rumpf a swinging foreleg stops folding its carpus over
 * the last BEUGE_RAND px before its reach (45 px let the carpus jump when a fast swing reached far
 * ahead while braking out of the run). */
export const BEUGE_RAND = 80;
/** Clock speed of the squaring-up steps after the stop. */
export const NACHSETZEN = 1.6;
/** Lift share that stays for the last squaring-up steps. */
const HUB_MIN = .4;
/** Neck compensation per gait (head.js). */
const KOPF = Object.freeze({ walk: .7, trot: 1, run: 1.2, gallop: 1.3, pace: .78 });

/** Phase offsets per gait. Pace (Patrick 15.12.2026, "leicht versetzt"):
 * lateral pairs, but the hind paw sets down about 5 % of the cycle before the
 * fore paw of the same side. gaits.js keeps the exact v7.5.1 values. */
export const PASS_VERSATZ = .05;
const OFFSETS = Object.freeze(Object.fromEntries(Object.keys(GAITS).map(g => [g, g === 'pace'
  ? { ...GAITS.pace.offsets, frontNear: frac(GAITS.pace.offsets.frontNear - PASS_VERSATZ), frontFar: frac(GAITS.pace.offsets.frontFar - PASS_VERSATZ) }
  : GAITS[g].offsets])));

/** Floor poses the simulation can go into (S3). */
export const POSEN = Object.freeze(['sitz', 'platz', 'pfote', 'schlafen', 'schlafenPfote', 'eingerollt']);
/** Hip drop (px) while braking towards a floor pose, and how fast it comes. */
export const VORSITZ = 9;
const VOR_ZEIT = .4;
/** Share of the getting-up after which a waiting gait takes over (paws home). */
// Getting up into a gait: the gait takes over as soon as all four paws are
// home (`aufsprung`), not when the rising has ended. AUFSPRUNG_TOLERANZ in px.
export const AUFSPRUNG_TOLERANZ = 2;
/** Seconds in which the rest of the pose (tilt, leg angles) fades into the gait. */
export const KORR_ZEIT = .25;
/** Seconds per pose transition (either direction). */
export const POSEN_DAUER = Object.freeze({ 'stand>sitz': 1.3, 'stand>platz': 2.1, 'stand>pfote': 2.0, 'sitz>platz': 1.8, 'sitz>pfote': 1.0, 'stand>schlafen': 3.2, 'stand>schlafenPfote': 3.2, 'stand>eingerollt': 2.4 });
/** Direct moves between floor poses (pose → pose, posenfolge.js). */
export const POSEN_WEGE = Object.freeze({
  // sit → down: the rear stays, the forepaws walk forward one after the
  // other, the chest goes down behind them
  'sitz>platz': { anker: 'hinten', folge: { vorn: [.2, 1], hinten: [0, 1] }, schritte: { frontNear: [0, .55], frontFar: [.25, .8] } },
  // sit → paw: everything stays, the near forepaw comes up
  'sitz>pfote': { anker: 'hinten', schritte: { frontNear: [0, 1] } },
});

/** The body moves everywhere at once, each part on its own time
 * (Patrick 15.12.2026: "nicht wie eine Puppe, die man nach vorne schiebt"):
 * the back rounds while gathering and stretches in the push, the neck dips
 * and the head comes up against it, the tail swings after (posenfolge welle). */
export const KOERPER_WELLE = Object.freeze({
  lumbar: [5, 0, 1, 2], pelvis: [4, .05, 1, 2], spine: [3, 0, .9, 2],
  neckBase: [10, 0, .85, 1], occiput: [-8, .1, 1, 1],
  tail1: [-10, 0, 1, 2], tail2: [-12, .1, 1, 2], tail3: [-14, .2, 1, 2],
});
/** Getting up straight into a gait (Patrick 15.12.2026: "die Hinterbeine
 * kleben fest … die Vorderpfoten gehen los, es gibt so einen Schub"): the
 * hind paws stay where they are and push the body forward over them, the
 * forepaws take the first steps. Only when a gait follows; a plain "Stehen"
 * still uses the preset backwards. */
export const AUFBRUCH = Object.freeze({
  sitz: { anker: 'hinten', folge: { hinten: [0, 1], vorn: [0, .95] }, schritte: { frontNear: [.25, .65], frontFar: [.45, .85] }, hub: 22, kleben: true, anlauf: true, welle: KOERPER_WELLE },
});
/** Leap into the run (Patrick 15.12.2026: "hinten abgestoßen und die
 * Vorderpfoten strecken sich, wie so ein Sprung nach vorne, dann fängt das
 * Laufen an"). From sit or down the hind legs push through while the hind
 * paws stay on the floor, the forelegs stretch forward off the ground; at
 * full stretch the run takes over: the forepaws are in their swing and land
 * ahead, the hind paws roll off and follow. */
export const SPRUNG_GAENGE = Object.freeze(['run', 'gallop']);
export const ABSPRUNG = Object.freeze({
  rumpf: { vorn: -5, hinten: -20, vor: 25, lende: -8 },
  kopf: { hals: 6, kopf: -4 },
  rute: 'happy',
  beine: { vorn: { pfote: [135, -55] }, hinten: { pfote: [-95, 0] } },
});
const sprungWeg = extra => Object.freeze({ anker: 'hinten', folge: { hinten: [0, 1], vorn: [0, 1] }, anlauf: true, bogen: 28, welle: KOERPER_WELLE, ...extra });
export const SPRUNG_WEGE = Object.freeze({
  sitz: sprungWeg({}),
  // lying: the forelegs leave the floor at once and reach far forward,
  // on their own clock ahead of the trunk (Patrick: "die können ruhig weiter nach vorne")
  platz: sprungWeg({ schritte: { frontNear: [0, .7], frontFar: [.06, .78] } }),
});
export const SPRUNG_DAUER = Object.freeze({ sitz: .75, platz: .9 });
/** Clock of the leap at which the run takes over (still moving). */
export const SPRUNG_UEBERGABE = .96;
/** Leg clock of the forepaws at the hand-over (their swing goes on to 1). */
export const SPRUNG_SCHWUNG = .6;
/** … with the Kraft-Rumpf (K3). */
export const SPRUNG_SCHWUNG_KRAFT = .75;
/** Share of the hop that would carry the trunk through the forepaws' whole
 * remaining swing (Kraft-Rumpf; the rest the hind legs' last push and the
 * back carry; 1 threw the shoulder up out of the forelegs' reach). */
export const SPRUNG_HUB = .6;

/** … the forepaws reach out high in their first swing (Patrick: "die
 * Vorderpfoten strecken sich, wie so ein Sprung nach vorne"; share of the
 * run's lift), and land when the front end has fallen back to this many px
 * below its stand height, their swing lasting at least SPRUNG_SCHWUNG_MIN s. */
export const SPRUNG_HUB_VORN = 2;
export const SPRUNG_LANDUNG = 6, SPRUNG_SCHWUNG_MIN = .26;

/** Smallest speed share the gait starts with out of a pose (the push). */
export const KSTART_MIN = .12;
export const AUFBRUCH_DAUER = Object.freeze({ sitz: 1.1 });

/** Reach of the legs from their pivot to the pad, px (measured with limbs.js:
 * foreleg straight carpus 295, hind leg 250). */
export const REICHWEITE = Object.freeze({ vorn: 292, hinten: 247 });

/** Gait speed in px/s (stride / period) of the drawn gait table. */
export const tempoVon = g => GAITS[g].stride / GAITS[g].period;

/** Speed control (Patrick 15.12.2026): px per metre (45 cm at the withers
 * = 278 px) and per gait the range in m/s, estimated with the Froude number
 * (Alexander) for a leg length of about 0.45 m: walk up to Fr ≈ 0.5, trot to
 * Fr ≈ 2.5–3, gallop up to about 8 m/s (≈ 30 km/h). The rig reaches less
 * for now (max per gait below): faster, the toes dip into the floor and the
 * legs miss their targets; a real fast gallop needs flight phases. The lowest speed is
 * the gait table (`basis`, start speed).
 * A faster dog takes longer steps AND moves its legs quicker: the sweep of a
 * paw under the body grows with speed up to what the leg reaches, the duty
 * factor (share of the stride on the ground) drops; stride = sweep / duty,
 * period = stride / speed. */
export const PX_PRO_M = 278 / .45;
/** Lowest speed = the drawn gait table (all transitions are tuned to it). */
const tabelle = (g, max, voll, schwungVoll, bodenVoll) => {
  const T = GAITS[g], v = T.stride / T.period / PX_PRO_M;
  // `voll`: speed at which sweep and duty factor reach schwungVoll/bodenVoll
  return { min: v, basis: v, max, voll, schwung: [T.stance * T.stride, schwungVoll], boden: [T.stance, bodenVoll] };
};
export const TEMPO = Object.freeze({
  walk: tabelle('walk', 1.3, 1.5, 210, .58),
  trot: tabelle('trot', 2.4, 3.6, 220, .36),
  run: tabelle('run', 3.4, 8, 250, .18),
  // gallop (galopp.js): the sweep is what the legs reach (limbs.js reach:
  // about ±95 px around the pivot), the duty factor drops to .12, about
  // 3 strides per second at 8 m/s
  gallop: tabelle('gallop', 8, 8, 200, .12),
  pace: tabelle('pace', 2, 2, 200, .48),
});
/** Gait values at a speed (m/s), clamped to the gait's range. */
export function gangBei(gang, mps) {
  const T = TEMPO[gang], v = clamp(mps, T.min, T.max), u = (v - T.min) / (T.voll - T.min);
  const schwung = lerp(T.schwung[0], T.schwung[1], u), stance = lerp(T.boden[0], T.boden[1], u);
  const stride = schwung / stance;
  return { stride, stance, period: stride / (v * PX_PRO_M), mps: v };
}
/** Gait for a speed in automatic mode (with hysteresis around the current one). */
export function gangFuer(mps, jetzt) {
  if (mps < .25) return 'stand';
  const hoch = { walk: TEMPO.walk.max, trot: TEMPO.trot.max, run: TEMPO.run.max }, runter = { trot: TEMPO.walk.max - .15, run: TEMPO.trot.max - .2, gallop: TEMPO.run.max - .2 };
  const frisch = () => mps > hoch.run ? 'gallop' : mps > hoch.trot ? 'run' : mps > hoch.walk ? 'trot' : 'walk';
  if (jetzt === 'gallop') return mps < runter.gallop ? frisch() : 'gallop';
  if (jetzt === 'run') return mps > hoch.run ? 'gallop' : mps < runter.run ? (mps < runter.trot ? 'walk' : 'trot') : 'run';
  if (jetzt === 'trot') return mps > hoch.trot ? frisch() : mps < runter.trot ? 'walk' : 'trot';
  return frisch();
}
/** Highest change of speed per second the gait values follow, m/s². */
export const TEMPO_BESCHL = 2.5;
/** Braking out of a fast gallop before the dog changes gait or stops, m/s². */
export const BREMS_BESCHL = 5;

/** Stance centre of a leg in the body frame (x), per gait or for the stand. */
function zentrum(bein, gang, FAR_BIND) {
  const vorn = VORN(bein), fern = FERN(bein);
  const pivot = fern ? FAR_BIND[vorn ? 'farScapula' : 'farHip'] : JOINTS[vorn ? 'scapula' : 'hip'];
  const pfote = fern ? FAR_BIND[vorn ? 'farFrontPaw' : 'farHindPaw'] : JOINTS[vorn ? 'frontPaw' : 'hindPaw'];
  if (gang === 'stand') return pfote[0];
  const c = GAITS[gang].center;
  return c ? pivot[0] + c[vorn ? 'front' : 'hind'] : pfote[0];
}
const STAND_Y = (bein, FAR_BIND) => FERN(bein)
  ? FAR_BIND[VORN(bein) ? 'farFrontPaw' : 'farHindPaw'][1]
  : JOINTS[VORN(bein) ? 'frontPaw' : 'hindPaw'][1];

/** Pad offset when the paw has turned by r about the planted toe tip. */
function gerollt(bein, r) {
  const L = VORN(bein) ? FRONT : HIND;
  return { dx: L.toe * (Math.cos(L.toeAngle) - Math.cos(L.toeAngle + r)),
    dy: -L.toe * (Math.sin(L.toeAngle + r) - Math.sin(L.toeAngle)) };
}

/** Weighted mix of gait values; `w` = { walk: .3, trot: .7 }. */
const mische = (w, f) => Object.entries(w).reduce((s, [g, a]) => s + a * f(g), 0);

/** Raibert foot placement (Raibert 1986): a paw lands this many seconds of
 * speed error further ahead (too fast) or further back (too slow), on top of
 * the neutral point half a stance ahead. */
export const RAIBERT = .06;
/** Lowest speed per gait with the Kraft-Rumpf, m/s. The table's run at
 * 0.8 m/s leaves each end half a second in the air (a fall of 40 px): no dog
 * bounds that slowly. Below 2 m/s Lenny trots. */
export const KRAFT_MIN = Object.freeze({ run: 2 });
/** K3: time constant (s) of the speed the leg clocks follow. */
export const UHR_GLAETTUNG = .15;
/** Trunk at rest after the gait (Kraft-Rumpf): below these the pose may take over. */
const RUHE = Object.freeze({ z: .6, th: .004, v: 6 });
/** Gallop: the trunk runs KRAFT_SENKUNG × SENKUNG × (.5 + SENKUNG_SCHNELL ×
 * speed share) lower with the Kraft-Rumpf (K3, measured with the clocks on
 * the real speed: 1.4 and .3 keep every paw on its print from 3 to 8 m/s;
 * deeper at 3 m/s the trunk hit its stop, the old 1.8 × (.5 + .5 ×)
 * overstretched the carpus at 8 m/s). */
export const KRAFT_SENKUNG = 1.4;
export const SENKUNG_SCHNELL = .3;
/** Share of the gallop's back rounding (galopp.js) with the Kraft-Rumpf: its
 * two ends already tilt the trunk; the full rounding on top took the hip to
 * the end of its range while the hind paw rolled off far behind at 8 m/s
 * (the paw was then drawn up to 15 px off its print). */
export const KRAFT_RUNDUNG = .7;
/** A paw lands at most this far (px) inside the reach of its leg. */
const LANDE_RAND = 8;
/** A standing leg lifts this far (px) before it would be fully stretched. */
const LOS_RAND = 5;
/** Stand length of the legs from pivot to pad, px (rest length of the leg spring). */
const BEIN_LAENGE = Object.freeze({
  vorn: Math.hypot(JOINTS.frontPaw[0] - JOINTS.scapula[0], JOINTS.frontPaw[1] - JOINTS.scapula[1]),
  hinten: Math.hypot(JOINTS.hindPaw[0] - JOINTS.hip[0], JOINTS.hindPaw[1] - JOINTS.hip[1]),
});

export function simulation({ start = 'stand', farBind: FAR_BIND = DEFAULT_FAR_BIND, ruteAusdruck = 'auto', federn = true, glaetten = true, antrieb = 'kinematisch' } = {}) {
  // Kraft-Rumpf (kraftrumpf.js): the trunk is moved only by the ground forces
  // of the standing paws; 'kinematisch' = the older drawn trunk motion.
  const R = antrieb === 'kraft' ? kraftRumpf() : null;
  // hand-overs carry position and speed on (glaetten.js); off = the raw movement
  const glatt = glaetten ? glaetter() : null;
  const haut = glaetten ? hautGlaetter() : null;
  // tail, neck and head follow with inertia (federn.js); off = the bare movement
  const feder = federn ? federSchicht() : null;
  const startGang = GAENGE.includes(start) ? start : 'walk';
  // Gait values of this dog: the table, with speed, stride, period and duty
  // factor from the speed control (they follow a new speed gently).
  const G = Object.fromEntries(Object.entries(GAITS).map(([g, v]) => [g, { ...v }]));
  const tempoIst = {}, tempoSoll = {};
  // speed range of each gait for this dog (the Kraft-Rumpf starts the run faster)
  const bereich = g => ({ min: R ? Math.max(TEMPO[g].min, KRAFT_MIN[g] ?? 0) : TEMPO[g].min, max: TEMPO[g].max });
  for (const g of Object.keys(TEMPO)) { tempoIst[g] = tempoSoll[g] = bereich(g).min; Object.assign(G[g], gangBei(g, tempoIst[g])); }
  const tempoVon = g => G[g].stride / G[g].period;
  // K3: smoothed real speed (px/s) the leg clocks run at, and the gait
  // values at a real speed (each gait clamped to its range: slower than
  // its slowest, e.g. while starting, the steps are just shorter)
  let vUhr = 0;
  // Out of the leap the body runs at about 1 m/s, below KRAFT_MIN: until the
  // run has its full speed share its clock may run that slowly too (else
  // the forepaws' first swing ends at once, right after the leap)
  let ausSprung = false;
  const uhrWerte = (m, v, k = 1) => Object.fromEntries(Object.keys(m).map(x => [x, TEMPO[x] ? gangBei(x, clamp(v / PX_PRO_M, ausSprung ? lerp(TEMPO[x].min, bereich(x).min, k) : bereich(x).min, bereich(x).max)) : G[x]]));
  let automatisch = false, autoTempo = 0;
  // Drive (Patrick 16.12.2026, „Energielevel“): starting, stopping and speed
  // changes go `schwung` times as fast (1 = the measured values).
  let schwung = 1;
  // Gait mix: blends from `von` to the one-hot `ziel` while `w` runs 0 → 1.
  let von = { [startGang]: 1 }, nach = { [startGang]: 1 }, w = 1, wDauer = 1;
  // Speed share 0 (standing) … 1 (full gait speed), eased in both directions.
  let k = start === 'stand' ? 0 : 1, kVon = k, kZiel = k, kT = 1, kDauer = 1;
  let befohlen = start === 'stand' ? 'stand' : startGang, gangBefohlen = befohlen;
  let zeit = 0, phase = 0, weltX = 0;
  if (R && start !== 'stand') { R.setze({ vx: tempoVon(startGang) }); vUhr = tempoVon(startGang); }
  // Leg clocks and their offsets (follow the mix, continuous, no wrap jumps).
  const offset = Object.fromEntries(BEINE.map(b => [b, OFFSETS[startGang][b]]));
  let offsetVon = { ...offset };
  const beine = Object.fromEntries(BEINE.map(b => [b, {
    p: start === 'stand' ? 0 : frac(OFFSETS[startGang][b]),
    // world x of the planted pad (stance) / lift-off pad (swing)
    x: zentrum(b, start === 'stand' ? 'stand' : startGang, FAR_BIND),
    zuHause: start === 'stand',
    schwingt: false,
    los: null,
  }]));
  const mix = () => {
    const s = smooth(w), m = {};
    for (const g of new Set([...Object.keys(von), ...Object.keys(nach)])) m[g] = lerp(von[g] || 0, nach[g] || 0, s);
    return m;
  };
  const kJetzt = () => lerp(kVon, kZiel, smooth(kT));
  const steht = () => kJetzt() === 0 && BEINE.every(b => beine[b].zuHause);

  // Before the first step from the stand the clocks take the gait's own
  // phase pattern (Patrick 15.12.2026: the pace start looked like flying when
  // all four legs left one after the other within half a stride). One leg is
  // about to lift; a leg whose gait phase would be in the air starts as just
  // set down instead. The anchor is the leg that keeps most legs on the ground.
  function anlaufPhasen(gang) {
    const g = G[gang], a = g.stance - ROLL - .02;
    let best;
    for (const anker of BEINE) {
      const p = Object.fromEntries(BEINE.map(b => [b, frac(OFFSETS[gang][b] - OFFSETS[gang][anker] + a + 1e-9)]));
      const luft = BEINE.filter(b => p[b] > a + 1e-6).length;
      if (!best || luft < best.luft) best = { anker, p, luft };
    }
    for (const b of BEINE) {
      const p = best.p[b] > a + 1e-6 ? 0 : best.p[b];
      Object.assign(beine[b], { p, zuHause: false, ohneRoll: false, schwingt: false, los: null });
    }
    phase = a - frac(OFFSETS[gang][best.anker]);
  }

  // The gallop is reached from the run and left through it (a dog does not
  // bound out of a walk): `danach` is the gait that follows once the run
  // has taken over.
  let danach = null;
  const LANGSAM = ['walk', 'trot', 'pace'];
  // Leaving a fast gallop the dog first brakes in the gallop down to the
  // run's top speed (BREMS_BESCHL), then changes; `bremsFuer` = that command.
  let bremsFuer = null;
  function gangBefehl(ziel, bruecke = true) {
    if (bruecke) { danach = null; bremsFuer = null; }
    if (ziel === gangBefohlen) return;
    if (bruecke && ziel !== 'gallop' && (mix().gallop || 0) > .5 && kJetzt() * tempoIst.gallop > TEMPO.run.max + 1e-6) { bremsFuer = ziel; return; }
    if (bruecke && !steht()) {
      const m = mix(), anteil = gs => gs.reduce((a, x) => a + (m[x] || 0), 0);
      const zumGalopp = ziel === 'gallop' && anteil(LANGSAM) > .02;
      const ausGalopp = LANGSAM.includes(ziel) && (m.gallop || 0) > .02;
      if (zumGalopp || ausGalopp) { gangBefehl('run', false); danach = ziel; return; }
    }
    const kNow = kJetzt();
    // Into or out of the gallop the new gait starts at the speed Lenny has
    // (within its range) and then follows its own setting gently.
    const jetztM = mix();
    if (TEMPO[ziel] && ((jetztM.gallop || 0) > .02 || ziel === 'gallop') && !steht()) {
      const T = bereich(ziel), v = mische(jetztM, x => TEMPO[x] ? tempoIst[x] : 0) * kNow;
      tempoIst[ziel] = clamp(v, T.min, T.max);
      Object.assign(G[ziel], gangBei(ziel, tempoIst[ziel]));
    }
    // Kraft-Rumpf: the body cannot change its speed at once, so every new
    // gait (and the gait a stop runs out in) starts at the speed the body
    // really has and then follows its own setting gently. Out of the run
    // the stop runs out in a trot (the walk is too slow to take over).
    const auslauf = (von0 => (von0.gallop || 0) > .02 ? 'run' : R && (von0.run || 0) > .02 ? 'trot' : 'walk')(jetztM);
    const neu = ziel === 'stand' ? auslauf : ziel;
    if (R && TEMPO[neu] && !steht()) {
      const T = bereich(neu), v = Math.max(0, R.zustand.vx) / PX_PRO_M / Math.max(kNow, .05);
      tempoIst[neu] = clamp(v, T.min, T.max);
      Object.assign(G[neu], gangBei(neu, tempoIst[neu]));
    }
    if (ziel === 'stand') {
      // Slow down in the gait mix of the moment, faster gaits fall back towards walk.
      // (out of the gallop: towards the run, whose bounds shorten to a stop)
      von = mix(); nach = { [auslauf]: 1 }; w = 0;
      wDauer = Math.max(...Object.keys(von).map(g => G[g].period)) * WECHSEL_PERIODEN;
      kVon = kNow; kZiel = 0; kT = 0; kDauer = HALT_ZEIT / schwung * Math.max(.3, kNow);
    } else {
      if (steht()) { von = { [ziel]: 1 }; anlaufPhasen(ziel); }
      else if (BEINE.every(b => beine[b].zuHause || beine[b].p < G[ziel].stance - ROLL)) { von = mix(); anlaufPhasen(ziel); }
      else von = mix();
      nach = { [ziel]: 1 }; w = 0;
      wDauer = Math.max(...[...Object.keys(von), ziel].map(g => G[g].period)) * WECHSEL_PERIODEN;
      kVon = kNow; kZiel = 1; kT = 0; kDauer = ANLAUF_ZEIT / schwung * Math.max(.3, 1 - kNow);
      for (const b of BEINE) { beine[b].zuHause = false; beine[b].ohneRoll = false; }
    }
    offsetVon = { ...offset };
    gangBefohlen = ziel;
  }

  function gangSchritt(dt) {
    zeit += dt;
    if (danach && w >= 1) { const z = danach; danach = null; gangBefehl(z, false); }
    if (bremsFuer && tempoIst.gallop * kJetzt() <= TEMPO.run.max + 1e-6) { const z = bremsFuer; bremsFuer = null; gangBefehl(z); }
    w = Math.min(1, w + dt / wDauer);
    kT = Math.min(1, kT + dt / kDauer);
    const m = mix(), k = kJetzt();
    // K3 (Kraft-Rumpf): the leg clocks follow the body's real speed, not
    // the planned one. Each gait's period and duty factor come from the
    // speed the body has (smoothed over about a step, the pushes make it
    // swing within a stride), so the paws always sweep the length the
    // legs reach. The plan (k, tempoIst) only sets the wished speed.
    if (R) vUhr += (Math.max(0, R.zustand.vx) - vUhr) * Math.min(1, dt / UHR_GLAETTUNG);
    if (ausSprung && (k >= 1 || kZiel < 1)) ausSprung = false;
    const U = R ? uhrWerte(m, vUhr, k) : G;
    const g = {
      period: mische(m, x => U[x].period),
      stance: mische(m, x => U[x].stance),
      lift: mische(m, x => GAITS[x].lift),
      carpalFlex: mische(m, x => GAITS[x].carpalFlex),
      tempo: k * mische(m, tempoVon),
    };
    // Distance the body will travel in `rest` seconds and the gait values at
    // that moment (k and the mix follow their eased schedules).
    const vorschau = rest => {
      const N = 8, h = rest / N;
      let weg = 0, kz = k, mz = m, vr = R ? Math.max(0, R.zustand.vx) : 0;
      for (let i = 0; i <= N; i++) {
        const kk = lerp(kVon, kZiel, smooth(kT + i * h / kDauer));
        const sw2 = smooth(w + i * h / wDauer), mm = {};
        for (const x of new Set([...Object.keys(von), ...Object.keys(nach)])) mm[x] = lerp(von[x] || 0, nach[x] || 0, sw2);
        const plan = kk * mische(mm, tempoVon);
        // Kraft-Rumpf: the body follows the planned speed with its own lag
        // (kraftrumpf.js TEMPO_ZUG); the paw lands where the body will be
        if (R && i) vr += (plan - vr) * (1 - Math.exp(-TEMPO_ZUG * h));
        const v = R ? vr : plan;
        weg += (i === 0 || i === N ? .5 : 1) * v * h;
        if (i === N) { kz = kk; mz = mm; }
      }
      const tz = R ? vr : kz * mische(mz, tempoVon), Uz = R ? uhrWerte(mz, vr, kz) : G;
      const pz = mische(mz, x => Uz[x].period), sz = mische(mz, x => Uz[x].stance);
      return { weg, k: kz, m: mz, reach: sz * tz * pz / 2, tempo: tz, stanceZeit: sz * pz };
    };
    const ruht = steht();
    const halt = kZiel === 0 && k === 0;
    // Offsets follow the mix by the shortest way round.
    const sw = smooth(w);
    for (const b of BEINE) {
      const zielO = mische(nach, x => OFFSETS[x][b]);
      offset[b] = offsetVon[b] + wrap(zielO - offsetVon[b]) * sw;
    }
    if (!ruht) phase += dt / g.period;
    const vIst = R ? R.zustand.vx : g.tempo;
    // (Kraft-Rumpf: where the body will be after this step at its own speed;
    // R.schritt below sets the exact value. Without it every swing target
    // lagged one frame, 41 px at 8 m/s, and the paws landed short.)
    weltX += vIst * dt;
    // (Kraft-Rumpf: a roll-off takes at least ROLL_ZEIT s; a short run
    // stance at a slow start rolled in one frame and the carpus jumped;
    // not in the gallop: its paws are snatched up, galopp.js)
    const rollAlle = Math.min(ROLL, g.stance * .3);
    const rollKraft = R && !m.gallop ? Math.min(g.stance * .5, Math.max(rollAlle, ROLL_ZEIT / g.period)) : rollAlle;

    const paths = {}, pfoten = {};
    for (const b of BEINE) {
      const L = beine[b], rollLen = rollKraft;
      if (!L.zuHause) {
        const fehler = wrap(phase + offset[b] - L.p);
        // After the stop the last squaring-up steps come a little quicker.
        // The pull acts only in the swing: a stance then always lasts its
        // share of the period and the paw leaves the ground where the gait
        // says, never too far behind the body.
        // While starting (slow body) a standing leg may wait as well: its
        // paw hardly drifts back, and the legs find their order before the
        // first flight phase can happen.
        const zug = L.schwingt ? 1 : clamp(1 - 2 * k, 0, 1);
        let rate = (halt ? NACHSETZEN : 1 + zug * clamp(2 * fehler, -KOPPLUNG, KOPPLUNG)) / g.period;
        // (Kraft-Rumpf: the pull never squeezes a swing below SCHWUNG_MIN s,
        // else a long run swing hurried into the pace's order whipped the carpus)
        if (R && L.schwingt && L.los && !halt) {
          const u = clamp((L.p - L.los.p) / (1 - L.los.p), 0, 1);
          rate = Math.min(rate, Math.max(1 / g.period, (1 - L.p) / Math.max(1e-3, (1 - u) * SCHWUNG_MIN)));
        }
        L.p += dt * rate;
        L.rate = rate;
        // swing → stance: the paw lands where the swing ended
        if (L.p >= 1) {
          L.p -= 1;
          if (L.schwingt) L.x = L.ziel ?? L.x;
          L.schwingt = false; L.los = null;
          // out of the leap the hind paws leave flat once; set down in the
          // gait they roll off again (they stayed flat for good before)
          if (L.ohneRoll === 'sprung') L.ohneRoll = false;
          // Squaring up: home when the body has stopped and the paw is on its spot.
          if (halt && Math.abs(L.x - (weltX + zentrum(b, 'stand', FAR_BIND))) <= HALT_TOLERANZ) { L.zuHause = true; L.p = 0; }
        }
        // Kraft-Rumpf: the body goes at its own speed, so a paw may be left
        // behind; a leg that is about to be stretched beyond its reach
        // lifts now, whatever its clock says (its clock then catches up)
        if (R && !L.schwingt && L.p < g.stance - rollLen && L.p > .3 * g.stance) {
          const vorn = VORN(b), piv = JOINTS[vorn ? 'scapula' : 'hip'], z = R.zustand[vorn ? 'zf' : 'zh'];
          // (where the pivot will be once the paw has rolled off)
          const d = Math.hypot(weltX + R.zustand.vx * rollLen * g.period + piv[0] - L.x, piv[1] + z - STAND_Y(b, FAR_BIND));
          if (d > (vorn ? REICHWEITE.vorn : REICHWEITE.hinten) - LOS_RAND) L.p = g.stance - rollLen;
        }
        // stance → swing: remember where and at which clock the pad left the ground
        if (!L.schwingt && L.p >= g.stance && L.p < 1) { const o = L.ohneRoll ? { dx: 0, dy: 0 } : gerollt(b, ROLL_MAX); L.los = { x: L.x + o.dx, dy: o.dy, p: L.p, gerollt: !L.ohneRoll, hub: L.sprungHub }; L.schwingt = true; L.sprungHub = undefined; }
        // stopped body, paw in stance on its spot and not rolling: done
        if (halt && L.p < g.stance - rollLen && Math.abs(L.x - (weltX + zentrum(b, 'stand', FAR_BIND))) <= HALT_TOLERANZ) { L.zuHause = true; L.p = 0; }
      }
      let x, y = 0, path;
      if (L.zuHause || !L.schwingt) {
        // Squaring-up steps after the stop are lifted straight, without
        // roll-off; a roll already under way when the body stops goes on.
        let bRoll = L.zuHause ? 0 : smooth((L.p - (g.stance - rollLen)) / rollLen);
        if (halt && bRoll === 0) L.ohneRoll = true;
        if (L.ohneRoll) bRoll = 0;
        const r = ROLL_MAX * bRoll, o = gerollt(b, r);
        x = L.x + o.dx; y = o.dy;
        path = { u: 0, roll: r, b: bRoll, support: bRoll <= 0 };
        L.ziel = null;
        L.xVor = null;
      } else {
        const u = clamp((L.p - L.los.p) / (1 - L.los.p), 0, 1);
        const rest = (1 - L.p) / (L.rate || 1 / g.period);
        // touchdown spot: reach ahead of the stance centre, where the body will
        // be then (speed and gait mix change on their known schedule)
        const z = vorschau(rest);
        L.ziel = weltX + z.weg + lerp(zentrum(b, 'stand', FAR_BIND), mische(z.m, x => zentrum(b, x, FAR_BIND)), z.k) + z.reach;
        // Kraft-Rumpf: the body goes at its own speed; the paw lands where
        // the body will really be, half a stance ahead at the real speed,
        // and a little further if the body is too fast (Raibert)
        // (a slow body at the start would put the first step behind the
        // rolled-off pad: a swing never goes back, it lands at least there
        // (squaring-up steps after the stop may);
        // a body braking hard would put it beyond the leg's reach: it lands
        // at most REICHWEITE − LANDE_RAND ahead of its pivot)
        if (R) {
          const vorn = VORN(b), piv = FERN(b) ? FAR_BIND[vorn ? 'farScapula' : 'farHip'] : JOINTS[vorn ? 'scapula' : 'hip'];
          // (height of the pivot at touchdown: in the flight out of the leap it
          // falls with g)
          const Z = R.zustand, frei = ausSprung && !R.kraefte.some(f => f.fy);
          const zLand = Z[vorn ? 'zf' : 'zh'] + (frei ? Z[vorn ? 'vzf' : 'vzh'] * rest + G_PX * rest * rest / 2 : 0);
          const dy = STAND_Y(b, FAR_BIND) - piv[1] - clamp(zLand, -45, 45);
          // a paw already moving forward (out of the leap) carries on at least
          // a third of its speed × swing time: the Hermite swing then slows
          // down to the touchdown without turning back
          const minVor = Math.max(0, (L.los.vx || 0) * (L.los.T ?? (1 - L.los.p) / (L.rate || 1 / g.period))) / 2;
          const vor = Math.sqrt(Math.max(0, ((vorn ? REICHWEITE.vorn : REICHWEITE.hinten) - LANDE_RAND) ** 2 - dy * dy));

          L.ziel = Math.min(Math.max(L.ziel + (vIst - g.tempo) * RAIBERT, halt ? -Infinity : L.los.x + minVor), weltX + z.weg + piv[0] + vor);
        }
        // gallop: the paw is whipped forward (galopp.js peitsche)
        const s = lerp(u * u * (3 - 2 * u), peitsche(u), m.gallop || 0);
        const start = L.los;
        // a paw that is already moving when its swing starts (out of the
        // leap) keeps its speed at first instead of stopping (Hermite term)
        const h10 = u - 2 * u * u + u * u * u, T = start.T ??= (1 - start.p) / (L.rate || 1 / g.period);
        x = lerp(start.x, L.ziel, s) + (start.vx || 0) * T * h10;
        // Kraft-Rumpf: the target follows the real body, which may slow down
        // during the swing; the paw then stays where it is instead of
        // swinging back, and lands there
        if (R && !halt && L.xVor != null && x < L.xVor) { x = L.xVor; L.ziel = Math.max(L.ziel, x); }
        L.xVor = x;
        // Short steps (starting, stopping, squaring up) lift and fold less.
        const f = clamp(1.4 * Math.abs(L.ziel - start.x) / Math.max(1, mische(m, x => G[x].stride)), HUB_MIN, 1);
        // hind paws: higher and picked up early (as pawPath in gaits.js)
        // gallop: every paw is snatched up at once (it leaves far behind the body)
        const frueh = lerp(VORN(b) ? 0 : HIND_FRUEH, GALOPP_FRUEH, m.gallop || 0);
        const hub = VORN(b) ? g.lift : g.lift * HIND_HUB, wu = u + frueh * u * (1 - u);
        y = start.dy * (1 - smooth(u)) + (start.vy || 0) * T * h10 - (start.hub ?? 1) * hub * f * Math.sin(Math.PI * wu) ** 2;
        const ra = L.los.gerollt ? 1 : 0;
        // (b: roll-off share placeLimbs reads at u = 0; a flat paw lifting has none,
        // its carpus flicked for one frame on squaring-up steps)
        path = { u, roll: ra * ROLL_MAX * (1 - smooth(u)), b: u === 0 ? ra : 1, support: false, cMax: g.carpalFlex * f, rollStart: ra };
      }
      path.ax = x - weltX;
      path.wx = x;
      path.y = y;
      paths[b] = path;
      pfoten[b] = { x, y: STAND_Y(b, FAR_BIND) + y, steht: path.u === 0, zuHause: L.zuHause };
    }

    // Kraft-Rumpf: the standing paws push the trunk, it moves by those forces
    if (R) {
      const stehen = BEINE.filter(b => paths[b].u === 0).map(b => {
        const L = beine[b], vorn = VORN(b), piv = JOINTS[vorn ? 'scapula' : 'hip'];
        return { id: b, vorn, paw: { x: pfoten[b].x, y: pfoten[b].y }, pivot: { x: piv[0], y: piv[1] },
          reichweite: vorn ? REICHWEITE.vorn : REICHWEITE.hinten, laenge: BEIN_LAENGE[vorn ? 'vorn' : 'hinten'],
          s: L.zuHause ? null : clamp(L.p / Math.max(.05, g.stance), 0, 1) };
      });
      const halt = kZiel === 0 && k === 0;
      const heim = stehen.length ? stehen.reduce((a, f, i) => a + f.paw.x - zentrum(BEINE.filter(b => paths[b].u === 0)[i], 'stand', FAR_BIND), 0) / stehen.length : R.zustand.x;
      const gwT = (m.gallop || 0) * k, st = clamp((tempoIst.gallop - TEMPO.gallop.min) / (TEMPO.gallop.max - TEMPO.gallop.min), 0, 1);
      // timing from the leg clocks: how long the support lasts, then how
      // long until the next paw lands (the flight the push must carry)
      const uhrRate = b => beine[b].rate || 1 / g.period;
      const amBoden = BEINE.filter(b => paths[b].u === 0 && !beine[b].zuHause);
      const bodenRest = amBoden.length ? Math.max(...amBoden.map(b => Math.max(0, g.stance - beine[b].p) / uhrRate(b))) : 0;
      const landungen = BEINE.filter(b => paths[b].u > 0).map(b => (1 - beine[b].p) / uhrRate(b)).filter(t => t > bodenRest);
      const luft = landungen.length && amBoden.length ? Math.min(...landungen) - bodenRest : 0;
      R.schritt(dt, stehen, { vSoll: g.tempo, duty: g.stance, k, halt, xSoll: heim, zSoll: gwT * SENKUNG * KRAFT_SENKUNG * (.5 + SENKUNG_SCHNELL * st), bodenRest, luft, stetig: k === 1 && kZiel === 1 && w >= 1 && Object.keys(TEMPO).every(x => tempoIst[x] === tempoSoll[x]) });
      weltX = R.zustand.x;
      for (const b of BEINE) paths[b].ax = paths[b].wx - weltX;
    }

    // Trunk, head and tail: the gaits' motion, scaled by the speed share.
    const zyklus = 2 * Math.PI * phase;
    const tp = p => k * mische(m, x => TORSO_PARAMS[x]?.[p] ?? 0);
    const bob = tp('bob') * Math.sin(2 * zyklus), pitch = tp('pitch') * Math.sin(zyklus + .45);
    // A floor pose is waiting (sit, down …): while braking the hip already
    // sinks a little (Patrick 15.12.2026: "noch während der Bewegung ein bisschen Sitz").
    const vor = VORSITZ * Math.min(vorRampe, 1 - k);
    let restH = 0, restS = 0;
    const rest = aufstehRest;
    if (rest) {
      rest.t = Math.min(1, rest.t + dt / rest.dauer);
      rest.zeit = (rest.zeit || 0) + dt;
      // Hermite: starts with the speed the rising had, ends at rest.
      const s = rest.t, D = rest.dauer, h0 = 2 * s ** 3 - 3 * s * s + 1, h1 = (s ** 3 - 2 * s * s + s) * D;
      restH = rest.huefte * h0 + rest.vH * h1; restS = rest.schulter * h0 + rest.vS * h1;
      if (rest.t >= 1 && rest.zeit >= KORR_ZEIT) aufstehRest = null;
    }
    const kr = R ? R.rumpf() : null;
    const body = kr
      ? { hipY: kr.hipY + vor + restH, shoulderY: kr.shoulderY + restS, spineFlex: tp('flex') * Math.sin(zyklus + .25), enabled: true }
      : { hipY: bob + pitch + vor + restH, shoulderY: bob - pitch + restS, spineFlex: tp('flex') * Math.sin(zyklus + .25), enabled: k > 0 || vor > 0 || restH !== 0 || restS !== 0 };
    // Gallop: flight physics for hip and shoulder, the loin rounds and
    // stretches (galopp.js), weighted by its share of the movement.
    const gw = k * (m.gallop || 0);
    if (gw > 0) {
      const T = TEMPO.gallop, staerke = clamp((tempoIst.gallop - T.min) / (T.max - T.min), 0, 1);
      // each end rises and falls with its own legs (their clocks)
      const uhr = b => beine[b].zuHause ? phase + OFFSETS.gallop[b] : beine[b].p;
      const bp = b => beinPhase(uhr(b), b);
      const r = galoppRumpf({ hinten: [bp('hindNear'), bp('hindFar')], vorn: [bp('frontNear'), bp('frontFar')] },
        { stance: (U.gallop || G.gallop).stance, period: (U.gallop || G.gallop).period, staerke });
      if (!R) { body.hipY += gw * r.hipY; body.shoulderY += gw * r.shoulderY; }
      const rund = R ? KRAFT_RUNDUNG : 1; body.lumbar = gw * r.lumbar * rund; body.thoracolumbar = gw * r.thoracolumbar * rund; body.tuck = gw * r.tuck * rund;
    }
    const slope = Math.atan2(body.shoulderY - body.hipY, 287), amt = k * mische(m, x => KOPF[x]);
    const head = { enabled: k > 0, cervical: -.65 * slope + amt * .032 * Math.sin(zyklus + .8), cranium: -.6 * slope + amt * .017 * Math.sin(zyklus + 1.45) };
    const trunk = trunkPose(body, head, null);
    const rute = [0, 0, 0, 0, 0, 0];
    const anteile = { ...Object.fromEntries(Object.entries(m).map(([x, a]) => [x, a * k])), stand: 1 - k };
    for (const [x, a] of Object.entries(anteile)) {
      if (a <= 0) continue;
      tailAngles(tailAt(x, zeit, { expression: ruteAusdruck }))
        .forEach((v, i) => { rute[i] += a * v; });
    }
    ['tailRoot', 'tail1', 'tail2', 'tail3', 'tail4', 'tail5'].forEach((n, i) => { if (rute[i]) trunk.angles[n] = (trunk.angles[n] || 0) + rute[i]; });

    const joints = posedTrunk(trunk, FAR_BIND);
    // Rest of the getting-up: neck, head and tail still come from the pose
    // and fade into the gait's own carriage.
    if (rest) {
      const P = uebergang(rest.von, 'stand', Math.min(1, rest.t0 + rest.t * rest.dauer / rest.posenDauer), rest.gang).p.joints;
      mischeZweige(joints, P, ['withers', 'tailRoot', 'pelvis'], 1 - smooth(rest.t), ['scapula', 'farScapula', 'hip', 'farHip', 'tailRoot', 'ilium']);
    }
    // A foreleg reaching far in its swing straightens its carpus (a folded
    // carpus shortens the leg; reaching beyond made the IK flip from one
    // frame to the next), and no swing target lies beyond the leg's reach.
    for (const b of BEINE) {
      const P = paths[b];
      if (!P || P.u === 0) continue;
      const piv = joints[FERN(b) ? (VORN(b) ? 'farScapula' : 'farHip') : (VORN(b) ? 'scapula' : 'hip')];
      const by = STAND_Y(b, FAR_BIND), t = { x: P.ax, y: by + P.y };
      const d = Math.hypot(t.x - piv.x, t.y - piv.y), weit = VORN(b) ? REICHWEITE.vorn : REICHWEITE.hinten;
      if (VORN(b) && P.cMax != null) P.cMax *= clamp((weit - d) / (R ? BEUGE_RAND : 45), 0, 1);
      if (d > weit - 3) { const f = (weit - 3) / d; P.ax = piv.x + (t.x - piv.x) * f; P.y = piv.y + (t.y - piv.y) * f - by; }
    }
    const targetError = placeLimbs(joints, { carpalFlex: g.carpalFlex }, paths, FAR_BIND);
    const correctives = gangAbschluss(joints);
    // Whatever still differs from the rising pose at the hand-over (trunk
    // tilt, leg angles) fades out instead of jumping, and the joints keep the
    // speed they had in the pose: the gap in position and in speed fades as a
    // Hermite curve (Patrick 15.12.2026: no sudden acceleration anywhere).
    if (rest) {
      if (!rest.korr) {
        rest.korr = {}; rest.g1 = {};
        for (const [n, q] of Object.entries(rest.naechste)) if (joints[n]) {
          rest.korr[n] = { x: q.x - weltX - joints[n].x, y: q.y - joints[n].y };
          rest.g1[n] = { x: joints[n].x + weltX, y: joints[n].y };
        }
      } else if (!rest.korrV && dt > 0) {
        // second frame: the gait's own speed is known now
        rest.korrV = {};
        // (paws carry their own speed in their swing path)
        for (const [n, g] of Object.entries(rest.g1)) if (joints[n] && !/Paw|Toe/.test(n)) {
          const vp = rest.naechsteV[n] || { x: 0, y: 0 };
          rest.korrV[n] = { x: vp.x - (joints[n].x + weltX - g.x) / dt, y: vp.y - (joints[n].y - g.y) / dt };
        }
      }
      const roh = Object.fromEntries(Object.entries(joints).map(([n, q]) => [n, q && Number.isFinite(q.x) ? { x: q.x, y: q.y } : q]));
      const T = KORR_ZEIT, s = Math.min(1, (rest.zeit - dt) / T);
      const h00 = 2 * s ** 3 - 3 * s * s + 1, h10 = (s ** 3 - 2 * s * s + s) * T;
      for (const [n, d] of Object.entries(rest.korr)) {
        const v = rest.korrV?.[n] || { x: 0, y: 0 };
        joints[n].x += d.x * h00 + v.x * h10; joints[n].y += d.y * h00 + v.y * h10;
      }
      // trunk, neck and tail keep their bone lengths while blending
      knochenTreu(joints, roh);
    }
    const support = { front: paths.frontNear.support, hind: paths.hindNear.support, frontFar: paths.frontFar.support, hindFar: paths.hindFar.support };
    return {
      mode: 'simulation', time: zeit, joints, trunk, body, head, support, targetError, farBind: FAR_BIND, correctives,
      // Head (Patrick 15.12.2026): trot, run and pace look ahead, stand and walk at the reader.
      welt: { x: weltX, tempo: R ? Math.max(0, vIst) : g.tempo, anteil: k, rumpf: R ? R.zustand : null, mix: m, befohlen, steht: steht(), pfoten, blick: k * ((m.trot || 0) + (m.run || 0) + (m.gallop || 0) + (m.pace || 0)) },
    };
  }

  // ---- S3: floor poses (sit, down, paw) ------------------------------------
  let modus = 'gang';          // 'gang' (gaits, stand) | 'pose' (floor poses)
  let haltung = 'stand';       // pose reached in pose mode
  let posenZiel = null;        // pose waited for while braking
  let vorRampe = 0;            // 0…1, the hip drop before the pose starts
  let posenWelt = 0;           // world x of the current pose's frame
  let lauf = null;             // running transition { von, nach, t, dauer }
  let plan = [];               // queued legs of the route
  let nachPose = null;         // gait command once the route is back at the stand
  let startT = 0, letzteHuefte = JOINTS.hip[1];
  let aufstehRest = null;      // rest of the rising while the gait already starts
  const fertig = {};
  const ganz = name => fertig[name] ??= presetPose(name, 1);
  const absprung = () => fertig['<absprung>'] ??= generatePose(ABSPRUNG, 1);
  const stehend = name => fertig['stand<' + name] ??= presetPose(name, zurueck(1));
  const dauer = (v, n) => POSEN_DAUER[`${v}>${n}`] ?? POSEN_DAUER[`${n}>${v}`] ?? 1.5;

  /** Legs of the way from one pose to another (stand ↔ any pose direct,
   * floor pose ↔ floor pose direct where POSEN_WEGE has it, else via sit). */
  function route(von, nach) {
    if (von === nach) return [];
    if (von === 'stand' || nach === 'stand' || POSEN_WEGE[`${von}>${nach}`] || POSEN_WEGE[`${nach}>${von}`]) return [[von, nach]];
    return [[von, 'sitz'], ['sitz', nach]];
  }

  /** Pose of a transition at t, its frame's world x and the world x of the target pose. */
  function uebergang(von, nach, t, gang = false) {
    if (gang === 'sprung') {
      const p = verbinde(ganz(von), absprung(), t, SPRUNG_WEGE[von]);
      return { p, rahmen: posenWelt, ende: posenWelt + p.verbindung.dx };
    }
    if (gang && nach === 'stand' && AUFBRUCH[von]) {
      const p = verbinde(ganz(von), stehend(von), t, AUFBRUCH[von]);
      return { p, rahmen: posenWelt, ende: posenWelt + p.verbindung.dx };
    }
    if (von === 'stand') return { p: presetPose(nach, ablauf(t)), rahmen: posenWelt, ende: posenWelt };
    if (nach === 'stand') return { p: presetPose(von, zurueck(t)), rahmen: posenWelt, ende: posenWelt };
    if (POSEN_WEGE[`${von}>${nach}`]) {
      const p = verbinde(ganz(von), ganz(nach), t, POSEN_WEGE[`${von}>${nach}`]);
      return { p, rahmen: posenWelt, ende: posenWelt + p.verbindung.dx };
    }
    // backwards along the stored way: the frame is that of the target pose
    const p = verbinde(ganz(nach), ganz(von), 1 - t, POSEN_WEGE[`${nach}>${von}`]);
    return { p, rahmen: posenWelt - p.verbindung.dx, ende: posenWelt - p.verbindung.dx };
  }

  /** Clock of the stand → pose transition at which the hip is as low as now. */
  function startUhr(name, huefte) {
    const tief = t => presetPose(name, ablauf(t)).joints.hip.y;
    if (tief(0) >= huefte) return 0;
    let a = 0, b = .5;
    if (tief(b) < huefte) return b;
    for (let i = 0; i < 18; i++) { const m = (a + b) / 2; if (tief(m) < huefte) a = m; else b = m; }
    return (a + b) / 2;
  }

  function posenPose(p, rahmen, ruhig) {
    const pfoten = {};
    for (const [b, d] of Object.entries(BEIN)) {
      const q = p.joints[d.pfote];
      pfoten[b] = { x: q.x + rahmen, y: q.y, steht: q.y >= BODEN_Y - 14 && !(p.verbindung?.pfoten?.[b] && !p.verbindung.pfoten[b].steht), zuHause: ruhig };
    }
    return { ...p, time: zeit, welt: { x: rahmen, tempo: 0, anteil: 0, mix: {}, befohlen, steht: ruhig, haltung: lauf ? null : haltung, pfoten, blick: 0 } };
  }

  /** Clock of the pose → stand transition at which all paws are home. */
  const aufsprungT = {};
  function aufsprung(von, gang) {
    const key = von + (gang ? '>gang' : '');
    if (aufsprungT[key] != null) return aufsprungT[key];
    // in the frame of the transition (posenWelt drops out)
    const S = uebergang(von, 'stand', 1, gang).p.joints;
    let t = .2;
    for (; t < 1; t += .01) {
      const J = uebergang(von, 'stand', t, gang).p.joints;
      if (Object.values(BEIN).every(d => Math.hypot(J[d.pfote].x - S[d.pfote].x, J[d.pfote].y - S[d.pfote].y) <= AUFSPRUNG_TOLERANZ)) break;
    }
    return (aufsprungT[key] = Math.min(t, 1));
  }

  /** What is left of the rising when the gait takes over: offsets and speeds
   * (px, px/s) of hip, shoulder and body, and how long they take to fade. */
  function aufstehen(l, u) {
    const h = .01, A = u.p.joints, B = uebergang(l.von, 'stand', Math.min(1, l.t + h), l.gang).p.joints;
    const zeitH = h * l.dauer;
    const huefte = A.hip.y - JOINTS.hip[1], schulter = A.scapula.y - JOINTS.scapula[1];
    const vH = (B.hip.y - A.hip.y) / zeitH, vS = (B.scapula.y - A.scapula.y) / zeitH, vX = (B.withers.x - A.withers.x) / zeitH;
    // long enough that the Hermite curve does not overshoot (|v·D| ≤ 2|r|)
    const D = clamp(1.6 * Math.max(Math.abs(huefte) / Math.max(1, Math.abs(vH)), Math.abs(schulter) / Math.max(1, Math.abs(vS))), .05, 1);
    const vHk = clamp(vH, -2 * Math.abs(huefte) / D, 2 * Math.abs(huefte) / D), vSk = clamp(vS, -2 * Math.abs(schulter) / D, 2 * Math.abs(schulter) / D);
    // the rising pose of this frame in world x: the gait's first frame shows it
    const dx = A.withers.x + u.rahmen - (u.ende + JOINTS.withers[0]);
    const naechste = Object.fromEntries(Object.entries(A).map(([n, q]) => [n, { x: q.x + u.rahmen, y: q.y }]));
    const naechsteV = Object.fromEntries(Object.entries(A).filter(([n]) => B[n]).map(([n, q]) => [n, { x: (B[n].x - q.x) / zeitH, y: (B[n].y - q.y) / zeitH }]));
    return { naechste, naechsteV, huefte, schulter, vH: vHk, vS: vSk, vX, dx, t: 0, dauer: D, von: l.von, t0: l.t, posenDauer: l.dauer, gang: l.gang };
  }

  function posenSchritt(dt) {
    zeit += dt;
    if (!lauf && plan.length) { const [v, n] = plan.shift(); const insGehen = !plan.length && n === 'stand' && GAENGE.includes(nachPose);
      const gang = insGehen && SPRUNG_GAENGE.includes(nachPose) && SPRUNG_DAUER[v] ? 'sprung' : insGehen && !!AUFBRUCH[v];
      lauf = { von: v, nach: n, t: startT, dauer: gang === 'sprung' ? SPRUNG_DAUER[v] : gang ? AUFBRUCH_DAUER[v] : dauer(v, n), gang }; startT = 0; }
    if (lauf) {
      if (lauf.gang === 'sprung' && R) return sprungSchritt(dt);
      lauf.t = Math.min(1, lauf.t + dt / lauf.dauer);
      const u = uebergang(lauf.von, lauf.nach, lauf.t, lauf.gang);
      // Getting up into a gait (Patrick 15.12.2026: no stop in between): once
      // the paws are home the gait takes over, the rest of the rising runs on
      // as a hip and shoulder offset that fades while Lenny starts to move.
      if (lauf.nach === 'stand' && nachPose && GAENGE.includes(nachPose) && !plan.length && lauf.t >= (lauf.gang === 'sprung' ? SPRUNG_UEBERGABE : aufsprung(lauf.von, lauf.gang))) {
        aufstehRest = aufstehen(lauf, u);
        const sprung = lauf.gang === 'sprung';
        // paws in the world at the hand-over (the leap leaves them anywhere)
        // paws in the world at the hand-over, with their speed (px/s): the leap leaves them anywhere
        const u2 = sprung ? uebergang(lauf.von, 'stand', Math.min(1, lauf.t + .01), lauf.gang).p.joints : null, hz = .01 * lauf.dauer;
        const pfoten = sprung ? Object.fromEntries(Object.entries(BEIN).map(([b, d]) => [b, { x: u.p.joints[d.pfote].x + u.rahmen, y: u.p.joints[d.pfote].y, vx: (u2[d.pfote].x - u.p.joints[d.pfote].x) / hz, vy: (u2[d.pfote].y - u.p.joints[d.pfote].y) / hz }])) : null;
        posenWelt = u.ende; haltung = 'stand';
        // the body keeps the forward speed it had while rising
        const kStart = clamp(aufstehRest.vX / tempoVon(nachPose), KSTART_MIN, sprung ? .95 : .6);
        lauf = null;
        return zumGang(dt, aufstehRest.dx, kStart, pfoten);
      }
      if (lauf.t >= 1) { posenWelt = u.ende; haltung = lauf.nach; lauf = null; }
      return posenPose(u.p, u.rahmen, false);
    }
    if (haltung === 'stand') return zumGang(dt);
    return posenPose(ganz(haltung), posenWelt, true);
  }

  /** Leap out of sit or down with the Kraft-Rumpf (K5, absprung.js): the
   * trunk moves by the ground forces of its paws; the pose gives the shape of
   * spine, head, tail and the lifted legs. Paws on the floor stay where they
   * are. Once the forepaws leave the floor the run takes over. */
  function sprungSchritt(dt) {
    const l = lauf;
    zeit += dt;
    if (!l.phys) {
      const A = ganz(l.von).joints;
      l.fest = { hindNear: A.hindPaw, hindFar: A.farHindPaw, frontNear: A.frontPaw, frontFar: A.farFrontPaw };
      const ik = solveFront(A.scapula, A.frontPaw);
      l.liegt = Math.hypot(ik.elbow.x - A.elbow.x, ik.elbow.y - A.elbow.y) > 5;
      const ziel = t => {
        const J = uebergang(l.von, 'stand', t, 'sprung').p.joints;
        return { hip: J.hip, scapula: J.scapula, vorn: J.frontPaw.y >= BODEN_Y - 11 ? J.frontPaw : null };
      };
      l.phys = absprungPhysik({ ziel, dauer: l.dauer, hinten: A.hindPaw, vorn: A.frontPaw, reichweite: REICHWEITE });
    }
    const P = l.phys;
    P.schritt(dt);
    l.t = P.t;
    const u = uebergang(l.von, 'stand', l.t, 'sprung');
    const p = sprungPose(u.p, P, l);
    const welt = Object.fromEntries(Object.entries(p.joints).map(([n, q]) => [n, q && Number.isFinite(q.x) && n !== 'scapulaGleit' ? { x: q.x + u.rahmen, y: q.y } : q]));
    if (!P.vornAm || P.abflug || P.ende) {
      // hand-over: the run goes on from this frame, joints with their speed
      const vor = l.vorBild || welt;
      const z = P.zustand;
      const naechsteV = Object.fromEntries(Object.entries(welt).filter(([n, q]) => q && Number.isFinite(q.x) && vor[n]).map(([n, q]) => [n, { x: (q.x - vor[n].x) / dt, y: (q.y - vor[n].y) / dt }]));
      aufstehRest = { naechste: welt, naechsteV, huefte: 0, schulter: 0, vH: 0, vS: 0, vX: z.vx, dx: 0, t: 0, dauer: KORR_ZEIT, von: l.von, t0: l.t, posenDauer: l.dauer, gang: 'sprung' };
      const pfoten = Object.fromEntries(Object.entries(BEIN).map(([b, d]) => [b, { x: welt[d.pfote].x, y: welt[d.pfote].y, vx: naechsteV[d.pfote]?.x || 0, vy: naechsteV[d.pfote]?.y || 0 }]));
      posenWelt = u.rahmen; haltung = 'stand'; lauf = null;
      const abstoss = { ...z, rahmen: u.rahmen, abflug: P.abflug, vornAm: P.vornAm };
      return zumGang(dt, 0, clamp(z.vx / tempoVon(nachPose), KSTART_MIN, .95), pfoten, abstoss);
    }
    l.vorBild = welt;
    return posenPose(p, u.rahmen, false);
  }

  /** The pose of the leap moved onto the physics' trunk (turned about its hip
   * and shifted), the legs of the paws on the floor solved to their spots. */
  function sprungPose(P0, P, l) {
    const J0 = P0.joints, z = P.zustand, o = J0.hip;
    const dphi = z.phi - Math.atan2(J0.scapula.y - o.y, J0.scapula.x - o.x), c = Math.cos(dphi), s = Math.sin(dphi);
    const bewege = q => ({ x: z.H.x + c * (q.x - o.x) - s * (q.y - o.y), y: z.H.y + s * (q.x - o.x) + c * (q.y - o.y) });
    const J = {};
    for (const [n, q] of Object.entries(J0)) J[n] = n === 'scapulaGleit' || !q || !Number.isFinite(q.x) ? q : bewege(q);
    for (const [b, d] of Object.entries(BEIN)) {
      const vorn = d.kind === 'front';
      // forepaws: where the pose has them on the floor, else where they stood last
      if (vorn && J0[d.pfote].y >= BODEN_Y - 11) l.fest[b] = J0[d.pfote];
      const fest = l.fest[b];
      const loes = vorn ? solveFront(J[d.pivot], fest) : solveHind(J[d.pivot], fest);
      for (const n of d.kette.slice(1)) {
        const key = n.startsWith('far') ? n[3].toLowerCase() + n.slice(4) : n;
        if (loes[key]) J[n] = { ...loes[key] };
      }
      // (a lying forearm is no IK shape: the pose's own leg at first, the
      // IK takes over in the first quarter, as in posenfolge's kleben)
      if (vorn && l.liegt && l.t < .25) for (const n of d.kette.slice(1)) J[n] = lerpP(J[n], bewege(J0[n]), 1 - smooth(l.t / .25));
    }
    begrenzeGelenke(J);
    const correctives = (P0.correctives || []).map(k => k.point ? { ...k, point: bewege(k.point) } : k);
    return { ...P0, joints: J, correctives, gelenke: pruefeGelenke(J) };
  }

  function zumGang(dt, dx = 0, kStart = 0, pfoten = null, abstoss = null) {
    {
      // back on four paws: the gait simulation takes over where the dog stands
      // (body still dx behind its stand place while rising into a gait)
      modus = 'gang';
      weltX = posenWelt + dx;
      for (const b of BEINE) Object.assign(beine[b], { x: posenWelt + zentrum(b, 'stand', FAR_BIND), zuHause: true, schwingt: false, los: null, p: 0, ohneRoll: false });
      gangBefohlen = 'stand';
      // Into the gallop the dog first lands in the run and then lengthens
      // his bounds (the gallop's trunk motion would start at once otherwise).
      const erst = nachPose === 'gallop' ? 'run' : nachPose;
      if (nachPose && nachPose !== 'stand') { gangBefehl(erst); kVon = Math.max(kVon, kStart); }
      if (pfoten) {
        // out of the leap: forepaws in the air swing on to land ahead, hind
        // paws on the floor roll off next; the clock follows the near forepaw
        const g = G[erst];
        // Kraft-Rumpf: the leap stretched the forepaws out to about where
        // they land; their swing ends soon, else the front end has nothing
        // to stand on for a quarter second
        const sprungUhr = R ? SPRUNG_SCHWUNG_KRAFT : SPRUNG_SCHWUNG;
        if (abstoss) {
          // K5: the run's clock starts where the leap leaves the paws. Lifted
          // forepaws land when the front end, falling freely from how the
          // push left it, is back at its height (SPRUNG_LANDUNG px lower);
          // forepaws still on the floor start their stance. The other legs
          // follow the run's order; a paw on the floor whose clock is past
          // its stance lifts now.
          const zf = abstoss.V.y - JOINTS.scapula[1], vzf = abstoss.vV.y;
          const tLand = (-vzf + Math.sqrt(Math.max(0, vzf * vzf + 2 * G_PX * (SPRUNG_LANDUNG - zf)))) / G_PX;
          const per = uhrWerte({ [erst]: 1 }, abstoss.vx, 0)[erst].period;
          const off = OFFSETS[erst];
          // (the legs are in the run's order already: no blend from the stand's)
          for (const b of BEINE) offset[b] = offsetVon[b] = off[b];
          phase = abstoss.vornAm ? frac(.02 - off.frontNear) : frac(1 - clamp(tLand, SPRUNG_SCHWUNG_MIN, (1 - g.stance) * per) / per - off.frontNear);
          for (const b of BEINE) {
            const L = beine[b], q = pfoten[b], p = frac(phase + off[b]);
            const amBoden = !VORN(b) || abstoss.vornAm;
            // (forepaws still on the floor reach out high in their first swing)
            if (amBoden && p < g.stance) Object.assign(L, { x: q.x, p, schwingt: false, los: null, zuHause: false, ohneRoll: 'sprung', sprungHub: VORN(b) ? SPRUNG_HUB_VORN : undefined });
            else {
              const pb = Math.max(p, g.stance);
              Object.assign(L, { x: q.x, p: pb, schwingt: true, los: { x: q.x, dy: q.y - STAND_Y(b, FAR_BIND), p: pb, gerollt: false, vx: q.vx, vy: q.vy, hub: VORN(b) ? SPRUNG_HUB_VORN : 1 }, zuHause: false, ohneRoll: VORN(b) ? false : 'sprung' });
            }
          }
        } else {
        for (const b of BEINE) {
          const L = beine[b], q = pfoten[b];
          if (VORN(b)) Object.assign(L, { x: q.x, p: sprungUhr, schwingt: true, los: { x: q.x, dy: q.y - STAND_Y(b, FAR_BIND), p: sprungUhr, gerollt: false, vx: q.vx, vy: q.vy, hub: .3 }, zuHause: false });
          // (Kraft-Rumpf: the hind paws carry the body until the forepaws
          // land, else the whole dog falls through a long flight)
          else Object.assign(L, { x: q.x, p: Math.max(0, g.stance - .004 - (b === 'hindFar' ? .03 : 0)), schwingt: false, los: null, zuHause: false, ohneRoll: 'sprung' });
        }
        phase = frac(sprungUhr - offset.frontNear);
        }
        ausSprung = !!R;
      }
      if (erst !== nachPose) gangBefehl(nachPose);
      // the trunk starts at rest where the pose left it, with the speed it had
      if (R) {
        const vx = aufstehRest ? clamp(aufstehRest.vX, 0, 1e4) : 0;
        // the trunk carries on from the rising pose: height and vertical
        // speed of hip and shoulder go to the physics (not to a fading
        // offset); out of the leap it leaves with the upward speed that
        // carries it until the forepaws land (the hind paws lift at once)
        if (abstoss) {
          // K5: the trunk goes on exactly as the leap's forces left it
          const a = abstoss, mV = VORN_ANTEIL;
          weltX = a.rahmen + (1 - mV) * (a.H.x - HUEFTE_X) + mV * (a.V.x - SCHULTER_X);
          R.setze({ x: weltX, vx: a.vx, zh: a.H.y - JOINTS.hip[1], vzh: a.vH.y, zf: a.V.y - JOINTS.scapula[1], vzf: a.vV.y, fehler: 0 }); vUhr = a.vx;
        } else {
        const r = aufstehRest, flug = pfoten ? (1 - SPRUNG_SCHWUNG_KRAFT) * uhrWerte({ [erst]: 1 }, vx, 0)[erst].period : 0;
        const hop = SPRUNG_HUB * G_PX * flug / 2;
        R.setze({ x: weltX, vx, zh: r ? r.huefte : 0, vzh: (r ? r.vH : 0) - hop, zf: r ? r.schulter : 0, vzf: (r ? r.vS : 0) - hop, fehler: 0 }); vUhr = vx;
        if (r) { r.huefte = r.schulter = r.vH = r.vS = 0; }
        }
      }
      nachPose = null;
      return gangSchritt(aufstehRest ? dt : 0);
    }
  }

  function befehl(ziel) {
    if (ziel !== 'stand' && !GAENGE.includes(ziel) && !POSEN.includes(ziel)) throw new Error('Unbekannter Befehl: ' + ziel);
    if (ziel === befohlen) return;
    befohlen = ziel;
    if (modus === 'gang') {
      if (POSEN.includes(ziel)) { posenZiel = ziel; gangBefehl('stand'); }
      else { posenZiel = null; vorRampe = 0; gangBefehl(ziel); }
      return;
    }
    // pose mode: the way starts where the running transition ends
    plan = route(lauf ? lauf.nach : haltung, POSEN.includes(ziel) ? ziel : 'stand');
    nachPose = POSEN.includes(ziel) ? null : ziel;
  }

  /** Speed (m/s) of a gait: the gait's values follow at TEMPO_BESCHL. */
  function setzeTempo(gang, mps) {
    if (!TEMPO[gang]) return;
    tempoSoll[gang] = clamp(mps, bereich(gang).min, bereich(gang).max);
  }
  function folgeTempo(dt) {
    for (const g of Object.keys(TEMPO)) {
      const soll = g === 'gallop' && bremsFuer ? Math.min(tempoSoll[g], TEMPO.run.max) : tempoSoll[g];
      if (tempoIst[g] === soll) continue;
      const d = soll - tempoIst[g], max = (bremsFuer && g === 'gallop' ? BREMS_BESCHL : TEMPO_BESCHL) * schwung * dt;
      tempoIst[g] += clamp(d, -max, max);
      Object.assign(G[g], gangBei(g, tempoIst[g]));
    }
  }
  /** Automatic mode: one speed, the gait follows it (walk → trot → run). */
  function auto(mps) {
    autoTempo = mps;
    if (!automatisch) return;
    const jetzt = GAENGE.includes(befohlen) ? befohlen : 'stand';
    const gang = gangFuer(mps, jetzt);
    if (gang !== jetzt && TEMPO[gang]) {
      // the new gait starts at the speed Lenny has now (no drop, no jump)
      const T = bereich(gang);
      tempoIst[gang] = clamp(TEMPO[jetzt] ? tempoIst[jetzt] : T.min, T.min, T.max);
      Object.assign(G[gang], gangBei(gang, tempoIst[gang]));
    }
    if (gang !== 'stand') setzeTempo(gang, mps);
    if (gang !== befohlen && (gang !== 'stand' || GAENGE.includes(befohlen))) befehl(gang);
  }

  function schritt(dt) {
    dt = clamp(dt, 0, .05);
    folgeTempo(dt);
    let p = bewegung(dt);
    if (glatt) p = glatt.anwenden(p, dt);
    if (haut) p = haut.anwenden(p, dt);
    return zehenUeberBoden(feder ? feder.anwenden(p, dt) : p);
  }

  /** Last guard (Patrick's rule: no bone below the floor): the smoothing
   * layers carry legs along with the body; a toe that ends up below the
   * floor turns up about its pad, as the gait's hanging toes do. */
  function zehenUeberBoden(p) {
    let J = null;
    for (const [pfote, zeh, fern] of [['frontPaw', 'frontToe'], ['hindPaw', 'hindToe'], ['farFrontPaw', 'farFrontToe', 1], ['farHindPaw', 'farHindToe', 1]]) {
      const P = p.joints[pfote], q = p.joints[zeh];
      if (!P || !q) continue;
      const boden = (fern ? FAR_BIND : Object.fromEntries(Object.entries(JOINTS)))[zeh][1];
      if (q.y <= boden + .5) continue;
      const L = Math.hypot(q.x - P.x, q.y - P.y);
      const z = Math.asin(clamp((boden - P.y) / L, -1, 1)), vorn = q.x >= P.x;
      J ??= { ...p.joints };
      J[zeh] = { x: P.x + (vorn ? 1 : -1) * Math.cos(z) * L, y: P.y + Math.sin(z) * L };
    }
    return J ? { ...p, joints: J } : p;
  }

  function bewegung(dt) {
    if (modus === 'pose') return posenSchritt(dt);
    vorRampe = posenZiel ? Math.min(1, vorRampe + dt / VOR_ZEIT) : 0;
    const p = gangSchritt(dt);
    letzteHuefte = p.joints.hip.y;
    const ruhig = !R || (Math.abs(R.zustand.z) < RUHE.z && Math.abs(R.zustand.th) < RUHE.th && Math.abs(R.zustand.vx) < RUHE.v);
    if (posenZiel && steht() && vorRampe >= 1 && ruhig) {
      // standing, hip already a little down: the pose takes over from the
      // clock at which its hip is just as low (no jump)
      modus = 'pose'; haltung = 'stand'; posenWelt = weltX; lauf = null;
      plan = route('stand', posenZiel); startT = startUhr(posenZiel, letzteHuefte);
      posenZiel = null; vorRampe = 0; nachPose = null;
    }
    return p;
  }

  return { befehl, schritt, get befohlen() { return befohlen; },
    /** Tail expression ('auto' = by gait, or a name of tail.js EXPRESSIONS);
     * the spring layer lets the tail swing over. */
    set rute(x) { ruteAusdruck = x; }, get rute() { return ruteAusdruck; },
    /** Drive: start, stop and speed changes this many times as fast (1 = standard). */
    set schwung(x) { schwung = clamp(x, .5, 2); }, get schwung() { return schwung; },
    /** Kraft-Rumpf (null with antrieb 'kinematisch'): state and paw forces. */
    get kraft() { return R; },
    /** Speed control: `tempo(gang, m/s)` per gait; `automatik(an)` + `fahrt(m/s)`
     * let the speed pick the gait. */
    tempo: setzeTempo, tempoVon: g => tempoSoll[g], bereich, tempoIst: () => (modus === 'gang' ? (R ? Math.max(0, R.zustand.vx) / PX_PRO_M : mische(mix(), g => TEMPO[g] ? tempoIst[g] : 0) * kJetzt()) : 0),
    automatik(an) { automatisch = !!an; if (an) auto(autoTempo); }, get automatisch() { return automatisch; }, fahrt: auto, get steht() { return modus === 'gang' ? steht() : !lauf && !plan.length; },
    get weltX() { return modus === 'gang' ? weltX : posenWelt; }, get haltung() { return modus === 'gang' ? (steht() ? 'stand' : null) : (lauf ? null : haltung); } };

}
