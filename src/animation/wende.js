/** Turn round (Patrick 16.12.2026): „läuft er nach rechts, bleibt er stehen,
 * läuft nach links, bleibt er stehen und so weiter“.
 *
 * The simulation itself only knows one direction: its world x grows when Lenny
 * walks. This layer lays that path into the floor plane (X along the screen,
 * Z away from the viewer, as in the 3D rig):
 *
 *   - Straight: the path is a line with heading h (0 = to the right, π = to
 *     the left). The page draws the 2D Lenny, mirrored when h = π.
 *   - Turn: Lenny stops, then walks a half circle (WENDE.weg px of path for the
 *     withers) while the heading goes from h to h + π. Dogs turn in a small
 *     arc, not on the spot. The body is drawn with the 3D rig (src/3d), which
 *     can show every angle: the back bends into the turn, the head looks into
 *     it, the tail follows.
 *   - Paws stay put (Patrick 15.12.2026, „Pfoten kleben“): a paw that is set
 *     down keeps its spot in the floor plane. While the body turns above it,
 *     the whole leg swings about its shoulder blade or hip (pose3d `ziele`).
 *     After lift-off this correction fades out within WENDE.loslassen s.
 *   - The first turn goes towards the viewer (Lenny shows his face), the next
 *     one away; so he walks to the right on the far lane and back to the left
 *     on the near lane.
 *   - 2D ↔ 3D: the 3D picture fades in while Lenny stands (WENDE.ein) and out
 *     after the turn while he walks on (WENDE.aus). Mirrored, the 2D picture
 *     shows the dog's left legs in front (near and far are swapped), like the
 *     3D picture after half a turn.
 *
 *   const w = wende(sim);
 *   w.umdrehen();            // stop, turn, then go on with the last gait
 *   w.hinUndHer(true, 'walk');
 *   const bild = w.schritt(pose, dt);   // after every sim.schritt
 */
import { pose3d, pfoteVon, LEG_Z } from '../3d/skeleton3d.js';
import { BEINE, GAENGE, TEMPO } from './simulation.js';
import { FRONT, solveFrontPad, solveHind } from '../skeleton/limbs.js';
import { pruefeGelenke } from '../skeleton/gelenke.js';
const GLIED = { vorn: ['schulter', 'ellbogen', 'handwurzel'], hinten: ['huefte', 'knie', 'sprunggelenk'] };

export const WENDE = Object.freeze({
  /** Path of the withers for half a turn (px; 278 px = 45 cm). */
  weg: 760,
  /** Camera from above (deg): the lane of the dog shows as height. */
  pitch: 8,
  /** Lateral bend of the back: at most (deg), px of rear offset per degree. */
  biegenMax: 45, biegenProPx: 1.4,
  /** Head looks into the turn: share of the heading change over `kopfVoraus` px ahead. */
  kopf: .8, kopfVoraus: 140, kopfMax: 50,
  /** Tail follows the bend (share). */
  rute: .7,
  /** Fade 2D → 3D while standing, 3D → 2D after the turn (s). */
  ein: .25, aus: .25,
  /** A lifted paw lets go of its spot within this time (s). */
  loslassen: .15,
  /** A standing leg may reach this much (px) further than its 2D length before the paw is dragged. */
  reichweite: 3,
  /** „Hin und her“: walk for `laufen` s, stop, stand `pause` s, turn. */
  laufen: 4, pause: 1,
});

/** Speeding up in the turn: share of the half circle after which he trots, and at what speed (m/s). */
export const ANTRITT = Object.freeze({ trab: .55, trabTempo: 2.4 });
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const smooth = x => { const t = clamp(x, 0, 1); return t * t * (3 - 2 * t); };
const DEG = 180 / Math.PI;
const TAU = 2 * Math.PI;

/** Path of the withers in the floor plane as a function of the simulation's
 * world position s: straight with heading h0 up to s0, a turn by dh over L px,
 * then straight again. pos(s) → [X, Z]; h(s) → heading. */
