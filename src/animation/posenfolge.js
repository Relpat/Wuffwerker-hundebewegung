/** Stage S3 – pose to pose (Patrick 15.12.2026).
 *
 * The presets in presets.js all start from the stand. Between two floor
 * poses (sit → down, sit → paw) a dog does not stand up in between, so this
 * module blends two finished poses directly, under the floor rules:
 *
 *   - the two poses are placed in the world so that the anchor paws (`anker`:
 *     'hinten' or 'vorn') coincide; those paws stay exactly where they are,
 *     their legs are re-solved by IK every frame (paws stick),
 *   - every other paw that has to get somewhere else takes one step in its
 *     own time window (`schritte`), lifted off the floor,
 *   - the trunk, head and tail turn bone by bone (angles and lengths are
 *     blended along the bone tree, so no bone stretches),
 *   - `folge` gives rear and front their own share of the move (as in the
 *     presets: sit → down = the front walks forward and goes down, the rear
 *     stays).
 *
 * verbinde(A, B, t, opts) → pose in the world frame of A (x of B shifted).
 */
import { BONES, FAR_BONES } from '../skeleton/stand.js';
import { solveFront, solveHind } from '../skeleton/limbs.js';
import { pruefeGelenke, begrenzeGelenke } from '../skeleton/gelenke.js';
import { BODEN_Y } from '../poses/generator.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const smooth = x => { const t = clamp(x, 0, 1); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a + (b - a) * t;
const lerpWinkel = (a, b, t) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * t;

const ALLE = [...BONES, ...FAR_BONES];
const KINDER = (() => { const k = {}; for (const [a, b] of ALLE) (k[a] ||= []).push(b); return k; })();
const ELTERN = new Set(ALLE.map(b => b[1]));
const WURZELN = [...new Set(ALLE.map(b => b[0]))].filter(n => !ELTERN.has(n));

export const BEIN = Object.freeze({
  hindNear: { kind: 'hind', pfote: 'hindPaw', pivot: 'hip', kette: ['hip', 'stifle', 'hock', 'hindPaw', 'hindToe'] },
  hindFar: { kind: 'hind', pfote: 'farHindPaw', pivot: 'farHip', kette: ['farHip', 'farStifle', 'farHock', 'farHindPaw', 'farHindToe'] },
  frontNear: { kind: 'front', pfote: 'frontPaw', pivot: 'scapula', kette: ['scapula', 'shoulder', 'elbow', 'carpus', 'frontPaw', 'frontToe'] },
  frontFar: { kind: 'front', pfote: 'farFrontPaw', pivot: 'farScapula', kette: ['farScapula', 'farShoulder', 'farElbow', 'farCarpus', 'farFrontPaw', 'farFrontToe'] },
});
const IN_BEIN = new Set(Object.values(BEIN).flatMap(b => b.kette.slice(1)));

/** Blends whole branches of the bone tree (below `wurzeln`, except the
 * names in `ohne`) from `J` towards `P` by `s` (angles and lengths; frames
 * may differ). Changes `J` in place. */
export function mischeZweige(J, P, wurzeln, s, ohne = []) {
  const weg = new Set(ohne);
  const besuch = n => {
    for (const c of KINDER[n] || []) {
      if (weg.has(c)) continue;
      const a = J[c], pa = J[n];
      const wa = Math.atan2(a.y - pa.y, a.x - pa.x), la = Math.hypot(a.x - pa.x, a.y - pa.y);
      const q = P[c], pq = P[n];
      const wb = Math.atan2(q.y - pq.y, q.x - pq.x), lb = Math.hypot(q.x - pq.x, q.y - pq.y);
      // children keep their own offset: move the whole sub-branch with c
      const neu = { x: pa.x + Math.cos(lerpWinkel(wa, wb, s)) * lerp(la, lb, s), y: pa.y + Math.sin(lerpWinkel(wa, wb, s)) * lerp(la, lb, s) };
      J[c] = neu;
      besuch(c);
    }
  };
  for (const r of wurzeln) besuch(r);
  return J;
}

/** World shift of B against A so that the anchor paws coincide. */
export function versatz(A, B, anker) {
  const n = anker === 'hinten' ? ['hindPaw', 'farHindPaw'] : ['frontPaw', 'farFrontPaw'];
  return n.reduce((s, k) => s + A.joints[k].x - B.joints[k].x, 0) / n.length;
}

