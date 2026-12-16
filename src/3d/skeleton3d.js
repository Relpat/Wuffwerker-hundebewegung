/** Stage E1 – 3D skeleton.
 *
 * Starting point is the 2D rig pose (pose.joints, side plane): it already
 * solves stand, gaits, sit, down … with the pantograph legs. E1 lifts it into
 * 3D (every joint gets a depth z: legs left/right of the midline) and then
 * adds the rotations the side view cannot show:
 *
 *   seitbiegen    lateral bend of the back (deg, + = the dog's left, +z),
 *                 spread over thorax, T13 and L4; hind legs and tail follow.
 *   kopfDrehen    turn of neck and head to the side (deg, + = left),
 *                 spread over C7, C4 and C1.
 *   kopfNeigen    roll of the head about the skull axis (deg, + = left ear down).
 *   rute          sideways tail angle (deg, + = left), spread over the tail.
 *   abspreizen    { vornNah, vornFern, hintenNah, hintenFern }: leg lifted
 *                 outwards about the body's long axis (deg, + = away from
 *                 the midline). Near legs are the dog's right legs.
 *   ziele         { hindNear, frontNear, hindFar, frontFar: { ziel: [x, y, z], w } }:
 *                 the whole leg swings about its top joint (shoulder blade,
 *                 hip) so the paw points at `ziel`, by the share w (0–1).
 *                 Used by the turn (wende.js): a standing paw stays on its
 *                 spot while the body turns above it.
 *
 * Result: joint positions [x, y, z] and, per bone "a>b", a rigid transform
 * from the bind pose (rotation matrix R, posed start pa, bind start ba), so
 * volumes riding on a bone follow it in all three axes.
 *
 * World: x forward, y down, z away from the viewer (dog's left = +z).
 */
import { JOINTS, FAR_BIND } from '../skeleton/stand.js';

/** Depth of the leg joints (px). Shoulder blades lie on the rib cage, so
 * they sit wider than the paws (the legs stand under the body). */
export const LEG_Z = Object.freeze({
  scapula: 44, shoulder: 40, elbow: 36, carpus: 34, frontPaw: 34, frontToe: 34,
  hip: 38, stifle: 38, hock: 34, hindPaw: 34, hindToe: 34,
});
export const FAR = Object.freeze({ scapula: 'farScapula', shoulder: 'farShoulder', elbow: 'farElbow', carpus: 'farCarpus', frontPaw: 'farFrontPaw', frontToe: 'farFrontToe', hip: 'farHip', stifle: 'farStifle', hock: 'farHock', hindPaw: 'farHindPaw', hindToe: 'farHindToe' });
const NEAR_OF = Object.fromEntries(Object.entries(FAR).map(([n, f]) => [f, n]));

/** Depth of a joint in the bind pose. */
export const zOf = name => (name in LEG_Z ? -LEG_Z[name] : name in NEAR_OF ? LEG_Z[NEAR_OF[name]] : 0);
const B2 = { ...JOINTS, ...FAR_BIND };
export const BIND3 = Object.freeze(Object.fromEntries(Object.entries(B2).map(([n, [x, y]]) => [n, Object.freeze([x, y, zOf(n)])])));

// ---- small 3D helpers -------------------------------------------------------
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const norm = a => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const mulMV = (M, v) => [0, 1, 2].map(i => M[i][0] * v[0] + M[i][1] * v[1] + M[i][2] * v[2]);
export const mulMM = (A, B) => [0, 1, 2].map(i => [0, 1, 2].map(j => A[i][0] * B[0][j] + A[i][1] * B[1][j] + A[i][2] * B[2][j]));
/** Rotation matrix about a unit axis (Rodrigues). */
export function axisAngle([x, y, z], t) {
  const c = Math.cos(t), s = Math.sin(t), C = 1 - c;
  return [
    [c + x * x * C, x * y * C - z * s, x * z * C + y * s],
    [y * x * C + z * s, c + y * y * C, y * z * C - x * s],
    [z * x * C - y * s, z * y * C + x * s, c + z * z * C],
  ];
}
const rotZ = t => axisAngle([0, 0, 1], t);
const rad = d => d * Math.PI / 180;

