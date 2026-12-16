/** Simulation (S1–S2): buttons send commands, the dog moves on smoothly.
 * Pure DOM + SVG like the pose page; the world scrolls under Lenny. */
import { simulation, BEINE, GAENGE, TEMPO } from './animation/simulation.js';
import { G as G_PX } from './animation/kraftrumpf.js';
import { JOINTS } from './skeleton/stand.js';
import { lennyGroup, LENNY_FARBEN } from './render/lenny.js';
import { poseSvg } from '../scripts/svg.mjs';
import { aufnahme } from './poses/momente.js';
import { speichereMoment } from './momente-speicher.js';
import { lennyKopf, lennyBewegung } from './vendor/baukasten/lenny.mjs';
import { wende, WENDE, SPUR, seitenTausch } from './animation/wende.js';
import { layers3d, zeichne3d } from './3d/render3d.js';
import './style.css';

const $ = s => document.querySelector(s);
// 40 px taller than before: after a turn Lenny walks back on the near lane
const VIEW = [180, 90, 700, 450];
const BODEN = 471, ABSTAND = 70, MAX_SPUREN = 24;
const SIN_P = Math.sin(WENDE.pitch * Math.PI / 180), DEG = 180 / Math.PI;
/** Height on screen of a point at depth Z in the floor plane (far lane = 0). */
const tiefe = Z => SIN_P * (SPUR / 2 - Z);
const NAME = { stand: 'Stehen', walk: 'Gehen', trot: 'Trab', run: 'Laufen', gallop: 'Galopp', pace: 'Passgang', sitz: 'Sitz', platz: 'Platz', pfote: 'Pfote' };
const POSE = new Set(['sitz', 'platz', 'pfote']);
const reduziert = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// Kraft-Rumpf (Patrick 15.12.2026): the trunk is moved only by the pushes
// of the paws; the switch compares it with the older drawn trunk motion.
// Every call is recorded (momente.js), so „Moment festhalten“ can replay
// the exact pose in the Posen-Generator.
const neueSim = () => { const antrieb = $('#sim-kraft').checked ? 'kraft' : 'kinematisch'; return aufnahme(simulation({ start: 'stand', antrieb }), antrieb); };
let sim = neueSim();
// Turn round (wende.js, Patrick 16.12.2026): lays the simulation's path into
// the floor plane; during a turn Lenny is drawn with the 3D rig.
let wd = wende(sim);
let pose = sim.schritt(0), pausiert = false, spuren = [];
let bild = wd.schritt(pose, 0);
// Camera: follows the withers in the world. A pose that moves its frame
// (sit → down walks forward) then does not make the picture jump. Walking to
// the left, the withers sit a little right of the middle (room ahead).
const MITTE = VIEW[0] + VIEW[2] / 2;
const kameraZiel = b => b.P[0] - (MITTE + (JOINTS.withers[0] - MITTE) * Math.cos(b.h));
let kamera = kameraZiel(bild);
const vorher = {};

/** What the dog is doing right now, in words. */
function status(w) {
  // short: on a phone the status shares one line with the panel title
  if (wd.dreht) return 'dreht sich um';
  if (wd.phase === 'anhalten') return 'hält an';
  return statusGang(w);
}
function statusGang(w) {
  if (w.haltung && w.haltung !== 'stand') return NAME[w.haltung];
  if (w.haltung === null && !w.mix?.walk && !w.tempo && w.anteil === 0 && Object.keys(w.mix).length === 0) return `wechselt → ${NAME[w.befohlen]}`;
  if (POSE.has(w.befohlen) && w.tempo > 0) return `bremst · gleich ${NAME[w.befohlen]}`;
  if (w.steht) return 'steht';
  const gaenge = Object.entries(w.mix).filter(([, a]) => a > .02).sort((a, b) => b[1] - a[1]);
  if (w.befohlen === 'stand') return w.tempo > 0 ? 'wird langsamer' : 'setzt nach';
  if (w.anteil < .98) return `läuft an · ${NAME[w.befohlen]}`;
  if (gaenge.length > 1) return `Wechsel ${NAME[gaenge[1][0]]} → ${NAME[gaenge[0][0]]}`;
  return NAME[gaenge[0][0]];
}

