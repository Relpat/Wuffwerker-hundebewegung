/** Stage E5 – acceptance frames of the comic head on the 3D body.
 *   node scripts/e5-comic-kopf.mjs <out-dir>
 * <out>/drehen/NNN.svg   the camera goes once around Lenny (2° per frame)
 * <out>/kopf/NNN.svg     Lenny turns his head slowly left and right
 * <out>/mimik/<mimik>-<view>.svg  all mimiken in three views */
import fs from 'node:fs';
import path from 'node:path';
import { pose } from '../src/poses/presets.js';
import { svg3d } from '../src/3d/render3d.js';
import { atemKurve } from '../src/render/lenny.js';
import { mimiken } from '../src/vendor/baukasten/lenny.mjs';

const out = process.argv[2] || 'e5';
for (const d of ['drehen', 'kopf', 'mimik']) fs.mkdirSync(path.join(out, d), { recursive: true });
const view = [100, -20, 780, 600];
const nr = i => String(i).padStart(3, '0');
const steh = pose('locker');
for (let i = 0; i < 180; i++) fs.writeFileSync(path.join(out, 'drehen', `${nr(i)}.svg`), svg3d(steh, { yaw: i * 2, pitch: 20, view, atem: atemKurve(i / 24 / 3.2) }));
// head turn: 0 → +110 → −110 → 0 degrees over 8 s, seen half from the front
for (let i = 0; i < 192; i++) {
  const kopfDrehen = 110 * Math.sin(i / 192 * 2 * Math.PI);
  fs.writeFileSync(path.join(out, 'kopf', `${nr(i)}.svg`), svg3d(steh, { yaw: 35, pitch: 15, view, dreh: { kopfDrehen }, title: `Kopf ${Math.round(kopfDrehen)}°` }));
}
const ANSICHTEN = { seite: [0, 12], halb: [40, 15], vorn: [90, 12] };
for (const m of Object.keys(mimiken)) for (const [a, [yaw, pitch]] of Object.entries(ANSICHTEN)) fs.writeFileSync(path.join(out, 'mimik', `${m}-${a}.svg`), svg3d(pose('sitz'), { yaw, pitch, mimik: m, view: 'fit', title: m }));
console.log('E5 geschrieben:', out);
