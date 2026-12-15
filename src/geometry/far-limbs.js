/** Geometric occlusion of the far-side legs, drawn *behind* the existing
 * one-piece torso/neck/head/tail/near-leg silhouette. Separate limb contours
 * are required to represent four distinct legs in a two-dimensional view;
 * no patches cover a seam in the torso. No production weighted mesh yet.
 * Silhouette widths and paw footprints match the existing NEAR side at natural
 * scale; apparent depth comes from draw order and a muted color, NOT shrinking.
 */
import { FRONT, HIND } from '../skeleton/limbs.js';
import { FAR_BIND } from '../skeleton/stand.js';
import { contourAt } from './animated-contour.js';
import { CONTOUR_REGIONS } from './contour.js';
const bindAngle=(B,from,to)=>Math.atan2(B[to][1]-B[from][1],B[to][0]-B[from][0]);
// Heel/carpal pad follow the metapodium, measured against the far bind pose.
const add=(a,b,t)=>({x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t});
const normal=(a,b,w)=>{const dx=b.x-a.x,dy=b.y-a.y,l=Math.hypot(dx,dy)||1;
  return {x:-dy*w/l,y:dx*w/l};};
const xy=p=>[p.x,p.y];
/** Joint normal: bisector of both segment normals, so outlines do not
 * overshoot (and self-intersect) on strongly bent joints. */
const blend=(n1,n2,w)=>{const x=n1.x+n2.x,y=n1.y+n2.y,l=Math.hypot(x,y)||1;return {x:x*w/l,y:y*w/l};};
const off=(p,n,sign=1)=>[p.x+n.x*sign,p.y+n.y*sign];

/** Outline has one M and one Z; ends are capped with a rounded toe.
 * Upper section is intentionally hidden by the main body when composited.
 */
/** Sole points rotate with the toe bone (flat in stance, curled in swing). */
const sole=(paw,toeJoint,bindAngle,dx,dy)=>{
  const t=Math.atan2(toeJoint.y-paw.y,toeJoint.x-paw.x)-bindAngle,c=Math.cos(t),s=Math.sin(t);
  // A folded paw (swing) is drawn more compact, so it does not read as a hook.
  const k=1-.5*Math.min(1,Math.abs(Math.atan2(s,c))/(Math.PI/2));
  return {x:paw.x+k*(dx*c-dy*s),y:paw.y+k*(dx*s+dy*c)};
};
export function frontOutline(root,elbow,carpus,paw,toeJoint,FRONT_HEEL) {
  // Full-size foreleg: near-side lower limb ~38px across, paw ~52px wide.
  const a=normal(root,elbow,23),b=normal(elbow,carpus,18),c=normal(carpus,paw,11);
  const toe=sole(paw,toeJoint,FRONT.toeAngle,27,12);
  const back=sole(paw,carpus,FRONT_HEEL,-27,12);
  return [
    ['M',...off(root,a,-1)],
    ['C',...off(add(root,elbow,.45),a,-1),...off(elbow,b,-1),...off(elbow,b,-1)],
    ['C',...off(add(elbow,carpus,.55),b,-1),...off(carpus,c,-1),...off(paw,c,-1)],
    ['C',...xy(sole(paw,toeJoint,FRONT.toeAngle,4,3)),toe.x,toe.y,toe.x,toe.y],
    ['L',back.x,back.y],
    ['C',...xy(sole(paw,carpus,FRONT_HEEL,-30,8)),...off(paw,c,1),...off(paw,c,1)],
    ['C',...off(carpus,c,1),...off(add(elbow,carpus,.6),b,1),...off(elbow,b,1)],
    ['C',...off(elbow,b,1),...off(add(root,elbow,.45),a,1),...off(root,a,1)],
    ['Z'],
  ];
}
export function hindOutline(hip,stifle,hock,paw,toeJoint,HIND_HEEL) {
  // Full-size hind leg: near-side paw about 56px wide in neutral stance.
  const a=normal(hip,stifle,30),b=normal(stifle,hock,17),c=normal(hock,paw,11);
  const k=blend(a,b,20);
  // the hock bends strongly in the swing: its outline points use the bisector too
  const h=blend(b,c,11);
  const toe=sole(paw,toeJoint,HIND.toeAngle,33,13);
  const heel=sole(paw,hock,HIND_HEEL,-24,13);
  return [
    ['M',...off(hip,a,-1)],
    ['C',...off(add(hip,stifle,.55),a,-1),...off(stifle,k,-1),...off(stifle,k,-1)],
    ['C',...off(add(stifle,hock,.5),b,-1),...off(hock,h,-1),...off(hock,h,-1)],
    ['C',...off(add(hock,paw,.55),c,-1),...off(paw,c,-1),toe.x,toe.y],
    ['L',heel.x,heel.y],
    ['C',...xy(sole(paw,hock,HIND_HEEL,-26,9)),...off(paw,c,1),...off(paw,c,1)],
    ['C',...off(hock,h,1),...off(add(stifle,hock,.5),b,1),...off(stifle,k,1)],
    ['C',...off(stifle,k,1),...off(add(hip,stifle,.55),a,1),...off(hip,a,1)],
    ['Z'],
  ];
}
/** Far legs with the near legs' own skin (Patrick 15.12.2026: the far hind
 * leg looked wrong): the body outline is skinned once more with the far
 * leg joints in place of the near ones and the leg part is cut out; the
 * straight closing line runs through the body and stays hidden behind it.
 * Knee, hock and paw bend exactly like the near leg (the simple tube outline
 * crossed itself at a bent knee and ended in a hook). */
