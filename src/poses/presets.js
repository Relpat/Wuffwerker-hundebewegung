/** Stage G1 – pose presets for Lenny (names as used on wuffwerker.de).
 * Every preset is a plain spec for generatePose (generator.js); `pose(name,
 * amount, overrides)` builds it. Overrides are merged one level deep, so a
 * scene can say e.g. { rute: 'happy' } or { kopf: { hals: 20 } }.
 */
import { generatePose, tailFor } from './generator.js';
import { EXPRESSIONS } from '../animation/tail.js';
import { sitPose, SIT } from '../animation/poses.js';
import { CONTOUR_REGIONS } from '../geometry/contour.js';

const smooth = x => { const t = Math.max(0, Math.min(1, x)); return t * t * (3 - 2 * t); };

/** Folded hind leg (sit, down): same pose-space corrections as the sit. */
function hindFold(amount) {
  const fold = smooth((amount - .2) / .5), settle = smooth(amount / .6);
  const h = CONTOUR_REGIONS.hind[0];
  return [
    { cmd: h, from: h - 1, to: h + 1, t: .5, weight: settle },
    { cmd: h + 1, weight: fold },
    { cmd: h + 2, from: h + 1, to: h + 4, t: .5, dy: 4, weight: fold },
    { cmd: h + 11, from: h + 10, to: h + 14, t: .25, weight: fold },
    { cmd: h + 12, from: h + 10, to: h + 14, t: .5, weight: fold },
    { cmd: h + 13, from: h + 10, to: h + 14, t: .75, weight: fold },
  ];
}

/** Foreleg folded on the floor (down, play bow): the front of the upper arm
 * and the brisket stay between forechest and forearm instead of folding. */
function foreFold(amount) {
  const w = smooth(amount / .7), f = CONTOUR_REGIONS.front[0], b = CONTOUR_REGIONS.belly[0];
  return [
    { cmd: f, from: f - 1, to: f + 1, t: .5, weight: w },
    { cmd: f + 11, from: f + 10, to: b, t: .5, weight: w },
    { cmd: b, from: f + 11, to: b + 1, t: .5, weight: w },
    { cmd: b + 1, from: b, to: b + 2, t: .5, weight: w },
  ];
}

/** Pulls single outline anchors onto the line between their neighbours
 * (for small folds at the end of a pose). */
const relax = (amount, cmds) => cmds.map(cmd => ({ cmd, from: cmd - 1, to: cmd + 1, t: .5, weight: smooth((amount - .4) / .6) }));
const R = CONTOUR_REGIONS;
/** Hind leg swinging back into the sploot:
 * the back of the thigh would fold over the buttock half way, so both are
 * kept straight during the whole move. */
const streckHinten = amount => [R.hind[1], R.tailUnder[0]].map(cmd => ({ cmd, from: cmd - 1, to: cmd + 1, t: .5, weight: smooth(amount / .4) }));

