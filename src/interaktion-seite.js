/** Interaction (Patrick 16.12.2026): a meadow in landscape format, Lenny a
 * bit smaller, a ball to pick up and throw (touch or mouse). Lenny wanders on
 * his own (verhalten.js); waved in front of his face, the ball makes him keen,
 * then he fetches it.
 *
 * Same drawing as the simulation page (2D Lenny, 3D during a turn), but the
 * camera stands still: the whole field is in view. */
import { simulation, PX_PRO_M } from './animation/simulation.js';
import { JOINTS } from './skeleton/stand.js';
import { lennyGroup, LENNY_FARBEN, atemFuer, atemKurve } from './render/lenny.js';
import { PRESETS } from './poses/presets.js';
import { lennyKopf, lennyBewegung } from './vendor/baukasten/lenny.mjs';
import { wende, SPUR, seitenTausch, zuWelt } from './animation/wende.js';
import { layers3d, zeichne3d } from './3d/render3d.js';
import { pose3d } from './3d/skeleton3d.js';
import { verhalten, kopfSenken, kopfNeigen, maulPunkt, SCHLAF } from './animation/verhalten.js';
import { ball as neuerBall, BALL } from './animation/ball.js';
import './style.css';

const $ = s => document.querySelector(s);
// Field about 5 m wide (3000 px), Lenny about a sixth of it.
// Patrick 16.12.2026: „das Spielfeld noch ein bisschen größer, meinetwegen
// mit Scrollen“: the meadow is 6000 px (≈ 10 m), the view 3000 px wide; the
// camera follows Lenny (and the ball while it flies or rolls).
const FELD = 6000, BREITE = 3000, VIEW = [0, -330, BREITE, 1300];
const BODEN = JOINTS.hindPaw[1];
// The simulation starts with the withers at X = 550: shift the world so he
// starts left of the middle.
const VERSATZ = 2200;
// The ball bounces off the bushes at the sides; Lenny keeps further in
// (a turn swings him some 300 px past where he stops).
const BALL_FELD = [400, FELD - 400];
// More from above than the simulation (Patrick 16.12.2026: „isometrischer“):
// the two lanes lie further apart on screen, more meadow is in view. The 3D
// Lenny of a turn is drawn from the same angle.
const PITCH = 22;
const SIN_P = Math.sin(PITCH * Math.PI / 180), DEG = 180 / Math.PI;
/** Screen height of a point at depth Z in the floor plane (far lane = 0). */
const tiefe = Z => SIN_P * (SPUR / 2 - Z);
const STATUS = {
  bummeln: 'läuft herum', schnuppern: 'schnuppert', liegen: 'schläft', stehen: 'schaut sich um',
  neugierig: 'schaut neugierig', bereit: 'will spielen!', jagen: 'rennt dem Ball nach', aufnehmen: 'nimmt den Ball',
  abbremsen: 'hat den Ball!', bringen: 'bringt den Ball', ablegen: 'legt den Ball ab', warten: 'wartet auf den nächsten Wurf',
};

const sim = simulation({ start: 'stand', antrieb: 'kraft' });
const wd = wende(sim);
const hirn = verhalten(sim, wd, { feld: [-VERSATZ, FELD - VERSATZ] });
// Energy level (Patrick 16.12.2026): slider, kept on this device
const ENERGIE_KEY = 'wuffwerker-energie';
const energieRegler = $('#ia-energie');
energieRegler.value = localStorage.getItem(ENERGIE_KEY) ?? '0.7';
hirn.energie = Number(energieRegler.value);
energieRegler.addEventListener('input', () => { hirn.energie = Number(energieRegler.value); localStorage.setItem(ENERGIE_KEY, energieRegler.value); });
let pose = sim.schritt(0), bild = wd.schritt(pose, 0), out = hirn.schritt(bild, 0);
// The ball lies on the near lane, right of Lenny.
let ballZ = -SPUR / 2;
const ball = neuerBall({ x: 3500, feld: BALL_FELD, boden: BODEN + tiefe(ballZ) });
let hand = null; // { id, proben: [[t, x, y]] }
let wurf = null; // where the hand let go (screen x)
let tween = null; // ball into the mouth: { x, y, t }

