/** Lenny on his own and with the ball (Patrick 16.12.2026, „Interaktion“):
 *
 *   „Lenny läuft von selbst durch die Gegend, legt sich hin und ruht, steht
 *   wieder auf und geht woanders hin Schnuppern oder so.“
 *   „Lenny läuft hinterher, muss aber erst animiert werden, in dem man den
 *   Ball vor seinem Gesicht hält und ein bisschen damit wedelt.“
 *
 * A small state machine on top of the simulation (simulation.js) and the turn
 * layer (wende.js). It only gives the commands a person would give with the
 * buttons of the simulation page (gait, speed, stand, sit, down, turn round)
 * plus the head: lowering it to sniff, to pick up and to drop the ball
 * (`kopfSenken`, applied to the pose before drawing).
 *
 * States
 *   bummeln     walks to a spot somewhere in the field
 *   schnuppern  stands there, nose to the ground
 *   liegen      lies down and sleeps for a while (Patrick: Ausruhen = schlafen), then gets up and walks on
 *   stehen      a short pause, looking around
 *   neugierig   a ball is waved near him: stops and watches; waving more
 *               makes him keen (aufregung 0 → 1)
 *   bereit      keen (animiert): stands up, faces the ball, wags
 *   jagen       ball thrown: runs to where it will lie
 *   aufnehmen   lowers the head, takes the ball, lifts the head
 *   bringen     trots back to where the ball was thrown from
 *   ablegen     lowers the head, lets go of the ball, sits
 *   warten      sits, keen, waits for the next throw; after a while he
 *               loses interest and wanders off
 *
 * Positions are X in the floor plane (wende.js), the same px as the rig.
 * Stopping at a spot: the simulation brakes over a distance that grows with
 * the speed (Kraft-Rumpf, measured: walk ≈ 1.0 s × v, trot and run ≈ 0.61 s
 * × v, more while speeding up); Lenny gives the stop command that far ahead
 * and, if he stopped short, creeps on at the slowest walk.
 */
import { PX_PRO_M, GAENGE } from './simulation.js';
import { FRONT, solveFrontPad } from '../skeleton/limbs.js';

export const VERHALTEN = Object.freeze({
  /** Speeds (m/s) of wandering, chasing and bringing back. */
  bummeln: { gang: 'walk', tempo: [.6, 1.0] },
  jagen: { gang: 'run', tempo: 3 },
  bringen: { gang: 'trot', tempo: 1.5 },
  /** Stopping distance ≈ K × speed (s); measured with the Kraft-Rumpf:
   * steady walk 1.0, trot .61, run .61, but up to 1.14 / 1.07 / 1.03 while
   * still speeding up. The larger values: better short, then creep on. */
  /** Speed up in the turn when the ball lies this far (px) beyond the turn's room. */
  antrittWeg: 500,
  /** Chasing out of a quick turn: room (px) he needs ahead to lower the head and grab in passing. */
  durchMin: 350,
  stopK: { walk: 1.2, trot: 1.1, run: 1.05, gallop: 1.0, pace: .9 },
  /** Below this rest distance (px) a gait is too fast: walk the last bit. */
  kurz: { gallop: 2400, run: 1500, trot: 700 },
  /** A spot counts as reached within this many px. */
  toleranz: 45,
  /** Wander targets keep this far from the field edges (px): a turn swings
   * the body some 300 px past the point where Lenny stops. */
  rand: 650,
  /** Wandering: at least this far (px) to the next spot. */
  mindestWeg: 450,
  /** Durations (s) [min, max]. */
  schnuppern: [2.5, 5], liegen: [15, 28], stehen: [1.2, 2.8], warten: 15, neugierig: 3,
  /** px of waving near the face for full keenness; loss per second. */
  wedelWeg: 900, abklingen: .2,
  /** Head lowering: speed (share per s); sniff wiggle. */
  kopfTempo: 2.2, schnupperTiefe: .8,
  /** Pick-up and drop: head down, hold, head up (s). */
  aufnehmen: [.5, .15, .45],
  /** A spot closer than this behind the mouth (px, plus the stop out of
   * the turn): walk on first, then turn. */
  bogen: 450,
  /** On-the-run pick-up: head starts down this long (s) before the ball;
   * the ball is taken within this many px; speed near the ball (m/s). */
  senkZeit: .5, greifen: 40, aufnahmeTempo: 2.6,
  /** Lenny stops this far (px) in front of the thrower's spot. */
  bringAbstand: 160,
});

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const zwischen = ([a, b], z) => a + (b - a) * z();