export const PRESETS = Object.freeze({
  locker: {
    // transition in seconds [lively, tired] (estimate; Patrick 15.12.2026: real durations)
    dauer: [.6, 1],
    label: 'Locker stehen', gruppe: 'Grundposen',
    text: 'Entspannt, Gewicht gleich verteilt, Rute locker.',
    rute: 'calm',
  },
  sitz: {
    // transition in seconds [lively, tired] (estimate; Patrick 15.12.2026: real durations)
    dauer: [.9, 1.6],
    label: 'Sitz', gruppe: 'Grundposen', text: 'Gerader Sitz, Vorderbeine senkrecht.', basis: 'sitz',
    // the chest sinks a little between the shoulder blades
    rumpf: { schulterblatt: [0, 10] },
  },
  platz: {
    // transition in seconds [lively, tired] (estimate; Patrick 15.12.2026: real durations)
    dauer: [1.6, 2.8],
    label: 'Platz', gruppe: 'Grundposen', text: 'Sphinx-Platz: Brust und Ellbogen am Boden, Hinterbeine untergeschlagen.',
    // Joint limits (gelenke.js, 15.12.2026): upper arm steeper so the elbow
    // closes to 42° (was 26°), loin and pelvis round so the hip stays ≥ 50°,
    // hind paws further forward so the knee stays ≥ 42°.
    // lie down rear first, the front follows shortly after (Patrick 15.12.2026)
    folge: { hinten: [0, .85], vorn: [.3, 1] },
    // forepaws stay where they stand, the hind paws too (IK on their spot)
    anker: 'vorn',
    rumpf: { vorn: -134, hinten: -150, vor: -10, lende: -12, becken: -15, schulterblatt: [-6, 16] },
    kopf: { hals: -6, kopf: 6 },
    rute: [18, 28, 30, 12, 4, 2],
    beine: {
      vorn: { winkel: [62, 140, -1, 4, 8] },
      // hind paws stay while the rear goes down and back over them; lying,
      // they shuffle the last bit under the body
      hinten: { vorPivot: 80, y: 470, schritt: [.5, .72] },
    },
    // `teile`: amount of rear and front on their own clock (folge)
    korrekturen: (j, a, teile = { hinten: a, vorn: a }) => [...hindFold(teile.hinten), ...foreFold(teile.vorn), ...relax(teile.hinten, [R.belly[0], R.belly[1], R.hind[0], R.hind[0] + 1]),
      // rear already down, front still standing: the elbow tucks against the chest (as in the sit)
      { cmd: R.front[1], from: R.front[1] - 1, to: R.front[1] + 1, t: .3, weight: smooth(teile.hinten / .5) },
      // flank fold while the rear goes down over the glued hind paws
      { cmd: R.hind[0], from: R.hind[0] - 1, to: R.hind[0] + 1, t: .5, weight: smooth(teile.hinten / .3) }],
  },
  pfote: {
    // transition in seconds [lively, tired] (estimate; Patrick 15.12.2026: real durations)
    dauer: [1.8, 3.2],
    label: 'Pfote geben', gruppe: 'Tricks', text: 'Aus dem Sitz hebt Lenny die nahe Vorderpfote nach vorn.', basis: 'sitz',
    // first sit, then lift the paw (Patrick 15.12.2026: not both at once)
    folge: { sitz: [0, .6], pfote: [.5, 1] },
    // the shoulder blade tips forward and up: the paw reaches further
    rumpf: { schulterblatt: [18, -16] },
    beine: { vorn: { winkel: [60, 75, -5, 15, 30] } },
  },
  spielverbeugung: {
    // transition in seconds [lively, tired] (estimate; Patrick 15.12.2026: real durations)
    dauer: [.6, 1.2],
    label: 'Spielverbeugung', gruppe: 'Körpersprache', text: 'Vorne tief, Po hoch, Rute wedelt: Lass uns spielen!',
    // elbows close to 40° at most (gelenke.js; was 13°): upper arm steeper, chest a little higher
    // the front goes down first, the rear stays up
    folge: { vorn: [0, .75], hinten: [.25, 1] },
    // forepaws stay, the dog bows back over them
    anker: 'vorn',
    rumpf: { vorn: -132, hinten: 0, vor: -24, schulterblatt: [-6, 16] },
    kopf: { hals: -4, kopf: 8, maul: 8 },
    rute: 'happy',
    beine: {
      vorn: { winkel: [70, 136, -4, -2, 8] },
      vornFern: { winkel: [70, 140, 2, 0, 10] },
      // the dog bows back over its forepaws: the hind paws step back once
      hinten: { schritt: [.18, .45] },
    },
    korrekturen: (j, a) => [...foreFold(a), ...relax(a, [R.throat[1], R.front[0] + 1])],
  },
  schnueffeln: {
    // transition in seconds [lively, tired] (estimate; Patrick 15.12.2026: real durations)
    dauer: [.8, 1.5],
    label: 'Schnüffeln', gruppe: 'Körpersprache', text: 'Nase am Boden, Rute locker.',
    rumpf: { vorn: -62, vor: 14 },
    kopf: { hals: 70, kopf: -14 },
    korrekturen: (j, a) => relax(a, [R.throat[0], R.throat[0] + 1]),
    rute: 'calm',
  },
  starr: {
    // transition in seconds [lively, tired] (estimate; Patrick 15.12.2026: real durations)
    dauer: [.4, .8],
    label: 'Starr, fixierend', gruppe: 'Körpersprache', text: 'Steif, Gewicht nach vorn, Kopf hoch, Rute hoch und steif.',
    rumpf: { vorn: 6, vor: 12 },
    kopf: { hals: -18, kopf: 4 },
    rute: [64, 6, 2, 0, -2, -2],
    // paws stay on their spots (Patrick 15.12.2026), the body leans forward
  },
  angst: {
    // transition in seconds [lively, tired] (estimate; Patrick 15.12.2026: real durations)
    dauer: [.5, 1],
    label: 'Angst, geduckt', gruppe: 'Körpersprache', text: 'Geduckt mit gebeugten Beinen, Gewicht nach hinten, Rute eingeklemmt.',
    rumpf: { vorn: -46, hinten: -62, vor: -18, lende: -10, becken: 10 },
    kopf: { hals: 22, kopf: -4 },
    rute: 'fearful',
    korrekturen: (j, a) => relax(a, [R.belly[1], R.hind[0]]),
    // paws stay on their spots (Patrick 15.12.2026), the body ducks back
    darstellung: { mimik: 'angst' },
  },
  wegsehen: {
    // transition in seconds [lively, tired] (estimate; Patrick 15.12.2026: real durations)
    dauer: [.6, 1.2],
    label: 'Wegsehen', gruppe: 'Körpersprache', text: 'Beschwichtigen: Kopf abgewandt, Körper ruhig.',
    kopf: { hals: 8 },
    rute: 'calm',
    darstellung: { kopfZurueck: true, mimik: 'wegsehen' },
  },
  schlafen: {
    // transition in seconds [lively, tired] (estimate; Patrick 15.12.2026: real durations)
    dauer: [4, 7],
    label: 'Schlafen', gruppe: 'Ruhe',
    text: 'Auf dem Bauch, Hinterbeine nach hinten und Vorderbeine nach vorn gestreckt, Kopf zwischen den Pfoten am Boden, Augen zu.',
    // Patrick 14.12.2026: nicht „Platz“ als Befehl, sondern entspannt liegen.
    // Shoulder blade slides down and back over the ribs, so the withers do
    // not stand up as a hump (Patrick 14.12.2026).
    // Hind legs stretched back to the joint limits (hip ≤ 180°, hock ≤ 175°,
    // gelenke.js): the pelvis tips a little, the legs slope to the floor.
    // Two stages (Patrick 15.12.2026: paws stick to the floor): first the
    // down (rear first, paws on their spots), then, lying on the chest, the
    // legs stretch out; only then may they slide, they carry no weight.
    vorstufe: ['platz', .55], anheben: { hinten: 40, vorn: 20 },
    rumpf: { vorn: -142, hinten: -165, becken: 8, schulterblatt: [-10, 32] },
    kopf: { hals: 64, kopf: -66 },
    // relaxed (Patrick 16.12.2026: „alles muss gemütlich auf dem Boden
    // liegen“): the tail drops from the root and lies flat on the floor
    rute: [-10, -5, 5, 20, 30, 20],
    beine: {
      vorn: { winkel: [30, 50, 0, 0, 2] },
      hinten: { winkel: [150, 172, 167, 180] },
    },
    korrekturen: (j, a, teile = { hinten: a, vorn: a }) => [...foreFold(teile.vorn), ...relax(teile.hinten, [R.belly[0], R.belly[1]]), ...relax(teile.vorn, [R.throat[0], R.throat[0] + 1, R.throat[1]]), ...streckHinten(teile.hinten),
      // while the hind legs pass under the lifted rear, the hock fold stays smooth
      ...[R.hind[0] + 11, R.hind[0] + 12].map(cmd => ({ cmd, from: cmd - 1, to: cmd + 1, t: .5, weight: Math.sin(Math.PI * Math.min(1, a / .85)) }))],
    // the tail lies on the floor beside the stretched hind leg: in the side
    // view they overlap (the renderer draws the tail on its own, ruteEigen)
    darstellung: { mimik: 'schlafen', beinVorKopf: true, ruteAmBoden: true },
  },
  schlafenPfote: {
    // Patrick 16.12.2026: the other sleeping position, the head resting on
    // the forepaws. Same lying body as „Schlafen“; the neck stays a little
    // higher so the chin lies on the near forearm, which is drawn under it.
    basis: 'schlafen', dauer: [4, 7],
    label: 'Schlafen, Kopf auf der Pfote', gruppe: 'Ruhe',
    text: 'Auf dem Bauch, Hinterbeine nach hinten gestreckt, Kinn auf der Vorderpfote, Augen zu.',
    kopf: { hals: 55, kopf: -62 },
    darstellung: { mimik: 'schlafen', beinVorKopf: false },
  },
  eingerollt: {
    // Patrick 16.12.2026: curled up asleep. The side view cannot show it
    // (the back bends only up and down there), so this is the 2D base only:
    // the down with head and tail low (forelegs as in the down). The
    // curl itself is the 3D bend `dreh3d` (pose3d): the rear swings round to
    // the dog's left, the head turns back to it, the tail wraps to the nose.
    // Simulation only (3D does not go on the website): not in the generator.
    basis: 'platz', nur3d: true, dauer: [3, 5],
    label: 'Eingerollt (3D)', gruppe: 'Ruhe',
    text: 'Eingerollt: Rücken rund, Beine unter dem Körper, Kopf an der Hüfte, Rute an der Nase. Nur als 3D-Pose.',
    kopf: { hals: 56, kopf: -62 },
    rute: [-10, -5, 5, 20, 30, 20],
    dreh3d: { seitbiegen: 170, kopfDrehen: 150, rute: 120 },
    darstellung: { mimik: 'schlafen', beinVorKopf: true, ruteAmBoden: true },
  },
});

