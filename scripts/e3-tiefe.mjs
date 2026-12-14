/** Stage E3 – acceptance video frames: a slow full turn, before/after.
 *   node scripts/e3-tiefe.mjs <out-dir> [path/to/older/checkout]
 * Writes <out>/frames/nachher-NNN.svg and, with an older checkout of this
 * repo, <out>/frames/vorher-NNN.svg from its renderer. */
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { pose } from '../src/poses/presets.js';
import { svg3d } from '../src/3d/render3d.js';

const out = process.argv[2] || 'e3';
const alt = process.argv[3];
fs.mkdirSync(path.join(out, 'frames'), { recursive: true });
const view = [100, 0, 780, 580];
const kamera = i => ({ yaw: i * 2, pitch: 20 });
const steh = pose('locker');
for (let i = 0; i < 180; i++) fs.writeFileSync(path.join(out, 'frames', `nachher-${String(i).padStart(3, '0')}.svg`), svg3d(steh, { ...kamera(i), view, title: 'Nachher' }));
if (alt) {
  const { svg3d: altSvg } = await import(pathToFileURL(path.resolve(alt, 'src/3d/render3d.js')));
  const { pose: altPose } = await import(pathToFileURL(path.resolve(alt, 'src/poses/presets.js')));
  for (let i = 0; i < 180; i++) fs.writeFileSync(path.join(out, 'frames', `vorher-${String(i).padStart(3, '0')}.svg`), altSvg(altPose('locker'), { ...kamera(i), view, title: 'Vorher' }));
}
console.log('E3 geschrieben:', out);
