/** A rig pose as flat SVG from any angle (stages E0, E3).
 *
 * Depth without jumps (E3):
 *  - Legs: every leg is drawn as the smooth union of body and leg, limited
 *    to the leg's surroundings, so the joint to the body stays soft. A continuous
 *    "side" value s per leg (turned towards / away from the camera, or
 *    hidden behind the chest seen from the front) sets its colour: from the
 *    darker far colour to the body colour, reaching the body colour at s = 0.
 *    Exactly there it moves from behind the body to in front of it, so the
 *    change of order cannot be seen.
 *  - Ears: always drawn last, but hidden per grid point where a body
 *    surface lies in front of the ear surface (depth test).
 *  - Curls (E4): small spheres on the body surface (locken.js), so the
 *    curly edge turns with the body instead of sliding along the outline.
 *  - Beard: muzzle and lower jaw as their own layer, with the same depth test.
 */
import { view, view as viewCam } from './view.js';
import { posedVolumes, posedFace } from './volumes.js';
import { pose3d, zOf as zOfName } from './skeleton3d.js';
import { BONES, FAR_BONES } from '../skeleton/stand.js';
import { project2d, makeGrid, fieldOn, contours, smin } from './silhouette.js';
import { curlsFor, stampCurls } from './locken.js';
import { flaeche } from '../render/formen.js';
import { LENNY_FARBEN } from '../render/lenny.js';
import { kopfAnsicht, kopfSvg, mimikFuer } from './kopf.js';

const BONES_DRAW = [...BONES, ...FAR_BONES];
const r1 = v => Math.round(v * 10) / 10;
const LEGS = ['near-front', 'near-hind', 'far-front', 'far-hind'];
const poly = pts => 'M' + pts.map(p => `${r1(p[0])} ${r1(p[1])}`).join('L') + 'Z';
const cw = pts => (flaeche(pts) < 0 ? pts.slice().reverse() : pts);
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** Width of the colour ramp of a leg turning away (in units of s). */
export const RAMPE = 0.6;
/** A leg layer reaches this far from the leg (px): leg plus soft joint. */
const REICHWEITE = 24;
/** The comic head is drawn behind the body when it is this much (px)
 * farther away than the chest. */
export const KOPF_HINTEN = 60;

/** Continuous side value of a leg: > 0 in front of the body, < 0 behind.
 * `flat` = depth difference leg − chest seen from eye level (so looking
 * from above does not count the legs under the body as "behind"). */
export function legSide(cam, flat, group) {
  const side = (group.startsWith('far') ? -1 : 1) * cam.M[2][2];
  const behind = Math.max(0, flat - 40) / 120;
  return side - behind;
}

/** Layers {name, fill, loops} of a pose for one camera. `fill` is a colour
 * key or {von, nach, t} (mix of two colour keys). */
