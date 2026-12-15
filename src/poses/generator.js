/** Stage G1 – pose generator.
 *
 * A pose is described by a small set of plain parameters (a "spec") instead
 * of hand-placed joints. The generator turns a spec into a full rig pose
 * (same shape as poseAt/sitPose, so contourAt, farContours and svg.mjs work
 * unchanged):
 *
 *   trunk  vorn / hinten  height change of the shoulder pivot (scapula) and the
 *                         hip in px (positive = up). The trunk root and pitch
 *                         are solved so both pivots land exactly there.
 *          vor            shift of the shoulder pivot forwards in px.
 *          schulterblatt [dx, dy]  slide of the shoulder blade over the
 *                         ribs in px (it has no joint to the trunk).
 *          lende, ruecken, becken
 *                         flexion of the loin (lumbar), the thoracolumbar spine
 *                         and the pelvis (tuck), in degrees.
 *   head   hals, kopf     neck and skull rotation in degrees (positive = down,
 *                         the dog faces right, y points down); the neck keeps
 *                         its carriage when the trunk pitches. maul = jaw opening.
 *   tail   rute           one of the tail expressions of tail.js (calm, happy,
 *                         fearful …) or six joint angles in degrees.
 *   legs   beine.vorn / hinten (+ vornFern / hintenFern, default = near side)
 *          { pfote: [dx, dy] }       IK: paw target relative to the bind paw
 *          { vorPivot: dx, y }       IK: paw dx in front of its pivot at height y
 *          { winkel: [deg …] }       FK: absolute segment directions
 *                                    (0° = forward, 90° = down), for poses the
 *                                    pantograph does not describe (forearm on
 *                                    the floor in the down and the play bow).
 *          beugen / zehen / heben    carpal flex, toe flex (deg), swing lift (px)
 *   order  folge { hinten: [a, z], vorn: [a, z] }  share of the transition in
 *                         which rear and front move (rear first when lying down)
 *
 * `amount` 0…1 blends every number from the neutral stand to the spec, so a
 * preset doubles as a transition (lying down, sitting up …).
 */
import { JOINTS, FAR_BIND as DEFAULT_FAR_BIND } from '../skeleton/stand.js';
import { trunkFK } from '../skeleton/rig.js';
import { FRONT, HIND, LIMB_BIND, solveFront, solveHind } from '../skeleton/limbs.js';
import { posedTrunk } from '../animation/assemble.js';
import { tailAt, tailAngles, EXPRESSIONS } from '../animation/tail.js';
import { ARTBOARD } from '../geometry/contour.js';
import { pruefeGelenke, begrenzeGelenke, gelenkWinkel, GELENKE } from '../skeleton/gelenke.js';