const NAMEN = {
  hind: { hip: 'farHip', stifle: 'farStifle', hock: 'farHock', hindPaw: 'farHindPaw', hindToe: 'farHindToe' },
  front: { scapula: 'farScapula', shoulder: 'farShoulder', elbow: 'farElbow', carpus: 'farCarpus', frontPaw: 'farFrontPaw', frontToe: 'farFrontToe' },
};
function gehaeutet(pose, bein) {
  const J = { ...pose.joints };
  for (const [n, f] of Object.entries(NAMEN[bein])) if (pose.joints[f]) J[n] = pose.joints[f];
  const c = contourAt({ ...pose, mode: pose.mode === 'stand' ? 'fern' : pose.mode, joints: J });
  const [a, b] = CONTOUR_REGIONS[bein];
  const start = c[a - 1];
  const out = [['M', start[start.length - 2], start[start.length - 1]], ...c.slice(a, b + 1).map(x => [...x]), ['Z']];
  // a little slimmer than the near leg: standing square, the far leg sits
  // a few px higher (camera) and must not show as a rim around the near one
  const kette = Object.values(NAMEN[bein]).map(n => pose.joints[n]).filter(Boolean);
  for (const cmd of out) for (let k = 1; k + 1 < cmd.length; k += 2) {
    const q = naechsterAufKette(kette, cmd[k], cmd[k + 1]);
    const d = Math.hypot(cmd[k] - q.x, cmd[k + 1] - q.y);
    if (d < 1e-6) continue;
    const f = Math.min(FERN_SCHMALER, d * .3) / d;
    cmd[k] += (q.x - cmd[k]) * f; cmd[k + 1] += (q.y - cmd[k + 1]) * f;
  }
  return out;
}
export const FERN_SCHMALER = 6;
function naechsterAufKette(kette, x, y) {
  let best = kette[0], bd = Infinity;
  for (let i = 0; i + 1 < kette.length; i++) {
    const A = kette[i], B = kette[i + 1], dx = B.x - A.x, dy = B.y - A.y, l2 = dx * dx + dy * dy || 1;
    const t = Math.max(0, Math.min(1, ((x - A.x) * dx + (y - A.y) * dy) / l2));
    const q = { x: A.x + t * dx, y: A.y + t * dy }, d = Math.hypot(x - q.x, y - q.y);
    if (d < bd) { bd = d; best = q; }
  }
  return best;
}
export const FERN_ART = { gehaeutet: true };

export function farContours(pose) {
  const roehren = farRoehren(pose);
  // only the moving simulation for now: the still poses (website pictures)
  // keep their far legs until Patrick has seen the new ones
  if (FERN_ART.gehaeutet && pose.mode === 'simulation' && pose.joints.farHip) return { ...roehren, hind: gehaeutet(pose, 'hind') };
  return roehren;
}

/** The old tube outlines of the far legs (kept for comparison). */
export function farRoehren(pose) {
  const j=pose.joints, B=pose.farBind||FAR_BIND;
  return {
    hind:hindOutline(j.farHip,j.farStifle,j.farHock,j.farHindPaw,j.farHindToe,bindAngle(B,'farHindPaw','farHock')),
    front:frontOutline(j.farShoulder,j.farElbow,j.farCarpus,j.farFrontPaw,j.farFrontToe,bindAngle(B,'farFrontPaw','farCarpus')),
  };
}

/** The same leg outlines for the near side (the Lenny look uses them to set
 * the near legs apart from the body; the body outline already contains them).
 * Near and far bind poses are identical (FAR_OFFSET 0), so the heel angles are shared. */
export function nearContours(pose) {
  const j = pose.joints, B = FAR_BIND;
  return {
    hind: hindOutline(j.hip, j.stifle, j.hock, j.hindPaw, j.hindToe, bindAngle(B, 'farHindPaw', 'farHock')),
    front: frontOutline(j.shoulder, j.elbow, j.carpus, j.frontPaw, j.frontToe, bindAngle(B, 'farFrontPaw', 'farCarpus')),
  };
}

/** Near forearm and paw only (elbow down): for poses where the foreleg lies
 * in front of the head (sleeping with the head between the paws). */
export function nearForearm(pose) {
  const j = pose.joints, B = FAR_BIND;
  return frontOutline(add(j.shoulder, j.elbow, .7), add(j.elbow, j.carpus, .15), j.carpus, j.frontPaw, j.frontToe, bindAngle(B, 'farFrontPaw', 'farCarpus'));
}
