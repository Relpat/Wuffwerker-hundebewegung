/** Stage G2 – Lenny look: the rig pose drawn in the wuffwerk style.
 *
 * Style rules of the wuffwerk Baukasten (docs/08, bildstil):
 *   - no outlines; shapes are flat fills, depth comes from draw order and a
 *     slightly darker colour for everything on the far side,
 *   - curly coat edge ("wolke", same as Lenny's head on wuffwerker.de),
 *   - depth order: shadow → far legs → far ear side … → body (with the near
 *     legs) → near-leg shading → head → ear (near ear is part of the head).
 *   - the head is Lenny's Baukasten head (half profile with mimik, "Kopf A").
 *     This module only computes where it sits (`kopfAnker`); the caller
 *     draws it (wuffwerk: bausteine.lenny). A simple stand-in head is used
 *     when no head function is given (tests, rig previews without wuffwerk).
 *
 * Output: layers as plain data (paths + fills), so the website can store
 * them as JSON and draw them without any rig code (stage G3).
 */
import { contourAt } from '../geometry/animated-contour.js';
import { sampleContour, CONTOUR_REGIONS } from '../geometry/contour.js';
import { farContours, nearContours, nearForearm, gehaeutet } from '../geometry/far-limbs.js';
import { projector, projectCommands, DEFAULT_VIEW } from './camera.js';
import { wolke, flaeche } from './formen.js';
import { ARTBOARD } from '../geometry/contour.js';
import { fellKante, fellLayout } from './fell.js';
import { generatePose } from '../poses/generator.js';

/** Lenny's colours, same values as wuffwerk site/illustrationen/stil.mjs. */
export const LENNY_FARBEN = Object.freeze({
  fell: '#F6EBDB', fellFern: '#E6D3B8', fellSchatten: '#ECDDC8',
  fellOhr: '#EBCFA8', fellOhrDunkel: '#D9B48A', fellBart: '#D2A374',
  nase: '#6B3B32', navy: '#26334A', creme: '#FFFBF2',
});
/** Second dog (dark coat), same as Baustein hund fell "dunkel". */
export const DUNKEL_FARBEN = Object.freeze({
  ...LENNY_FARBEN, fell: '#9A7A62', fellFern: '#7E6250', fellSchatten: '#8A6C56',
  fellOhr: '#6E5444', fellOhrDunkel: '#5A4436', fellBart: '#5A4436',
});

/** Mimik per preset (Baukasten mimiken), unless the pose says otherwise. */
const MIMIK = Object.freeze({
  locker: 'freundlich', sitz: 'freundlich', platz: 'freundlich', pfote: 'freude',
  spielverbeugung: 'freude', schnueffeln: 'konzentriert', starr: 'starr', angst: 'angst',
  wegsehen: 'wegsehen', schlafen: 'schlafen', schlafenPfote: 'schlafen', eingerollt: 'schlafen',
});

const r1 = v => Math.round(v * 10) / 10;
const GROUND = ARTBOARD.groundY;

/** Contour commands → dense point list (clockwise on screen). */
function points(cmds, steps = 8) {
  const pts = sampleContour(cmds, steps).map(p => [p.x, p.y]);
  return flaeche(pts) < 0 ? pts.reverse() : pts;
}

/** Bumpy coat outline around a contour. `bogen` = distance of the curls. */
const fellWolke = (cmds, bogen) => wolke(points(cmds), bogen, { glaetten: false });

/** Reference outlines (stand) for the anchored coat edge: they fix how many
 * curls sit on every outline segment, so the curls do not slide. */
let REF;
const refs = () => REF ??= (() => {
  const p = generatePose({}, 0);
  const body = bodyWithoutHead(contourAt(p)), { rumpf, rute } = splitTail(body, p.joints);
  return { body, rumpf, rute, ...Object.fromEntries(Object.entries(farContours(p)).map(([k, v]) => ['bein-' + k, v])),
    // far legs with the near legs' skin (simulation): their own curl layout
    'haut-hind': gehaeutet(p, 'hind'), 'haut-front': gehaeutet(p, 'front') };
})();
const clamp01 = v => Math.max(0, Math.min(1, v));
const flach = ({ start, ende }) => start.y >= GROUND - 4 && ende.y >= GROUND - 4;
/** Curl spacing by height on a leg: big at the thigh, small at the paw. */
const beinGroesse = (b, s) => flach(s) ? 0 : s.mitte.y > ZEHEN_Y ? b * .3 : b * (.85 - .35 * clamp01((s.mitte.y - 330) / 120));
/** Toes: small round curls over the knuckles read as toes (Patrick
 * 15.12.2026: the paws looked like hooves). */
