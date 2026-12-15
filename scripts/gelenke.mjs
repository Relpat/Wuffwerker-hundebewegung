/** Joint-limit study (pure SVG frames, no PixiJS).
 *
 *   node scripts/gelenke.mjs <outDir>
 *
 * Writes numbered SVG frames for two clips, one per leg (vorderbein/,
 * hinterbein/): starting from the stand, every joint bends to its flexion
 * limit, stretches to its extension limit and returns, the rest of the leg
 * moving rigidly with it. A wedge at the joint shows the allowed range
 * (green), the stand angle (grey tick) and the current angle. Plus
 * posen-pruefung.svg: every preset at full pose, joints outside their limits
 * marked red. Turn the frames into video with any SVG renderer + ffmpeg.
 */
import fs from 'node:fs';
import path from 'node:path';
import { poseSvg } from './svg.mjs';
import { pose, PRESETS } from '../src/poses/presets.js';
import { poseAt } from '../src/animation/gaits.js';
import { GELENKE, gelenkWinkel, pruefeGelenke, begrenzeGelenke } from '../src/skeleton/gelenke.js';

const out = process.argv[2] || 'gelenke-frames';
const DEG = Math.PI / 180;
const r = v => +v.toFixed(1);
const smooth = t => t * t * (3 - 2 * t);
const clone = j => Object.fromEntries(Object.entries(j).map(([k, v]) => [k, { ...v }]));
const DISTAL = {
  schulter: ['elbow', 'carpus', 'frontPaw', 'frontToe'], ellbogen: ['carpus', 'frontPaw', 'frontToe'],
  handwurzel: ['frontPaw', 'frontToe'], huefte: ['stifle', 'hock', 'hindPaw', 'hindToe'],
  knie: ['hock', 'hindPaw', 'hindToe'], sprunggelenk: ['hindPaw', 'hindToe'],
};
const rotAround = (p, c, a) => {
  const dx = p.x - c.x, dy = p.y - c.y;
  return { x: c.x + dx * Math.cos(a) - dy * Math.sin(a), y: c.y + dx * Math.sin(a) + dy * Math.cos(a) };
};
/** Joints with joint `k` (near side) set to `winkel` degrees. */
function setze(joints, k, winkel) {
  const j = clone(joints), g = GELENKE[k];
  const delta = (winkel - gelenkWinkel(j, k)) * DEG * (g.side > 0 ? 1 : -1);
  for (const n of DISTAL[k]) j[n] = rotAround(j[n], j[g.j], delta);
  return j;
}

/** Wedge of the allowed range, stand tick and current ray at the joint. */
function overlay(joints, k, stand) {
  const g = GELENKE[k], J = joints[g.j];
  const prox = g.axis ? Math.atan2(joints[g.axis[1]].y - joints[g.axis[0]].y, joints[g.axis[1]].x - joints[g.axis[0]].x)
    : Math.atan2(joints[g.a].y - J.y, joints[g.a].x - J.x);
  // a flexion-side angle w lies at screen direction prox + side·w
  const at = w => prox + (g.side > 0 ? 1 : -1) * w * DEG;
  const R = 46, pt = (w, rr = R) => ({ x: J.x + rr * Math.cos(at(w)), y: J.y + rr * Math.sin(at(w)) });
  const a = pt(g.min), b = pt(g.max), large = g.max - g.min > 180 ? 1 : 0, sweep = g.side > 0 ? 1 : 0;
  const w = gelenkWinkel(joints, k), ok = w >= g.min - .5 && w <= g.max + .5;
  let s = `<path d="M${r(J.x)} ${r(J.y)}L${r(a.x)} ${r(a.y)}A${R} ${R} 0 ${large} ${sweep} ${r(b.x)} ${r(b.y)}Z" fill="#6fae5a" opacity=".28" stroke="#4d8a3c" stroke-width="1.5"/>`;
  if (g.axis) { const q = pt(0, 70); s += `<line x1="${r(J.x)}" y1="${r(J.y)}" x2="${r(q.x)}" y2="${r(q.y)}" stroke="#26334a" stroke-width="2" stroke-dasharray="5 4"/>`; }
  const t0 = pt(stand, R - 8), t1 = pt(stand, R + 8);
  s += `<line x1="${r(t0.x)}" y1="${r(t0.y)}" x2="${r(t1.x)}" y2="${r(t1.y)}" stroke="#555" stroke-width="3"/>`;
  const c = pt(w, R + 14);
  s += `<line x1="${r(J.x)}" y1="${r(J.y)}" x2="${r(c.x)}" y2="${r(c.y)}" stroke="${ok ? '#2d6b20' : '#c0392b'}" stroke-width="3"/>`;
  return { svg: s, w };
}

function frame(joints, k, stand, kopf) {
  const p = { ...pose('locker', 0), joints };
  const { svg: ov, w } = overlay(joints, k, stand);
  const g = GELENKE[k];
  let s = poseSvg(p, { camera: null, view: [200, 110, 560, 400], skin: false });
  const text = `<text x="216" y="146" font-family="sans-serif" font-size="24" font-weight="700" fill="#26334a">${kopf}</text>`
    + `<text x="216" y="176" font-family="sans-serif" font-size="20" fill="#26334a">${g.label}: ${Math.round(w)}°  (erlaubt ${g.min}–${g.max}°, Stand ${Math.round(stand)}°)</text>`;
  return s.replace('</svg>', ov + text + '</svg>');
}

