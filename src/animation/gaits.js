/** Gait timing adapted from the v7.5.1 study; limbs use the stage A1
 * pantograph skeleton (scapula pivot, three-segment legs, flexing paws).
 * Gait amplitudes are recalibrated in stage A3. Not yet weighted skinning.
 */
import { JOINTS, FAR_BIND as DEFAULT_FAR_BIND } from '../skeleton/stand.js';
import { FRONT, HIND, solveFrontPad, solveHind } from '../skeleton/limbs.js';
import { torsoAt, trunkPose } from './body.js';
import { headAt } from './head.js';
import { tailAt } from './tail.js';
import { posedTrunk } from './assemble.js';
import { begrenzeGelenke, gelenkWinkel } from '../skeleton/gelenke.js';
import { CONTOUR_REGIONS } from '../geometry/contour.js';

const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
const smooth = x => { const t = clamp(x, 0, 1); return t*t*(3 - 2*t); };

/** Contact-phase offsets follow v7.5.1 exactly. Strides (15.12.2026) are
 * set so the hip swings about 43–45° in walk and run, as measured in dogs
 * (Fischer, Lehmann & Andrada 2018: hip 43–53° in walk), with every joint
 * inside its limits (gelenke.js). The stance lies about 3 cm behind the hip
 * and 2–4 cm behind the shoulder blade, as in a standing dog. Stance
 * excursion of the paw ≈ 20–29 cm. Prior `front` and `hind` aliases are
 * retained for existing callers/tests.
 */
export const GAITS = Object.freeze({
  stand: { label:'Stand',carpalFlex:0,period:1,stride:0,stance:1,lift:0,hind:0,front:0,
    offsets:{hindNear:0,frontNear:0,hindFar:0,frontFar:0},order:'Vierpunktstand' },
  walk: { label:'Gehen',carpalFlex:100,period:1.30,stride:250,stance:.66,lift:22,center:{front:-15,hind:-18},hind:0,front:.75,
    offsets:{hindNear:0,frontNear:.75,hindFar:.50,frontFar:.25},order:'HL → VL → HR → VR' },
  trot: { label:'Trab',carpalFlex:110,period:.80,stride:340,stance:.45,lift:30,center:{front:-20,hind:-20},hind:0,front:.50,
    offsets:{hindNear:0,frontNear:.50,hindFar:.50,frontFar:0},order:'HL + VR → HR + VL' },
  run: { label:'Laufen',carpalFlex:110,period:.76,stride:380,stance:.30,lift:34,center:{front:-22,hind:-15},hind:0,front:.515,
    offsets:{hindNear:0,frontNear:.515,hindFar:.035,frontFar:.55},order:'Hinterhand → Vorderhand' },
  pace: { label:'Passgang',carpalFlex:100,period:1.00,stride:300,stance:.55,lift:26,center:{front:-25,hind:-20},hind:0,front:0,
    offsets:{hindNear:0,frontNear:0,hindFar:.50,frontFar:.50},order:'HL + VL → HR + VR' },
});

/** Fixed-length two-bone solver, preserving the requested bend side. */
export function solveLeg(root, target, upper, lower, bend) {
  const dx = target.x - root.x, dy = target.y - root.y;
  const distance = Math.hypot(dx, dy);
  const nx = distance > 1e-8 ? dx / distance : 0;
  const ny = distance > 1e-8 ? dy / distance : 1;
  const reachable = clamp(distance, Math.abs(upper - lower) + 0.001, upper + lower - 0.001);
  const foot = { x: root.x + nx*reachable, y: root.y + ny*reachable };
  const projected = (upper*upper - lower*lower + reachable*reachable)/(2*reachable);
  const height = Math.sqrt(Math.max(0, upper*upper - projected*projected));
  const knee = { x: root.x + nx*projected - ny*height*bend,
                 y: root.y + ny*projected + nx*height*bend };
  return { root, knee, foot, error: Math.hypot(target.x-foot.x, target.y-foot.y), upper, lower };
}