const merge = (a = {}, b = {}) => {
  const out = { ...a };
  for (const [k, v] of Object.entries(b)) out[k] = v && typeof v === 'object' && !Array.isArray(v) && typeof a[k] === 'object' && !Array.isArray(a[k]) ? { ...a[k], ...v } : v;
  return out;
};

/** Full spec of a preset (base preset resolved, overrides merged). */
export function presetSpec(name, overrides = {}) {
  const p = PRESETS[name];
  if (!p) throw new Error('Unbekannte Pose: ' + name);
  const base = p.basis && p.basis !== 'sitz' ? presetSpec(p.basis) : {};
  const { basis, ...own } = p;
  const spec = merge(merge(base, own), overrides);
  spec.name = name;
  spec.basis = p.basis === 'sitz' ? 'sitz' : undefined;
  if (base.korrekturen && !own.korrekturen) spec.korrekturen = base.korrekturen;
  return spec;
}

/** Tail angles (degrees) the pose starts from, for the idle tail swing:
 * the sit's own tail unless angles are given, else the named expression. */
export function ruteGrad(name, overrides = {}) {
  const spec = presetSpec(name, overrides);
  if (Array.isArray(spec.rute)) return spec.basis === 'sitz' ? SIT.tailAngles.map((r, i) => spec.rute[i] ?? r / DEG) : tailFor(spec.rute).map(r => r / DEG);
  return (spec.basis === 'sitz' ? SIT.tailAngles : tailFor(spec.rute)).map(r => r / DEG);
}