function boden(weltX) {
  const [vx, vy, vw, vh] = VIEW;
  let s = `<rect x="${vx}" y="${vy}" width="${vw}" height="${vh}" fill="#FBF6EE"/><rect x="${vx}" y="${BODEN - 1}" width="${vw}" height="${vy + vh - BODEN + 1}" fill="#EFE5D5"/>`;
  s += allee(weltX);
  // ground marks fixed in the world: they show how far Lenny travels
  // uneven spacing: at gallop speed (≈ 80 px per frame) even marks would
  // seem to stand still or run backwards (stroboscope)
  const versatz = k => ((Math.imul(k, 2654435761) >>> 0) % 997) / 997 * 40;
  for (let k = Math.floor((vx + weltX) / ABSTAND) - 1; k * ABSTAND < vx + vw + weltX + ABSTAND; k++) {
    const px = (k * ABSTAND + versatz(k) - weltX).toFixed(1);
    s += `<rect x="${px}" y="${BODEN + 14}" width="22" height="3" rx="1.5" fill="#D6C5AA"/>`;
  }
  return s;
}

/** Avenue behind the path: trees every ALLEE_M metres in the world. They sit
 * further back, so they pass at TIEFE of Lenny's speed (parallax) and
 * are drawn smaller. Simple, slightly uneven shapes on purpose. */
const ALLEE_M = 1.2, TIEFE = .55, PX_M = 278 / .45, BAUM_FUSS = BODEN - 22;
const zufall = (i, k) => { const x = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return x - Math.floor(x); };
function baum(i, x) {
  const h = 320 + zufall(i, 1) * 40, neig = (zufall(i, 2) - .5) * 10, krone = 70 + zufall(i, 3) * 20;
  const top = BAUM_FUSS - h, kx = x + neig;
  let s = `<path d="M${(x - 9).toFixed(1)} ${BAUM_FUSS} L${(kx - 5).toFixed(1)} ${(top + krone).toFixed(1)} L${(kx + 6).toFixed(1)} ${(top + krone).toFixed(1)} L${(x + 10).toFixed(1)} ${BAUM_FUSS} Z" fill="#BFA98A"/>`;
  for (let k = 0; k < 6; k++) {
    const a = k / 6 * Math.PI * 2 + zufall(i, 4), r = krone * (.45 + zufall(i, 5 + k) * .25);
    s += `<circle cx="${(kx + Math.cos(a) * krone * .5).toFixed(1)}" cy="${(top + krone * .6 + Math.sin(a) * krone * .4).toFixed(1)}" r="${r.toFixed(1)}" fill="${k % 2 ? '#D5DDB6' : '#C8D2A6'}"/>`;
  }
  return s + `<circle cx="${kx.toFixed(1)}" cy="${(top + krone * .6).toFixed(1)}" r="${(krone * .55).toFixed(1)}" fill="#CFD8AE"/>`;
}
function allee(weltX) {
  const [vx, , vw] = VIEW, abstand = ALLEE_M * PX_M * TIEFE;
  // tree i stands at world i·ALLEE_M; seen through the parallax it moves at TIEFE of the camera
  const ab = weltX * TIEFE, erster = Math.floor((ab - vw) / abstand);
  let s = `<rect x="${vx}" y="${BAUM_FUSS - 6}" width="${vw}" height="${BODEN - BAUM_FUSS + 6}" fill="#F3EBDD"/>`;
  for (let i = erster; i * abstand < ab + vw * 1.5; i++) {
    const x = vx + i * abstand - ab + vw * .25;
    if (x > vx - 80 && x < vx + vw + 80) s += baum(i, x);
  }
  return s;
}

