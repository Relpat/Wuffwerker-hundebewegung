/** Stage E0 – feasibility test of the 3D body: writes SVG frames and stills.
 *   node scripts/e0-drehteller.mjs <out-dir>
 * Frames: <out>/frames/grau-NNN.svg and lenny-NNN.svg (a full turn at 12°
 * from above, then half a turn while the camera rises to 60°).
 * Stills: <out>/stills/<pose>-<view>.svg. */
import fs from 'node:fs';
import path from 'node:path';
import { pose } from '../src/poses/presets.js';
import { svg3d } from '../src/3d/render3d.js';

export const ANSICHTEN = Object.freeze({
  seite: { yaw: 0, pitch: 12 }, schraeg: { yaw: 40, pitch: 20 }, vorn: { yaw: 90, pitch: 12 },
  hinten: { yaw: 215, pitch: 20 }, oben: { yaw: 30, pitch: 60 }, draufsicht: { yaw: 0, pitch: 90 },
});
export const kamerafahrt = (i, n = 120) => i < 72 ? { yaw: i * 5, pitch: 12 } : { yaw: (i - 72) * 180 / (n - 72), pitch: 12 + (i - 72) * 48 / (n - 73) };

const out = process.argv[2] || 'e0';
fs.mkdirSync(path.join(out, 'frames'), { recursive: true });
fs.mkdirSync(path.join(out, 'stills'), { recursive: true });
const steh = pose('locker');
for (let i = 0; i < 120; i++) {
  const cam = kamerafahrt(i);
  for (const look of ['grau', 'lenny']) fs.writeFileSync(path.join(out, 'frames', `${look}-${String(i).padStart(3, '0')}.svg`), svg3d(steh, { ...cam, look, view: [100, 0, 780, 580] }));
}
for (const name of ['locker', 'sitz', 'platz', 'spielverbeugung']) for (const [a, cam] of Object.entries(ANSICHTEN)) {
  fs.writeFileSync(path.join(out, 'stills', `${name}-${a}.svg`), svg3d(pose(name), { ...cam, view: 'fit' }));
}
console.log('E0 geschrieben:', out);