/** Paw path of one leg in the body frame (x forward, y up negative), as
 * offsets from the leg's stand pad, with the paw's own movement (Patrick
 * 15.12.2026: the paw sticks to the ground, rolls off, hangs loose in the
 * swing and is set down again; no muscle can flick it):
 *
 *   stance     the pad stays on the ground and moves back at the body's
 *              speed (it is fixed in the world).
 *   roll-off   last ROLL share of the cycle before lift-off: the toe tip
 *              stays planted, the pad rises by turning about it (`roll`),
 *              the carpus starts to fold.
 *   swing      x is a cubic Hermite curve that starts and ends with the
 *              stance speed, so the paw never reverses in one frame: it
 *              keeps drifting back a little after lift-off and reaches
 *              forward a little before it is drawn back onto the ground;
 *              y rises and falls with zero speed at both ends.
 *
 * Velocity is continuous at every phase boundary. `toe` / `toeAngle` are the
 * toe length and its stand direction (radians) of the leg. */
export const ROLL = .12;
export const ROLL_MAX = 40 * Math.PI / 180;
export function pawPath(time, gait, offset, { toe = 0, toeAngle = 0, lift = gait.lift, frueh = 0 } = {}) {
  if (!gait.stride) return { x: 0, y: 0, support: true, u: 0, roll: 0, b: 0 };
  const phase = ((time/gait.period + offset) % 1 + 1) % 1;
  const s = gait.stance, reach = s*gait.stride / 2;
  const rollLen = Math.min(ROLL, s * .3);
  // pad offset when it has turned by r about the planted toe tip
  const rolled = r => ({ dx: toe * (Math.cos(toeAngle) - Math.cos(toeAngle + r)), dy: -toe * (Math.sin(toeAngle + r) - Math.sin(toeAngle)) });
  if (phase < s) {
    const b = smooth((phase - (s - rollLen)) / rollLen), r = ROLL_MAX * b, o = rolled(r);
    return { x: reach - phase*gait.stride + o.dx, y: o.dy, support: b <= 0, u: 0, roll: r, b };
  }
  const u = (phase - s) / (1 - s);
  const o = rolled(ROLL_MAX);
  const x0 = reach - s*gait.stride + o.dx, x1 = reach, v = -gait.stride*(1 - s);
  const u2 = u*u, u3 = u2*u;
  const x = (2*u3 - 3*u2 + 1)*x0 + (u3 - 2*u2 + u)*v + (-2*u3 + 3*u2)*x1 + (u3 - u2)*v;
  // `frueh` > 0 moves the highest point forward in the swing (the hind paw is
  // picked up at once, stifle and hock fold early); the slope stays finite
  const w = u + frueh*u*(1 - u);
  const y = o.dy*(1 - smooth(u)) - lift*Math.sin(Math.PI*w)**2;
  return { x, y, support: false, u, roll: ROLL_MAX*(1 - smooth(u)), b: 1 };
}

const DEG = Math.PI/180;
/** Carpal fold over the swing (degrees): the paw hangs loose, the fold
 * grows with the forward swing of the forearm, is largest just before mid
 * swing and opens again before touchdown (fully open at 88 %). Smooth joins
 * (zero slope) everywhere. `start` = fold at lift-off from the roll-off. */
export function swingFlex(u, max = 1, start = 0) {
  if (!(u > 0 && u < 1)) return u >= 1 ? 0 : start;
  if (u < .4) return start + (max - start)*smooth(u/.4);
  if (u < .5) return max;
  return max*(1 - smooth((u - .5)/.38));
}
/** Toes in the swing (Patrick 15.12.2026): they hang loose, pointing down
 * (absolute direction, radians), from soon after lift-off until shortly
 * before touchdown, when they turn flat to land. */
export const ZEHEN_HAENGEN = 78 * Math.PI / 180;
export const haengen = u => smooth(u / .25) * (1 - smooth((u - .72) / .25));
const lerpWinkel = (a, b, t) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * t;
/** The toe joint bends only so far: toes turn towards hanging by at most
 * ZEHEN_MAX from where the paw carries them. */