function spurenSvg(weltX) {
  if (!$('#sim-spuren').checked) return '';
  return spuren.map(p => `<ellipse cx="${(p.x - weltX).toFixed(1)}" cy="${(BODEN + .5 + tiefe(p.z)).toFixed(1)}" rx="11" ry="3" fill="${p.fern ? '#CDB79A' : '#A2845F'}"${p.weg ? ' opacity=".55"' : ''}/>`).join('');
}

function zeichne() {
  const w = pose.welt, b = bild, X = (b.P[0] - kamera).toFixed(1), dy = tiefe(b.P[1]).toFixed(1);
  // 2D picture: shifted to the lane; walking to the left mirrored, with the
  // dog's left legs in front (like the 3D picture after half a turn)
  const lage = b.gespiegelt ? `translate(${X} ${dy}) scale(-1 1) translate(${-b.w[0]} 0)` : `translate(${(b.P[0] - kamera - b.w[0]).toFixed(1)} ${dy})`;
  const p2 = b.gespiegelt ? seitenTausch(pose) : pose;
  let svg;
  if ($('#sim-skelett').checked) {
    svg = poseSvg(p2, { view: VIEW, skin: true });
    svg = svg.replace(/(<svg[^>]*>)([\s\S]*)<\/svg>$/, (m, kopf, rest) => `${kopf}<g transform="${lage}">${rest}</g>${spurenSvg(kamera)}</svg>`);
  } else {
    svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${VIEW.join(' ')}"><style>${lennyBewegung}</style>`
      + boden(kamera) + spurenSvg(kamera);
    if (b.d3 < 1) svg += `<g transform="${lage}">` + lennyGroup(p2, { kopf: a => lennyKopf({ ...a, blick: w.blick, ohrSchwung: w.ohr || 0 }), farben: LENNY_FARBEN, id: 'sim' }) + '</g>';
    if (b.d3 > 0) svg += lenny3d(b);
    svg += '</svg>';
  }
  $('#sim-stage').innerHTML = svg.replace(/<\/svg>$/, kraefteSvg() + '</svg>');
  $('#sim-status').textContent = status(w);
  $('#sim-fahrt-wert').textContent = mps(sim.tempoIst());
  for (const k of document.querySelectorAll('[data-befehl]')) k.setAttribute('aria-pressed', String(k.dataset.befehl === w.befohlen));
  $('#sim-hinundher').setAttribute('aria-pressed', String(wd.hin));
}

/** Lenny during a turn: the 3D rig seen at the heading, placed so its withers
 * sit where the path is. Fades in and out over the 2D picture. */
function lenny3d(b) {
  const r = layers3d(b.pose3, { yaw: b.h * DEG, pitch: WENDE.pitch, cell: 4, dreh: b.dreh, kopf: 'comic', kopfMass: 1 });
  const pr = r.cam.project(b.w[0], b.w[1], 0);
  const tx = b.P[0] - kamera - pr.x, ty = b.w[1] + tiefe(b.P[1]) - pr.y;
  return `<g transform="translate(${tx.toFixed(1)} ${ty.toFixed(1)})"${b.d3 < 1 ? ` opacity="${b.d3.toFixed(2)}"` : ''}>` + zeichne3d(r, { farben: LENNY_FARBEN }) + '</g>';
}

/** Ground forces of the standing paws as arrows (body weight = 130 px). */
function kraefteSvg() {
  if (!$('#sim-kraefte').checked || !sim.kraft || bild.d3 > 0) return '';
  const S = 130 / G_PX, c = Math.cos(bild.h), dy = tiefe(bild.P[1]);
  return sim.kraft.kraefte.filter(f => f.fy).map(f => {
    const x = bild.P[0] + c * (f.paw.x - bild.s) - kamera, y = f.paw.y + dy, x2 = x + c * f.fxGes * S, y2 = y + f.fy * S;
    const farbe = f.id.endsWith('Far') ? '#7FA8C9' : '#2F6E9E';
    const a = Math.atan2(y2 - y, x2 - x), sp = (w, l) => `${(x2 - l * Math.cos(a + w)).toFixed(1)},${(y2 - l * Math.sin(a + w)).toFixed(1)}`;
    return `<line x1="${x.toFixed(1)}" y1="${y}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="${farbe}" stroke-width="4" stroke-linecap="round"/><polygon points="${x2.toFixed(1)},${y2.toFixed(1)} ${sp(.45, 12)} ${sp(-.45, 12)}" fill="${farbe}"/>`;
  }).join('');
}

