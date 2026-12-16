/** G4 – Posen-Generator im Browser: Presets, Regler, Lenny-Look, SVG-Download.
 * Reines DOM + SVG, kein PixiJS. Der Kopf ist der Baukasten-Kopf von
 * wuffwerker.de (src/vendor/baukasten, scripts/sync-baukasten.mjs). */
import { PRESETS, pose, presetSpec, ruteWedel } from './poses/presets.js';
import { MOMENTE, nachrechnen, standbild } from './poses/momente.js';
import { ladeMomente, loescheMoment } from './momente-speicher.js';
import { EXPRESSIONS } from './animation/tail.js';
import { lennyGroup, atemFuer, atemKurve, LENNY_FARBEN, DUNKEL_FARBEN } from './render/lenny.js';
import { ablauf, dauerBei } from './poses/timing.js';
import { poseSvg } from '../scripts/svg.mjs';
import { lennyKopf, mimiken, lennyBewegung } from './vendor/baukasten/lenny.mjs';
import { farben as baukastenFarben } from './vendor/baukasten/stil.mjs';
import './style.css';

const $ = s => document.querySelector(s);
const VIEW = [180, 90, 700, 410];
const SITZ = new Set(['sitz', 'pfote']);
const RUTE = { calm: 'Entspannt', happy: 'Fröhlich', excited: 'Aufgeregt', alert: 'Aufmerksam', unsure: 'Unsicher', fearful: 'Ängstlich', tense: 'Angespannt' };

/** Regler: Bereich, Schlüssel im Spec, Beschriftung, Einheit, Grenzen. */
const REGLER = [
  ['rumpf', 'vorn', 'Schulter hoch', 'px', -170, 50],
  ['rumpf', 'hinten', 'Hüfte hoch', 'px', -200, 60],
  ['rumpf', 'vor', 'Gewicht vor', 'px', -40, 40],
  ['rumpf', 'lende', 'Lende', '°', -30, 30],
  ['rumpf', 'becken', 'Becken', '°', -20, 30],
  ['kopf', 'hals', 'Hals runter', '°', -60, 100],
  ['kopf', 'kopf', 'Kopf runter', '°', -50, 50],
  ['kopf', 'maul', 'Maul auf', '°', 0, 30],
];

let name = 'locker';
let aenderungen = {};
let anteil = 1;
let atem = 0;
let rute = null; // idle tail angles (degrees) of this frame, own beat (Patrick 14.12.2026)
// Moment out of the simulation (momente.js): the recipe, the picked step
// offset and the recomputed poses around it (± ZEIT_FENSTER steps).
let moment = null, versatz = 0, momentPosen = null;
const ZEIT_FENSTER = 60;
const ruhig = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Werte des Presets plus Änderungen, für die Regler. */
const wert = (bereich, key) => aenderungen[bereich]?.[key] ?? presetSpec(name)[bereich]?.[key] ?? 0;

function baueRegler() {
  for (const [bereich, key, text, einheit, min, max] of REGLER) {
    const id = `pg-${bereich}-${key}`;
    const zeile = document.createElement('label');
    zeile.className = 'pg-regel';
    zeile.htmlFor = id;
    zeile.innerHTML = `<span>${text}</span><input id="${id}" type="range" min="${min}" max="${max}" step="1"><output></output>`;
    const input = zeile.querySelector('input');
    input.addEventListener('input', () => {
      aenderungen[bereich] = { ...(aenderungen[bereich] || {}), [key]: +input.value };
      zeichne();
    });
    $(`#pg-${bereich}`).append(zeile);
  }
  const presets = $('#pg-presets');
  for (const [n, p] of Object.entries(PRESETS)) {
    if (p.nur3d) continue;
    const b = document.createElement('button');
    b.type = 'button'; b.dataset.pose = n; b.textContent = p.label;
    b.addEventListener('click', () => waehle(n));
    presets.append(b);
  }
  baueMomente();
  $('#pg-rute').innerHTML = '<option value="">wie die Pose</option>' + Object.keys(EXPRESSIONS).map(k => `<option value="${k}">${RUTE[k] || k}</option>`).join('');
  $('#pg-mimik').innerHTML = '<option value="">wie die Pose</option>' + Object.entries(mimiken).map(([k, m]) => `<option value="${k}">${k} – ${m.text}</option>`).join('');
  $('#pg-rute').addEventListener('change', e => { setze('rute', e.target.value); });
  $('#pg-mimik').addEventListener('change', e => { setze('darstellung', e.target.value ? { ...(moment ? {} : presetSpec(name).darstellung || {}), mimik: e.target.value } : undefined); });
  $('#pg-zeit').addEventListener('input', e => { versatz = +e.target.value; zeichne(); });
  $('#pg-moment-loeschen').addEventListener('click', () => {
    if (!moment?.eigen) return;
    loescheMoment(moment.schluessel); baueMomente(); waehle('locker');
  });
  for (const id of ['#pg-fell', '#pg-skelett', '#pg-rute-an', '#pg-kopf-an']) $(id).addEventListener('change', zeichne);
  $('#pg-anteil').addEventListener('input', e => { anteil = +e.target.value; zeichne(); });
  $('#pg-zurueck').addEventListener('click', () => (moment ? waehleMoment(moment) : waehle(name)));
  $('#pg-svg').addEventListener('click', herunterladen);
  $('#pg-kopieren').addEventListener('click', kopieren);
  $('#pg-abspielen').addEventListener('click', abspielen);
  // energy: tired … lively, sets duration and snap of the transition
  const energieText = e => e < .25 ? 'träge' : e < .45 ? 'ruhig' : e <= .55 ? 'mittel' : e < .8 ? 'munter' : 'aufgedreht';
  $('#pg-energie').addEventListener('input', e => { $('#pg-energie-wert').textContent = energieText(+e.target.value); });
}