export const ZEHEN_MAX = 35 * Math.PI / 180;
const haengend = (starr, u) => {
  const d = Math.atan2(Math.sin(ZEHEN_HAENGEN - starr), Math.cos(ZEHEN_HAENGEN - starr));
  return starr + Math.max(-ZEHEN_MAX, Math.min(ZEHEN_MAX, d)) * haengen(u);
};
/** Hind swing (Patrick 15.12.2026: hind legs looked stiff): the paw is
 * picked up higher and early, so stifle and hock fold right after lift-off
 * as in a real trot, instead of trailing stretched. */
export const HIND_HUB = 1.2, HIND_FRUEH = .45;
/** Carpal fold during roll-off (degrees, share of the swing maximum). */
const ROLL_FLEX = 35;

const LIMB_NAMES = {
  front: ['scapula','shoulder','elbow','carpus','frontPaw','frontToe'],
  hind: ['hip','stifle','hock','hindPaw','hindToe'],
};
const far = name => 'far'+name[0].toUpperCase()+name.slice(1);
const P = xy => ({x:xy[0],y:xy[1]});

export function placeLimbs(joints, gait, paths, FAR_BIND = DEFAULT_FAR_BIND) {
  // Stance centre: by default the bind paw; with `gait.center` the paw sweeps
  // around a point at that horizontal offset from its own pivot (scapula/hip).
  const front = path => {
    const cMax = path.cMax ?? (gait.carpalFlex || 0);
    // `path.rollStart` (simulation.js): share of the roll-off the swing starts
    // from (0 for the straight squaring-up steps after a stop).
    const ra = path.rollStart ?? 1;
    const c = path.u === 0 ? ROLL_FLEX*path.b : swingFlex(path.u, cMax, ROLL_FLEX*ra);
    // toes: planted during roll-off, pulled off the floor last, then they
    // hang loose (point down) in the swing and lie flat again at touchdown
    const toeRel = path.u === 0 ? 0 : ra*(ROLL_MAX/DEG - ROLL_FLEX)*(1 - smooth(path.u/.4)) + 12*Math.sin(Math.PI*Math.min(1, path.u/.88));
    const toeDir = path.u === 0 ? FRONT.toeAngle + path.roll
      : haengend(FRONT.toeAngle + (c + toeRel)*DEG, path.u);
    return { carpalFlex: c*DEG, toeFlex: toeRel*DEG, toeDir };
  };
  // `path.ax` (simulation.js): the pad x is given directly in the body frame.
  const target = (paw, pivot, offset, path) => ({
    x: path.ax ?? (gait.center ? pivot[0] + offset : paw[0]) + path.x, y: paw[1] + path.y });
  const c = gait.center || { front: 0, hind: 0 };
  // Hind: the pantograph folds stifle and hock by itself; a smaller lift
  // keeps them in their range. Roll-off and toe curl come from toeFlex, the
  // pad height from the path (toeDrop of solveHind adds nothing at flex ≤ roll).
  const hind = (paw, pivot, offset, path) => {
    const t = target(paw, pivot, offset, path);
    const curl0 = path.u === 0 ? path.roll : (path.rollStart ?? 1)*ROLL_MAX*(1 - smooth(path.u)) + 10*DEG*Math.sin(Math.PI*path.u);
    const curl = path.u === 0 ? curl0 : haengend(HIND.toeAngle + curl0, path.u) - HIND.toeAngle;
    // solveHind lifts the pad by toeDrop(curl); take that back out so the pad follows the path
    const drop = HIND.toe*Math.max(0, Math.sin(HIND.toeAngle + curl) - Math.sin(HIND.toeAngle));
    return solveHind(joints[pivot === JOINTS.hip ? 'hip' : 'farHip'], { x: t.x, y: t.y + drop }, { toeFlex: curl });
  };
  const legs = [
    [false, 'front', solveFrontPad(joints.scapula, target(JOINTS.frontPaw, JOINTS.scapula, c.front, paths.frontNear), front(paths.frontNear))],
    [false, 'hind', hind(JOINTS.hindPaw, JOINTS.hip, c.hind, paths.hindNear)],
    [true, 'front', solveFrontPad(joints.farScapula, target(FAR_BIND.farFrontPaw, FAR_BIND.farScapula, c.front, paths.frontFar), front(paths.frontFar))],
    [true, 'hind', hind(FAR_BIND.farHindPaw, FAR_BIND.farHip, c.hind, paths.hindFar)],
  ];
  // hanging toes never reach below the floor: they turn up just far enough
  for (const [isFar, kind, solved] of legs) {
    const paw = kind === 'front' ? 'frontPaw' : 'hindPaw', toe = kind === 'front' ? 'frontToe' : 'hindToe';
    const boden = (isFar ? FAR_BIND[far(toe)] : JOINTS[toe])[1];
    const p = solved[paw], q = solved[toe];
    if (q.y > boden + 1e-6) {
      const L = Math.hypot(q.x - p.x, q.y - p.y), a = Math.atan2(q.y - p.y, q.x - p.x);
      const z = Math.asin(Math.max(-1, Math.min(1, (boden - p.y) / L)));
      const b = Math.abs(lerpWinkel(a, z, 1) - a) <= Math.abs(lerpWinkel(a, Math.PI - z, 1) - a) ? z : Math.PI - z;
      solved[toe] = { x: p.x + Math.cos(b) * L, y: p.y + Math.sin(b) * L };
    }
  }
  let error = 0;
  for (const [isFar, kind, solved] of legs) {
    for (const name of LIMB_NAMES[kind]) joints[isFar ? far(name) : name] = solved[name];
    error = Math.max(error, solved.error);
  }
  return error;
}

