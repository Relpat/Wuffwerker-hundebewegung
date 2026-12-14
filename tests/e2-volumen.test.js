import test from 'node:test';
import assert from 'node:assert/strict';
import { posedVolumes, VOLUMES } from '../src/3d/volumes.js';
import { pose3d } from '../src/3d/skeleton3d.js';
import { layers3d } from '../src/3d/render3d.js';
import { pose } from '../src/poses/presets.js';

const halfWidth = v => (v.type === 'cone' ? Math.max(Math.abs(v.a[2]) + v.ra, Math.abs(v.b[2]) + v.rb)
  : Math.abs(v.c[2]) + Math.hypot(...v.axes.map(a => a[2])));

test('E2 legs stay within the body width (no bumps seen from above)', () => {
  const vols = posedVolumes(pose3d(pose('locker')));
  const rib = VOLUMES.find(v => v.type === 'ell' && v.bone[0] === 'thorax').r[2];
  for (const v of vols.filter(v => /front|hind/.test(v.group))) assert.ok(halfWidth(v) <= rib, `${v.group} ${halfWidth(v).toFixed(1)} > ${rib}`);
});

test('E2 widths follow the sources (rib cage ≈ 20 cm + coat, skull ≈ 55 % of its length)', () => {
  const PX = 278 / 45;
  const rib = VOLUMES.find(v => v.type === 'ell' && v.bone[0] === 'thorax');
  const ribCm = 2 * rib.r[2] / PX;
  assert.ok(ribCm > 21 && ribCm < 25, `rib cage ${ribCm.toFixed(1)} cm`);
  const skull = VOLUMES.find(v => v.group === 'head' && v.type === 'ell');
  const skullCm = 2 * skull.r[2] / PX;
  assert.ok(skullCm > 12 && skullCm < 15, `skull ${skullCm.toFixed(1)} cm`);
});

test('E2 body is one piece from every angle, also from straight above', () => {
  for (const name of ['locker', 'sitz', 'platz']) for (const [yaw, pitch] of [[0, 12], [90, 12], [215, 20], [0, 90]]) {
    const body = layers3d(pose(name), { yaw, pitch }).layers.find(l => l.name === 'koerper');
    assert.equal(body.loops.length, 1, `${name} ${yaw}/${pitch}`);
  }
});