/** The pose as drawn: head lowered (sniffing, picking up). */
const gezeichnet = () => kopfNeigen(kopfSenken(pose, out.kopf, { zittern: out.zittern }), out.neigen || 0);

/** Mouth on screen (view coordinates); [2] = its depth Z in the floor plane. */
function maul() {
  if (bild.d3 > .5) {
    const sk = pose3d(bild.pose3, bild.dreh), n = sk.pos.nose, c = sk.pos.chin;
    const W = zuWelt([n[0] * .55 + c[0] * .45, n[1] * .55 + c[1] * .45, n[2] * .55 + c[2] * .45], bild.w, bild.P, bild.h);
    return [W[0] + VERSATZ, W[1] + tiefe(W[2]), W[2]];
  }
  const J = gezeichnet().joints, m = maulPunkt(J), W = zuWelt([m.x, m.y, 0], bild.w, bild.P, bild.h);
  return [W[0] + VERSATZ, W[1] + tiefe(W[2]), W[2]];
}
/** Where the carried ball sits: held between the jaws, half of it in front
 * of the muzzle (drawn behind the head, so the muzzle covers the rest). */
function ballImMaul() {
  const [x, y, z] = maul();
  if (bild.d3 > .5) return [x, y, z];
  const J = gezeichnet().joints, dx = J.nose.x - J.occiput.x, dy = J.nose.y - J.occiput.y, l = Math.hypot(dx, dy) || 1;
  const k = ball.r * .55 / l, c = Math.cos(bild.h) >= 0 ? 1 : -1;
  return [x + c * dx * k, y + dy * k, z];
}

/** Lane Lenny will be on when he gets to the ball at world X `rest`. A turn
 * ends on the other lane. A turn may be under way already (he turned to face
 * the hand), and after it the ball may still lie behind him: one more turn. */
function ankunftsSpur(rest) {
  if (wd.phase === 'gerade') {
    const z = hirn.ziel, wendet = z && (z.phase === 'ausholen' || z.phase === 'drehen');
    return wendet ? -wd.spur : wd.spur;
  }
  const { spur, richtung } = wd.ziel;
  // mouth with the head down is ~100 px ahead of the withers; the turn ends
  // where it began
  return richtung * (rest - (bild.P[0] + richtung * 100)) < -45 ? -spur : spur;
}