/** Head lowering in the side view (a = 0 … 1, 1 = mouth at the floor).
 * The rig's neck is short: neck and head alone leave the mouth some 15 cm
 * above the floor. So the front end goes down too, like a dog that picks
 * something up: the trunk tips forward about the hip (spine bent gradually
 * from the hip to the withers), the forelegs bend at the elbow with their
 * paws where they stand (IK, solveFrontPad), then the neck swings down
 * about its root and the head nods further about the occiput. */
/** Energy level (Patrick 16.12.2026: „Energielevel, was die Beschleunigung
 * und Energie angeht, die der Hund mit sich bringt“), e = 0 (träge) … 1
 * (munter). It sets how fast he starts, stops and turns (sim.schwung,
 * wd.drehTempo), his speeds, how long he rests and how quickly he gets keen. */
export function nachEnergie(e) {
  const l = (a, b) => a + (b - a) * e;
  return {
    schwung: l(.8, 1.8), drehTempo: l(.45, 1.0),
    bummeln: { tempo: [l(.6, .9), l(.9, 1.3)], trab: l(0, .45), trabTempo: [l(1.1, 1.5), l(1.4, 2.2)] },
    jagen: e > .6 ? { gang: 'gallop', tempo: l(3.2, 6) } : { gang: 'run', tempo: l(2.4, 3.4) },
    bringen: { gang: 'trot', tempo: l(1.2, 2.3) },
    dauer: l(1.4, .6), liegen: l(.35, .1), wedelWeg: l(1300, 450),
    aufnehmen: l(1.25, .75), warten: l(10, 22),
  };
}

/** Sleeping poses (Patrick 16.12.2026: Ausruhen = schlafen; head between or on the paws, curled up). */
export const SCHLAF = Object.freeze(['schlafen', 'schlafenPfote', 'eingerollt']);
export const KOPF = Object.freeze({ vorn: 14, hals: 62, kopf: 18 });
const HALS = ['neckBase', 'neckMid', 'occiput', 'nose', 'jaw', 'chin'], SCHAEDEL = ['nose', 'jaw', 'chin'];
const HINTEN = new Set(['hip', 'stifle', 'hock', 'hindPaw', 'hindToe', 'farHip', 'farStifle', 'farHock', 'farHindPaw', 'farHindToe']);
const VORN = { '': ['scapula', 'shoulder', 'elbow', 'carpus', 'frontPaw', 'frontToe'], far: ['farScapula', 'farShoulder', 'farElbow', 'farCarpus', 'farFrontPaw', 'farFrontToe'] };
const UNTER_VORN = new Set([...VORN[''].slice(1), ...VORN.far.slice(1)]);
const winkelVon = (a, b) => Math.atan2(b.y - a.y, b.x - a.x);
export function kopfSenken(pose, a, { zittern = 0 } = {}) {
  if (!(a > 0) && !zittern) return pose;
  const J0 = pose.joints, J = { ...J0 }, D = Math.PI / 180;
  const e = a * a * (3 - 2 * a);
  const um = (p, o, w) => { const c = Math.cos(w), s = Math.sin(w), dx = p.x - o.x, dy = p.y - o.y; return { x: o.x + dx * c - dy * s, y: o.y + dx * s + dy * c }; };
  // 1. trunk tips forward about the hip, the bend spread from hip to withers
  const H = J0.hip, laenge = Math.max(1, J0.withers.x - H.x), th = e * KOPF.vorn * D;
  for (const n of Object.keys(J0)) {
    if (HINTEN.has(n) || UNTER_VORN.has(n) || n.startsWith('tail')) continue;
    const t = Math.max(0, Math.min(1, (J0[n].x - H.x) / laenge)), w = t * t * (3 - 2 * t);
    if (w > 0) J[n] = um(J0[n], H, th * w);
  }
  // 2. forelegs: paws stay, the legs fold under the lowered shoulder
  for (const k of ['', 'far']) {
    const [sc, , el, ca, pa, to] = VORN[k];
    if (!J0[sc] || !J0[pa]) continue;
    const carpalFlex = winkelVon(J0[ca], J0[pa]) - (winkelVon(J0[el], J0[ca]) + FRONT.carpusOffset);
    const r = solveFrontPad(J[sc], J0[pa], { carpalFlex, toeDir: winkelVon(J0[pa], J0[to]) });
    VORN[k].forEach((n, i) => { J[n] = { x: r[VORN[''][i]].x, y: r[VORN[''][i]].y }; });
  }
  // 3. neck about its root, head about the occiput
  const wurzel = { x: J.neckBase.x + (J.manubrium.x - J.neckBase.x) * .5, y: J.neckBase.y + (J.manubrium.y - J.neckBase.y) * .5 };
  for (const n of HALS) J[n] = um(J[n], wurzel, e * KOPF.hals * D);
  for (const n of SCHAEDEL) J[n] = um(J[n], J.occiput, (e * KOPF.kopf + zittern) * D);
  return { ...pose, joints: J };
}