/** Bone-wise blend of two joint sets (B already shifted by dx). */
function mischeKnochen(JA, JB, dx, teil, bogen = 0, extra = () => 0) {
  const J = {};
  const besuch = (n, w) => {
    for (const c of KINDER[n] || []) {
      const s = teil(c);
      const a = JA[c], b = JB[c], pa = JA[n], pb = JB[n];
      const wa = Math.atan2(a.y - pa.y, a.x - pa.x), wb = Math.atan2(b.y - pb.y, b.x - pb.x);
      const la = Math.hypot(a.x - pa.x, a.y - pa.y), lb = Math.hypot(b.x - pb.x, b.y - pb.y);
      const wi = lerpWinkel(wa, wb, s) + extra(c), l = lerp(la, lb, s);
      J[c] = { x: J[n].x + Math.cos(wi) * l, y: J[n].y + Math.sin(wi) * l };
      besuch(c, w);
    }
  };
  for (const r of WURZELN) {
    const s = teil(r);
    J[r] = { x: lerp(JA[r].x, JB[r].x + dx, s), y: lerp(JA[r].y, JB[r].y, s) - bogen * Math.sin(Math.PI * s) };
    besuch(r);
  }
  return J;
}

/**
 * @param A, B   poses (joints in their own frames)
 * @param t      0…1
 * @param opts   anker: 'hinten' | 'vorn'
 *               folge: { hinten: [a, z], vorn: [a, z] } share of the move per end
 *               schritte: { frontNear: [a, z], … } step windows of moving paws
 *               hub: step height in px
 *               anlauf: trunk eases in only and arrives moving (a gait takes over)
 *               bogen: the trunk rises by this many px half way (a push up and over the paws)
 *               welle: { joint: [deg, a, z, waves] } extra turn of the bone ending in that joint
 *               kleben: stepped paws follow their path by IK only and stick once set down
 */
