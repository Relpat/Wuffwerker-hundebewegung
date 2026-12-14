/** Stage E0 – a rig pose as flat SVG from any angle.
 *
 * Draw order follows depth: legs farther away than the rib cage are drawn
 * first and a little darker, then the body with the near legs, then the
 * ears and face marks. Optional curly coat edge (formen.js wolke), so the
 * look can be judged against today's Lenny.
 */
import { view } from './view.js';
import { posedVolumes, posedFace } from './volumes.js';
import { project2d, outline } from './silhouette.js';
import { wolke, flaeche } from '../render/formen.js';
import { LENNY_FARBEN } from '../render/lenny.js';

const r1 = v => Math.round(v * 10) / 10;
const LEGS = ['near-front', 'near-hind', 'far-front', 'far-hind'];
const poly = pts => 'M' + pts.map(p => `${r1(p[0])} ${r1(p[1])}`).join('L') + 'Z';
const cw = pts => (flaeche(pts) < 0 ? pts.slice().reverse() : pts);

/** Layers {name, fill, loops} of a pose for one camera. */
export function layers3d(pose, { yaw = 0, pitch = 12, cell = 3, k = 14 } = {}) {
  const cam = view({ yaw, pitch });
  const shapes = project2d(posedVolumes(pose), cam);
  const of = g => shapes.filter(s => s.group === g);
  const ref = of('body')[0].d; // rib cage centre
  const depth = g => { const s = of(g); return s.reduce((a, b) => a + b.d, 0) / s.length; };
  // A leg is "far" when it lies on the side turned away from the camera, or
  // clearly behind the rib cage (hind legs seen from the front).
  const side = g => (g.startsWith('far') ? 1 : -1) * cam.M[2][2];
  // (E0 rule of thumb; real per-part depth sorting is stage E3)
  const frontal = Math.abs(cam.M[2][2]) < .5;
  const farLegs = LEGS.filter(g => side(g) > .05 || (frontal && depth(g) > ref + 40)), nearLegs = LEGS.filter(g => !farLegs.includes(g));
  const headD = depth('head');
  const ears = ['ear-near', 'ear-far'].map(g => ({ g, d: depth(g) }));
  const backEars = ears.filter(e => e.d > headD).map(e => e.g), frontEars = ears.filter(e => e.d <= headD).map(e => e.g);
  const out = [];
  const add = (name, groups, fill) => {
    const s = shapes.filter(x => groups.includes(x.group));
    if (s.length) out.push({ name, fill, loops: outline(s, { cell, k }).map(cw) });
  };
  // the far legs are blended among themselves only, each pair separately
  for (const g of farLegs) add('fern-' + g, [g], 'fellFern');
  for (const g of backEars) add('ohr-hinten', [g], 'fellOhrDunkel');
  add('koerper', ['body', 'head', ...nearLegs], 'fell');
  for (const g of frontEars) add('ohr', [g], 'fellOhr');
  // face marks: visible when they turn towards the camera
  const F = posedFace(pose), P = Object.fromEntries(Object.entries(F).map(([n, p]) => [n, cam.project(...p)]));
  const marks = [];
  for (const e of ['eyeNear', 'eyeFar']) if (P[e].d < P.skull.d - 8) marks.push({ type: 'auge', x: P[e].x, y: P[e].y });
  if (P.nose.d < P.skull.d + 20) marks.push({ type: 'nase', x: P.nose.x, y: P.nose.y });
  // floor shadow under the body
  const g0 = cam.project(470, 483, 0);
  const shadow = { x: g0.x, y: g0.y, rx: 150 * Math.abs(Math.cos(yaw * Math.PI / 180)) + 60 * Math.abs(Math.sin(yaw * Math.PI / 180)), ry: 14 + 40 * Math.sin(pitch * Math.PI / 180) };
  return { layers: out, marks, shadow, cam };
}

/** Bounding box of all outlines, with a margin (for stills). */
export function fitView(layers, rand = 40) {
  const pts = layers.flatMap(l => l.loops.flat());
  const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
  const x0 = Math.min(...xs) - rand, y0 = Math.min(...ys) - rand;
  return [r1(x0), r1(y0), r1(Math.max(...xs) + rand - x0), r1(Math.max(...ys) + rand - y0)];
}

export function svg3d(pose, { yaw = 0, pitch = 12, look = 'lenny', bogen = 18, view = [160, 40, 640, 500], farben = LENNY_FARBEN, title = '', cell, k } = {}) {
  const { layers, marks, shadow } = layers3d(pose, { yaw, pitch, cell, k });
  const vb = view === 'fit' ? fitView(layers) : view;
  const grau = { fell: '#B9AFA4', fellFern: '#8F857B', fellOhr: '#A59A8E', fellOhrDunkel: '#7E746B' };
  const C = look === 'grau' ? grau : farben;
  let s = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vb.join(' ')}">`;
  s += `<rect x="${vb[0]}" y="${vb[1]}" width="${vb[2]}" height="${vb[3]}" fill="#FBF6EE"/>`;
  s += `<ellipse cx="${r1(shadow.x)}" cy="${r1(shadow.y)}" rx="${r1(shadow.rx)}" ry="${r1(shadow.ry)}" fill="#EFE5D5"/>`;
  for (const l of layers) {
    const fill = C[l.fill];
    for (const loop of l.loops) {
      const d = look === 'lenny' ? wolke(loop, l.name.startsWith('ohr') ? 10 : bogen, { glaetten: false }) : poly(loop);
      s += `<path d="${d}" fill="${fill}"/>`;
    }
  }
  for (const m of marks) {
    if (m.type === 'auge') s += `<circle cx="${r1(m.x)}" cy="${r1(m.y)}" r="6" fill="${farben.navy}"/>`;
    else s += `<circle cx="${r1(m.x)}" cy="${r1(m.y)}" r="9" fill="${farben.nase}"/>`;
  }
  if (title) s += `<text x="${vb[0] + 16}" y="${vb[1] + 34}" font-family="sans-serif" font-size="${r1(vb[2] / 24)}" font-weight="700" fill="#26334a">${title}</text>`;
  return s + '</svg>';
}