// ---- drawing ----------------------------------------------------------------
const zufall = (i, k) => { const x = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return x - Math.floor(x); };
function busch(x, y, s, i) {
  let r = '';
  for (let k = 0; k < 5; k++) r += `<circle cx="${(x + (k - 2) * 38 * s + zufall(i, k) * 20).toFixed(1)}" cy="${(y - 40 * s - zufall(i, k + 5) * 50 * s).toFixed(1)}" r="${(55 + zufall(i, k + 9) * 25) * s}" fill="${k % 2 ? '#C8D2A6' : '#BCC796'}"/>`;
  return r;
}
/** Static background, built once. */
const HINTERGRUND = (() => {
  const [vx, vy, , vh] = VIEW, vw = FELD, hor = BODEN - 170, unten = vy + vh;
  let s = `<rect x="${vx}" y="${vy}" width="${vw}" height="${vh}" fill="#FBF6EE"/>`;
  // far trees and a hedge line on the horizon
  for (let i = 0; i < 18; i++) {
    const x = 120 + i * 350 + zufall(i, 1) * 110, h = 250 + zufall(i, 2) * 110, k = 70 + zufall(i, 3) * 30;
    s += `<path d="M${x - 7} ${hor} L${x - 4} ${hor - h + k} L${x + 4} ${hor - h + k} L${x + 8} ${hor} Z" fill="#D2C3A8"/>`;
    for (let j = 0; j < 5; j++) s += `<circle cx="${(x + Math.cos(j * 1.3 + i) * k * .5).toFixed(1)}" cy="${(hor - h + k * .5 + Math.sin(j * 1.3 + i) * k * .35).toFixed(1)}" r="${(k * (.45 + zufall(i, 4 + j) * .2)).toFixed(1)}" fill="${j % 2 ? '#DFE5C8' : '#D7DEBD'}"/>`;
  }
  s += `<rect x="${vx}" y="${hor - 30}" width="${vw}" height="45" rx="22" fill="#DFE5C8"/>`;
  // the meadow, seen from above: lighter far away, darker near
  s += `<defs><linearGradient id="ia-wiese" x1="0" y1="${hor}" x2="0" y2="${unten}" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#EEE8D2"/><stop offset="1" stop-color="#E0D7BA"/></linearGradient></defs>`;
  s += `<rect x="${vx}" y="${hor}" width="${vw}" height="${unten - hor}" fill="url(#ia-wiese)"/>`;
  // grass tufts: smaller towards the horizon
  for (let i = 0; i < 180; i++) {
    const t = zufall(i, 8), y = hor + 10 + t * t * (unten - hor - 20), x = zufall(i, 7) * vw, k = .5 + t;
    s += `<path d="M${x.toFixed(0)} ${y.toFixed(0)} l${(6 * k).toFixed(1)} ${(-16 * k).toFixed(1)} l${(4 * k).toFixed(1)} ${(14 * k).toFixed(1)} l${(5 * k).toFixed(1)} ${(-12 * k).toFixed(1)} l${(3 * k).toFixed(1)} ${(14 * k).toFixed(1)} Z" fill="#CFC9A6" opacity=".8"/>`;
  }
  // bushes at both ends, from the horizon to the front: the ball bounces off them
  for (const [x, i] of [[BALL_FELD[0] - 150, 1], [BALL_FELD[1] + 150, 2]]) {
    s += busch(x, hor + 60, 1.1, i) + busch(x, BODEN + 40, 1.4, i + 5) + busch(x, unten + 40, 1.8, i + 9);
  }
  return s;
})();

function ballSvg(x, y, schatten) {
  const g = ball.boden;
  const h = Math.max(0, g - ball.r - y), a = Math.max(.15, .5 - h / 1200), rx = ball.r * (1.1 - Math.min(.5, h / 1500));
  let s = schatten ? `<ellipse cx="${x.toFixed(1)}" cy="${(g - 2).toFixed(1)}" rx="${rx.toFixed(1)}" ry="${(rx * .3).toFixed(1)}" fill="#26334a" opacity="${a.toFixed(2)}"/>` : '';
  const r = ball.r;
  s += `<g transform="translate(${x.toFixed(1)} ${y.toFixed(1)})"><circle r="${r}" fill="#D8E04A"/><path d="M${-r * .9} ${-r * .35} Q0 ${r * .25} ${r * .9} ${-r * .35}" stroke="#F6F7E6" stroke-width="4" fill="none"/><path d="M${-r * .9} ${r * .55} Q0 ${-r * .1} ${r * .9} ${r * .55}" stroke="#F6F7E6" stroke-width="4" fill="none" opacity=".7"/></g>`;
  return s;
}