/** Buttons „Aus der Bewegung“: the curated moments, then the ones kept in
 * this browser with „Moment festhalten“ on the simulation page. */
function baueMomente() {
  const box = $('#pg-momente');
  box.innerHTML = '';
  const knopf = (m, schluessel, eigen) => {
    const b = document.createElement('button');
    b.type = 'button'; b.dataset.moment = schluessel; b.textContent = m.label || schluessel;
    b.addEventListener('click', () => waehleMoment({ ...m, schluessel, eigen }));
    box.append(b);
  };
  for (const [k, m] of Object.entries(MOMENTE)) knopf(m, k, false);
  const eigene = ladeMomente();
  for (const m of eigene) knopf(m, m.id, true);
  $('#pg-momente-hinweis').hidden = eigene.length > 0;
}

function waehleMoment(m) {
  try { momentPosen = nachrechnen(m, Math.max(0, m.bei - ZEIT_FENSTER), m.bei + ZEIT_FENSTER); }
  catch (e) { $('#pg-text').textContent = 'Moment lässt sich nicht nachrechnen: ' + e.message; return; }
  moment = m; versatz = 0; aenderungen = {};
  const z = $('#pg-zeit');
  z.min = -Math.min(ZEIT_FENSTER, m.bei); z.max = ZEIT_FENSTER; z.value = 0;
  $('#pg-rute').value = ''; $('#pg-mimik').value = '';
  zeichne();
}

/** Pose shown now: a preset (with sliders and transition) or a moment. */
function aktuellePose() {
  if (!moment) return pose(name, anteil, rute ? { ...aenderungen, rute } : aenderungen);
  const sim = momentPosen.get(moment.bei + versatz) ?? momentPosen.get(moment.bei);
  return standbild(sim, { mimik: aenderungen.darstellung?.mimik || moment.mimik });
}

function setze(key, v) {
  if (v === undefined || v === '') delete aenderungen[key]; else aenderungen[key] = v;
  zeichne();
}

function waehle(n) {
  moment = null; momentPosen = null;
  name = n; aenderungen = {}; anteil = 1;
  $('#pg-anteil').value = 1; $('#pg-rute').value = ''; $('#pg-mimik').value = '';
  zeichne();
}

/** Kopf aus dem Baukasten; für den dunklen Hund mit dessen Fellfarben. */
const kopf = dunkel => a => {
  let k = lennyKopf(a);
  if (dunkel) k = k.replaceAll(baukastenFarben.fell, DUNKEL_FARBEN.fell).replaceAll(baukastenFarben.fellOhrDunkel, DUNKEL_FARBEN.fellOhrDunkel)
    .replaceAll(baukastenFarben.fellOhr, DUNKEL_FARBEN.fellOhr).replaceAll(baukastenFarben.fellBart, DUNKEL_FARBEN.fellBart);
  return k;
};

function svgText() {
  const p = aktuellePose();
  if ($('#pg-skelett').checked) return poseSvg(p, { view: VIEW });
  const dunkel = $('#pg-fell').value === 'dunkel';
  const [vx, vy, vw, vh] = VIEW;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${VIEW.join(' ')}"><style>${lennyBewegung}</style>`
    + `<rect x="${vx}" y="${vy}" width="${vw}" height="${vh}" fill="#FBF6EE"/><rect x="${vx}" y="470" width="${vw}" height="${vy + vh - 470}" fill="#EFE5D5"/>`
    + lennyGroup(p, { kopf: kopf(dunkel), farben: dunkel ? DUNKEL_FARBEN : LENNY_FARBEN, id: 'pg', atem }) + '</svg>';
}