export function layers3d(pose, { yaw = 0, pitch = 12, cell = 3, k = 14, dreh = pose.dreh3d, locken = true, atem = 0, kopf = 'volumen', kopfMass } = {}) {
  const cam = view({ yaw, pitch });
  const sk = pose3d(pose, dreh);
  // comic head (E5): the drawn head replaces skull, muzzle, beard and ears
  const comic = kopf === 'comic';
  const vols = posedVolumes(sk, { atem }).filter(v => !comic || !(v.group === 'head' || v.group.startsWith('ear')));
  const shapes = project2d(vols, cam);
  const of = g => shapes.filter(s => s.group === g);
  // curls (E4): projected, kept only near the rim of their own part
  const curls = locken ? curlsFor(vols).map(c => ({ ...c, ...cam.project(...c.p) })) : [];
  const near = (list, parts) => {
    const ev = (x, y) => parts.reduce((d, s) => smin(d, s.sdf(x, y), k), 1e9);
    return list.filter(c => { const d = ev(c.x, c.y); return d > -1.6 * c.r && d < .6 * c.r; });
  };
  const depth = g => { const s = of(g); return s.reduce((a, b) => a + b.d, 0) / s.length; };
  const grid = makeGrid(shapes, { cell, k });
  const bodyShapes = [...of('body'), ...of('head')];
  const body = fieldOn(grid, bodyShapes);
  if (locken) stampCurls(body, grid, near(curls.filter(c => (c.group === 'body' || c.group === 'head') && !c.bart), bodyShapes));
  const n = body.length;
  const out = [];
  const push = (name, fill, f) => out.push({ name, fill, loops: contours(f, grid).map(cw) });

  // legs: union with the body, cut back inside it
  // depth of every leg behind the chest, from eye level
  const eye = view({ yaw, pitch: 0 });
  const flatDepth = g => { const v = posedVolumes(sk).filter(x => x.group === g); return v.reduce((a, x) => a + eye.project(...(x.c || x.a)).d, 0) / v.length; };
  const chestFlat = eye.project(...posedVolumes(sk).find(x => x.group === 'body').c).d;
  const legs = LEGS.map(g => {
    const s = legSide(cam, flatDepth(g) - chestFlat, g), t = s >= 0 ? 1 : smooth(-RAMPE, 0, s);
    const f = fieldOn(grid, of(g)), u = new Float32Array(n);
    if (locken) stampCurls(f, grid, near(curls.filter(c => c.group === g), of(g)));
    for (let i = 0; i < n; i++) {
      const b = body[i], l = f[i];
      const h = Math.max(k - Math.abs(b - l), 0) / k, un = Math.max(Math.min(b, l) - h * h * k * .25, l - REICHWEITE);
      // behind the body the leg is drawn alone; the soft joint grows in as it turns to the front
      u[i] = l + (un - l) * t;
    }
    return { g, u, s, d: depth(g), t };
  });
  const legFill = l => (l.t >= 1 ? 'fell' : { von: 'fellFern', nach: 'fell', t: l.t });
  const byDepth = (a, b) => b.d - a.d;
  for (const l of legs.filter(l => l.s < 0).sort(byDepth)) push('bein-' + l.g, legFill(l), l.u);
  push('koerper', 'fell', body);
  for (const l of legs.filter(l => l.s >= 0).sort(byDepth)) push('bein-' + l.g, legFill(l), l.u);

  // Parts drawn on top (beard, ears) are hidden per grid point where a body
  // surface lies in front of their own surface (depth test).
  const surfaceDepth = list => (x, y) => { let d = Infinity; for (const o of list) { const z = o.depthAt(x, y); if (z < d) d = z; } return d; };
  const overlay = (parts, partCurls, occluders, occField) => {
    const e = fieldOn(grid, parts), v = new Float32Array(n), dOcc = surfaceDepth(occluders), dOwn = surfaceDepth(parts);
    if (locken) stampCurls(e, grid, near(partCurls, parts));
    const dMid = parts.reduce((a, b) => a + b.d, 0) / parts.length;
    for (let j = 0, i = 0; j < grid.ny; j++) for (let x = 0; x < grid.nx; x++, i++) {
      if (e[i] > cell * 2) { v[i] = e[i]; continue; }
      const px = grid.x0 + x * grid.cell, py = grid.y0 + j * grid.cell;
      const de = dOwn(px, py), delta = Math.max(-60, Math.min(60, (Number.isFinite(de) ? de : dMid) - dOcc(px, py)));
      v[i] = Math.max(e[i], Math.min(-occField[i], delta));
    }
    return v;
  };
  let marks = [], kopfAnker = null;
  if (comic) {
    kopfAnker = kopfAnsicht(sk, cam, kopfMass ? { mass: kopfMass } : {});
    // the head goes behind the body once it is clearly farther away than the chest
    const brust = cam.project(...posedVolumes(sk).find(x => x.group === 'body').c).d;
    kopfAnker.hinten = kopfAnker.d > brust + KOPF_HINTEN;
  } else {
    // beard: muzzle and lower jaw, hidden behind the skull when seen from behind
    // (the muzzle itself does not hide it: the beard is its lower front part)
    const bart = bodyShapes.filter(s => s.bart), ohneBart = bodyShapes.filter(s => !s.bart && !s.fang);
    push('bart', 'fellBart', overlay(bart, curls.filter(c => c.bart), ohneBart, fieldOn(grid, ohneBart)));
    // ears: always last, hidden behind head, neck and body
    const skull = of('head').find(s => s.type === 'ell');
    for (const g of ['ear-far', 'ear-near'].sort((a, b) => depth(b) - depth(a))) {
      const ear = of(g)[0];
      const t = smooth(-30, 30, skull.d - ear.d); // turned towards the camera = lighter
      push(g === 'ear-near' ? 'ohr' : 'ohr-hinten', { von: 'fellOhrDunkel', nach: 'fellOhr', t }, overlay([ear], curls.filter(c => c.group === g), bodyShapes, body));
    }
    // face marks: visible when they turn towards the camera (stage E5 makes them soft)
    const F = posedFace(sk), P = Object.fromEntries(Object.entries(F).map(([nm, p]) => [nm, cam.project(...p)]));
    for (const e of ['eyeNear', 'eyeFar']) if (P[e].d < P.skull.d - 8) marks.push({ type: 'auge', x: P[e].x, y: P[e].y });
    if (P.nose.d < P.skull.d + 20) marks.push({ type: 'nase', x: P.nose.x, y: P.nose.y });
  }
  // floor shadow under the body
  const g0 = cam.project(470, 483, 0);
  const shadow = { x: g0.x, y: g0.y, rx: 150 * Math.abs(Math.cos(yaw * Math.PI / 180)) + 60 * Math.abs(Math.sin(yaw * Math.PI / 180)), ry: 14 + 40 * Math.sin(pitch * Math.PI / 180) };
  return { layers: out, marks, shadow, cam, kopf: kopfAnker };
}