function clip(name, kopf, keys) {
  const dir = path.join(out, name);
  fs.mkdirSync(dir, { recursive: true });
  const base = pose('locker', 0).joints;
  let n = 0;
  const write = svg => fs.writeFileSync(path.join(dir, String(n++).padStart(4, '0') + '.svg'), svg);
  for (const k of keys) {
    const g = GELENKE[k], stand = gelenkWinkel(base, k);
    // stand → bend to min → stretch to max → stand, 25 fps
    const legs = [[stand, g.min, 30], [g.min, g.min, 10], [g.min, g.max, 50], [g.max, g.max, 10], [g.max, stand, 30]];
    for (const [a, b, frames] of legs) for (let i = 0; i < frames; i++) {
      const w = a + (b - a) * smooth(i / frames);
      write(frame(setze(base, k, w), k, stand, kopf));
    }
  }
  return n;
}

/** Sequence clip: all joints of one leg with their wedges while the dog
 * walks, trots and sits down (with and without limits). */
function ablauf(name, kind, keys) {
  const dir = path.join(out, name);
  fs.mkdirSync(dir, { recursive: true });
  const base = pose('locker', 0).joints;
  let n = 0;
  const szenen = [
    ['Schritt', 60, i => poseAt('walk', i / 25).joints],
    ['Trab', 50, i => poseAt('trot', i / 25).joints],
    ['Hinsetzen (heute)', 50, i => pose('sitz', smooth(Math.min(1, i / 40))).joints],
    ['Hinsetzen mit Gelenkgrenzen', 50, i => { const j = pose('sitz', smooth(Math.min(1, i / 40))).joints; begrenzeGelenke(j); return j; }],
  ];
  if (kind === 'front') szenen.splice(2, 2,
    ['Platz (heute)', 50, i => pose('platz', smooth(Math.min(1, i / 40))).joints],
    ['Spielverbeugung (heute)', 50, i => pose('spielverbeugung', smooth(Math.min(1, i / 40))).joints]);
  for (const [titel, frames, at] of szenen) for (let i = 0; i < frames; i++) {
    const j = at(i);
    let s = poseSvg({ ...pose('locker', 0), joints: j }, { camera: null, view: [200, 110, 560, 400], skin: false });
    let ov = '', y = 176;
    for (const k of keys) {
      const o = overlay(j, k, gelenkWinkel(base, k)), g = GELENKE[k];
      const ok = o.w >= g.min - .5 && o.w <= g.max + .5;
      ov += o.svg + `<text x="216" y="${y}" font-family="sans-serif" font-size="19" fill="${ok ? '#26334a' : '#c0392b'}">${g.label} ${Math.round(o.w)}° (${g.min}–${g.max}°)${ok ? '' : ' – außerhalb'}</text>`;
      y += 24;
    }
    ov += `<text x="216" y="146" font-family="sans-serif" font-size="24" font-weight="700" fill="#26334a">${kind === 'front' ? 'Vorderbein' : 'Hinterbein'}: ${titel}</text>`;
    fs.writeFileSync(path.join(dir, String(n++).padStart(4, '0') + '.svg'), s.replace('</svg>', ov + '</svg>'));
  }
  return n;
}

fs.mkdirSync(out, { recursive: true });
console.log('Ablauf hinten', ablauf('ablauf-hinten', 'hind', ['huefte', 'knie', 'sprunggelenk']), 'Bilder');
console.log('Ablauf vorn', ablauf('ablauf-vorn', 'front', ['schulter', 'ellbogen', 'handwurzel']), 'Bilder');
console.log('Vorderbein', clip('vorderbein', 'Vorderbein: Beuge- und Streckgrenzen', ['schulter', 'ellbogen', 'handwurzel']), 'Bilder');
console.log('Hinterbein', clip('hinterbein', 'Hinterbein: Beuge- und Streckgrenzen', ['huefte', 'knie', 'sprunggelenk']), 'Bilder');

// All presets: joints over their limits in red.
const names = Object.keys(PRESETS);
const cols = 3, W = 560, H = 360;
let sheet = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${cols * W} ${Math.ceil(names.length / cols) * H}">`;
names.forEach((name, i) => {
  const p = pose(name, 1), v = pruefeGelenke(p.joints);
  let s = poseSvg(p, { camera: null, view: [200, 130, 560, 360], coat: 1.5 });
  for (const f of v) {
    const g = GELENKE[f.gelenk], J = p.joints[f.seite === 'fern' ? 'far' + g.j[0].toUpperCase() + g.j.slice(1) : g.j];
    s = s.replace('</svg>', `<circle cx="${r(J.x)}" cy="${r(J.y)}" r="11" fill="none" stroke="#c0392b" stroke-width="4"/></svg>`);
  }
  const lines = [...new Map(v.map(f => [f.gelenk, f])).values()].map(f => `${GELENKE[f.gelenk].label} ${Math.round(f.winkel)}° (Grenze ${f.grenze}°)`);
  const label = `<text x="214" y="160" font-family="sans-serif" font-size="22" font-weight="700" fill="#26334a">${PRESETS[name].label}${v.length ? '' : ' ✓'}</text>`
    + lines.map((t, j) => `<text x="214" y="${186 + j * 22}" font-family="sans-serif" font-size="18" fill="#c0392b">${t}</text>`).join('');
  s = s.replace('</svg>', label + '</svg>');
  sheet += `<svg x="${(i % cols) * W}" y="${Math.floor(i / cols) * H}" width="${W}" height="${H}"` + s.slice(4);
});
fs.writeFileSync(path.join(out, 'posen-pruefung.svg'), sheet + '</svg>');
console.log('posen-pruefung.svg geschrieben');
