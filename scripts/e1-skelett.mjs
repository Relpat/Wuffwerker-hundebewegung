/** Stage E1 – acceptance frames of the 3D skeleton.
 *   node scripts/e1-skelett.mjs <out-dir>
 * Frames <out>/frames/{skelett,lenny}-NNN.svg: a full turn at 12° from above,
 * then the new movements seen obliquely from the front and above (head turn, lateral
 * bend, head tilt, leg out) with a wagging tail.
 * Stills <out>/stills/<view>.svg: skeleton from 4 angles. */
import fs from 'node:fs';
import path from 'node:path';
import { pose } from '../src/poses/presets.js';
import { svg3d, skeletonSvg } from '../src/3d/render3d.js';

const S = (u) => Math.sin(Math.PI * Math.min(1, Math.max(0, u)));
/** New movements over t = 0…1 (phases with labels). */
export function bewegung(t) {
  const rute = 30 * Math.sin(2 * Math.PI * 7 * t);
  const ph = [[0, .28, 'Kopf drehen'], [.28, .56, 'Seitlich biegen'], [.56, .8, 'Kopf schief'], [.8, 1.0001, 'Bein abspreizen']];
  const [a, b, label] = ph.find(([a, b]) => t >= a && t < b);
  const u = (t - a) / (b - a);
  const d = { rute };
  if (label === 'Kopf drehen') d.kopfDrehen = 45 * Math.sin(2 * Math.PI * u);
  if (label === 'Seitlich biegen') { d.seitbiegen = 28 * S(u); d.kopfDrehen = 35 * S(u); }
  if (label === 'Kopf schief') d.kopfNeigen = 28 * S(u);
  if (label === 'Bein abspreizen') { d.abspreizen = { hintenNah: 50 * S(u) }; d.rute = 0; }
  return { dreh: d, label: label + (label === 'Bein abspreizen' ? '' : ' + Rute wedeln') };
}

export const ANSICHTEN = Object.freeze({
  seite: { yaw: 0, pitch: 12, titel: 'Seite' }, schraeg: { yaw: 40, pitch: 20, titel: 'Schräg vorn' },
  vorn: { yaw: 90, pitch: 12, titel: 'Vorn' }, oben: { yaw: 30, pitch: 45, titel: 'Schräg oben 45°' },
});

const out = process.argv[2] || 'e1';
fs.mkdirSync(path.join(out, 'frames'), { recursive: true });
fs.mkdirSync(path.join(out, 'stills'), { recursive: true });
const steh = pose('locker');
const view = [100, 0, 780, 580];
const N1 = 72, N2 = 192;
for (let i = 0; i < N1 + N2; i++) {
  let cam, dreh = {}, title = 'Drehen';
  if (i < N1) cam = { yaw: i * 5, pitch: 12 };
  else { cam = { yaw: 65, pitch: 45 }; ({ dreh, label: title } = bewegung((i - N1) / N2)); }
  const n = String(i).padStart(3, '0');
  fs.writeFileSync(path.join(out, 'frames', `skelett-${n}.svg`), skeletonSvg(steh, { ...cam, dreh, view, title }));
  fs.writeFileSync(path.join(out, 'frames', `lenny-${n}.svg`), svg3d(steh, { ...cam, dreh, view }));
}
for (const [a, { titel, ...cam }] of Object.entries(ANSICHTEN)) fs.writeFileSync(path.join(out, 'stills', `${a}.svg`), skeletonSvg(steh, { ...cam, view, title: titel }));
console.log('E1 geschrieben:', out);