function lennySvg() {
  const w = pose.welt, b = bild, X = (b.P[0] + VERSATZ).toFixed(1), dy = tiefe(b.P[1]).toFixed(1);
  const lage = b.gespiegelt ? `translate(${X} ${dy}) scale(-1 1) translate(${-b.w[0]} 0)` : `translate(${(b.P[0] + VERSATZ - b.w[0]).toFixed(1)} ${dy})`;
  const p = gezeichnet(), p2 = b.gespiegelt ? seitenTausch(p) : p;
  // head down = profile (looks at the floor), keen = looks at the person
  // profile while he watches the ball ahead or has the head down
  const blick = Math.max(w.blick, Math.min(1, out.kopf * 2), out.vorn || 0);
  // eyes shut only while really asleep, not on the way down or up
  const mimik = m => schlaf > .5 ? 'schlafen' : m === 'schlafen' ? 'freundlich' : m;
  const atem = schlaf ? ATEM.px * schlaf * atemKurve(atemUhr / ATEM.dauer) : 0;
  let s = '';
  // curled up (Patrick 16.12.2026): the curl is a 3D bend, so he is drawn
  // as the 3D body from the moment he lies (crossfade), and the bend grows
  if (einrollen > 0 && b.d3 === 0) {
    const d = glatt(Math.min(1, einrollen / .25)), D = PRESETS.eingerollt.dreh3d;
    // he curls towards the viewer, so the ring (head at the hip) is seen
    const e = glatt(einrollen) * (Math.cos(b.h) > 0 ? -1 : 1);
    if (d < 1) s += `<g transform="${lage}" opacity="${(1 - d).toFixed(2)}">` + lennyGroup(p2, { kopf: a => lennyKopf({ ...a, mimik: mimik(a.mimik), blick, ohrSchwung: w.ohr || 0 }), farben: LENNY_FARBEN, id: 'ia', atem }) + '</g>';
    const r = layers3d(p, { yaw: b.h * DEG, pitch: PITCH, cell: 4, kopf: 'comic', kopfMass: 1, atem: schlaf * atemKurve(atemUhr / ATEM.dauer),
      dreh: { seitbiegen: D.seitbiegen * e, kopfDrehen: D.kopfDrehen * e, rute: D.rute * e } });
    const pr = r.cam.project(b.w[0], b.w[1], 0);
    const tx = b.P[0] + VERSATZ - pr.x, ty = b.w[1] + tiefe(b.P[1]) - pr.y;
    return s + `<g transform="translate(${tx.toFixed(1)} ${ty.toFixed(1)})"${d < 1 ? ` opacity="${d.toFixed(2)}"` : ''}>` + zeichne3d(r, { farben: LENNY_FARBEN, mimik: schlaf > .5 ? 'schlafen' : 'freundlich' }) + '</g>';
  }
  if (b.d3 < 1) s += `<g transform="${lage}">` + lennyGroup(p2, { kopf: a => lennyKopf({ ...a, mimik: mimik(a.mimik), blick, ohrSchwung: w.ohr || 0 }), farben: LENNY_FARBEN, id: 'ia', atem }) + '</g>';
  if (b.d3 > 0) {
    const r = layers3d(b.pose3, { yaw: b.h * DEG, pitch: PITCH, cell: 4, dreh: b.dreh, kopf: 'comic', kopfMass: 1 });
    const pr = r.cam.project(b.w[0], b.w[1], 0);
    const tx = b.P[0] + VERSATZ - pr.x, ty = b.w[1] + tiefe(b.P[1]) - pr.y;
    s += `<g transform="translate(${tx.toFixed(1)} ${ty.toFixed(1)})"${b.d3 < 1 ? ` opacity="${b.d3.toFixed(2)}"` : ''}>` + zeichne3d(r, { farben: LENNY_FARBEN }) + '</g>';
  }
  return s;
}

function zeichne() {
  let svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${kamera.toFixed(1)} ${VIEW[1]} ${BREITE} ${VIEW[3]}" preserveAspectRatio="xMidYMid slice"><style>${lennyBewegung}</style>${HINTERGRUND}`;
  // depth order (Patrick 16.12.2026: the ball must not always be in front):
  // in the hand it is in front. In the mouth, side view: behind the head, the
  // muzzle covers its back half (held between the jaws); in a 3D turn in
  // front only while the head faces the viewer. On the floor: behind him on
  // the far lane.
  const imMaul = ball.zustand === 'maul';
  const hinten = !hand && (imMaul ? (bild.d3 <= .5 || maul()[2] > bild.P[1] - 25) : ballZ > bild.P[1] + 25);
  if (hinten) svg += ballSvg(ball.x, ball.y, !imMaul);
  svg += lennySvg();
  if (!hinten) svg += ballSvg(ball.x, ball.y, !imMaul);
  $('#ia-stage').innerHTML = svg + '</svg>';
  $('#ia-status').textContent = STATUS[out.zustand] || out.zustand;
  $('#ia-laune').style.width = `${Math.round((out.animiert ? 1 : out.aufregung) * 100)}%`;
  $('#ia-laune').classList.toggle('voll', out.animiert);
}