const DEG = Math.PI / 180;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const smooth = x => { const t = clamp(x, 0, 1); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a + (b - a) * t;
const P = xy => ({ x: xy[0], y: xy[1] });
const dir = d => ({ x: Math.cos(d * DEG), y: Math.sin(d * DEG) });
const ang = (a, b) => Math.atan2(b.y - a.y, b.x - a.x) / DEG;
/** Shortest-way angle blend in degrees. */
const lerpAngle = (a, b, t) => a + (((b - a + 540) % 360) - 180) * t;

export const TAIL_JOINTS = Object.freeze(['tailRoot', 'tail1', 'tail2', 'tail3', 'tail4', 'tail5']);
const LIMBS = Object.freeze({
  front: ['scapula', 'shoulder', 'elbow', 'carpus', 'frontPaw', 'frontToe'],
  hind: ['hip', 'stifle', 'hock', 'hindPaw', 'hindToe'],
});
const SEG_LENGTHS = Object.freeze({
  front: [FRONT.La, FRONT.Lb, FRONT.Lc, FRONT.meta, FRONT.toe],
  hind: [HIND.La, HIND.Lb, HIND.Lc, HIND.toe],
});
/** Segment directions of the bind (stand) pose, in degrees. */
export const BIND_DIRS = Object.freeze(Object.fromEntries(Object.entries(LIMBS).map(([kind, names]) => {
  const B = LIMB_BIND[kind];
  return [kind, Object.freeze(names.slice(1).map((n, i) => ang(P(B[names[i]]), P(B[n]))))];
})));
const far = n => 'far' + n[0].toUpperCase() + n.slice(1);

/** Tail joint angles (radians) for an expression name or an array in degrees.
 * `zeit` (s) runs the expression's own wag (v6.6 kernel: sideways swing,
 * seen from the side). */
export function tailFor(rute, zeit = 0) {
  if (!rute) return TAIL_JOINTS.map(() => 0);
  if (Array.isArray(rute)) return TAIL_JOINTS.map((_, i) => (rute[i] || 0) * DEG);
  if (!EXPRESSIONS[rute]) throw new Error('Unbekannter Rutenausdruck: ' + rute);
  const a = tailAngles(tailAt('stand', zeit, { expression: rute }));
  return TAIL_JOINTS.map((_, i) => a[i] || 0);
}

/** Trunk (root offset + pitch) such that the scapula pivot sits at `scap`
 * and the hip pivot at height `hipY`. Three equations, three unknowns,
 * a few Newton steps with a numerical Jacobian. */
function solveTrunk(angles, scap, hipY) {
  let v = [0, 0, 0];
  const f = ([x, y, pitch]) => {
    const { joints: j } = trunkFK({ x, y, pitch, angles });
    return [j.scapula.x - scap.x, j.scapula.y - scap.y, j.hip.y - hipY];
  };
  for (let it = 0; it < 12; it++) {
    const r = f(v);
    if (Math.hypot(...r) < 1e-6) break;
    const J = [0, 1, 2].map(k => { const h = k === 2 ? 1e-5 : 1e-3; const w = [...v]; w[k] += h; return f(w).map((q, i) => (q - r[i]) / h); });
    // columns J[k]; solve J·d = -r (Cramer)
    const M = [[J[0][0], J[1][0], J[2][0]], [J[0][1], J[1][1], J[2][1]], [J[0][2], J[1][2], J[2][2]]];
    const det = m => m[0][0] * (m[1][1] * m[2][2] - m[1][2] * m[2][1]) - m[0][1] * (m[1][0] * m[2][2] - m[1][2] * m[2][0]) + m[0][2] * (m[1][0] * m[2][1] - m[1][1] * m[2][0]);
    const D = det(M);
    const d = [0, 1, 2].map(k => det(M.map((row, i) => row.map((c, j) => j === k ? -r[i] : c))) / D);
    v = v.map((q, k) => q + d[k]);
  }
  return { x: v[0], y: v[1], pitch: v[2] };
}

/** FK leg from its pivot along absolute segment directions (degrees). */
function fkLeg(kind, root, dirs) {
  const names = LIMBS[kind], out = { [names[0]]: root };
  let p = root;
  names.slice(1).forEach((n, i) => {
    const L = SEG_LENGTHS[kind][i];
    let a = dirs[i] * DEG;
    // a segment that would reach below the floor lies on it instead
    // (turned the shorter way), bones never pass through the floor
    if (p.y + Math.sin(a) * L > BODEN_Y) {
      const q = Math.asin(clamp((BODEN_Y - p.y) / L, -1, 1));
      const near = b => Math.abs(Math.atan2(Math.sin(b - a), Math.cos(b - a)));
      a = near(q) <= near(Math.PI - q) ? q : Math.PI - q;
    }
    p = { x: p.x + Math.cos(a) * L, y: p.y + Math.sin(a) * L };
    out[n] = p;
  });
  return { ...out, error: 0 };
}

/** Share of a transition after which the forearm starts to swing forward. */
const FOLGE = .4;
/** Lowest a bone point may go: its centre stays 3 px (≈ 0.5 cm) above the
 * floor line, bones never pass through the floor (Patrick 15.12.2026). */
export const BODEN_Y = ARTBOARD.groundY - 3;
const tiefster = leg => Math.max(...Object.values(leg).filter(q => q && q.y !== undefined).map(q => q.y));
/** Segment directions of a foreleg leaning onto a paw on its floor spot. */
function lehnen(root, paw) {
  const l = solveFront(root, paw), names = LIMBS.front;
  return names.slice(1).map((n, i) => ang(l[names[i]], l[n]));
}
/** Two-bone fit: point between a and b at distances la, lb, the one of the
 * two solutions closest to `nah` (stretched towards b if out of reach). */
function zwischen(a, b, la, lb, nah, gut = () => true) {
  const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy);
  if (d >= la + lb - 1e-6 || d < 1e-6) return { x: a.x + dx / d * la, y: a.y + dy / d * la };
  const x = (d * d + la * la - lb * lb) / (2 * d), h = Math.sqrt(Math.max(0, la * la - x * x));
  const m = { x: a.x + dx / d * x, y: a.y + dy / d * x };
  const c = [{ x: m.x - dy / d * h, y: m.y + dx / d * h }, { x: m.x + dy / d * h, y: m.y - dx / d * h }];
  const dist = q => Math.hypot(q.x - nah.x, q.y - nah.y) + (gut(q) ? 0 : 1e6);
  return dist(c[0]) <= dist(c[1]) ? c[0] : c[1];
}
/** Foreleg by `winkel` with the paw glued to its spot: shoulder blade and
 * upper arm follow the angles, forearm and metacarpus reach the paw. */