const ZEHEN_Y = GROUND - 26;
const HEAD_CMDS = CONTOUR_REGIONS.jaw[1] - CONTOUR_REGIONS.head[0];
/** Curl spacing on the body outline (without head) by body part. */
function koerperGroesse(b, s) {
  const i = s.index <= CONTOUR_REGIONS.neck[1] ? s.index : s.index === CONTOUR_REGIONS.head[0] ? -1 : s.index + HEAD_CMDS;
  const R = CONTOUR_REGIONS, in_ = ([a, z]) => i >= a && i <= z;
  if (in_(R.tail) || in_(R.tailUnder)) return b * .5;
  if (in_(R.front) || in_(R.hind)) return beinGroesse(b, s);
  if (in_(R.back)) return b;
  return b * .85;
}

/** Breathing (Patrick 14.12.2026): the ribcage and belly swell by `px`
 * (negative = breathe out), radially from the middle of the ribcage
 * (between withers and sternum). Back moves less than the belly; legs,
 * tail and croup stay. Same command structure, so frames can be morphed. */
const ATEM_GEWICHT = (() => {
  const R = CONTOUR_REGIONS, w = {};
  const set = ([a, z], v) => { for (let i = a; i <= z; i++) w[i] = v; };
  set(R.back, .45); set(R.neck, .2); set(R.throat, .35); set(R.belly, 1);
  w[R.front[0]] = .6; w[R.front[0] + 1] = .3; w[R.back[0]] = .2; w[R.hind[0]] = .4;
  return w;
})();
export function atmen(cmds, joints, px) {
  if (!px) return cmds;
  const m = { x: (joints.withers.x + joints.sternum.x) / 2, y: (joints.withers.y + joints.sternum.y) / 2 };
  return cmds.map((c, i) => {
    const w = ATEM_GEWICHT[i];
    if (!w) return c;
    const out = [c[0]];
    for (let k = 1; k < c.length; k += 2) {
      const dx = c[k] - m.x, dy = c[k + 1] - m.y, d = Math.hypot(dx, dy) || 1;
      out.push(c[k] + dx / d * px * w, c[k + 1] + dy / d * px * w);
    }
    return out;
  });
}

/** Breathing per pose (Patrick 14.12.2026: clearly visible, 6 px): depth
 * factor and length of one breath in seconds. Asleep deeper and slower,
 * excited flatter and faster. */
export const ATEM_PX = 6;
const ATEM_POSE = { schlafen: [1.25, 4.2], schlafenPfote: [1.25, 4.2], eingerollt: [1.25, 4.2], spielverbeugung: [.7, 1.3], pfote: [.85, 2.2], starr: [.6, 2.4], angst: [.8, 1.8] };
export const atemFuer = name => { const [tiefe, dauer] = ATEM_POSE[name] || [1, 3.2]; return { px: ATEM_PX * tiefe, dauer }; };


/** Breathing curve over one breath (0…1): quick in, slow out, short pause. */
export const atemKurve = t => { t = ((t % 1) + 1) % 1; return t < .38 ? Math.sin(t / .38 * Math.PI / 2) : t < .85 ? Math.cos((t - .38) / .47 * Math.PI / 2) : 0; };

/** Coat edge of an outline. `art`: 'wolke' (old edge, curls slide),
 * 'locken' or 'straehnen' (anchored, fell.js). */
function fell(cmds, bogen, art, ref, boden) {
  if (art === 'wolke') return fellWolke(cmds, bogen);
  const r = refs()[ref];
  const n = r.length;
  const groesse = {
    body: s => koerperGroesse(bogen, s),
    // the cut across the tail root carries no curls (it lies on the tail)
    rumpf: s => s.index === n - 1 ? 0 : koerperGroesse(bogen, { ...s, index: s.index + TAIL_SET }),
    rute: s => s.index >= n - 2 ? 0 : bogen * .5,
  }[ref] ?? (s => beinGroesse(bogen, s));
  const layout = fellLayout(r, groesse);
  return fellKante(cmds, layout, { stil: art, boden });
}
/** Plain SVG path data of contour commands; `reverse` is not needed for
 * evenodd, the flag only documents that the second path cuts the first. */