// ---- input --------------------------------------------------------------------
const stage = $('#ia-stage');
/** Pointer → view coordinates. */
function punkt(e) {
  const svg = stage.querySelector('svg'), m = svg.getScreenCTM().inverse();
  const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m);
  return [p.x, p.y];
}
stage.addEventListener('pointerdown', e => {
  const [x, y] = punkt(e);
  // generous grab radius: a finger is big compared with the ball
  if (Math.hypot(x - ball.x, y - ball.y) > 140) return;
  e.preventDefault();
  stage.setPointerCapture(e.pointerId);
  // also out of his mouth: he lets go and waits for the next throw
  hirn.genommen();
  tween = null;
  hand = { id: e.pointerId, proben: [[performance.now(), x, y]] };
  ball.halten(x, y, 'hand');
  $('#ia-tipp').classList.add('weg');
});
stage.addEventListener('pointermove', e => {
  if (!hand || e.pointerId !== hand.id) return;
  const [x, y0] = punkt(e), y = Math.min(y0, ball.boden - ball.r);
  const dx = x - ball.x, dy = y - ball.y;
  ball.halten(x, y, 'hand');
  const t = performance.now();
  hand.proben.push([t, x, y]);
  while (hand.proben.length > 2 && t - hand.proben[0][0] > 120) hand.proben.shift();
  // waving in front of his face
  const [mx, my] = kopfPunkt();
  if (Math.hypot(x - mx, y - my) < 300) hirn.wedeln(Math.hypot(dx, dy));
});
function loslassen(e) {
  if (!hand || e.pointerId !== hand.id) return;
  const p = hand.proben, a = p[0], z = p[p.length - 1], dt = (z[0] - a[0]) / 1000;
  let vx = 0, vy = 0;
  if (dt > .01 && performance.now() - z[0] < 80) { vx = (z[1] - a[1]) / dt; vy = (z[2] - a[2]) / dt; }
  hand = null;
  wurf = ball.x;
  // the lane: the one Lenny will be on when he gets there (a turn changes lanes)
    if (Math.hypot(vx, vy) > 350) ball.werfen(vx, vy); else ball.loslassen();
  // a keen Lenny decides at once where he runs (and whether he turns first);
  // the ball lands on the lane he will be on when he gets there
  // (the lane changes the floor height and so where the ball comes to rest:
  // plan twice)
  for (let i = 0; i < 2; i++) {
    if (!hirn.geworfen(ball.ruhe() - VERSATZ, wurf - VERSATZ)) break;
    out = hirn.schritt(bild, 0, { ballLiegt: false, ballX: null, hand: null });
    const z = ankunftsSpur(ball.ruhe() - VERSATZ);
    if (i && z !== ballZ) break;
    ballZ = z;
    ball.boden = BODEN + tiefe(ballZ);
  }
}
stage.addEventListener('pointerup', loslassen);
stage.addEventListener('pointercancel', loslassen);

/** His face (eyes/muzzle) on screen, for the waving. */
function kopfPunkt() {
  const J = gezeichnet().joints, q = { x: (J.occiput.x + J.nose.x) / 2, y: (J.occiput.y + J.nose.y) / 2 };
  if (bild.d3 > .5) return maul();
  const W = zuWelt([q.x, q.y, 0], bild.w, bild.P, bild.h);
  return [W[0] + VERSATZ, W[1] + tiefe(W[2])];
}