/** Idle tail (Patrick 14.12.2026: much less, and if anything sideways): a
 * tail with an expression wags sideways the way the v6.6 kernel moves it,
 * seen from the side (calm about 1°, happy clearly more, at the
 * expression's own pace). A tail given as angles (sit, floor, stiff) only
 * sways ±1° at the root. Returns { dauer (s), bei(phase 0…1) → degrees }. */
const WEDEL_RUHIG = { sitz: 3.6, pfote: 2.6, platz: 3.6, schlafen: 5.2, schlafenPfote: 5.2, eingerollt: 5.2, starr: 3 };
export function ruteWedel(name, overrides = {}) {
  const spec = presetSpec(name, overrides);
  if (spec.basis !== 'sitz' && typeof spec.rute === 'string') {
    const dauer = 1 / EXPRESSIONS[spec.rute].hz;
    return { dauer, bei: ph => tailFor(spec.rute, ph * dauer).map(r => r / DEG) };
  }
  const grad0 = ruteGrad(name, overrides);
  return { dauer: WEDEL_RUHIG[name] ?? 2.6, bei: ph => grad0.map((g, i) => g + (i ? 0 : Math.sin(2 * Math.PI * ph))) };
}

const mischen = (a, b, u) => {
  if (typeof a === 'number' || typeof b === 'number') return (a ?? 0) + ((b ?? 0) - (a ?? 0)) * u;
  if (Array.isArray(a) || Array.isArray(b)) return Array.from({ length: Math.max(a?.length || 0, b?.length || 0) }, (_, i) => mischen(a?.[i], b?.[i], u));
  return Object.fromEntries([...new Set([...Object.keys(a || {}), ...Object.keys(b || {})])].map(k => [k, mischen(a?.[k], b?.[k], u)]));
};
const LIMB_NAMES = { vorn: ['scapula', 'shoulder', 'elbow', 'carpus', 'frontPaw', 'frontToe'], hinten: ['hip', 'stifle', 'hock', 'hindPaw', 'hindToe'] };
/** A pose reached over another one (`vorstufe: [name, share]`): up to the
 * share the dog takes the other pose, then it blends on from there; the
 * body keeps its place on the floor, the legs go from their angles in the
 * first pose to their own. */