/** Joint limits plus the outline fix for a stretched hip; returns the
 * correctives for contourAt (shared by poseAt and simulation.js). */
export function gangAbschluss(joints) {
  // Joints never leave their anatomical range (gelenke.js).
  begrenzeGelenke(joints);
  // Hip stretched back (end of stance): keep the back of the thigh and the
  // underside of the tail root straight, so the outline cannot fold over the
  // buttock (same fix as the sploot in presets.js).
  const streck = smooth((gelenkWinkel(joints, 'huefte') - 105) / 15);
  return streck > 0 ? [CONTOUR_REGIONS.hind[1], CONTOUR_REGIONS.tailUnder[0]]
    .map(cmd => ({ cmd, from: cmd - 1, to: cmd + 1, t: .5, weight: streck })) : undefined;
}

/** Four driven limbs on the A1 pantograph skeleton, hanging from the
 * whole-body rig: the trunk (spine, neck, head, pelvis, tail) is posed by
 * forward kinematics, the scapula and hip pivots ride on it.
 */
export function poseAt(mode = 'stand', time = 0, { bodyMotion = true, headMotion = true, tailMotion = true, tailExpression = 'auto', gait: override = null, farBind: FAR_BIND = DEFAULT_FAR_BIND } = {}) {
  if (!GAITS[mode]) throw new Error(`Unknown gait: ${mode}`);
  // `gait` overrides single gait values (tuning, tests).
  const gait = override ? { ...GAITS[mode], ...override } : GAITS[mode];
  const body = torsoAt(mode,time,gait.period,bodyMotion);
  const head = headAt(mode,time,gait.period,body,headMotion);
  const tail = tailAt(mode,time,{enabled:tailMotion,expression:tailExpression});
  const trunk = trunkPose(body, head, tail);
  const joints = posedTrunk(trunk, FAR_BIND);
  const paths=Object.fromEntries(Object.entries(gait.offsets).map(([key,offset])=>[key,pawPath(time,gait,offset,key.startsWith('front')?{toe:FRONT.toe,toeAngle:FRONT.toeAngle}:{toe:HIND.toe,toeAngle:HIND.toeAngle,lift:gait.lift*HIND_HUB,frueh:HIND_FRUEH})]));
  const targetError = placeLimbs(joints, gait, paths, FAR_BIND);
  const correctives = gangAbschluss(joints);
  const support = {front:paths.frontNear.support,hind:paths.hindNear.support,
    frontFar:paths.frontFar.support,hindFar:paths.hindFar.support};
  return {mode,time,joints,trunk,body,head,tail,support,targetError,farBind:FAR_BIND,correctives};
}
