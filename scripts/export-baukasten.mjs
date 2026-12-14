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
import { PRESETS, pose, presetSpec } from '../src/poses/presets.js';
import { tailFor } from '../src/poses/generator.js';
import { SIT } from '../src/animation/poses.js';
import { lennyLayers, atemFuer, ruteFuer, ruteVersetzt, LENNY_FARBEN, DUNKEL_FARBEN } from '../src/render/lenny.js';
import { JOINTS } from '../src/skeleton/stand.js';
import { ARTBOARD } from '../src/geometry/contour.js';

export function exportPosen() {
  const posen = {};
  for (const [name, p] of Object.entries(PRESETS)) {
    const { layers, kopf } = lennyLayers(pose(name));
    // Breathing: the same layers breathed in. Layers whose outline changes
    // carry `atem` (path at full breath, same commands, so the website can
    // morph between them); the head moves by `atem.kopf` (dx, dy).
    const { px, dauer } = atemFuer(name);
    // The tail lifts while breathing in and sinks while breathing out
    // (`rute`: path breathed out with the tail down, only where it differs).
    const spec = presetSpec(name);
    const grad0 = spec.basis === 'sitz' && !Array.isArray(spec.rute) ? SIT.tailAngles.map(r => r * 180 / Math.PI) : tailFor(spec.rute).map(r => r * 180 / Math.PI);
    const [hoch, tief] = ruteFuer(name);
    const ein = lennyLayers(pose(name, 1, { rute: ruteVersetzt(grad0, hoch) }), { atem: px });
    const aus = tief ? lennyLayers(pose(name, 1, { rute: ruteVersetzt(grad0, -tief) })) : null;
    const befehle = d => d.replace(/[^A-Za-z]/g, '');
    const gleich = (l, e) => l.d && e?.d && e.d !== l.d && befehle(e.d) === befehle(l.d);
    let ohneRute;
    for (const l of layers) {
      const e = ein.layers.find(x => x.name === l.name);
      if (gleich(l, e)) l.atem = e.d;
      else {
        // tail on the floor: if lifting it changes the fur's commands, breathe without it
        const o = (ohneRute ??= lennyLayers(pose(name), { atem: px })).layers.find(x => x.name === l.name);
        if (gleich(l, o)) l.atem = o.d;
      }
      const a = aus?.layers.find(x => x.name === l.name);
      if (gleich(l, a)) l.rute = a.d;
    }
    const atem = { dauer, kopf: [+(ein.kopf.x - kopf.x).toFixed(1), +(ein.kopf.y - kopf.y).toFixed(1)] };
    posen[name] = { label: p.label, gruppe: p.gruppe, text: p.text, layers, kopf, atem };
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