function merkeSpuren() {
  for (const b of BEINE) {
    const f = bild.pfoten[b];
    // a new print where a paw has just been set down (floor plane: X, depth Z);
    // light = the side away from the viewer
    if (f.steht && vorher[b] === false) spuren.push({ x: f.W[0], z: f.W[2], fern: f.W[2] > bild.P[1] });
    vorher[b] = f.steht;
  }
  const links = kamera + VIEW[0] - 40, rechts = kamera + VIEW[0] + VIEW[2] + 40;
  spuren = spuren.filter(p => p.x > links && p.x < rechts).slice(-MAX_SPUREN);
}

let letzte = 0, offen = 0;
const SCHRITT = 1 / 120;
function takt(jetzt) {
  const dt = letzte ? Math.min((jetzt - letzte) / 1000, .05) : 0;
  letzte = jetzt;
  if (!pausiert) {
    const faktor = Number($('#sim-tempo').value);
    // equal sub-steps of 1/120 s keep the paw logic exact at any frame
    // rate; the rest waits for the next frame (a tiny rest step threw the
    // smoothing off, Patrick 15.12.2026: "fliegt weg")
    offen += dt * faktor;
    while (offen >= SCHRITT) {
      pose = sim.schritt(SCHRITT); bild = wd.schritt(pose, SCHRITT); merkeSpuren(); offen -= SCHRITT;
      kamera = kameraZiel(bild);
    }
    zeichne();
  }
  requestAnimationFrame(takt);
}

// ---- Tempo (Patrick 15.12.2026): slider per gait, or one speed that picks the gait
const zahl = (v, n = 1) => v.toFixed(n).replace('.', ',');
const mps = v => `${zahl(v)} m/s · ${zahl(v * 3.6)} km/h`;
const fahrt = $('#sim-fahrt'), auto = $('#sim-auto');
/** Slider range and value for the current mode and gait. */
function regler() {
  const g = sim.befohlen;
  if (auto.checked) {
    Object.assign(fahrt, { min: 0, max: TEMPO.gallop.max, disabled: false });
    $('#sim-fahrt-bereich').textContent = `Gehen bis ${zahl(TEMPO.walk.max)} · Trab bis ${zahl(TEMPO.trot.max)} · Laufen bis ${zahl(TEMPO.run.max)} · dann Galopp`;
    return;
  }
  const T = TEMPO[g] && sim.bereich(g);
  if (!T) {
    fahrt.disabled = true;
    $('#sim-fahrt-bereich').textContent = 'erst eine Gangart wählen';
    return;
  }
  Object.assign(fahrt, { min: T.min, max: T.max, disabled: false });
  fahrt.value = sim.tempoVon(g);
  $('#sim-fahrt-bereich').textContent = `${NAME[g]}: ${zahl(T.min)} bis ${zahl(T.max)} m/s`;
}
fahrt.addEventListener('input', () => {
  const v = Number(fahrt.value);
  if (auto.checked) sim.fahrt(v);
  else if (TEMPO[sim.befohlen]) sim.tempo(sim.befohlen, v);
  if (pausiert) { pausiert = false; $('#sim-pause').textContent = 'Pause'; }
  regler();
});
auto.addEventListener('change', () => {
  // automatic: start from the speed of what Lenny is doing now
  if (auto.checked) { fahrt.max = TEMPO.gallop.max; fahrt.value = GAENGE.includes(sim.befohlen) && TEMPO[sim.befohlen] ? sim.tempoVon(sim.befohlen) : 0; }
  sim.automatik(auto.checked);
  if (auto.checked) sim.fahrt(Number(fahrt.value));
  regler();
});

