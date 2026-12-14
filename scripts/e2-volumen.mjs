/** Stage E2 – acceptance images of the body volumes.
 *   node scripts/e2-volumen.mjs <out-dir>
 * <out>/frames/grau-NNN.svg: a full turn at 12°, then the camera rises to
 * straight above. <out>/ueberlagerung-<pose>.svg: today's 2D outline (red)
 * over the new side view. <out>/stills/<pose>-<view>.svg: 6 angles. */
import fs from 'node:fs';
import path from 'node:path';
import { pose } from '../src/poses/presets.js';
import { svg3d, layers3d } from '../src/3d/render3d.js';
import { contourAt } from '../src/geometry/animated-contour.js';
import { pathData } from './svg.mjs';

export const ANSICHTEN = Object.freeze({
  seite: { yaw: 0, pitch: 12 }, schraeg: { yaw: 40, pitch: 20 }, vorn: { yaw: 90, pitch: 12 },
  hinten: { yaw: 215, pitch: 20 }, oben: { yaw: 30, pitch: 60 }, draufsicht: { yaw: 0, pitch: 90 },
});

export function ueberlagerung(p, titel = '') {
  const { layers } = layers3d(p, { yaw: 0, pitch: 0 });
  const vb = [200, 100, 600, 400];
  let s = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vb.join(' ')}"><rect x="200" y="100" width="600" height="400" fill="#FBF6EE"/>`;
  for (const l of layers) for (const loop of l.loops) s += `<path d="M${loop.map(q => q.map(v => v.toFixed(1)).join(' ')).join('L')}Z" fill="${l.fill === 'fell' ? '#C9C0B5' : '#A79E94'}"/>`;
  s += `<path d="${pathData(contourAt(p))}" fill="none" stroke="#C0392B" stroke-width="3"/>`;
  if (titel) s += `<text x="214" y="130" font-family="sans-serif" font-size="24" font-weight="700" fill="#26334a">${titel}</text>`;
  return s + '</svg>';
}

const out = process.argv[2] || 'e2';
fs.mkdirSync(path.join(out, 'frames'), { recursive: true });
fs.mkdirSync(path.join(out, 'stills'), { recursive: true });
const steh = pose('locker');
for (let i = 0; i < 132; i++) {
  const cam = i < 72 ? { yaw: i * 5, pitch: 12 } : i < 120 ? { yaw: 0, pitch: 12 + (i - 72) * 78 / 47 } : { yaw: 0, pitch: 90 };
  fs.writeFileSync(path.join(out, 'frames', `grau-${String(i).padStart(3, '0')}.svg`), svg3d(steh, { ...cam, look: 'grau', view: [100, 0, 780, 580] }));
}
for (const [name, titel] of [['locker', 'Stehen'], ['sitz', 'Sitz'], ['platz', 'Platz']]) {
  fs.writeFileSync(path.join(out, `ueberlagerung-${name}.svg`), ueberlagerung(pose(name), titel));
  for (const [a, cam] of Object.entries(ANSICHTEN)) fs.writeFileSync(path.join(out, 'stills', `${name}-${a}.svg`), svg3d(pose(name), { ...cam, look: 'grau', view: 'fit' }));
}
console.log('E2 geschrieben:', out);
