/** Stage E0 – body volumes around the bones (feasibility test).
 *
 * E0 does not have its own 3D skeleton yet: it lifts the 2D rig pose
 * (pose.joints, side view) into 3D by giving every joint a depth z
 * (legs left/right of the midline). Every volume rides on one bone: in the
 * bind pose it has a position relative to that bone; in a pose it turns and
 * moves with it (rotation in the side plane only, as the 2D rig has no
 * other rotations yet).
 *
 * Primitives:
 *   cone  sphere-swept segment with two radii (neck, legs, tail, muzzle);
 *         its orthographic projection is exactly a 2D "round cone".
 *   ell   ellipsoid (rib cage, croup, skull, thigh, ears, paws); its
 *         orthographic projection is exactly an ellipse.
 * Sizes in px (1 cm ≈ 6.18 px, measures.js), coat (≈ 1.5 cm) included.
 * Widths are estimates (no study like the bone lengths), see docs/10.
 */
import { JOINTS, FAR_BIND } from '../skeleton/stand.js';

const BIND = { ...JOINTS, ...FAR_BIND };
const B = n => ({ x: BIND[n][0], y: BIND[n][1] });
const lerp = (a, b, t) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
const ang = (a, b) => Math.atan2(b.y - a.y, b.x - a.x);

/** Depth of the legs (px). Near side negative. Shoulder blades lie on the
 * rib cage, so they sit wider than the paws (the legs stand under the body). */
export const LEG_Z = Object.freeze({
  scapula: 44, shoulder: 42, elbow: 38, carpus: 34, frontPaw: 34, frontToe: 34,
  hip: 38, stifle: 42, hock: 36, hindPaw: 34, hindToe: 34,
});
const FAR = { scapula: 'farScapula', shoulder: 'farShoulder', elbow: 'farElbow', carpus: 'farCarpus', frontPaw: 'farFrontPaw', frontToe: 'farFrontToe', hip: 'farHip', stifle: 'farStifle', hock: 'farHock', hindPaw: 'farHindPaw', hindToe: 'farHindToe' };

/** A point riding on bone [a, b], given in bind coordinates. */
const on = (a, b, x, y, z = 0) => ({ bone: [a, b], at: [x, y], z });
/** A point that is a joint of a leg side ('near' / 'far'). */
const leg = (side, j, dz = 0) => ({ joint: side === 'far' ? FAR[j] : j, z: (side === 'far' ? 1 : -1) * LEG_Z[j] + dz });

function legVolumes(side) {
  const g = `${side}-front`, h = `${side}-hind`;
  const n = j => (side === 'far' ? FAR[j] : j);
  const sc = B(n('scapula')), sh = B(n('shoulder')), hp = B(n('hip')), st = B(n('stifle'));
  const fp = B(n('frontPaw')), ft = B(n('frontToe')), hpw = B(n('hindPaw')), ht = B(n('hindToe'));
  const zs = side === 'far' ? 1 : -1;
  const pc = (p, a, b) => [p.x, p.y];
  const arm = lerp(sc, sh, .72), thigh = lerp(hp, st, .6);
  return [
    // shoulder and upper arm muscles
    { type: 'ell', group: g, bone: [n('scapula'), n('shoulder')], c: [...pc(arm), zs * 34], r: [48, 34, 22], tilt: ang(sc, sh) },
    { type: 'cone', group: g, a: leg(side, 'shoulder'), b: leg(side, 'elbow'), ra: 28, rb: 24 },
    { type: 'cone', group: g, a: leg(side, 'elbow'), b: leg(side, 'carpus'), ra: 22, rb: 17 },
    { type: 'cone', group: g, a: leg(side, 'carpus'), b: leg(side, 'frontPaw'), ra: 17, rb: 16 },
    { type: 'ell', group: g, bone: [n('frontPaw'), n('frontToe')], c: [...pc(lerp(fp, ft, .4)), zs * LEG_Z.frontPaw], r: [24, 13, 18], tilt: ang(fp, ft) },
    // thigh (big muscle mass), lower leg, hock, paw
    { type: 'ell', group: h, bone: [n('hip'), n('stifle')], c: [thigh.x - 6, thigh.y - 4, zs * 32], r: [66, 44, 28], tilt: ang(hp, st) },
    { type: 'cone', group: h, a: leg(side, 'stifle'), b: leg(side, 'hock'), ra: 26, rb: 17 },
    { type: 'cone', group: h, a: leg(side, 'hock'), b: leg(side, 'hindPaw'), ra: 16, rb: 15 },
    { type: 'ell', group: h, bone: [n('hindPaw'), n('hindToe')], c: [...pc(lerp(hpw, ht, .4)), zs * LEG_Z.hindPaw], r: [24, 13, 18], tilt: ang(hpw, ht) },
  ];
}