function zweiStufen(spec, amount) {
  const a = Math.max(0, Math.min(1, typeof amount === 'object' ? amount.rumpf ?? 1 : amount));
  const [name0, bis] = spec.vorstufe;
  if (a < bis) {
    const p = pose(name0, a / bis);
    p.preset = spec.name;
    return p;
  }
  const u = (a - bis) / (1 - bis);
  const p0 = pose(name0, 1), spec0 = presetSpec(name0), j0 = p0.joints;
  const winkelVon = (kind, side) => {
    const n = LIMB_NAMES[kind].map(k => side ? 'far' + k[0].toUpperCase() + k.slice(1) : k);
    return n.slice(1).map((k, i) => Math.atan2(j0[k].y - j0[n[i]].y, j0[k].x - j0[n[i]].x) / DEG);
  };
  const beine = {};
  for (const kind of ['vorn', 'hinten']) for (const side of ['', 'Fern']) {
    const ziel = spec.beine?.[kind + side] ?? spec.beine?.[kind];
    // shortest way round for every segment direction
    beine[kind + side] = { winkel: winkelVon(kind, side).map((w, i) => w + ((((ziel.winkel[i] ?? w) - w + 540) % 360) - 180) * u) };
  }
  const mix = {
    name: spec.name,
    // the rear lifts a little so the hind legs can pass under it
    rumpf: (() => {
      const r = mischen(spec0.rumpf, spec.rumpf, u), bogen = Math.sin(Math.PI * Math.min(1, u / .85));
      return { ...r, hinten: r.hinten + (spec.anheben?.hinten ?? 0) * bogen, vorn: r.vorn + (spec.anheben?.vorn ?? 0) * bogen };
    })(), kopf: mischen(spec0.kopf, spec.kopf, u),
    rute: Array.isArray(spec0.rute) && Array.isArray(spec.rute) ? mischen(spec0.rute, spec.rute, u) : spec.rute,
    beine,
    korrekturen: (j) => [
      ...(spec0.korrekturen ? spec0.korrekturen(j, 1, { hinten: 1, vorn: 1 }).map(c => ({ ...c, weight: (c.weight ?? 1) * (1 - u) })) : []),
      ...(spec.korrekturen ? spec.korrekturen(j, u, { hinten: u, vorn: u }) : []),
    ],
    darstellung: u >= .5 ? spec.darstellung : spec0.darstellung,
  };
  // Hind legs: from the folded down to stretched back the angles alone
  // would swing the paws through the floor. The paws slide back along the
  // floor (lying, they carry no weight) on IK, and only near the end the
  // leg takes its own angles.
  const v = p0.verschub || 0;
  const ende = generatePose({ ...mix, beine: { ...beine, hinten: spec.beine.hinten, hintenFern: spec.beine.hintenFern ?? spec.beine.hinten } }, 1).joints;
  const auf = smooth((u - .7) / .3);
  const huefte = generatePose(mix, 1).joints;
  const ziel0 = 172; // toe direction the stretched paw turns to (deg)
  for (const side of ['', 'Fern']) {
    const n = k => side ? 'far' + k[0].toUpperCase() + k.slice(1) : k;
    const von = { x: j0[n('hindPaw')].x - v, y: j0[n('hindPaw')].y }, bis = ende[n('hindPaw')];
    const w = smooth(u), hip = huefte[n('hip')];
    const ziel = { x: von.x + (bis.x - von.x) * w, y: von.y + (bis.y - von.y) * w };
    // the paw stays on the floor: never further back than the leg reaches
    const reich = .97 * (HIND.Lv + HIND.Lb), dy = ziel.y - hip.y;
    ziel.x = Math.max(ziel.x, hip.x - Math.sqrt(Math.max(0, reich * reich - dy * dy)));
    const bind = JOINTS.hindPaw;
    // the toes stretch back through straight down (sole stays below); the
    // paw rises just as far as the toes need (toeDrop in solveHind)
    const zehen = (ziel0 - HIND.toeAngle / DEG) * smooth((u - .45) / .4);
    mix.beine['hinten' + side] = { pfote: [ziel.x - bind[0], ziel.y - bind[1]], zehen };
  }
  let p = generatePose(mix, 1);
  if (auf > 0) {
    for (const side of ['', 'Fern']) {
      const n = k => side ? 'far' + k[0].toUpperCase() + k.slice(1) : k;
      const names = LIMB_NAMES.hinten.map(n);
      const ik = names.slice(1).map((k, i) => Math.atan2(p.joints[k].y - p.joints[names[i]].y, p.joints[k].x - p.joints[names[i]].x) / DEG);
      const ziel = (spec.beine['hinten' + side] ?? spec.beine.hinten).winkel;
      mix.beine['hinten' + side] = { winkel: ik.map((w, i) => w + ((((ziel[i] ?? w) - w + 540) % 360) - 180) * auf) };
    }
    p = generatePose(mix, 1);
  }
  // the chest lies on the floor: the body stays where the down put it
  verschiebe(p.joints, v, p.correctives);
  p.trunk.x += v;
  p.verschub = v;
  return p;
}