/** Head pitch towards a point (deg, + = down, - = up): the neck swings about
 * its root (60 %), the head about the occiput (40 %). Used for watching the
 * ball (Patrick 16.12.2026: „der Kopf muss immer Richtung Ball zeigen“). */
export function kopfNeigen(pose, grad) {
  if (!grad) return pose;
  const J = { ...pose.joints }, D = Math.PI / 180;
  const um = (p, o, w) => { const c = Math.cos(w), s = Math.sin(w), dx = p.x - o.x, dy = p.y - o.y; return { x: o.x + dx * c - dy * s, y: o.y + dx * s + dy * c }; };
  const wurzel = { x: J.neckBase.x + (J.manubrium.x - J.neckBase.x) * .5, y: J.neckBase.y + (J.manubrium.y - J.neckBase.y) * .5 };
  for (const n of HALS) J[n] = um(J[n], wurzel, grad * .6 * D);
  for (const n of SCHAEDEL) J[n] = um(J[n], J.occiput, grad * .4 * D);
  return { ...pose, joints: J };
}
/** Neutral direction occiput → nose (deg below the horizontal). */
const KOPF_GRUND = Math.atan2(27, 108) * 180 / Math.PI;
/** States in which he watches the ball (when it is not in his mouth). */
const FIXIEREN = new Set(['neugierig', 'bereit', 'jagen', 'warten']);

/** Mouth point (rig coordinates): front of the lower jaw. */
export const maulPunkt = J => ({ x: J.nose.x * .55 + J.chin.x * .45, y: J.nose.y * .55 + J.chin.y * .45 });