export function wegKurve({ s0 = 0, X0 = 0, Z0 = 0, h0 = 0, L = WENDE.weg, dh = Math.PI } = {}) {
  const N = Math.max(1, Math.ceil(L / 2)), d = L / N;
  const h = s => h0 + dh * smooth((s - s0) / L);
  const tab = [[X0, Z0]];
  for (let i = 1; i <= N; i++) {
    const ha = h(s0 + (i - .5) * d), [x, z] = tab[i - 1];
    tab.push([x + Math.cos(ha) * d, z - Math.sin(ha) * d]);
  }
  const ende = s0 + L, he = h0 + dh;
  function pos(s) {
    if (s <= s0) return [X0 + Math.cos(h0) * (s - s0), Z0 - Math.sin(h0) * (s - s0)];
    if (s >= ende) { const [x, z] = tab[N]; return [x + Math.cos(he) * (s - ende), z - Math.sin(he) * (s - ende)]; }
    const f = (s - s0) / d, i = Math.min(N - 1, Math.floor(f)), t = f - i, a = tab[i], b = tab[i + 1];
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  }
  return { pos, h, s0, L, ende, h0, dh };
}

/** Sideways shift of one half turn (px, towards the viewer). */
export const SPUR = -wegKurve().pos(WENDE.weg)[1];

/** Body point q (rig coordinates, z = depth) → floor plane [X, Y, Z], with the
 * withers w (rig) at P = [X, Z] and heading h. */
export function zuWelt(q, w, P, h) {
  const dx = q[0] - w[0], dz = (q[2] || 0) - (w[2] || 0), c = Math.cos(h), s = Math.sin(h);
  return [P[0] + dx * c + dz * s, q[1], P[1] - dx * s + dz * c];
}
/** Inverse of zuWelt. */
export function zuLokal(W, w, P, h) {
  const dX = W[0] - P[0], dZ = W[2] - P[1], c = Math.cos(h), s = Math.sin(h);
  return [w[0] + dX * c - dZ * s, W[1], (w[2] || 0) + dX * s + dZ * c];
}

/** Top joint of each leg (the leg swings about it). */
const OBEN = { hindNear: 'hip', frontNear: 'scapula', hindFar: 'farHip', frontFar: 'farScapula' };

const LEG2 = {
  frontNear: ['scapula', 'shoulder', 'elbow', 'carpus', 'frontPaw', 'frontToe'],
  frontFar: ['farScapula', 'farShoulder', 'farElbow', 'farCarpus', 'farFrontPaw', 'farFrontToe'],
  hindNear: ['hip', 'stifle', 'hock', 'hindPaw', 'hindToe'],
  hindFar: ['farHip', 'farStifle', 'farHock', 'farHindPaw', 'farHindToe'],
};
const winkel = (a, b) => Math.atan2(b.y - a.y, b.x - a.x);

/** Solves a standing leg again in its own (side) plane so that its paw lies
 * as far from the top joint as the spot `z` (rig coordinates, 3D) does.
 * Returns the new 2D joints of the leg and how far the spot is out of reach
 * (px, 0 = reachable), or null when nothing needs to change. */