const pathData = cmds => cmds.map(([op, ...p]) => op + p.map(r1).join(' ')).join('');

/** Body outline without the rig's own head: the Baukasten head replaces it,
 * so skull and jaw are cut off at the neck (poll → back of the lower jaw).
 * Otherwise the rig head would stick out wherever the drawn head does not
 * lie exactly on it (looking away, sniffing). */
export function bodyWithoutHead(cmds) {
  const [h0] = CONTOUR_REGIONS.head, [, j1] = CONTOUR_REGIONS.jaw;
  const jawEnd = cmds[j1].slice(-2);
  return [...cmds.slice(0, h0), ['L', ...jawEnd], ...cmds.slice(j1 + 1)];
}

/** The tail as its own part (Patrick 14.12.2026: the tail moves on its own,
 * not with the breath). Takes the outline without head; returns the body cut
 * straight across the tail root (tail set → where the tail meets the rump)
 * and the tail, closed through a point inside the rump so its root hides
 * behind the body. */
const TAIL_SET = CONTOUR_REGIONS.tail[1];
const TAIL_JOIN = CONTOUR_REGIONS.tailUnder[0] + 1 - (CONTOUR_REGIONS.jaw[1] - CONTOUR_REGIONS.head[0]);
export function splitTail(cmds, joints) {
  const end = i => cmds[i].slice(-2);
  const a = end(TAIL_SET), b = end(TAIL_JOIN);
  const m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], h = joints.hip;
  const d = Math.hypot(h.x - m[0], h.y - m[1]) || 1;
  const innen = [m[0] + (h.x - m[0]) / d * 26, m[1] + (h.y - m[1]) / d * 26];
  const rumpf = [['M', ...a], ...cmds.slice(TAIL_SET + 1, TAIL_JOIN + 1), ['L', ...a]];
  const rute = [['M', ...b], ...cmds.slice(TAIL_JOIN + 1).filter(c => c[0] !== 'Z'), ['L', ...cmds[0].slice(1)], ...cmds.slice(1, TAIL_SET + 1), ['L', ...innen], ['L', ...b]];
  return { rumpf, rute };
}

/** Where the Baukasten head sits: nose tip, rotation, scale. The Baukasten
 * head faces left with its nose at (0,0), ~250 units from nose to the back
 * of the skull; Lenny here faces right, so it is mirrored. */
export function headAnchor(pose, project) {
  const j = pose.joints;
  const z = (DEFAULT_VIEW.depth || 0) / 2;
  const o = project(j.occiput.x, j.occiput.y, z), n = project(j.nose.x, j.nose.y, z);
  const len = Math.hypot(n.x - o.x, n.y - o.y);
  const ang = Math.atan2(n.y - o.y, n.x - o.x) * 180 / Math.PI;
  const zurueck = !!pose.render?.kopfZurueck;
  const s = len / 250;
  if (!zurueck) return { x: r1(n.x + 4), y: r1(n.y + 2), dreh: r1(ang - 12), s: +s.toFixed(3), spiegeln: true };
  // Looking back over the shoulder: the head turns to the far side and
  // points backwards; the back of the skull stays where the neck ends.
  const k = project(j.jaw.x, j.jaw.y, z);
  return { x: r1(o.x + 40 - 330 * s), y: r1((o.y + k.y) / 2 + 30 * s), dreh: 6, s: +s.toFixed(3), spiegeln: false };
}

/** Simple stand-in head (no wuffwerk): cloud skull, beard, eye, nose, ear. */
export function ersatzKopf({ x, y, dreh = 0, s = 1, spiegeln = false, mimik = 'freundlich' }, F = LENNY_FARBEN) {
  const zu = mimik === 'schlafen';
  const auge = zu ? `<path d="M140 -66q16 12 32 0" stroke="${F.navy}" stroke-width="6" fill="none" stroke-linecap="round"/>`
    : `<ellipse cx="156" cy="-64" rx="15" ry="17" fill="${F.navy}"/><circle cx="161" cy="-71" r="5" fill="${F.creme}"/>`;
  return `<g transform="translate(${x} ${y}) rotate(${dreh}) scale(${spiegeln ? -s : s} ${s})">`
    + `<path d="${wolke([[-14, -26], [40, -50], [96, -80], [118, -128], [168, -166], [236, -170], [292, -138], [326, -82], [330, -20], [308, 34], [258, 66], [190, 76], [128, 72], [66, 70], [14, 54], [-18, 22]], 28)}" fill="${F.fell}"/>`
    + `<path d="${wolke([[-14, 8], [30, 0], [84, 8], [128, 26], [146, 54], [118, 76], [62, 76], [12, 60], [-14, 34]], 26)}" fill="${F.fellBart}" fill-opacity=".42"/>`
    + auge + `<ellipse cx="2" cy="-6" rx="27" ry="22" fill="${F.nase}"/>`
    + `<g transform="translate(240 -116)"><path d="${wolke([[-26, -6], [10, -14], [38, 20], [46, 80], [36, 150], [6, 176], [-30, 160], [-46, 100], [-44, 40]], 22)}" fill="${F.fellOhr}"/></g>`
    + '</g>';
}