const TAIL = ['tailRoot', 'tail1', 'tail2', 'tail3', 'tail4', 'tail5', 'tailTip'];

export const VOLUMES = Object.freeze([
  // trunk
  { type: 'ell', group: 'body', bone: ['thorax', 'withers'], c: [535, 292, 0], r: [84, 66, 58], tilt: -.08 },
  { type: 'cone', group: 'body', a: on('thorax', 'withers', 490, 302), b: on('pelvis', 'lumbar', 420, 290), ra: 54, rb: 50 },
  { type: 'ell', group: 'body', bone: ['pelvis', 'tailRoot'], c: [388, 266, 0], r: [54, 50, 56], tilt: .1 },
  // neck and head
  { type: 'cone', group: 'body', a: on('withers', 'neckBase', 578, 266), b: on('neckMid', 'occiput', 628, 198), ra: 52, rb: 42 },
  { type: 'ell', group: 'head', bone: ['occiput', 'nose'], c: [668, 178, 0], r: [50, 46, 44], tilt: 0 },
  { type: 'cone', group: 'head', a: on('occiput', 'nose', 690, 184), b: on('occiput', 'nose', 744, 199), ra: 30, rb: 22 },
  { type: 'cone', group: 'head', a: on('jaw', 'chin', 668, 206), b: on('jaw', 'chin', 722, 214), ra: 22, rb: 16 },
  // tail
  ...TAIL.slice(1).map((j, i) => ({ type: 'cone', group: 'body', a: { joint: TAIL[i], z: 0 }, b: { joint: j, z: 0 }, ra: 18 - i * 1.3, rb: 18 - (i + 1) * 1.3 })),
  // legs
  ...legVolumes('near'), ...legVolumes('far'),
  // ears hang at the sides of the skull
  { type: 'ell', group: 'ear-near', bone: ['occiput', 'nose'], c: [648, 206, -46], r: [21, 40, 8], tilt: .25 },
  { type: 'ell', group: 'ear-far', bone: ['occiput', 'nose'], c: [648, 206, 46], r: [21, 40, 8], tilt: .25 },
]);

/** Face marks riding on the skull (for reading the turn): eyes and nose. */
export const FACE = Object.freeze({
  eyeNear: on('occiput', 'nose', 702, 164, -26),
  eyeFar: on('occiput', 'nose', 702, 164, 26),
  nose: on('occiput', 'nose', 762, 197, 0),
  skull: on('occiput', 'nose', 668, 178, 0),
});

/** Bone transform: rotation of the bone since the bind pose + its start. */
function boneTf(joints, [a, b]) {
  const pa = joints[a], pb = joints[b], ba = B(a), bb = B(b);
  const t = ang(pa, pb) - ang(ba, bb);
  return { t, c: Math.cos(t), s: Math.sin(t), pa, ba };
}
function placePoint(joints, p) {
  if (p.joint) { const j = joints[p.joint]; return [j.x, j.y, p.z]; }
  const f = boneTf(joints, p.bone);
  const dx = p.at[0] - f.ba.x, dy = p.at[1] - f.ba.y;
  return [f.pa.x + dx * f.c - dy * f.s, f.pa.y + dx * f.s + dy * f.c, p.z];
}

/** Volumes of one rig pose in 3D world coordinates. */
export function posedVolumes(pose) {
  const J = pose.joints;
  return VOLUMES.map(v => {
    if (v.type === 'cone') return { type: 'cone', group: v.group, a: placePoint(J, v.a), b: placePoint(J, v.b), ra: v.ra, rb: v.rb };
    const f = boneTf(J, v.bone);
    const dx = v.c[0] - f.ba.x, dy = v.c[1] - f.ba.y;
    return { type: 'ell', group: v.group, c: [f.pa.x + dx * f.c - dy * f.s, f.pa.y + dx * f.s + dy * f.c, v.c[2]], r: v.r, rot: v.tilt + f.t };
  });
}
export const posedFace = pose => Object.fromEntries(Object.entries(FACE).map(([k, p]) => [k, placePoint(pose.joints, p)]));