export function verhalten(sim, wd, { feld = [0, 3700], zufall = Math.random } = {}) {
  const V = VERHALTEN;
  let energie = .5, E = nachEnergie(energie);
  function setzeEnergie(e) {
    energie = clamp(e, 0, 1); E = nachEnergie(energie);
    sim.schwung = E.schwung; wd.drehTempo = E.drehTempo;
  }
  setzeEnergie(energie);
  const mal = ([a, b], k) => [a * k, b * k];
  let zustand = 'stehen', uhr = 0, dauer = 1, kopf = 0, kopfZiel = 0, zittern = 0;
  let aufregung = 0, animiert = false, traegt = false, ziel = null, zuletzt = null, ruheUhr = 0;
  let neigen = 0, vorn = 0; // head pitch towards the ball (deg), profile view 0 … 1
  let wurf = null; // { ballX, werferX }
  let ereignis = null; // what the page has to do now: 'nehmen' | 'ablegen'
  const [L, R] = feld;

  function setze(z, d = 0) {
    zuletzt = zustand; zustand = z; uhr = 0; dauer = d;
    // the tail tells his mood (tail.js expressions)
    sim.rute = animiert ? 'excited' : z === 'neugierig' ? 'alert' : 'auto';
  }

  // ---- moving to a spot ---------------------------------------------------
  /** Heading: +1 to the right, -1 to the left (only meaningful when straight). */
  const richtung = b => (Math.cos(b.h) >= 0 ? 1 : -1);
  /** X of the mouth (head lowered) or of the withers in the floor plane. */
  function istX(b, maul) {
    if (!maul) return b.P[0];
    const J = kopfSenken(b.pose, 1).joints;
    return b.P[0] + Math.cos(b.h) * (maulPunkt(J).x - J.withers.x);
  }
  /** `durch`: run on over the spot (picking the ball up on the run); the
   * brain stops him itself. */
  function geheZu(X, { maul = false, gang = null, tempo = null, durch = false } = {}) {
    ziel = { X, maul, gang, tempo, durch, phase: 'start', versuche: 0, fehler: null };
  }
  function fahre(b) {
    const z = ziel;
    if (!z || z.phase === 'da') return;
    if (wd.dreht || wd.phase === 'anhalten') {
      z.phase = 'drehen';
      // thrown while he was turning anyway (to the hand): far ahead after
      // the turn, so speed up in it
      if (z.durch && wd.ziel.richtung * (z.X - b.P[0]) > V.antrittWeg + bogen()) wd.beeilen();
      return;
    }
    const rest = richtung(b) * (z.X - istX(b, z.maul));
    if (z.phase === 'drehen') z.phase = 'start';
    // asleep or still getting up from it: first on his feet, then plan
    // (while lying the mouth sits far ahead between the paws)
    if (z.phase === 'start' && SCHLAF.includes(b.pose?.preset)) { if (sim.befohlen !== 'stand') wd.befehl('stand'); return; }
    if (z.phase === 'start') {
      if (rest < -V.toleranz) {
        // behind him. A turn is a half circle that ends where it began, but
        // facing back: the mouth then sits ~400 px nearer the spot. A spot
        // closer than `bogen` behind: walk on a bit first, then turn.
        if (-rest < bogen()) { sim.tempo('walk', .6); wd.befehl('walk'); z.phase = 'ausholen'; return; }
        // chasing a ball far behind: speed up in the turn already (the
        // walk grows, he leaves the turn trotting). Not for a near ball:
        // he would come out too fast to stop at it.
        wende_(z.durch && -rest > V.antrittWeg + bogen()); z.phase = 'drehen'; return;
      }
      // still moving (e.g. out of a turn) and the spot is near: stop first;
      // chasing (durch) with room to lower the head: go on and grab in passing
      const v = sim.tempoIst() * PX_PRO_M;
      if (rest <= V.toleranz || (!sim.steht && !(z.durch && rest > V.durchMin) && rest < V.stopK.walk * v + 250)) { if (!sim.steht || sim.befohlen !== 'stand') wd.befehl('stand'); z.phase = 'halt'; return; }
      // the gait: what was asked, but slower for short distances
      let g = z.versuche ? 'walk' : (z.gang || 'walk'), t = z.versuche ? sim.bereich('walk').min : z.tempo;
      if (g === 'gallop' && rest < V.kurz.gallop) { g = 'run'; t = null; }
      if (g === 'run' && rest < V.kurz.run) { g = 'trot'; t = null; }
      if (g === 'trot' && rest < V.kurz.trot) { g = 'walk'; t = z.versuche ? t : .8; }
      if (t) sim.tempo(g, clamp(t, sim.bereich(g).min, sim.bereich(g).max));
      z.g = g; wd.befehl(g); z.phase = 'laeuft';
      return;
    }
    if (z.phase === 'ausholen') {
      const v = sim.tempoIst() * PX_PRO_M;
      if (-rest + V.stopK.walk * v >= bogen()) { wende_(); z.phase = 'drehen'; }
      return;
    }
    if (z.phase === 'laeuft') {
      const v = sim.tempoIst() * PX_PRO_M;
      if (z.durch) {
        // over the spot without the ball: stop, then come back
        if (rest < -80) { wd.befehl('stand'); z.phase = 'halt'; z.durch = false; }
        return;
      }
      if (rest <= V.stopK[z.g] * v + 10) { wd.befehl('stand'); z.phase = 'halt'; }
      return;
    }
    if (z.phase === 'halt' && sim.steht) {
      z.fehler = rest;
      // stopped short: creep on (at most twice); overshot a little: the
      // head reaches back (the page lifts the ball the rest of the way)
      // stopped short of the ball (it was still in the air): walk on and
      // take it in passing instead of creeping up in small steps
      if (rest > V.toleranz && z.nachgreifen) { Object.assign(z, { phase: 'start', gang: 'walk', tempo: .8, durch: true, nachgreifen: false }); return; }
      if (rest > V.toleranz && z.versuche < 2) { z.versuche++; z.phase = 'start'; }
      // far past it (ran over the spot): turn and come back
      else if (rest < -120) z.phase = 'start';
      else z.phase = 'da';
    }
  }
  const angekommen = () => ziel?.phase === 'da';
  /** Room needed behind the mouth for a turn: the turn brings the mouth
   * ~400 px nearer, then he stops out of the turn's walk (≈ .5 s × speed). */
  const bogen = () => V.bogen + .55 * E.drehTempo * PX_PRO_M;
  /** Turn round. The turn itself walks at the slowest walk; afterwards
   * wende.js puts back the walk speed from before, so set that slow too
   * (else he speeds up out of the turn and overshoots). */
  function wende_(schnell = false) { sim.tempo('walk', sim.bereich('walk').min); wd.umdrehen({ schnell }); }

  // ---- choosing what to do next ------------------------------------------
  function bummeln(b) {
    const hier = b.P[0], vorn = richtung(b), a = L + V.rand, e = R - V.rand;
    let X = hier;
    for (let i = 0; i < 12; i++) {
      // mostly onwards: a turn takes a few seconds
      const r = zufall();
      X = zufall() < .7 ? hier + vorn * (V.mindestWeg + r * (e - a)) : a + r * (e - a);
      if (X >= a && X <= e && Math.abs(X - hier) >= V.mindestWeg) break;
      X = clamp(hier - vorn * (V.mindestWeg + r * 600), a, e);
    }
    setze('bummeln');
    // a lively dog trots now and then
    if (zufall() < E.bummeln.trab) geheZu(X, { gang: 'trot', tempo: zwischen(E.bummeln.trabTempo, zufall) });
    else geheZu(X, { gang: 'walk', tempo: zwischen(E.bummeln.tempo, zufall) });
  }
  function danachBummeln() {
    const r = zufall();
    if (r < .45) { setze('schnuppern', zwischen(mal(V.schnuppern, E.dauer), zufall)); return; }
    if (r < .45 + E.liegen && zuletzt !== 'liegen') { setze('liegen', zwischen(mal(V.liegen, E.dauer), zufall)); wd.befehl(SCHLAF[Math.floor(zufall() * SCHLAF.length)]); return; }
    setze('stehen', zwischen(mal(V.stehen, E.dauer), zufall));
  }

  // ---- events from the page -----------------------------------------------
  /** The ball moved `px` while held near his face. */
  function wedeln(px) {
    if (traegt) return;
    if (!animiert) {
      aufregung = clamp(aufregung + px / E.wedelWeg, 0, 1);
      if (aufregung >= 1) { animiert = true; setze('bereit'); ziel = null; if (sim.befohlen !== 'stand') wd.befehl('stand'); return; }
      if (zustand !== 'neugierig' && zustand !== 'liegen') { setze('neugierig', V.neugierig); ziel = null; if (sim.befohlen !== 'stand' && sim.befohlen !== 'sitz') wd.befehl('stand'); }
      if (zustand === 'neugierig') uhr = 0;
    } else if (zustand === 'warten' || zustand === 'bereit') uhr = 0;
  }
  /** The person took the ball (from the floor or from his mouth). */
  function genommen() {
    if (traegt) traegt = false;
    wurf = null;
    if (animiert && ['jagen', 'aufnehmen', 'abbremsen', 'bringen', 'ablegen'].includes(zustand)) { setze('bereit'); ziel = null; if (sim.befohlen !== 'sitz') wd.befehl('stand'); }
  }
  /** The ball left the hand: `ballX` where it will lie, `werferX` where the
   * hand let go. Only a keen Lenny runs after it. */
  function geworfen(ballX, werferX) {
    if (!animiert) return false;
    wurf = { ballX, werferX };
    setze('jagen');
    geheZu(ballX, { maul: true, gang: E.jagen.gang, tempo: E.jagen.tempo, durch: true }); ziel.nachgreifen = true;
    return true;
  }

  // ---- one step -----------------------------------------------------------
  function schritt(b, dt, { ballLiegt = true, ballX = null, hand = null, ball = null } = {}) {
    uhr += dt; ereignis = null;
    if (!animiert && zustand !== 'neugierig') aufregung = Math.max(0, aufregung - V.abklingen * dt);
    fahre(b);
    zittern = 0;
    switch (zustand) {
      case 'stehen':
        kopfZiel = 0;
        if (uhr >= dauer && sim.steht) bummeln(b);
        break;
      case 'bummeln':
        kopfZiel = 0;
        if (angekommen()) danachBummeln();
        break;
      case 'schnuppern':
        kopfZiel = sim.steht && !wd.dreht ? V.schnupperTiefe : 0;
        // sniffing: the nose twitches, the head moves a little
        zittern = 3 * Math.sin(uhr * 2 * Math.PI * 3.2) * (kopf > .5 ? 1 : 0);
        kopfZiel += .08 * Math.sin(uhr * 1.7);
        if (uhr >= dauer) bummeln(b);
        break;
      case 'liegen':
        kopfZiel = 0;
        if (uhr >= dauer) bummeln(b);
        break;
      case 'neugierig':
        kopfZiel = 0;
        if (uhr >= dauer) { aufregung = Math.min(aufregung, .5); bummeln(b); }
        break;
      case 'bereit': {
        kopfZiel = 0;
        // keen: on his feet (or sitting), facing the ball in the hand
        if (sim.befohlen === 'platz' || SCHLAF.includes(sim.befohlen)) wd.befehl('stand');
        if (hand && !wd.dreht && wd.phase === 'gerade' && sim.steht) {
          const kopfX = b.P[0] + Math.cos(b.h) * 200;
          if (richtung(b) * (hand.x - kopfX) < -250) wende_();
        }
        // no ball in the hand for long: he stops waiting
        if (!hand && uhr > E.warten) beruhigen(b);
        break;
      }
      case 'jagen': {
        kopfZiel = 0;
        if (wurf && ballX !== null && Math.abs(ballX - wurf.ballX) > 30 && ziel && ziel.phase !== 'da') { wurf.ballX = ballX; ziel.X = ballX; }
        // Picking up on the run (Patrick 16.12.2026: „beim Laufen nimmt er
        // den Ball auf und bleibt stehen und dreht sich um“): the head goes
        // down as the mouth nears the ball, he takes it in passing, then brakes.
        // the ball still in the air and he is nearly there: slow down and
        // let it land (else he runs under it and has to turn back)
        if (ziel?.durch && ziel.phase === 'laeuft' && ballX === null) {
          const v = sim.tempoIst() * PX_PRO_M, rest = richtung(b) * (ziel.X - istX(b, true));
          // slow to a walk, not a full stop: he takes it once it lies
          if (rest < V.stopK[ziel.g] * v + 60 && ziel.g !== 'walk') { ziel.g = 'walk'; sim.tempo('walk', .8); wd.befehl('walk'); }
        }
        if (ziel?.durch && ziel.phase === 'laeuft' && ballX !== null) {
          const v = sim.tempoIst() * PX_PRO_M, rest = richtung(b) * (ziel.X - istX(b, true));
          // not faster than a run near the ball
          if (rest < V.kurz.run && sim.befohlen === 'gallop') { sim.tempo('run', V.aufnahmeTempo); wd.befehl('run'); }
          if (rest < V.senkZeit * v + 80) kopfZiel = 1;
          if (kopf > .8 && Math.abs(rest) < V.greifen) {
            traegt = true; ereignis = 'nehmen'; wd.befehl('stand'); setze('abbremsen'); ziel = null;
            break;
          }
        }
        if (angekommen() && ballLiegt) { setze('aufnehmen'); }
        else if (angekommen() && ballX !== null) { geheZu(ballX, { maul: true }); }
        break;
      }
      case 'abbremsen':
        // ball in the mouth: brake, head up, then bring it back
        kopfZiel = 0;
        if (sim.steht) zurueckBringen(b);
        break;
      case 'aufnehmen': {
        const [ab, halt, auf] = V.aufnehmen.map(x => x * E.aufnehmen);
        kopfZiel = uhr < ab + halt ? 1 : 0;
        if (!traegt && uhr >= ab) { traegt = true; ereignis = 'nehmen'; }
        if (uhr >= ab + halt + auf) zurueckBringen(b);
        break;
      }
      case 'bringen':
        kopfZiel = 0;
        if (angekommen()) setze('ablegen');
        break;
      case 'ablegen': {
        const [ab, halt, auf] = V.aufnehmen.map(x => x * E.aufnehmen);
        kopfZiel = uhr < ab + halt ? .9 : 0;
        if (traegt && uhr >= ab) { traegt = false; ereignis = 'ablegen'; }
        if (uhr >= ab + halt + auf) { setze('warten', E.warten); wd.befehl('sitz'); }
        break;
      }
      case 'warten':
        kopfZiel = 0;
        if (uhr >= dauer) beruhigen(b);
        break;
    }
    // the head moves only while he stands on four paws and goes straight
    // also on the run (picking up in passing), but not in a turn or a pose
    const darf = !wd.dreht && wd.phase === 'gerade' && (sim.befohlen === 'stand' || GAENGE.includes(sim.befohlen)) && (sim.steht ? sim.haltung === 'stand' : true);
    const soll = darf ? clamp(kopfZiel, 0, 1) : 0;
    const d = V.kopfTempo / E.aufnehmen * dt;
    kopf = kopf < soll ? Math.min(soll, kopf + d) : Math.max(soll, kopf - d);
    ruheUhr = sim.steht ? ruheUhr + dt : 0;
    // watching the ball: the head points at it while it is ahead of him
    let nSoll = 0, vSoll = 0;
    if (ball && FIXIEREN.has(zustand) && !traegt && !wd.dreht && wd.phase === 'gerade') {
      const J = b.pose.joints, r = richtung(b);
      const dx = r * (ball.x - (b.P[0] + r * (J.occiput.x - J.withers.x))), dy = ball.y - J.occiput.y;
      if (dx > -40) { nSoll = clamp(Math.atan2(dy, Math.max(dx, 90)) * 180 / Math.PI - KOPF_GRUND, -40, 45); vSoll = 1; }
    }
    // soft (a critically damped follow, ~0.2 s), and not while the head is down
    const f = 1 - Math.exp(-dt * 9);
    neigen += (nSoll * (1 - kopf) - neigen) * f; vorn += (vSoll - vorn) * f;
    return { kopf, zittern: kopf > .3 ? zittern : 0, traegt, zustand, aufregung, animiert, ereignis, neigen, vorn };
  }
  function zurueckBringen(b) {
    setze('bringen');
    const werfer = clamp(wurf?.werferX ?? b.P[0], L + V.rand * .6, R - V.rand * .6);
    // stop in front of the thrower, on the side he comes from
    const seite = Math.sign(b.P[0] - werfer) || 1;
    geheZu(werfer + seite * V.bringAbstand, { maul: true, gang: E.bringen.gang, tempo: E.bringen.tempo });
  }
  function beruhigen(b) { animiert = false; aufregung = 0; bummeln(b); }

  return {
    schritt, wedeln, genommen, geworfen,
    get zustand() { return zustand; }, get animiert() { return animiert; }, get aufregung() { return aufregung; },
    get traegt() { return traegt; }, get ziel() { return ziel; }, get kopf() { return kopf; },
    /** Energy level 0 (träge) … 1 (munter). */
    set energie(e) { setzeEnergie(e); }, get energie() { return energie; },
  };
}