// ---- loop ---------------------------------------------------------------------
let letzte = 0, offen = 0;
const SCHRITT = 1 / 120;

/** Camera: follows Lenny; while the ball flies or rolls it frames both (as
 * far as they fit). It holds still while the ball is in the hand, so the
 * field does not slide away under the finger. */
function kameraZiel() {
  const lenny = bild.P[0] + VERSATZ;
  let mitte = lenny;
  if (!hand && ball.zustand !== 'maul') mitte = Math.max(lenny - BREITE * .35, Math.min(lenny + BREITE * .35, (lenny + ball.x) / 2));
  return Math.max(0, Math.min(FELD - BREITE, mitte - BREITE / 2));
}
let kamera = kameraZiel();
// asleep (Patrick: Ausruhen = schlafen): eyes close once he lies, slow deep breathing
let schlaf = 0, atemUhr = 0, einrollen = 0;
const ATEM = atemFuer('schlafen');
const glatt = t => t * t * (3 - 2 * t);
function schlafen(dt) {
  const soll = out.zustand === 'liegen' && SCHLAF.includes(sim.haltung) ? 1 : 0;
  schlaf += Math.sign(soll - schlaf) * Math.min(Math.abs(soll - schlaf), dt / (soll ? 1.5 : .3));
  // curling: rolls in over 2.5 s once he lies, unrolls in .8 s as he gets up
  const roll = out.zustand === 'liegen' && sim.haltung === 'eingerollt' ? 1 : 0;
  einrollen += Math.sign(roll - einrollen) * Math.min(Math.abs(roll - einrollen), dt / (roll ? 2.5 : .8));
  atemUhr += dt;
}
function kameraFolgen(dt) {
  if (hand) return;
  kamera += (kameraZiel() - kamera) * (1 - Math.exp(-dt * 2.2));
}
function takt(jetzt) {
  const dt = letzte ? Math.min((jetzt - letzte) / 1000, .05) : 0;
  letzte = jetzt;
  offen += dt;
  while (offen >= SCHRITT) {
    pose = sim.schritt(SCHRITT); bild = wd.schritt(pose, SCHRITT);
    if (!hand) ball.schritt(SCHRITT);
    const liegt = ball.zustand === 'liegt';
    out = hirn.schritt(bild, SCHRITT, {
      ballLiegt: liegt, ballX: ball.amBoden ? ball.x - VERSATZ : null,
      hand: hand ? { x: ball.x - VERSATZ, y: ball.y } : null,
      // where he looks: the ball in his frame (height without the lane depth)
      ball: ball.zustand === 'maul' ? null : { x: ball.x - VERSATZ, y: ball.y - (hand ? tiefe(bild.P[1]) : tiefe(ballZ)) },
    });
    if (out.ereignis === 'nehmen') tween = { x: ball.x, y: ball.y, t: 0, dauer: sim.steht ? .2 : .1 };
    if (out.traegt && !hand) {
      const [mx, my] = ballImMaul();
      if (tween) {
        tween.t += SCHRITT;
        const k = Math.min(1, tween.t / tween.dauer), e = k * k * (3 - 2 * k);
        ball.halten(tween.x + (mx - tween.x) * e, tween.y + (my - tween.y) * e, 'maul');
        if (k >= 1) tween = null;
      } else ball.halten(mx, my, 'maul');
    }
    if (out.ereignis === 'ablegen' && !hand) {
      ballZ = bild.P[1]; ball.boden = BODEN + tiefe(ballZ);
      ball.loslassen();
    }
    offen -= SCHRITT;
  }
  kameraFolgen(dt);
  schlafen(dt);
  zeichne();
  requestAnimationFrame(takt);
}
// ?debug: handles for automated checks (recordings, tests in the browser)
if (new URLSearchParams(location.search).has('debug')) window.ia = { ball, hirn, sim, wd, maul, kopfPunkt, get bild() { return bild; }, get ballZ() { return ballZ; } };
zeichne();
requestAnimationFrame(takt);