function klebeVorn(leg0, paw) {
  // Forearm and metacarpus keep the carpus angle of the blended leg (so it
  // changes smoothly, never flips to its mirror image); the upper arm turns
  // so this pair reaches the glued paw (the elbow solution nearest to the
  // blended one).
  const fore = ang(leg0.elbow, leg0.carpus) * DEG, meta = ang(leg0.carpus, leg0.frontPaw) * DEG;
  const bau = d => {
    const rEff = Math.hypot(FRONT.Lc + FRONT.meta * Math.cos(d), FRONT.meta * Math.sin(d));
    const beta = Math.atan2(FRONT.meta * Math.sin(d), FRONT.Lc + FRONT.meta * Math.cos(d));
    const elbow = zwischen(leg0.shoulder, paw, FRONT.Lb, rEff, leg0.elbow);
    const u = Math.atan2(paw.y - elbow.y, paw.x - elbow.x) - beta;
    return { ...leg0, elbow, carpus: { x: elbow.x + Math.cos(u) * FRONT.Lc, y: elbow.y + Math.sin(u) * FRONT.Lc }, frontPaw: paw };
  };
  // the blended angles may bend the carpus past its limit: hold it there
  let d = meta - fore, leg = bau(d);
  const { min, max } = GELENKE.handwurzel;
  const w = gelenkWinkel(leg, 'handwurzel');
  if (w > max || w < min) {
    const zu = (w > max ? w - max : w - min) * DEG;
    const a = bau(d + zu), b = bau(d - zu);
    const fehl = l => { const x = gelenkWinkel(l, 'handwurzel'); return Math.max(0, x - max, min - x); };
    leg = fehl(a) <= fehl(b) ? a : b;
  }
  // toes stay flat on the floor, they only rise (never dip) with the leg
  const t = { x: leg0.frontToe.x - leg0.frontPaw.x, y: leg0.frontToe.y - leg0.frontPaw.y };
  const toe = { x: paw.x + t.x, y: paw.y + t.y };
  if (toe.y > BODEN_Y) { const l = Math.hypot(t.x, t.y), dy = BODEN_Y - paw.y; toe.y = BODEN_Y; toe.x = paw.x + Math.sign(t.x || 1) * Math.sqrt(Math.max(0, l * l - dy * dy)); }
  return { ...leg, frontPaw: { ...paw }, frontToe: toe };
}
function solveLeg(kind, root, spec = {}, bindPaw, s, start = BIND_DIRS[kind], kleben = null) {
  if (spec.winkel) {
    // Fold, do not stretch (Patrick 14.12.2026: lying down looked like a
    // rubber band): the foreleg bends at the elbow first, the forearm and
    // paw swing forward later. If the later segments would then pass
    // through the floor, they swing earlier, just as far as needed.
    const spaet = kind === 'front' ? [0, 0, FOLGE, FOLGE, FOLGE] : [0, 0, 0, 0];
    const at = q => fkLeg(kind, root, start.map((b, i) => lerpAngle(b, spec.winkel[i] ?? b, i === 0 ? s : Math.max(q, spaet[i] ? smooth((s - spaet[i]) / (1 - spaet[i])) : s))));
    let leg = at(0);
    if (tiefster(leg) > BODEN_Y) {
      let best = leg;
      for (let q = .02; q <= 1.0001; q += .02) {
        const l = at(q);
        if (tiefster(l) < tiefster(best)) best = l;
        if (tiefster(l) <= BODEN_Y) { best = l; break; }
      }
      leg = best;
    }
    return kleben && kind === 'front' ? klebeVorn(leg, kleben) : leg;
  }
  let target = { ...bindPaw };
  if (spec.pfote) target = { x: bindPaw.x + spec.pfote[0] * s, y: bindPaw.y + spec.pfote[1] * s };
  if (spec.vorPivot !== undefined) target = { x: lerp(bindPaw.x, root.x + spec.vorPivot, s), y: lerp(bindPaw.y, spec.y ?? bindPaw.y, s) };
  const opts = { carpalFlex: (spec.beugen || 0) * DEG * s, toeFlex: (spec.zehen || 0) * DEG * s, lift: (spec.heben || 0) * s };
  return kind === 'front' ? solveFront(root, target, opts) : solveHind(root, target, opts);
}

