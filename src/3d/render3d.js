/** Stage E0 – a rig pose as flat SVG from any angle.
 *
 * Draw order follows depth: legs farther away than the rib cage are drawn
 * first and a little darker, then the body with the near legs, then the
 * ears and face marks. Optional curly coat edge (formen.js wolke), so the
 * look can be judged against today's Lenny.
 */
import { view, view as viewCam } from './view.js';
import { posedVolumes, posedFace } from './volumes.js';
import { pose3d, zOf as zOfName } from './skeleton3d.js';
import { BONES, FAR_BONES } from '../skeleton/stand.js';

const BONES_DRAW = [...BONES, ...FAR_BONES];
import { project2d, outline } from './silhouette.js';
import { wolke, flaeche } from '../render/formen.js';
import { LENNY_FARBEN } from '../render/lenny.js';

const r1 = v => Math.round(v * 10) / 10;
const LEGS = ['near-front', 'near-hind', 'far-front', 'far-hind'];
const poly = pts => 'M' + pts.map(p => `${r1(p[0])} ${r1(p[1])}`).join('L') + 'Z';
const cw = pts => (flaeche(pts) < 0 ? pts.slice().reverse() : pts);

/** Layers {name, fill, loops} of a pose for one camera. */
export function layers3d(pose, { yaw = 0, pitch = 12, cell = 3, k = 14, dreh = pose.dreh3d } = {}) {
  const cam = view({ yaw, pitch });
  const sk = pose3d(pose, dreh);
  const shapes = project2d(posedVolumes(sk), cam);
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
  const F = posedFace(sk), P = Object.fromEntries(Object.entries(F).map(([n, p]) => [n, cam.project(...p)]));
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

export function svg3d(pose, { yaw = 0, pitch = 12, look = 'lenny', bogen = 18, view = [160, 40, 640, 500], farben = LENNY_FARBEN, title = '', cell, k, dreh } = {}) {
  const { layers, marks, shadow } = layers3d(pose, { yaw, pitch, cell, k, dreh });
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

/** Skeleton view (stage E1): faint body volumes and the 3D bones, drawn far
 * to near. Near (right) legs dark, far (left) legs light, midline in between. */
export function skeletonSvg(pose, { yaw = 0, pitch = 12, dreh = pose.dreh3d, view = [160, 40, 640, 500], title = '', volumen = true } = {}) {
  const cam = viewCam({ yaw, pitch });
  const sk = pose3d(pose, dreh);
  let s = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${view.join(' ')}">`;
  s += `<rect x="${view[0]}" y="${view[1]}" width="${view[2]}" height="${view[3]}" fill="#FBF6EE"/>`;
  const g = [cam.project(200, 483, -120), cam.project(760, 483, -120), cam.project(760, 483, 120), cam.project(200, 483, 120)];
  s += `<path d="${poly(g.map(p => [p.x, p.y]))}" fill="#EFE5D5"/>`;
  if (volumen) {
    const { layers } = layers3d(pose, { yaw, pitch, dreh, cell: 4 });
    for (const l of layers) for (const loop of l.loops) s += `<path d="${poly(loop)}" fill="${l.fill === 'fell' ? '#E4DCD2' : '#D3CABF'}"/>`;
  }
  const P = Object.fromEntries(Object.entries(sk.pos).map(([n, p]) => [n, cam.project(...p)]));
  const farbe = n => (/^far/.test(n) ? '#9DA9BC' : zOfName(n) ? '#26334A' : '#5C6B84');
  const bones = BONES_DRAW.filter(([a, b]) => P[a] && P[b]).map(([a, b]) => ({ a, b, d: (P[a].d + P[b].d) / 2 })).sort((x, y) => y.d - x.d);
  for (const { a, b } of bones) s += `<line x1="${r1(P[a].x)}" y1="${r1(P[a].y)}" x2="${r1(P[b].x)}" y2="${r1(P[b].y)}" stroke="${farbe(b)}" stroke-width="5" stroke-linecap="round"/>`;
  for (const [n, p] of Object.entries(P).sort((x, y) => y[1].d - x[1].d)) s += `<circle cx="${r1(p.x)}" cy="${r1(p.y)}" r="5" fill="${n === 'nose' ? '#6B3B32' : farbe(n)}" stroke="#FBF6EE" stroke-width="1.5"/>`;
  if (title) s += `<text x="${view[0] + 16}" y="${view[1] + 34}" font-family="sans-serif" font-size="${r1(view[2] / 24)}" font-weight="700" fill="#26334a">${title}</text>`;
  return s + '</svg>';
}