/** Direction of the light for the outline shade (px the lit copy moves). */
const LICHT = [5, -8];
const PFOTE_LICHT = .25;

/** Lenny look as layers (data). */
export function lennyLayers(pose, { camera = DEFAULT_VIEW, farben = LENNY_FARBEN, fellArt = 'locken', bogen = fellArt === 'wolke' ? 34 : 20, atem = 0, schattierung = 'kontur', ruteEigen = schattierung === 'kontur' && fellArt !== 'wolke' } = {}) {
  const F = farben;
  const depth = camera?.depth || 0;
  const project = projector(camera || {});
  const far = farContours(pose), near = nearContours(pose);
  const ganz = bodyWithoutHead(atmen(contourAt(pose), pose.joints, atem));
  const teile = ruteEigen ? splitTail(ganz, pose.joints) : null;
  const body = projectCommands(teile ? teile.rumpf : ganz, project, 0);
  const rute = teile && projectCommands(teile.rute, project, 0);
  const koerperRef = teile ? 'rumpf' : 'body';
  const layers = [];
  // Soft ground shadow under the body, between the paws.
  const xs = points(teile ? projectCommands(ganz, project, 0) : body).map(p => p[0]);
  const g = project(0, GROUND, depth / 2);
  const [minX, maxX] = [Math.min(...xs), Math.max(...xs)];
  layers.push({ name: 'schatten', ellipse: { cx: r1((minX + maxX) / 2), cy: r1(g.y), rx: r1((maxX - minX) / 2 + 10), ry: 14 }, fill: F.navy, opacity: .12 });
  // Far legs: same shape as the near ones, darker coat (depth by colour, not size).
  for (const k of ['hind', 'front']) layers.push({ name: 'fern-' + k, d: fellArt === 'wolke' ? fellWolke(projectCommands(far[k], project, depth), bogen * .7) : fell(projectCommands(far[k], project, depth), bogen, fellArt, (far[k].length === refs()['bein-' + k].length ? 'bein-' : 'haut-') + k, project(0, GROUND, depth).y), fill: F.fellFern });
  const J = pose.joints, z0 = p => project(p.x, p.y, 0).y;
  if (schattierung === 'kontur') {
    // Shade along the whole outline (Patrick 14.12.2026): the body in the
    // shade colour, the same coat edge shifted towards the light (front, up)
    // in the coat colour on top, clipped to the body. What stays dark is a
    // crescent along belly, rear and the back of the legs that follows every
    // curl – a shadow of the form, no drawn stripe.
    const [lx, ly] = LICHT;
    // The paws keep almost all their light: a dark band along the sole read
    // like the horn of a hoof (Patrick 15.12.2026). PFOTE_LICHT = share of
    // the shift that stays at the ground.
    const pfote = y => 1 - (1 - PFOTE_LICHT) * clamp01((y - ZEHEN_Y) / 14);
    const licht = c => c.map(([op, ...p]) => [op, ...p.map((v, i) => i % 2 ? v + ly * pfote(v) : v + lx * pfote(p[i + 1]))]);
    // The tail on its own behind the body (its root hides under the rump).
    if (rute) {
      layers.push({ name: 'rute', d: fell(rute, bogen, fellArt, 'rute', GROUND), fill: F.fellSchatten });
      layers.push({ name: 'rute-licht', d: fell(licht(rute), bogen, fellArt, 'rute', GROUND + ly), fill: F.fell, clip: 'rute' });
    }
    layers.push({ name: 'koerper', d: fell(body, bogen, fellArt, koerperRef, GROUND), fill: F.fellSchatten });
    layers.push({ name: 'koerper-licht', d: fell(licht(body), bogen, fellArt, koerperRef, GROUND + ly * PFOTE_LICHT), fill: F.fell, clip: 'koerper' });
  } else {
    layers.push({ name: 'koerper', d: fell(body, bogen, fellArt, 'body', GROUND), fill: F.fell });
    // Near legs: a soft shade behind the lower leg (below elbow / stifle),
    // inside the body only, so legs folded against chest or belly stay
    // readable.
    for (const [k, joint] of [['hind', 'stifle'], ['front', 'elbow']]) {
      const leg = projectCommands(near[k], project, 0);
      const shade = leg.map(([op, ...p]) => [op, ...p.map((v, i) => i % 2 ? v + 2 : v - 8)]);
      const ab = r1(z0(J[joint]) - 6);
      layers.push({ name: 'nah-' + k + '-schatten', d: pathData(shade), fill: F.fellSchatten, clip: 'koerper', ab });
      layers.push({ name: 'nah-' + k, d: pathData(leg), fill: F.fell, clip: 'koerper', ab });
    }
  }
  // Head between the forepaws (sleeping): the near forearm lies in front of
  // the head. Drawn after the head (`ueberKopf`), with a soft cast shadow
  // away from the light instead of an outline.
  if (pose.render?.beinVorKopf) {
    const arm = projectCommands(nearForearm(pose), project, 0);
    const [lx, ly] = LICHT;
    const weg = arm.map(([op, ...p]) => [op, ...p.map((v, i) => v - (i % 2 ? ly : lx) * .6)]);
    layers.push({ name: 'arm-schatten', d: fell(weg, bogen, fellArt, 'bein-front', GROUND), fill: F.fellSchatten, ueberKopf: true });
    layers.push({ name: 'arm', d: fell(arm, bogen, fellArt, 'bein-front', GROUND), fill: F.fell, ueberKopf: true });
  }
  const mimik = pose.render?.mimik || MIMIK[pose.preset] || 'freundlich';
  // The head rides on the breath: up and a little back when breathing in.
  const a = headAnchor(pose, project);
  const kopf = atem ? { ...a, x: r1(a.x - atem * .25), y: r1(a.y - atem * .45), dreh: r1(a.dreh - atem * .3) } : a;
  // head extras of a simulation moment (blick, ohrSchwung, momente.js)
  return { layers, kopf: { ...kopf, ...(pose.render?.kopf || {}), mimik } };
}