function zeichne() {
  const sitz = !moment && SITZ.has(name);
  for (const [bereich, key, , einheit] of REGLER) {
    const input = $(`#pg-${bereich}-${key}`);
    const v = moment ? 0 : wert(bereich, key);
    input.value = v; input.disabled = !!moment || (sitz && bereich === 'rumpf');
    input.nextElementSibling.textContent = moment ? '–' : `${Math.round(v)} ${einheit}`;
  }
  $('#pg-sitz-hinweis').hidden = !sitz;
  $('#pg-moment-hinweis').hidden = !moment;
  $('#pg-rute').disabled = !!moment;
  for (const el of document.querySelectorAll('.pg-nur-pose')) el.hidden = !!moment;
  for (const el of document.querySelectorAll('.pg-nur-moment')) el.hidden = !moment;
  $('#pg-moment-loeschen').hidden = !moment?.eigen;
  for (const b of document.querySelectorAll('[data-pose]')) b.setAttribute('aria-pressed', String(!moment && b.dataset.pose === name));
  for (const b of document.querySelectorAll('[data-moment]')) b.setAttribute('aria-pressed', String(moment?.schluessel === b.dataset.moment));
  if (moment) {
    $('#pg-titel').textContent = (moment.label || 'Moment').toUpperCase();
    $('#pg-text').textContent = moment.text || '';
    $('#pg-zeit-wert').textContent = `${versatz >= 0 ? '+' : '−'}${(Math.abs(versatz) / 120).toFixed(2).replace('.', ',')} s`;
    $('#pg-stage').innerHTML = svgText();
    return;
  }
  $('#pg-titel').textContent = PRESETS[name].label.toUpperCase();
  $('#pg-text').textContent = PRESETS[name].text;
  const a = typeof anteil === 'number' ? anteil : anteil.rumpf;
  $('#pg-anteil-wert').textContent = `${Math.round(Math.min(1, a) * 100)} %`;
  $('#pg-stage').innerHTML = svgText();
}

function herunterladen() {
  const vorher = [atem, rute]; atem = 0; rute = null;
  const blob = new Blob([svgText()], { type: 'image/svg+xml' });
  [atem, rute] = vorher;
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `lenny-${moment ? String(moment.schluessel).replace(/[^a-z0-9-]/gi, '') : name}.svg`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

async function kopieren() {
  // a moment: the recipe at the chosen time (to send it for MOMENTE)
  const text = moment
    ? JSON.stringify({ label: moment.label, text: moment.text, antrieb: moment.antrieb, ablauf: moment.ablauf, bei: moment.bei + versatz, ...(aenderungen.darstellung?.mimik ? { mimik: aenderungen.darstellung.mimik } : moment.mimik ? { mimik: moment.mimik } : {}) })
    : `pose('${name}', ${anteil}, ${JSON.stringify(aenderungen)})`;
  const knopf = $('#pg-kopieren');
  try { await navigator.clipboard.writeText(text); knopf.textContent = 'Kopiert ✓'; }
  catch { window.prompt('Werte zum Kopieren:', text); }
  setTimeout(() => { knopf.textContent = 'Werte kopieren'; }, 1600);
}

/** Übergang aus dem Stand in die Pose: Schwung mit Versatz (Patrick
 * 14.12.2026): Rumpf führt, Kopf und Rute folgen, harter Stopp, Nachfedern. */
let spielt = false;
function abspielen() {
  if (ruhig()) { anteil = 1; $('#pg-anteil').value = 1; zeichne(); return; }
  const energie = +$('#pg-energie').value;
  const start = performance.now(), dauer = 1000 * dauerBei(PRESETS[name]?.dauer, energie);
  spielt = true;
  const schritt = t => {
    const z = Math.min(1, (t - start) / dauer);
    anteil = ablauf(z, 'versatz', energie);
    $('#pg-anteil').value = Math.min(1, anteil.rumpf);
    zeichne();
    if (z < 1) requestAnimationFrame(schritt);
    else { anteil = 1; spielt = false; zeichne(); }
  };
  requestAnimationFrame(schritt);
}

/** Idle motion like on the website: breathing (6 px, own pace per pose),
 * the tail on its own beat, blinking and sniffing (CSS of the head). About
 * 30 frames a second; off with „Bewegung reduzieren“ or in skeleton mode.
 * The picture is rebuilt each frame, so the head's CSS animations are set
 * to the page clock, else they would restart every frame. */
let letztes = 0;
function ruhebewegung(t) {
  requestAnimationFrame(ruhebewegung);
  if (spielt || t - letztes < 33) return;
  letztes = t;
  const skelett = $('#pg-skelett').checked;
  // a moment is a frozen instant: no breathing, no idle tail
  const still = ruhig() || skelett || !!moment;
  const { px, dauer } = atemFuer(name);
  const w = ruteWedel(name, aenderungen);
  const neuAtem = still || !$('#pg-atmen').checked ? 0 : px * atemKurve(t / 1000 / dauer);
  const neuRute = still || !$('#pg-rute-an').checked ? null : w.bei(t / 1000 / w.dauer % 1);
  const kopfAn = !still && $('#pg-kopf-an').checked;
  if (neuAtem === atem && !neuRute && !rute && !kopfAn && $('#pg-stage').dataset.ruhig === '1') return;
  atem = neuAtem; rute = neuRute;
  const stage = $('#pg-stage');
  stage.innerHTML = svgText();
  stage.dataset.ruhig = kopfAn ? '0' : '1';
  for (const a of stage.getAnimations({ subtree: true })) {
    if (kopfAn) a.currentTime = t; else a.cancel();
  }
}
requestAnimationFrame(ruhebewegung);

baueRegler();
waehle('locker');
// link from the simulation page: posen.html#moment=<id>
const ausLink = new URLSearchParams(location.hash.slice(1)).get('moment');
if (ausLink) document.querySelector(`[data-moment="${CSS.escape(ausLink)}"]`)?.click();