// ---- body parts -------------------------------------------------------------
const TAIL = ['tailRoot', 'tail1', 'tail2', 'tail3', 'tail4', 'tail5', 'tailTip'];
const legJoints = (part, side) => (part === 'front'
  ? ['scapula', 'shoulder', 'elbow', 'carpus', 'frontPaw', 'frontToe']
  : ['hip', 'stifle', 'hock', 'hindPaw', 'hindToe']).map(j => (side === 'far' ? FAR[j] : j));
const HIND_ALL = [...legJoints('hind', 'near'), ...legJoints('hind', 'far')];
const HEAD = ['occiput', 'nose', 'jaw', 'chin'];

/** Bones that carry volumes or are drawn (a>b). */
const chainBones = c => c.slice(1).map((b, i) => [c[i], b]);
const legBones = (part, side) => chainBones(legJoints(part, side));
export const BONES3 = Object.freeze([
  ['thorax', 'withers'], ['withers', 'neckBase'], ['neckBase', 'neckMid'], ['neckMid', 'occiput'], ['occiput', 'nose'], ['jaw', 'chin'],
  ['thorax', 'spine'], ['spine', 'lumbar'], ['lumbar', 'pelvis'], ['pelvis', 'lumbar'], ['pelvis', 'tailRoot'], ...chainBones(TAIL),
  ['manubrium', 'sternum'], ['sternum', 'xiphoid'], ['ilium', 'ischium'],
  ['withers', 'scapula'], ['withers', 'farScapula'], ['pelvis', 'hip'], ['pelvis', 'farHip'],
  ...['near', 'far'].flatMap(s => [...legBones('front', s), ...legBones('hind', s)]),
]);
export const boneKey = (a, b) => `${a}>${b}`;

/** Lifts the 2D pose: every bone turns only in the side plane (about z). */
export function lift(pose) {
  const J = pose.joints;
  const pos = {};
  for (const [n, p] of Object.entries(J)) if (n in BIND3) pos[n] = [p.x, p.y, BIND3[n][2]];
  const bones = {};
  for (const [a, b] of BONES3) {
    const ba = BIND3[a], bb = BIND3[b];
    const t = Math.atan2(pos[b][1] - pos[a][1], pos[b][0] - pos[a][0]) - Math.atan2(bb[1] - ba[1], bb[0] - ba[0]);
    bones[boneKey(a, b)] = { a, b, R: rotZ(t), pa: pos[a].slice(), ba: ba.slice() };
  }
  return { pos, bones };
}

/** Turns the joints `names` (and every bone touching one of them) about an
 * axis through joint `pivot`. */
function turn(sk, pivot, axis, t, names) {
  if (!t) return;
  const set = new Set(names), P = sk.pos[pivot], R = axisAngle(norm(axis), t);
  for (const n of set) if (sk.pos[n]) sk.pos[n] = add(P, mulMV(R, sub(sk.pos[n], P)));
  for (const bn of Object.values(sk.bones)) {
    if (!set.has(bn.a) && !set.has(bn.b)) continue;
    bn.R = mulMM(R, bn.R);
    bn.pa = add(P, mulMV(R, sub(bn.pa, P)));
  }
}

/** Local "up" of the body at a segment: perpendicular to it within the
 * side plane through it (rotation axis for sideways turns). Sign chosen so a
 * positive angle moves the distal end towards +z (the dog's left). */
function upAxis(sk, from, to) {
  const d = norm(sub(sk.pos[to], sk.pos[from]));
  const u = norm(cross(d, [0, 0, 1])); // in the side plane, perpendicular to d
  // positive rotation about u must move the tip of d towards +z
  return cross(u, d)[2] > 0 ? u : u.map(v => -v);
}