/** Lenny look as SVG <g> (no <svg> wrapper). `kopf` draws the head from the
 * anchor (wuffwerk: a => bausteine.lenny(a)); default is the stand-in head. */
export function lennyGroup(pose, { kopf = ersatzKopf, farben = LENNY_FARBEN, id = 'l', ...opts } = {}) {
  const { layers, kopf: anker } = lennyLayers(pose, { farben, ...opts });
  const clips = [...new Set(layers.map(l => l.clip).filter(Boolean))];
  let s = `<defs>${clips.map(c => `<clipPath id="${id}-${c}"><path d="${layers.find(l => l.name === c).d}"/></clipPath>`).join('')}</defs><g>`;
  for (const l of layers) {
    if (l.ueberKopf) continue;
    if (l.ellipse) { s += `<ellipse cx="${l.ellipse.cx}" cy="${l.ellipse.cy}" rx="${l.ellipse.rx}" ry="${l.ellipse.ry}" fill="${l.fill}" fill-opacity="${l.opacity}"/>`; continue; }
    let p = `<path d="${l.d}" fill="${l.fill}"/>`;
    // `ab`: only below this height (a second clip inside the body clip)
    // (soft: a mask fading in over 40 px, no hard edge).
    if (l.ab !== undefined) {
      const c = `${id}-${l.name}`;
      s += `<linearGradient id="${c}-v" gradientUnits="userSpaceOnUse" x1="0" y1="${l.ab}" x2="0" y2="${r1(l.ab + 40)}"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#fff"/></linearGradient>`
        + `<mask id="${c}"><rect x="-2000" y="${l.ab}" width="6000" height="3000" fill="url(#${c}-v)"/></mask>`;
      p = `<g mask="url(#${c})">${p}</g>`;
    }
    s += l.clip ? `<g clip-path="url(#${id}-${l.clip})">${p}</g>` : p;
  }
  s += kopf(anker, farben);
  for (const l of layers.filter(x => x.ueberKopf)) s += `<path d="${l.d}" fill="${l.fill}"/>`;
  return s + '</g>';
}