/** Builds a preset pose. The sit and poses built on it use the approved
 * sitPose (A2.3) and only change what the preset adds. */
export function pose(name, amount = 1, overrides = {}) {
  const spec = presetSpec(name, overrides);
  if (spec.vorstufe) return zweiStufen(spec, amount);
  if (spec.basis !== 'sitz') return generatePose(spec, amount);
  // The sit is one blended pose: per-part timing uses the trunk amount.
  if (typeof amount === 'object') amount = Math.max(0, Math.min(1, amount.rumpf ?? 1));
  // A tail given as angles (degrees) replaces the sit's tail.
  const params = Array.isArray(spec.rute) ? { ...SIT, tailAngles: SIT.tailAngles.map((r, i) => (spec.rute[i] ?? r / DEG) * DEG) } : SIT;
  // `folge`: sit first, then the preset's own move (raw amount, eased inside)
  const teil = r => r ? Math.max(0, Math.min(1, (amount - r[0]) / (r[1] - r[0]))) : amount;
  const p = klebenderSitz(teil(spec.folge?.sitz), params);
  p.mode = 'pose'; p.preset = name; p.render = { ...(spec.darstellung || {}) };
  return applyOnSit(p, spec, teil(spec.folge?.pfote));
}

import { BIND_DIRS, verschiebe, schrittFenster, schrittAnteil, SCHRITT_HUB } from './generator.js';
import { solveFront, solveHind, HIND } from '../skeleton/limbs.js';
import { JOINTS } from '../skeleton/stand.js';