export function streckeBein(J, sk, b, z) {
  const names = LEG2[b], vorn = b.startsWith('front');
  const top = sk.pos[OBEN[b]], q = sk.pos[pfoteVon(b)];
  // forward direction of the leg's plane: the body axis there (the rear is bent)
  const [a1, a2] = vorn ? ['withers', 'thorax'] : ['lumbar', 'pelvis'];
  let fx = sk.pos[a1][0] - sk.pos[a2][0], fz = sk.pos[a1][2] - sk.pos[a2][2];
  const fl = Math.hypot(fx, fz) || 1; fx /= fl; fz /= fl;
  const nx = -fz, nz = fx;
  const uC = (q[0] - top[0]) * fx + (q[2] - top[2]) * fz, eC = (q[0] - top[0]) * nx + (q[2] - top[2]) * nz;
  const rT = Math.hypot(z[0] - top[0], z[2] - top[2]), uP = (z[0] - top[0]) * fx + (z[2] - top[2]) * fz;
  const uT = Math.sign(uP || uC || 1) * Math.sqrt(Math.max(0, rT * rT - eC * eC));
  const du = uT - uC;
  if (Math.abs(du) < .3) return null;
  const T = J[names[0]], Pd = J[names[vorn ? 4 : 3]], Td = J[names[vorn ? 5 : 4]];
  const zehe = { x: Td.x - Pd.x, y: Td.y - Pd.y };
  const keys = vorn ? ['scapula', 'shoulder', 'elbow', 'carpus', 'frontPaw', 'frontToe'] : ['hip', 'stifle', 'hock', 'hindPaw', 'hindToe'];
  const carpalFlex = vorn ? winkel(J[names[3]], Pd) - (winkel(J[names[2]], J[names[3]]) + FRONT.carpusOffset) : 0;
  const seite = b.endsWith('Far') ? 'fern' : 'nah';
  const fehler = jj => pruefeGelenke(jj).filter(f => f.seite === seite && GLIED[vorn ? 'vorn' : 'hinten'].includes(f.gelenk)).length;
  const vorher = fehler(J);
  function loese(d) {
    const ziel = { x: Pd.x + d, y: Pd.y };
    const r = vorn ? solveFrontPad(T, ziel, { carpalFlex, toeDir: winkel(Pd, Td) }) : solveHind(T, ziel);
    const paw = vorn ? r.frontPaw : r.hindPaw;
    const joints = {};
    keys.forEach((k, i) => { joints[names[i]] = { x: r[k].x, y: r[k].y }; });
    joints[names[vorn ? 5 : 4]] = { x: paw.x + zehe.x, y: paw.y + zehe.y };
    const ok = Math.hypot(paw.x - ziel.x, paw.y - ziel.y) < .5 && fehler({ ...J, ...joints }) <= vorher;
    return { joints, ok };
  }
  // as far as the leg reaches within its joint limits (halving the step)
  let r = loese(du), k = 1, gut = r.ok ? r : null;
  if (!r.ok) {
    let lo = 0, hi = 1;
    for (let i = 0; i < 7; i++) {
      const m = (lo + hi) / 2, t = loese(du * m);
      if (t.ok) { lo = m; gut = t; } else hi = m;
    }
    k = lo;
  }
  // horizontal distance top joint → paw that the leg reaches
  const reicht = Math.hypot(uC + du * (gut ? k : 0), eC);
  return { joints: gut ? gut.joints : {}, reicht, fehlt: Math.abs(du) * (1 - (gut ? k : 0)) };
}

/** Depth of a paw in the rig (near = the dog's right = −z). */
const PFOTE_Z = { hindNear: -LEG_Z.hindPaw, frontNear: -LEG_Z.frontPaw, hindFar: LEG_Z.hindPaw, frontFar: LEG_Z.frontPaw };

/** Near and far legs swapped: the mirrored 2D picture shows the dog's left side. */
const TAUSCH = ['scapula', 'shoulder', 'elbow', 'carpus', 'frontPaw', 'frontToe', 'hip', 'stifle', 'hock', 'hindPaw', 'hindToe'];
export function seitenTausch(pose) {
  const J = { ...pose.joints };
  for (const n of TAUSCH) {
    const f = 'far' + n[0].toUpperCase() + n.slice(1);
    if (J[n] && J[f]) [J[n], J[f]] = [pose.joints[f], pose.joints[n]];
  }
  return { ...pose, joints: J };
}

