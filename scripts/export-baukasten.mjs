/** Stage G3 – exports every preset in the Lenny look for the wuffwerk
 * Baukasten (Baustein "hund"):
 *   node scripts/export-baukasten.mjs ../wuffwerk
 * writes ../wuffwerk/site/illustrationen/generiert/hund-posen.mjs
 * (an ES module, so both the Node build scripts and the Nuxt pages can import it).
 *
 * The file holds plain data only (paths, colours, head anchor), so the
 * website needs no rig code. Coordinates stay in rig space; `ursprung` is
 * the point the Baustein places at its x/y (front of the chest on the
 * ground, as before) and `massstab` scales the rig to the old Baustein size.
 * The rig dog faces right; the Baustein mirrors it (faces left by default).
 */
import fs from 'node:fs';
import path from 'node:path';
import { PRESETS, pose as rigPose, ruteWedel } from '../src/poses/presets.js';
import { verschiebe } from '../src/poses/generator.js';
import { MOMENTE, momentPose } from '../src/poses/momente.js';

/** Still image of a pose: the paws stick to the floor in a transition, so
 * the whole dog moves (`verschub`); a still stays where the Baukasten
 * scenes place it (as before 15.12.2026). */
function pose(name, a = 1, overrides) {
  const p = rigPose(name, a, overrides);
  verschiebe(p.joints, -(p.verschub || 0), p.correctives);
  return p;
}
import { lennyLayers, atemFuer, LENNY_FARBEN, DUNKEL_FARBEN } from '../src/render/lenny.js';
import { JOINTS } from '../src/skeleton/stand.js';
import { ARTBOARD } from '../src/geometry/contour.js';

export function exportPosen() {
  const posen = {};
  for (const [name, p] of Object.entries(PRESETS)) {
    if (p.nur3d) continue; // simulation only (3D)
    const { layers, kopf } = lennyLayers(pose(name));
    // Breathing: the same layers breathed in. Layers whose outline changes
    // carry `atem` (path at full breath, same commands, so the website can
    // morph between them); the head moves by `atem.kopf` (dx, dy).
    const { px, dauer } = atemFuer(name);
    // The tail moves on its own (Patrick 14.12.2026), with its own beat:
    // tail layers carry `hoch` (lifted) and, if it may sink, `tief`.
    // sideways wag seen from the side (ruteWedel): quarter and three-quarter swing.
    const wedel = ruteWedel(name), ruteDauer = +wedel.dauer.toFixed(2);
    const ein = lennyLayers(pose(name), { atem: px });
    const oben = lennyLayers(pose(name, 1, { rute: wedel.bei(.25) }));
    const unten = lennyLayers(pose(name, 1, { rute: wedel.bei(.75) }));
    const befehle = d => d.replace(/[^A-Za-z]/g, '');
    const gleich = (l, e) => l.d && e?.d && e.d !== l.d && befehle(e.d) === befehle(l.d);
    const von = (lay, l) => lay?.layers.find(x => x.name === l.name);
    for (const l of layers) {
      if (l.name.startsWith('rute')) {
        if (gleich(l, von(oben, l))) l.hoch = von(oben, l).d;
        if (l.hoch && gleich(l, von(unten, l))) l.tief = von(unten, l).d;
      } else if (gleich(l, von(ein, l))) l.atem = von(ein, l).d;
    }
    const atem = { dauer, kopf: [+(ein.kopf.x - kopf.x).toFixed(1), +(ein.kopf.y - kopf.y).toFixed(1)] };
    posen[name] = { label: p.label, gruppe: p.gruppe, text: p.text, layers, kopf, atem, rute: { dauer: ruteDauer } };
  }
  // Moments out of the simulation (momente.js): recomputed from their
  // recipe, a frozen instant without breathing or idle tail.
  for (const [name, m] of Object.entries(MOMENTE)) {
    if (posen[name]) throw new Error('Moment heißt wie eine Pose: ' + name);
    const { layers, kopf } = lennyLayers(momentPose(m));
    posen[name] = { label: m.label, gruppe: m.gruppe, text: m.text, layers, kopf, moment: true };
  }
  return {
    hinweis: 'Erzeugt von Relpat/Wuffwerker-hundebewegung (scripts/export-baukasten.mjs). Nicht von Hand ändern.',
    // forechest of the stand on the ground line
    ursprung: [Math.round(JOINTS.manubrium[0] + 18), ARTBOARD.groundY],
    // rig (Widerrist 278 px) → old Baustein size (Widerrist ≈ 280 px like before)
    massstab: 0.82,
    // the Baukasten head is drawn a little larger than anatomical (Lenny stays cute)
    kopfFaktor: 1.25,
    farben: { lenny: LENNY_FARBEN, dunkel: DUNKEL_FARBEN },
    posen,
  };
}

const ziel = process.argv[2];
if (ziel) {
  const datei = path.resolve(ziel, 'site/illustrationen/generiert/hund-posen.mjs');
  fs.mkdirSync(path.dirname(datei), { recursive: true });
  fs.writeFileSync(datei, '// Erzeugt von Relpat/Wuffwerker-hundebewegung (scripts/export-baukasten.mjs). Nicht von Hand ändern.\n'
    + `export const hundDaten = ${JSON.stringify(exportPosen())}\n`);
  console.log('geschrieben:', datei, Math.round(fs.statSync(datei).size / 1024), 'KB');
}
