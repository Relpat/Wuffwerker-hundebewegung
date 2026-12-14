import test from 'node:test';
import assert from 'node:assert/strict';
import { pose } from '../src/poses/presets.js';
import { pose3d, mulMV } from '../src/3d/skeleton3d.js';
import { view } from '../src/3d/view.js';
import { kopfAnsicht, kopfSvg } from '../src/3d/kopf.js';
import { layers3d, svg3d } from '../src/3d/render3d.js';
import { mimiken } from '../src/vendor/baukasten/lenny.mjs';

const p = pose('locker');
const ansicht = (yaw, pitch, dreh) => kopfAnsicht(pose3d(p, dreh), view({ yaw, pitch }));

test('E5: the drawn view follows the direction of the head', () => {
  assert.equal(ansicht(0, 12).ansicht, 'seite');
  assert.equal(ansicht(0, 12).spiegeln, true); // nose to the right
  assert.equal(ansicht(180, 12).spiegeln, false);
  assert.equal(ansicht(40, 15).ansicht, 'halb');
  assert.equal(ansicht(90, 12).ansicht, 'vorn');
  assert.equal(ansicht(225, 15).ansicht, 'halbHinten');
  assert.equal(ansicht(270, 12).ansicht, 'hinten');
  assert.equal(ansicht(0, 90).ansicht, 'oben');
  assert.notEqual(ansicht(30, 60).ansicht, 'oben'); // 3/4 from above keeps the face
});

test('E5: squeezed only close to a swap, never by more than the swap depth', () => {
  assert.equal(ansicht(0, 12).quetsch, 1);
  assert.equal(ansicht(90, 12).quetsch, 1);
  assert.ok(ansicht(22.5, 0).quetsch < .8);
  for (let yaw = 0; yaw < 360; yaw += 3) assert.ok(ansicht(yaw, 20).quetsch >= .78);
});

test('E5: the head goes behind the body when Lenny walks away', () => {
  assert.equal(layers3d(p, { yaw: 270, pitch: 12, kopf: 'comic', cell: 6 }).kopf.hinten, true);
  assert.equal(layers3d(p, { yaw: 90, pitch: 12, kopf: 'comic', cell: 6 }).kopf.hinten, false);
  assert.equal(layers3d(p, { yaw: 0, pitch: 12, kopf: 'comic', cell: 6 }).kopf.hinten, false);
});

test('E5: turning the head keeps it level (ears at the same height)', () => {
  for (const k of [-110, -40, 30, 80]) {
    const l = mulMV(pose3d(p, { kopfDrehen: k }).bones['occiput>nose'].R, [0, 0, 1]);
    assert.ok(Math.abs(l[1]) < 1e-9, `kopfDrehen ${k}`);
  }
  assert.equal(ansicht(35, 15, { kopfDrehen: -110 }).ansicht, 'vorn');
});

test('E5: comic head replaces skull, beard and ears; grey look keeps the volumes', () => {
  const comic = layers3d(p, { yaw: 40, pitch: 15, kopf: 'comic', cell: 6 });
  assert.ok(!comic.layers.some(l => l.name === 'bart' || l.name.startsWith('ohr')));
  assert.ok(svg3d(p, { yaw: 40, pitch: 15, cell: 6 }).includes('kopf-halb'));
  assert.ok(svg3d(p, { yaw: 40, pitch: 15, cell: 6, look: 'grau' }).includes('fill="#A39888"')); // beard volume
});

test('E5: every view draws every mimik', () => {
  const a = ansicht(0, 12);
  for (const v of ['seite', 'halb', 'vorn', 'halbHinten', 'hinten', 'oben']) for (const m of Object.keys(mimiken)) {
    const s = kopfSvg({ ...a, ansicht: v }, { mimik: m });
    assert.ok(s.includes(`l-k-${m}`) && !s.includes('NaN') && !s.includes('undefined'), `${v} ${m}`);
  }
});
