/** Simulation (S1–S2): buttons send commands, the dog moves on smoothly.
 * Pure DOM + SVG like the pose page; the world scrolls under Lenny. */
import { simulation, BEINE } from './animation/simulation.js';
import { lennyGroup, LENNY_FARBEN } from './render/lenny.js';
import { poseSvg } from '../scripts/svg.mjs';
import { lennyKopf, lennyBewegung } from './vendor/baukasten/lenny.mjs';
import './style.css';

const $ = s => document.querySelector(s);
const VIEW = [180, 90, 700, 410];
const BODEN = 471, ABSTAND = 70, MAX_SPUREN = 24;
const NAME = { stand: 'Stehen', walk: 'Gehen', trot: 'Trab', run: 'Laufen', pace: 'Passgang' };
const reduziert = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const sim = simulation({ start: 'stand' });
let pose = sim.schritt(0), pausiert = false, spuren = [];
const vorher = {};

/** What the dog is doing right now, in words. */
function status(w) {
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
  // ground marks fixed in the world: they show how far Lenny travels
  const start = Math.floor((vx + weltX) / ABSTAND) * ABSTAND;
  for (let x = start; x < vx + vw + weltX + ABSTAND; x += ABSTAND) {
    const px = (x - weltX).toFixed(1);
    s += `<rect x="${px}" y="${BODEN + 14}" width="22" height="3" rx="1.5" fill="#D6C5AA"/>`;
  }
  return s;
}

function spurenSvg(weltX) {
  if (!$('#sim-spuren').checked) return '';
  return spuren.map(p => `<ellipse cx="${(p.x - weltX).toFixed(1)}" cy="${p.fern ? BODEN - 3 : BODEN + 4}" rx="11" ry="3" fill="${p.fern ? '#CDB79A' : '#A2845F'}"${p.weg ? ' opacity=".55"' : ''}/>`).join('');
}

function zeichne() {
  const w = pose.welt;
  let svg;
  if ($('#sim-skelett').checked) {
    svg = poseSvg(pose, { view: VIEW, skin: true });
    svg = svg.replace('</svg>', `${spurenSvg(w.x)}</svg>`);
  } else {
    svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${VIEW.join(' ')}"><style>${lennyBewegung}</style>`
      + boden(w.x) + spurenSvg(w.x) + lennyGroup(pose, { kopf: a => lennyKopf({ ...a, blick: w.blick }), farben: LENNY_FARBEN, id: 'sim' }) + '</svg>';
  }
  $('#sim-stage').innerHTML = svg;
  $('#sim-status').textContent = status(w);
  for (const b of document.querySelectorAll('[data-befehl]')) b.setAttribute('aria-pressed', String(b.dataset.befehl === w.befohlen));
}

function merkeSpuren() {
  for (const b of BEINE) {
    const f = pose.welt.pfoten[b];
    // a new print where a paw has just been set down
    if (f.steht && vorher[b] === false) spuren.push({ x: f.x, fern: b.endsWith('Far') });
    vorher[b] = f.steht;
  }
  const links = pose.welt.x + VIEW[0] - 40;
  spuren = spuren.filter(p => p.x > links).slice(-MAX_SPUREN);
}

let letzte = 0;
function takt(jetzt) {
  const dt = letzte ? Math.min((jetzt - letzte) / 1000, .05) : 0;
  letzte = jetzt;
  if (!pausiert) {
    const faktor = Number($('#sim-tempo').value);
    // small sub-steps keep the paw logic exact at any frame rate
    let rest = dt * faktor;
    while (rest > 1e-6) { const h = Math.min(rest, 1 / 120); pose = sim.schritt(h); merkeSpuren(); rest -= h; }
    zeichne();
  }
  requestAnimationFrame(takt);
}

for (const b of document.querySelectorAll('[data-befehl]')) b.addEventListener('click', () => {
  sim.befehl(b.dataset.befehl);
  if (pausiert) { pausiert = false; $('#sim-pause').textContent = 'Pause'; }
});
$('#sim-pause').addEventListener('click', () => {
  pausiert = !pausiert;
  $('#sim-pause').textContent = pausiert ? 'Weiter' : 'Pause';
});
for (const id of ['#sim-spuren', '#sim-skelett']) $(id).addEventListener('change', zeichne);
// Reduced motion: start in slow motion; every movement is still started by a click.
if (reduziert) $('#sim-tempo').value = '0.5';
zeichne();
requestAnimationFrame(takt);
