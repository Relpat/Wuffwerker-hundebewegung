/** Body volumes around the bones (stage E0, on the 3D skeleton since E1).
 *
 * Every volume rides on one bone of the 3D skeleton (skeleton3d.js): in the
 * bind pose it has a position relative to that bone; in a pose it turns and
 * moves with it in all three axes.
 *
 * Primitives:
 *   cone  sphere-swept segment with two radii (neck, legs, tail, muzzle);
 *         its orthographic projection is exactly a 2D "round cone".
 *   ell   ellipsoid (rib cage, croup, skull, thigh, ears, paws); its
 *         orthographic projection is exactly an ellipse.
 * Sizes in px (1 cm ≈ 6.18 px, measures.js), coat (≈ 1.5 cm) included.
 * Widths (stage E2, see docs/12): rib cage from the chest girth of adult
 * Beagles (66.8 cm at 46.5 cm withers), skull from the cephalic index of
 * mesocephalic dogs (width ≈ 55 % of length); croup and thighs estimated.
 */
import { BIND3, LEG_Z, FAR, placeOnBone, mulMM, axisAngle } from './skeleton3d.js';
import { hebe } from '../skeleton/measures.js';

export { LEG_Z };
const B = n => ({ x: BIND3[n][0], y: BIND3[n][1] });
const lerp = (a, b, t) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
const ang = (a, b) => Math.atan2(b.y - a.y, b.x - a.x);

/** A point riding on bone [a, b], given in bind coordinates. */
// Trunk, neck and head were placed on the drawing for the old leg length;
// hebe() lifts them with the outline onto the longer legs (rig #27).
const on = (a, b, x, y, z = 0) => ({ bone: [a, b], at: [x, hebe(y)], z });
const H = ([x, y, z]) => [x, hebe(y), z];
/** A point that is a joint of a leg side ('near' / 'far'). */
const leg = (side, j) => ({ joint: side === 'far' ? FAR[j] : j });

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
  { type: 'ell', group: 'body', atmen: 1, bone: ['thorax', 'withers'], c: H([535, 294, 0]), r: [86, 66, 70], tilt: -.08 },
  // back line: withers to croup stays level as in the 2D outline
  { type: 'cone', group: 'body', a: on('thorax', 'withers', 548, 248), b: on('pelvis', 'tailRoot', 392, 246), ra: 40, rb: 38 },
  { type: 'cone', group: 'body', a: on('thorax', 'withers', 490, 302), b: on('pelvis', 'lumbar', 420, 290), ra: 56, rb: 52, atmen: .7 },
  { type: 'ell', group: 'body', bone: ['pelvis', 'tailRoot'], c: H([380, 266, 0]), r: [58, 50, 60], tilt: .1 },
  // neck and head
  { type: 'cone', group: 'body', a: on('withers', 'neckBase', 578, 266), b: on('neckMid', 'occiput', 626, 204), ra: 52, rb: 40 },
  { type: 'ell', group: 'head', bone: ['occiput', 'nose'], c: H([668, 178, 0]), r: [50, 46, 42], tilt: 0 },
  { type: 'cone', group: 'head', fang: true, a: on('occiput', 'nose', 690, 184), b: on('occiput', 'nose', 744, 199), ra: 30, rb: 22 },
  // lower jaw and chin carry the rust-brown beard (drawn as its own layer)
  { type: 'cone', group: 'head', bart: true, a: on('jaw', 'chin', 676, 205), b: on('jaw', 'chin', 736, 208), ra: 25, rb: 21 },
  { type: 'ell', group: 'head', bart: true, bone: ['occiput', 'nose'], c: H([738, 210, 0]), r: [22, 17, 22], tilt: .1 },
  // tail
  ...TAIL.slice(1).map((j, i) => ({ type: 'cone', group: 'body', a: { joint: TAIL[i] }, b: { joint: j }, ra: 18 - i * 1.3, rb: 18 - (i + 1) * 1.3 })),
  // legs
  ...legVolumes('near'), ...legVolumes('far'),
  // ears hang at the sides of the skull
  { type: 'ell', group: 'ear-near', bone: ['occiput', 'nose'], c: H([648, 206, -46]), r: [21, 40, 8], tilt: .25 },
  { type: 'ell', group: 'ear-far', bone: ['occiput', 'nose'], c: H([648, 206, 46]), r: [21, 40, 8], tilt: .25 },
]);

/** Face marks riding on the skull (for reading the turn): eyes and nose. */
export const FACE = Object.freeze({
  eyeNear: on('occiput', 'nose', 702, 164, -26),
  eyeFar: on('occiput', 'nose', 702, 164, 26),
  nose: on('occiput', 'nose', 762, 197, 0),
  skull: on('occiput', 'nose', 668, 178, 0),
});

function placePoint(sk, p) {
  if (p.joint) return sk.pos[p.joint].slice();
  return placeOnBone(sk, p.bone, [p.at[0], p.at[1], p.z]);
}

/** Breathing: rib cage and belly grow by this share at full breath in. */
export const ATEM_ANTEIL = .04;

/** Volumes of a 3D skeleton (pose3d) in world coordinates. Ellipsoids carry
 * their three semi-axes as world vectors. `atem` 0…1 = breathing in. */
export function posedVolumes(sk, { atem = 0 } = {}) {
  return VOLUMES.map(v => {
    const w = 1 + ATEM_ANTEIL * atem * (v.atmen || 0);
    if (v.type === 'cone') return { type: 'cone', group: v.group, bart: v.bart, fang: v.fang, a: placePoint(sk, v.a), b: placePoint(sk, v.b), ra: v.ra * w, rb: v.rb * w };
    const bn = sk.bones[`${v.bone[0]}>${v.bone[1]}`];
    const M = mulMM(bn.R, axisAngle([0, 0, 1], v.tilt));
    const r = v.r.map((x, k) => (k ? x * w : x)); // breathing widens and deepens the chest
    const axes = [0, 1, 2].map(k => [M[0][k] * r[k], M[1][k] * r[k], M[2][k] * r[k]]);
    return { type: 'ell', group: v.group, bart: v.bart, c: placeOnBone(sk, v.bone, v.c), axes };
  });
}
export const posedFace = sk => Object.fromEntries(Object.entries(FACE).map(([k, p]) => [k, placePoint(sk, p)]));