/** Sit with paws that stick to the floor (Patrick 15.12.2026): the forepaws
 * stay on their spot, the dog sits back; the hind paws tuck forward under
 * the body in one step each (far one first) instead of sliding. */
export const SITZ_SCHRITT = [.3, .62];
function klebenderSitz(amount, params) {
  const p = sitPose(amount, { params });
  const fix = q => q.joints.frontPaw.x;
  p.verschub = JOINTS.frontPaw[0] - fix(p);
  verschiebe(p.joints, p.verschub, p.correctives);
  if (amount <= 0) return p;
  const p1 = sitPose(1, { params });
  verschiebe(p1.joints, JOINTS.frontPaw[0] - fix(p1));
  for (const side of ['', 'far']) {
    const n = k => side ? 'far' + k[0].toUpperCase() + k.slice(1) : k;
    const bind = { x: JOINTS.hindPaw[0], y: JOINTS.hindPaw[1] };
    const ende = { x: p1.joints[n('hip')].x + params.pawAhead, y: params.pawY };
    const { u, bogen } = schrittAnteil(amount, schrittFenster(SITZ_SCHRITT, side));
    const hub = Math.min(SCHRITT_HUB, .6 * Math.hypot(ende.x - bind.x, ende.y - bind.y));
    const ziel = { x: bind.x + (ende.x - bind.x) * u, y: bind.y + (ende.y - bind.y) * u - hub * bogen };
    const hi = solveHind(p.joints[n('hip')], ziel);
    for (const k of ['hip', 'stifle', 'hock', 'hindPaw', 'hindToe']) p.joints[n(k)] = hi[k];
  }
  return p;
}
import { pruefeGelenke } from '../skeleton/gelenke.js';
const DEG = Math.PI / 180;
const LEG = ['scapula', 'shoulder', 'elbow', 'carpus', 'frontPaw', 'frontToe'];
const LEN = (j, a, b) => Math.hypot(j[b].x - j[a].x, j[b].y - j[a].y);
/** Changes on top of the sit: near foreleg by FK directions (paw), head. */
function applyOnSit(p, spec, amount) {
  const s = smooth(amount);
  const j = p.joints;
  const w = spec.beine?.vorn?.winkel;
  // directions and lengths of the near foreleg before the shoulder blade slides
  const cur = LEG.slice(1).map((n, i) => Math.atan2(j[n].y - j[LEG[i]].y, j[n].x - j[LEG[i]].x) / DEG);
  const lens = LEG.slice(1).map((n, i) => LEN(j, LEG[i], n));
  // Shoulder blade slide (as in generatePose): the pivots move, legs that
  // stand keep their paw on the floor (re-solved), an FK leg hangs from it.
  const gl = spec.rumpf?.schulterblatt;
  if (gl) {
    const g = { x: gl[0] * s, y: gl[1] * s };
    j.scapulaGleit = g;
    for (const n of ['scapula', 'farScapula']) j[n] = { x: j[n].x + g.x, y: j[n].y + g.y };
    for (const side of w ? ['far'] : ['', 'far']) {
      const n = name => side ? 'far' + name[0].toUpperCase() + name.slice(1) : name;
      const solved = solveFront(j[n('scapula')], { ...j[n('frontPaw')] });
      for (const name of LEG) j[n(name)] = solved[name];
    }
  }
  if (w) {
    let q = j.scapula;
    LEG.slice(1).forEach((n, i) => {
      // the paw comes off the floor first (forearm and paw fold), then the
      // leg reaches forward: it never slides on the floor
      const si = i >= 2 ? smooth(amount / .5) : s;
      const d = (cur[i] + (((w[i] - cur[i] + 540) % 360) - 180) * si) * DEG;
      q = { x: q.x + Math.cos(d) * lens[i], y: q.y + Math.sin(d) * lens[i] };
      j[n] = q;
    });
  }
  p.gelenke = pruefeGelenke(j);
  return p;
}
export { BIND_DIRS };