/** Mix of two #rrggbb colours. */
export function mischen(a, b, t) {
  const p = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
  const A = p(a), B = p(b);
  return '#' + A.map((v, i) => Math.round(v + (B[i] - v) * t).toString(16).padStart(2, '0')).join('').toUpperCase();
}
const farbe = (C, fill) => (typeof fill === 'string' ? C[fill] : mischen(C[fill.von], C[fill.nach], fill.t));

/** Bounding box of all outlines, with a margin (for stills). */
export function fitView(layers, rand = 40) {
  const pts = layers.flatMap(l => l.loops.flat());
  const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
  const x0 = Math.min(...xs) - rand, y0 = Math.min(...ys) - rand;
  return [r1(x0), r1(y0), r1(Math.max(...xs) + rand - x0), r1(Math.max(...ys) + rand - y0)];
}

export function svg3d(pose, { yaw = 0, pitch = 12, look = 'lenny', view = [160, 40, 640, 500], farben = LENNY_FARBEN, title = '', cell, k, dreh, atem = 0, kopf = look === 'lenny' ? 'comic' : 'volumen', mimik = mimikFuer(pose) } = {}) {
  const { layers, marks, shadow, kopf: anker } = layers3d(pose, { yaw, pitch, cell, k, dreh, atem, kopf, locken: look === 'lenny' });
  let vb = view === 'fit' ? fitView(layers) : view;
  if (view === 'fit' && anker) {
    // make room for the drawn head (about 340 × 260 drawing units)
    const h = 250 * anker.s, x1 = Math.min(vb[0], anker.x - h - 20), y1 = Math.min(vb[1], anker.y - h - 20);
    vb = [r1(x1), r1(y1), r1(Math.max(vb[0] + vb[2], anker.x + h + 20) - x1), r1(Math.max(vb[1] + vb[3], anker.y + h + 20) - y1)];
  }
  let s = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vb.join(' ')}">`;
  s += `<rect x="${vb[0]}" y="${vb[1]}" width="${vb[2]}" height="${vb[3]}" fill="#FBF6EE"/>`;
  s += zeichne3d({ layers, marks, shadow, kopf: anker }, { look, farben, mimik });
  if (title) s += `<text x="${vb[0] + 16}" y="${vb[1] + 34}" font-family="sans-serif" font-size="${r1(vb[2] / 24)}" font-weight="700" fill="#26334a">${title}</text>`;
  return s + '</svg>';
}