for (const b of document.querySelectorAll('[data-befehl]')) b.addEventListener('click', () => {
  // a button is a direct command: the automatic gait choice steps back
  if (auto.checked) { auto.checked = false; sim.automatik(false); }
  wd.hinUndHer(false);
  wd.befehl(b.dataset.befehl);
  regler();
  if (pausiert) { pausiert = false; $('#sim-pause').textContent = 'Pause'; }
});
// Turn round, and „hin und her“: walk, stop, turn, walk back … (Patrick 16.12.2026)
const weiterLaufen = () => { if (pausiert) { pausiert = false; $('#sim-pause').textContent = 'Pause'; } };
$('#sim-umdrehen').addEventListener('click', () => {
  if (auto.checked) { auto.checked = false; sim.automatik(false); }
  wd.umdrehen(); regler(); weiterLaufen();
});
$('#sim-hinundher').addEventListener('click', () => {
  if (auto.checked) { auto.checked = false; sim.automatik(false); }
  const gang = GAENGE.includes(sim.befohlen) ? sim.befohlen : 'walk';
  wd.hinUndHer(!wd.hin, gang); regler(); weiterLaufen();
});
$('#sim-pause').addEventListener('click', () => {
  pausiert = !pausiert;
  $('#sim-pause').textContent = pausiert ? 'Weiter' : 'Pause';
});
// „Moment festhalten“ (Patrick 15.12.2026): pauses and keeps the picture as a
// recipe; the Posen-Generator shows it under „Aus der Bewegung“.
$('#sim-festhalten').addEventListener('click', async () => {
  if (!pausiert) { pausiert = true; $('#sim-pause').textContent = 'Weiter'; }
  const sek = sim.schritte / 120;
  const label = `${status(pose.welt)} · ${zahl(sek, 2)} s`;
  const rezept = sim.rezept({ label, text: `Festgehalten in der Simulation, ${mps(sim.tempoIst())}.` });
  const id = speichereMoment(rezept);
  const info = $('#sim-moment');
  info.hidden = false;
  info.querySelector('a').href = `./posen.html#moment=${id}`;
  info.querySelector('span').textContent = `Festgehalten: ${label}.`;
  info.querySelector('button').onclick = async () => {
    const text = JSON.stringify(rezept);
    try { await navigator.clipboard.writeText(text); info.querySelector('button').textContent = 'Kopiert ✓'; }
    catch { window.prompt('Rezept zum Kopieren:', text); }
  };
  info.querySelector('button').textContent = 'Rezept kopieren';
});
for (const id of ['#sim-spuren', '#sim-skelett', '#sim-kraefte']) $(id).addEventListener('change', zeichne);
// switching the drive starts a new dog with the same command and speed
$('#sim-kraft').addEventListener('change', () => {
  const befohlen = sim.befohlen, tempi = Object.fromEntries(Object.keys(TEMPO).map(g => [g, sim.tempoVon(g)]));
  sim = neueSim(); wd = wende(sim);
  for (const [g, v] of Object.entries(tempi)) sim.tempo(g, v);
  if (auto.checked) { sim.automatik(true); sim.fahrt(Number(fahrt.value)); } else if (befohlen !== 'stand') sim.befehl(befohlen);
  spuren = []; pose = sim.schritt(0); bild = wd.schritt(pose, 0); kamera = kameraZiel(bild);
  $('#sim-kraefte').disabled = !sim.kraft;
  zeichne();
});
$('#sim-kraefte').disabled = !sim.kraft;
// Reduced motion: start in slow motion; every movement is still started by a click.
if (reduziert) $('#sim-tempo').value = '0.5';
regler();
zeichne();
requestAnimationFrame(takt);