/** Full 3D pose: lifted 2D pose plus the sideways rotations. */
export function pose3d(pose, dreh = {}) {
  const sk = lift(pose);
  const { seitbiegen = 0, kopfDrehen = 0, kopfNeigen = 0, rute = 0, abspreizen = {}, ziele = null } = dreh;
  // legs outwards about the body's long axis (distal first)
  for (const [key, part, side, [a, b]] of [
    ['vornNah', 'front', 'near', ['thorax', 'withers']], ['vornFern', 'front', 'far', ['thorax', 'withers']],
    ['hintenNah', 'hind', 'near', ['tailRoot', 'pelvis']], ['hintenFern', 'hind', 'far', ['tailRoot', 'pelvis']],
  ]) {
    const deg = abspreizen[key] || 0;
    if (!deg) continue;
    const joints = legJoints(part, side);
    const long = norm(sub(sk.pos[b], sk.pos[a])); // points forwards
    // a positive turn about the forward axis swings the paw (below) to +z;
    // + = away from the midline: near (right) legs go to -z, far legs to +z
    const sgn = side === 'near' ? -1 : 1;
    turn(sk, joints[0], long, sgn * rad(deg), joints.slice(1));
  }
  // tail sideways
  for (let i = 0; i < 5; i++) turn(sk, TAIL[i], upAxis(sk, TAIL[i], TAIL[i + 1]), rad(rute) / 5, TAIL.slice(i + 1));
  // neck and head turn
  const neck = [['neckBase', 'neckMid', .4], ['neckMid', 'occiput', .3], ['occiput', 'nose', .3]];
  for (const [p, q, share] of neck) {
    const rest = ['neckMid', ...HEAD].slice(['neckBase', 'neckMid', 'occiput'].indexOf(p));
    turn(sk, p, upAxis(sk, p, q), rad(kopfDrehen) * share, rest.filter(n => n !== p));
  }
  // the steep neck bends sideways, which would also roll the head; a dog keeps
  // its head level when it turns it (E5): roll back until the ears are level
  if (kopfDrehen) {
    const a = norm(sub(sk.pos.nose, sk.pos.occiput)), l = mulMV(sk.bones['occiput>nose'].R, [0, 0, 1]);
    turn(sk, 'occiput', a, Math.atan(-l[1] / cross(a, l)[1]), ['nose', 'jaw', 'chin']);
  }
  // head roll about the skull axis
  if (kopfNeigen) turn(sk, 'occiput', sub(sk.pos.nose, sk.pos.occiput), rad(kopfNeigen), ['nose', 'jaw', 'chin']);
  // lateral bend of the back: the rear part swings round the thorax
  const rear = ['spine', 'lumbar', 'pelvis', ...TAIL, 'ilium', 'ischium', ...HIND_ALL];
  for (const [p, q, share] of [['thorax', 'spine', .4], ['spine', 'lumbar', .3], ['lumbar', 'pelvis', .3]]) {
    // the rear moves backwards, so "towards +z" for its tip means bending left
    turn(sk, p, upAxis(sk, p, q), rad(seitbiegen) * share, rear.slice(rear.indexOf(q)));
  }
  if (ziele) for (const [bein, z] of Object.entries(ziele)) zielBein(sk, bein, z);
  return sk;
}

/** Sim leg id → [part, side] of the 3D leg. */
export const BEIN3 = Object.freeze({ hindNear: ['hind', 'near'], frontNear: ['front', 'near'], hindFar: ['hind', 'far'], frontFar: ['front', 'far'] });
/** Paw joint of a sim leg id. */
export const pfoteVon = bein => { const [part, side] = BEIN3[bein]; return legJoints(part, side)[part === 'front' ? 4 : 3]; };

/** Swings a whole leg about its top joint so its paw points at `ziel`
 * (share w). The leg keeps its shape and length. */
function zielBein(sk, bein, { ziel, w = 1 }) {
  if (!ziel || !w || !BEIN3[bein]) return;
  const [part, side] = BEIN3[bein], js = legJoints(part, side);
  const top = sk.pos[js[0]], v1 = sub(sk.pos[pfoteVon(bein)], top), v2 = sub(ziel, top);
  const ax = cross(v1, v2), s = Math.hypot(...ax);
  if (s < 1e-9) return;
  const t = Math.atan2(s, v1[0] * v2[0] + v1[1] * v2[1] + v1[2] * v2[2]) * w;
  turn(sk, js[0], ax, t, js.slice(1));
}

/** Bone transform of a point given in bind coordinates. */
export function placeOnBone(sk, [a, b], p) {
  const bn = sk.bones[boneKey(a, b)];
  return add(bn.pa, mulMV(bn.R, sub(p, bn.ba)));
}