/** Height a paw is lifted in a step (px, ≈ 3 cm). */
export const SCHRITT_HUB = 18;
/** Step window of one leg; the far leg steps first (raw transition share). */
export function schrittFenster([a, z], side) {
  const d = side ? .12 : 0;
  return [Math.max(0, a - d), Math.max(.05, z - d)];
}
/** Raw share 0…1 of a step and the paw lift at that point. */
export function schrittAnteil(roh, [a, z]) {
  const u = clamp((roh - a) / (z - a), 0, 1);
  return { u: smooth(u), bogen: Math.sin(Math.PI * u) };
}
/** IK leg that steps (Patrick 15.12.2026: paws stick to the floor): the paw
 * stays on its spot, is lifted in its window [a, z] and set down on the spot
 * of the end pose; it never slides. */
function schrittBein(kind, root, spec, bindPaw, fenster, roh, endRoot) {
  const { u, bogen } = schrittAnteil(roh, fenster);
  let ziel = bindPaw;
  if (u > 0) {
    // spot of the end pose: in front of the pivot (vorPivot), or where the
    // paw stood relative to its pivot (keeps the stand's leg slope)
    const r1 = roh >= 1 ? root : endRoot();
    const r0 = JOINTS[kind === 'front' ? 'scapula' : 'hip'];
    const t1 = spec.vorPivot !== undefined ? { x: r1.x + spec.vorPivot, y: spec.y ?? bindPaw.y }
      : { x: bindPaw.x + r1.x - r0[0], y: bindPaw.y };
    // a short shuffle stays low, a real step lifts the paw ≈ 3 cm
    const hub = Math.min(SCHRITT_HUB, .6 * Math.hypot(t1.x - bindPaw.x, t1.y - bindPaw.y));
    ziel = { x: lerp(bindPaw.x, t1.x, u), y: lerp(bindPaw.y, t1.y, u) - hub * bogen };
  }
  return kind === 'front' ? solveFront(root, ziel) : solveHind(root, ziel);
}

/** Moves every point of a pose by dx (whole dog along the floor). */
export function verschiebe(joints, dx, correctives = []) {
  if (!dx) return;
  for (const [k, q] of Object.entries(joints)) if (k !== 'scapulaGleit' && q && typeof q.x === 'number') joints[k] = { ...q, x: q.x + dx };
  for (const c of correctives) if (c.point) c.point = { ...c.point, x: c.point.x + dx };
}

/** Builds the rig pose for a spec at `amount` (0 = stand, 1 = full pose). */
/** Every leg joint stays inside its anatomical limits (gelenke.js); the paw
 * then stops short of an impossible target. `gelenkgrenzen: false` switches
 * this off (studies, tests); `gelenke` then lists the violations. */
