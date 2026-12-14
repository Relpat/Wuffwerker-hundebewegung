/** Stage E4 – acceptance frames of the Lenny look.
 *   node scripts/e4-look.mjs <out-dir> [path/to/older/checkout]
 * <out>/frames/nachher-NNN.svg: a slow turn while breathing; with an older
 * checkout also vorher-NNN.svg. <out>/stills/<pose>-<view>.svg. */
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { pose } from '../src/poses/presets.js';
import { svg3d } from '../src/3d/render3d.js';
import { atemKurve } from '../src/render/lenny.js';

export const ANSICHTEN = Object.freeze({
  seite: { yaw: 0, pitch: 12 }, schraeg: { yaw: 40, pitch: 20 }, vorn: { yaw: 90, pitch: 12 },
  hinten: { yaw: 215, pitch: 20 }, oben: { yaw: 30, pitch: 60 }, draufsicht: { yaw: 0, pitch: 90 },
});
const out = process.argv[2] || 'e4';
const alt = process.argv[3];
fs.mkdirSync(path.join(out, 'frames'), { recursive: true });
fs.mkdirSync(path.join(out, 'stills'), { recursive: true });
const view = [100, 0, 780, 580];
const kamera = i => ({ yaw: i * 2, pitch: 20 });
const steh = pose('locker');
// one breath ≈ 3.2 s at 24 frames per second
for (let i = 0; i < 180; i++) fs.writeFileSync(path.join(out, 'frames', `nachher-${String(i).padStart(3, '0')}.svg`), svg3d(steh, { ...kamera(i), view, title: 'Nachher', atem: atemKurve(i / 24 / 3.2) }));
if (alt) {
  const { svg3d: altSvg } = await import(pathToFileURL(path.resolve(alt, 'src/3d/render3d.js')));
  const { pose: altPose } = await import(pathToFileURL(path.resolve(alt, 'src/poses/presets.js')));
  for (let i = 0; i < 180; i++) fs.writeFileSync(path.join(out, 'frames', `vorher-${String(i).padStart(3, '0')}.svg`), altSvg(altPose('locker'), { ...kamera(i), view, title: 'Vorher' }));
}
for (const name of ['locker', 'sitz', 'platz', 'spielverbeugung']) for (const [a, cam] of Object.entries(ANSICHTEN)) fs.writeFileSync(path.join(out, 'stills', `${name}-${a}.svg`), svg3d(pose(name), { ...cam, view: 'fit' }));
console.log('E4 geschrieben:', out);