/** SVG elements (no <svg> frame) of the result of layers3d: floor shadow,
 * comic head, layers, face marks. `schatten: false` leaves the shadow out. */
export function zeichne3d({ layers, marks, shadow, kopf: anker }, { look = 'lenny', farben = LENNY_FARBEN, mimik = 'freundlich', schatten = true } = {}) {
  const grau = { fell: '#B9AFA4', fellFern: '#8F857B', fellOhr: '#A59A8E', fellOhrDunkel: '#7E746B', fellBart: '#A39888' };
  const C = look === 'grau' ? grau : farben;
  let s = schatten ? `<ellipse cx="${r1(shadow.x)}" cy="${r1(shadow.y)}" rx="${r1(shadow.rx)}" ry="${r1(shadow.ry)}" fill="#EFE5D5"/>` : '';
  const kopfTeil = anker ? kopfSvg(anker, { mimik, farben }) : '';
  if (anker?.hinten) s += kopfTeil;
  for (const l of layers) {
    const fill = farbe(C, l.fill);
    for (const loop of l.loops) {
      s += `<path d="${poly(loop)}" fill="${fill}"/>`;
    }
  }
  if (anker && !anker.hinten) s += kopfTeil;
  for (const m of marks) {
    if (m.type === 'auge') s += `<circle cx="${r1(m.x)}" cy="${r1(m.y)}" r="6" fill="${farben.navy}"/>`;
    else s += `<circle cx="${r1(m.x)}" cy="${r1(m.y)}" r="9" fill="${farben.nase}"/>`;
  }
  return s;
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
    const { layers } = layers3d(pose, { yaw, pitch, dreh, cell: 4, locken: false });
    for (const l of layers) for (const loop of l.loops) s += `<path d="${poly(loop)}" fill="${l.name === 'koerper' || l.fill === 'fell' ? '#E4DCD2' : '#D3CABF'}"/>`;
  }
  const P = Object.fromEntries(Object.entries(sk.pos).map(([n, p]) => [n, cam.project(...p)]));
  const farbe = n => (/^far/.test(n) ? '#9DA9BC' : zOfName(n) ? '#26334A' : '#5C6B84');
  const bones = BONES_DRAW.filter(([a, b]) => P[a] && P[b]).map(([a, b]) => ({ a, b, d: (P[a].d + P[b].d) / 2 })).sort((x, y) => y.d - x.d);
  for (const { a, b } of bones) s += `<line x1="${r1(P[a].x)}" y1="${r1(P[a].y)}" x2="${r1(P[b].x)}" y2="${r1(P[b].y)}" stroke="${farbe(b)}" stroke-width="5" stroke-linecap="round"/>`;
  for (const [n, p] of Object.entries(P).sort((x, y) => y[1].d - x[1].d)) s += `<circle cx="${r1(p.x)}" cy="${r1(p.y)}" r="5" fill="${n === 'nose' ? '#6B3B32' : farbe(n)}" stroke="#FBF6EE" stroke-width="1.5"/>`;
  if (title) s += `<text x="${view[0] + 16}" y="${view[1] + 34}" font-family="sans-serif" font-size="${r1(view[2] / 24)}" font-weight="700" fill="#26334a">${title}</text>`;
  return s + '</svg>';
}