export function generatePose(spec = {}, amount = 1, { farBind: FAR_BIND = DEFAULT_FAR_BIND, gelenkgrenzen = true } = {}) {
  // A number blends every part together (smoothed); an object
  // { rumpf, kopf, rute } gives each part its own, already eased amount
  // (timing.js), so parts can move one after the other and overshoot.
  const getrennt = typeof amount === 'object';
  const s = getrennt ? amount.rumpf ?? 1 : smooth(amount);
  let sK = getrennt ? amount.kopf ?? s : s;
  const sT = getrennt ? amount.rute ?? s : s;
  if (getrennt) amount = clamp(s, 0, 1);
  // Order of the movement (Patrick 15.12.2026: lying down = rear first, the
  // front follows shortly after; throwing everything down at once looks like
  // a fall). `folge: { hinten: [start, end], vorn: [start, end] }` gives the
  // share of the transition in which rear and front move; going back
  // (amount 1 → 0) runs the order in reverse, so the dog gets up front first.
  const roh = getrennt ? clamp(s, 0, 1) : clamp(amount, 0, 1);
  const roh2 = ([a, z]) => clamp((roh - a) / (z - a), 0, 1);
  const teil = r => smooth(roh2(r));
  const sH = spec.folge?.hinten ? teil(spec.folge.hinten) : s;
  const sV = spec.folge?.vorn ? teil(spec.folge.vorn) : s;
  // the head goes down with the front
  if (spec.folge?.vorn && !getrennt) sK = sV;
  const t = spec.rumpf || {}, k = spec.kopf || {}, legs = spec.beine || {};
  const angles = {};
  const add = (j, v) => { if (v) angles[j] = (angles[j] || 0) + v; };
  add('lumbar', (t.lende || 0) * DEG * sH);
  add('spine', (t.ruecken || 0) * DEG * s);
  add('pelvis', (t.becken || 0) * DEG * sH);
  const tail = tailFor(spec.rute), tail0 = tailFor(null);
  TAIL_JOINTS.forEach((j, i) => add(j, lerp(tail0[i], tail[i], sT)));
  const scap = { x: JOINTS.scapula[0] + (t.vor || 0) * sV, y: JOINTS.scapula[1] - (t.vorn || 0) * sV };
  const hipY = JOINTS.hip[1] - (t.hinten || 0) * sH;
  // Solve without the neck first (the neck does not move the pivots), then
  // let the neck keep its carriage against the trunk pitch.
  const root = solveTrunk(angles, scap, hipY);
  add('withers', -root.pitch + (k.hals || 0) * DEG * sK);
  add('occiput', (k.kopf || 0) * DEG * sK);
  const trunk = { ...root, angles, jawOpen: Math.max(0, (k.maul || 0) * DEG * sK) };
  const joints = posedTrunk(trunk, FAR_BIND);
  // Shoulder blade slides over the ribs ([dx, dy] px, e.g. down when lying
  // with the forelegs stretched); the legs hang from the moved pivot.
  const gleit = { x: (t.schulterblatt?.[0] || 0) * sV, y: (t.schulterblatt?.[1] || 0) * sV };
  joints.scapulaGleit = gleit;
  for (const n of ['scapula', 'farScapula']) joints[n] = { x: joints[n].x + gleit.x, y: joints[n].y + gleit.y };
  // end pose (for the spot a stepping paw goes to), built once on demand
  let ende = null;
  const endPose = () => ende ??= generatePose(spec, 1, { farBind: FAR_BIND, gelenkgrenzen });
  // Paws stick to the floor (Patrick 15.12.2026): one end stays glued, the
  // rest of the dog follows. `anker: 'vorn'`: the forepaws stay on their
  // spot; the whole dog moves back or forth as far as the end pose needs it
  // (rear and front together, whichever leads), and a foreleg given by
  // `winkel` starts from the leg that leans onto the glued paw. Legs solved
  // by IK aim at fixed floor spots anyway; they move only in a step.
  let verschub = 0, anker = false;
  if (spec.anker === 'vorn' && legs.vorn?.winkel) {
    anker = true;
    verschub = roh >= 1 ? JOINTS.frontPaw[0] - solveLeg('front', joints.scapula, legs.vorn, P(JOINTS.frontPaw), 1).frontPaw.x
      : endPose().verschub * Math.max(sH, sV, spec.folge?.hinten ? 1 - (1 - roh2(spec.folge.hinten)) ** 2 : 0);
    verschiebe(joints, verschub);
    trunk.x += verschub;
  }
  let error = 0;
  for (const side of ['', 'far']) {
    const n = j => side ? far(j) : j;
    const bind = side ? { front: P(FAR_BIND.farFrontPaw), hind: P(FAR_BIND.farHindPaw) } : { front: P(JOINTS.frontPaw), hind: P(JOINTS.hindPaw) };
    for (const kind of ['front', 'hind']) {
      const key = (kind === 'front' ? 'vorn' : 'hinten') + (side ? 'Fern' : '');
      const legSpec = legs[key] ?? legs[kind === 'front' ? 'vorn' : 'hinten'];
      const sLeg = kind === 'front' ? sV : sH;
      const solved = legSpec?.schritt && !legSpec.winkel
        ? schrittBein(kind, joints[n(LIMBS[kind][0])], legSpec, bind[kind], schrittFenster(legSpec.schritt, side), roh, () => endPose().joints[n(LIMBS[kind][0])])
        : solveLeg(kind, joints[n(LIMBS[kind][0])], legSpec, bind[kind], sLeg, ...(anker && kind === 'front' && legSpec?.winkel ? [lehnen(joints[n('scapula')], bind.front), bind.front] : []));
      for (const j of LIMBS[kind]) joints[n(j)] = solved[j];
      error = Math.max(error, solved.error);
    }
  }
  const begrenzt = gelenkgrenzen ? begrenzeGelenke(joints) : [];
  const correctives = typeof spec.korrekturen === 'function' ? spec.korrekturen(joints, amount, { hinten: spec.folge?.hinten ? roh2(spec.folge.hinten) : amount, vorn: spec.folge?.vorn ? roh2(spec.folge.vorn) : amount }) : [];
  return {
    mode: 'pose', preset: spec.name, time: 0, joints, trunk, body: { enabled: true }, head: { enabled: true },
    tail: { enabled: false }, correctives, floor: ARTBOARD.groundY, targetError: error, farBind: FAR_BIND,
    support: { front: true, hind: true, frontFar: true, hindFar: true },
    render: { ...(spec.darstellung || {}) },
    gelenke: pruefeGelenke(joints), begrenzt, verschub,
  };
}