export function verbinde(A, B, t, { anker = 'hinten', folge = {}, schritte = {}, hub = 16, kleben = false, anlauf = false, bogen = 0, welle = null } = {}) {
  const dx = versatz(A, B, anker);
  const fenster = ([a, z]) => smooth((t - a) / (z - a));
  // anlauf: the trunk starts gently and arrives still moving (a gait follows)
  const zug = x => { const u = clamp(x, 0, 1); return (3 * u * u - u * u * u) / 2; };
  const rumpf = w => anlauf ? zug((t - w[0]) / (w[1] - w[0])) : fenster(w);
  const sH = folge.hinten ? rumpf(folge.hinten) : anlauf ? zug(t) : smooth(t);
  const sV = folge.vorn ? rumpf(folge.vorn) : anlauf ? zug(t) : smooth(t);
  // joints of the front end follow sV, everything else sH (trunk: by x between hip and shoulder)
  const xH = A.joints.hip.x, xV = A.joints.scapula.x;
  const teil = n => {
    if (/^(far)?(scapula|shoulder|elbow|carpus|frontPaw|frontToe)$/i.test(n) || /^(withers|neck|occiput|jaw|chin|nose|manubrium|sternum|xiphoid)/.test(n)) return sV;
    if (/^(far)?(hip|stifle|hock|hindPaw|hindToe)$/i.test(n) || /^(pelvis|ilium|ischium|tail)/.test(n)) return sH;
    const x = A.joints[n]?.x ?? xH;
    return lerp(sH, sV, clamp((x - xH) / (xV - xH), 0, 1));
  };
  // welle: the body is no rigid doll; every part of the spine, the neck and
  // the tail moves on its own during the transition: { bone end: [deg, start, end, waves] }
  // turns that bone by deg·sin(waves·π·u) in its window (u 0…1, ends at 0).
  const extra = !welle ? () => 0 : c => {
    const w = welle[c];
    if (!w) return 0;
    const [grad, a = 0, z = 1, wellen = 1] = w, u = clamp((t - a) / (z - a), 0, 1);
    return grad * Math.PI / 180 * Math.sin(wellen * Math.PI * u) * Math.sin(Math.PI * u);
  };
  const J = mischeKnochen(A.joints, B.joints, dx, teil, bogen, extra);
  const pfoten = {};
  for (const [bein, d] of Object.entries(BEIN)) {
    const a = A.joints[d.pfote], b = { x: B.joints[d.pfote].x + dx, y: B.joints[d.pfote].y };
    const weg = Math.hypot(b.x - a.x, b.y - a.y);
    // paw joints of a standing leg sit at y 470/471 (BODEN_Y 480: pad below)
    const amBoden = p => p.y >= BODEN_Y - 14;
    if (schritte[bein] || weg > 3 || !amBoden(a) || !amBoden(b)) {
      // Moving paw: the leg turns bone by bone (mischeKnochen); a paw that
      // goes from floor to floor is lifted in its step window.
      const w = schritte[bein] ? schritte[bein] : null;
      if (w) {
        // re-blend this leg on its own clock
        const s = fenster(w), kette = d.kette;
        for (let i = 1; i < kette.length; i++) {
          const n = kette[i], p = kette[i - 1];
          const pa = A.joints[p], pb = B.joints[p], qa = A.joints[n], qb = B.joints[n];
          const wi = lerpWinkel(Math.atan2(qa.y - pa.y, qa.x - pa.x), Math.atan2(qb.y - pb.y, qb.x - pb.x), s);
          const l = lerp(Math.hypot(qa.x - pa.x, qa.y - pa.y), Math.hypot(qb.x - pb.x, qb.y - pb.y), s);
          J[n] = { x: J[p].x + Math.cos(wi) * l, y: J[p].y + Math.sin(wi) * l };
        }
        // Floor to floor: the paw follows a lifted path (IK); towards the end
        // the leg takes the shape of B (e.g. forearm on the floor in the down).
        if (amBoden(a) && amBoden(b)) {
          const ziel = { x: lerp(a.x, b.x, s), y: lerp(a.y, b.y, s) - hub * Math.sin(Math.PI * s) };
          const loes = d.kind === 'hind' ? solveHind(J[d.pivot], ziel) : solveFront(J[d.pivot], ziel);
          // kleben: the paw stays on its path and, once set down, on its
          // spot (legs that end standing, e.g. getting up); the IK takes
          // over in the first quarter (a lying forearm is no IK shape)
          const g = kleben ? smooth(t / .25) : 1 - smooth((Math.min(s, d.kind === 'hind' ? sH : sV) - .6) / .4);
          for (const n of d.kette.slice(1)) {
            const q = loes[n.startsWith('far') ? n[3].toLowerCase() + n.slice(4) : n];
            if (q) J[n] = { x: lerp(J[n].x, q.x, g), y: lerp(J[n].y, q.y, g) };
          }
        }
      }
      pfoten[bein] = { x: J[d.pfote].x, steht: amBoden(J[d.pfote]) && !(w && fenster(w) > 0 && fenster(w) < 1) };
      continue;
    }
    // Stuck paw: exactly on its spot, the leg re-solved from the moving pivot.
    const loes = d.kind === 'hind' ? solveHind(J[d.pivot], a) : solveFront(J[d.pivot], a);
    for (const n of d.kette.slice(1)) {
      const key = n.startsWith('far') ? n[3].toLowerCase() + n.slice(4) : n;
      if (loes[key]) J[n] = { ...loes[key] };
    }
    J[d.pfote] = { ...a };
    pfoten[bein] = { x: a.x, steht: true };
  }
  if (A.joints.scapulaGleit || B.joints.scapulaGleit) {
    const ga = A.joints.scapulaGleit || { x: 0, y: 0 }, gb = B.joints.scapulaGleit || { x: 0, y: 0 };
    J.scapulaGleit = { x: lerp(ga.x, gb.x, sV), y: lerp(ga.y, gb.y, sV) };
  }
  // Mid-way the blended trunk can sit a little lower than in both poses: the
  // joints stop at their limits (as in the gaits), the paw may lift by a few px.
  begrenzeGelenke(J);
  // A corrective that pulls the outline towards a fixed point was made for the
  // pose's own frame: the point moves along with the joint it sits next to,
  // otherwise the skin is pulled back to where the pose was (rubber, Patrick 15.12.2026).
  const naechster = (P, q) => {
    let best = null, bd = Infinity;
    for (const [n, j] of Object.entries(P.joints)) if (j && Number.isFinite(j.x) && J[n]) { const d = Math.hypot(j.x - q.x, j.y - q.y); if (d < bd) { bd = d; best = n; } }
    return best;
  };
  const korr = (p, w) => (p.correctives || []).map(c => {
    if (!c.point) return { ...c, weight: (c.weight ?? 1) * w };
    const n = naechster(p, c.point);
    const point = n ? { x: c.point.x + J[n].x - p.joints[n].x, y: c.point.y + J[n].y - p.joints[n].y } : c.point;
    return { ...c, point, weight: (c.weight ?? 1) * w };
  });
  const sM = (sH + sV) / 2;
  return {
    ...(sM < .5 ? A : B), joints: J, correctives: [...korr(A, 1 - sM), ...korr(B, sM)],
    trunk: sM < .5 ? A.trunk : B.trunk, gelenke: pruefeGelenke(J), verbindung: { dx, pfoten },
  };
}