export function wende(sim, { start = 'fern' } = {}) {
  // far lane first (Z = +SPUR/2): the first turn comes towards the viewer
  let weg = wegKurve({ s0: 0, X0: 0, Z0: start === 'fern' ? SPUR / 2 : -SPUR / 2, L: 1, dh: 0 });
  let phase = 'gerade', uhr = 0, danach = null, tempoAlt = null;
  let hin = null; // { gang, phase: 'laufen' | 'stoppt' | 'pause', uhr }
  const beine = Object.fromEntries(BEINE.map(b => [b, { plant: null, alt: null, los: 0 }]));
  let s = 0, ruhe = 0;
  // walking speed in the turn (m/s); null = the slowest walk
  let drehTempo = null;
  // speeding up in the turn (Patrick 16.12.2026: „beim Drehen schon
  // beschleunigen, damit Lenny schon fast läuft, wenn er den Ball jagt“):
  // the walk grows to its top speed along the half circle, in its last part
  // he trots, and leaves the turn still trotting
  let antritt = false;

  const dreht = () => phase !== 'gerade' && phase !== 'anhalten';

  function umdrehen({ schnell = false } = {}) {
    if (phase !== 'gerade') return;
    antritt = schnell;
    if (!hin) danach = GAENGE.includes(sim.befohlen) ? sim.befohlen : 'stand';
    phase = 'anhalten'; uhr = 0; ruhe = 0;
    if (sim.befohlen !== 'stand') sim.befehl('stand');
  }

  /** A command from a button: during a turn it waits for the end of the turn. */
  function befehl(cmd) {
    if (phase === 'anhalten') { phase = 'gerade'; sim.befehl(cmd); return; }
    if (dreht()) { danach = cmd; return; }
    sim.befehl(cmd);
  }

  function hinUndHer(an, gang = 'walk') {
    if (!an) { hin = null; return; }
    hin = { gang: GAENGE.includes(gang) ? gang : 'walk', phase: 'laufen', uhr: 0 };
    if (!dreht()) { phase = phase === 'anhalten' ? 'gerade' : phase; sim.befehl(hin.gang); }
  }

  function startWende() {
    const P = weg.pos(s), h0 = ((weg.h(s) % TAU) + TAU) % TAU;
    weg = wegKurve({ s0: s, X0: P[0], Z0: P[1], h0 });
    tempoAlt = sim.tempoVon('walk');
    sim.tempo('walk', drehTempo ?? TEMPO.walk.min);
    sim.befehl('walk');
    phase = 'dreht'; uhr = 0;
  }

  function endeWende() {
    sim.tempo('walk', tempoAlt);
    const weiter = hin ? hin.gang : antritt && (danach ?? 'stand') === 'stand' ? sim.befohlen : (danach ?? 'stand');
    antritt = false;
    danach = null;
    sim.befehl(weiter);
    if (hin) Object.assign(hin, { phase: 'laufen', uhr: 0 });
    phase = 'ausblenden'; uhr = 0;
  }

  /** Bend, head and tail for the turn at path position s. */
  function drehung(J, w, P, h) {
    const D = J.withers.x - J.pelvis.x, Q = weg.pos(s - D);
    const q = zuLokal([Q[0], 0, Q[1]], w, P, h);
    const seitbiegen = clamp(q[2] / WENDE.biegenProPx, -WENDE.biegenMax, WENDE.biegenMax);
    // heading grows = turning to the dog's right (−z): head turns right
    const kopfDrehen = clamp(-(weg.h(s + WENDE.kopfVoraus) - h) * DEG * WENDE.kopf, -WENDE.kopfMax, WENDE.kopfMax);
    return { seitbiegen, kopfDrehen, rute: seitbiegen * WENDE.rute };
  }

  function schritt(pose, dt) {
    const J = pose.joints, w = [J.withers.x, J.withers.y, 0];
    s = pose.welt.x + J.withers.x;
    uhr += dt;
    if (phase === 'anhalten') {
      ruhe = sim.steht ? ruhe + dt : 0;
      if (ruhe > .1) { phase = 'einblenden'; uhr = 0; }
    } else if (phase === 'einblenden') {
      if (uhr >= WENDE.ein) startWende();
    } else if (phase === 'dreht') {
      if (antritt) {
        const k = clamp((s - weg.s0) / weg.L, 0, 1), v0 = drehTempo ?? TEMPO.walk.min;
        sim.tempo('walk', v0 + (TEMPO.walk.max - v0) * smooth(k / ANTRITT.trab));
        if (k >= ANTRITT.trab && sim.befohlen === 'walk') { sim.tempo('trot', ANTRITT.trabTempo); sim.befehl('trot'); }
      }
      if (s >= weg.ende) endeWende();
    } else if (phase === 'ausblenden') {
      if (uhr >= WENDE.aus) phase = 'gerade';
    }
    if (hin && phase === 'gerade') {
      hin.uhr += dt;
      if (hin.phase === 'laufen' && hin.uhr >= WENDE.laufen) { sim.befehl('stand'); Object.assign(hin, { phase: 'stoppt', uhr: 0 }); }
      else if (hin.phase === 'stoppt' && sim.steht) Object.assign(hin, { phase: 'pause', uhr: 0 });
      else if (hin.phase === 'pause' && hin.uhr >= WENDE.pause) umdrehen();
    }

    const P = weg.pos(s), h = weg.h(s);
    const d3 = phase === 'einblenden' ? smooth(uhr / WENDE.ein) : phase === 'dreht' ? 1 : phase === 'ausblenden' ? 1 - smooth(uhr / WENDE.aus) : 0;
    const pfoten = {};
    let dreh = null, pose3 = pose;
    if (d3 > 0) {
      dreh = drehung(J, w, P, h);
      const sk = pose3d(pose, dreh), ziele = {};
      let J2 = null;
      for (const b of BEINE) {
        const L = beine[b], W = zuWelt(sk.pos[pfoteVon(b)], w, P, h), f = pose.welt.pfoten[b], steht = f.steht;
        if (steht) {
          if (!L.plant) L.plant = W;
          else {
            // what the simulation itself moves while the paw stands (rolling
            // over the toes) goes along the heading; the height comes from it too
            const dx = f.x - L.x;
            L.plant = [L.plant[0] + Math.cos(h) * dx, W[1], L.plant[2] - Math.sin(h) * dx];
          }
          // In a turn the outer legs need longer steps, the inner ones shorter
          // steps than the simulation gives them. The leg is solved again in
          // its own plane for the distance to its spot (knee and elbow bend or
          // stretch), then swung towards it. Out of reach, the paw is dragged.
          const neu = streckeBein(pose.joints, sk, b, zuLokal(L.plant, w, P, h));
          if (neu) {
            J2 ??= { ...pose.joints };
            Object.assign(J2, neu.joints);
            if (neu.fehlt > .01) {
              const z = zuLokal(L.plant, w, P, h), top = sk.pos[OBEN[b]], d = Math.hypot(z[0] - top[0], z[2] - top[2]);
              const k = neu.reicht / d;
              L.plant = zuWelt([top[0] + (z[0] - top[0]) * k, z[1], top[2] + (z[2] - top[2]) * k], w, P, h);
            }
          }
          ziele[b] = { ziel: zuLokal(L.plant, w, P, h), w: 1 };
        } else {
          if (L.plant) { L.alt = L.plant; L.plant = null; L.los = 0; }
          L.los += dt;
          const a = 1 - smooth(L.los / WENDE.loslassen);
          if (L.alt && a > 0) ziele[b] = { ziel: zuLokal([L.alt[0], W[1], L.alt[2]], w, P, h), w: a };
        }
        L.x = f.x;
        pfoten[b] = { W: L.plant || W, steht };
      }
      dreh.ziele = ziele;
      if (J2) pose3 = { ...pose, joints: J2 };
    } else {
      for (const b of BEINE) {
        const L = beine[b], q = J[pfoteVon(b)];
        L.plant = null; L.alt = null;
        pfoten[b] = { W: zuWelt([q.x, q.y, PFOTE_Z[b]], w, P, h), steht: pose.welt.pfoten[b].steht };
      }
    }
    return { pose, pose3, h, P, w, s, d3, dreh, pfoten, gespiegelt: Math.cos(h) < 0, phase };
  }

  return {
    schritt, umdrehen, befehl, hinUndHer,
    /** Speed up in the turn already under way (or about to start). */
    beeilen() { if (phase !== 'gerade' && phase !== 'ausblenden') antritt = true; },
    get phase() { return phase; }, get dreht() { return dreht(); }, get hin() { return !!hin; },
    get spur() { return weg.pos(s)[1]; },
    /** Lane and heading (+1 right, -1 left) once the turn under way or
     * about to start (stopping for it) is done; else those of now. */
    get ziel() {
      const spur = weg.pos(s)[1], r = Math.cos(weg.h(s)) >= 0 ? 1 : -1;
      if (phase === 'anhalten' || phase === 'einblenden') return { spur: -spur, richtung: -r };
      if (phase === 'dreht' || phase === 'ausblenden') return { spur: weg.pos(Math.max(s, weg.ende))[1], richtung: Math.cos(weg.h(weg.ende)) >= 0 ? 1 : -1 };
      return { spur, richtung: r };
    },
    /** Walking speed during a turn (m/s, null = slowest walk). */
    set drehTempo(v) { drehTempo = v; }, get drehTempo() { return drehTempo; },
  };
}
