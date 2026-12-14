import test from 'node:test';
import assert from 'node:assert/strict';
import { curlsFor } from '../src/3d/locken.js';
import { posedVolumes } from '../src/3d/volumes.js';
import { pose3d } from '../src/3d/skeleton3d.js';
import { layers3d } from '../src/3d/render3d.js';
import { flaeche } from '../src/render/formen.js';
import { pose } from '../src/poses/presets.js';

const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

test('E4 curls belong to the body: same curls in every pose, moving with their part', () => {
  const p = pose('locker');
  const a = curlsFor(posedVolumes(pose3d(p))), b = curlsFor(posedVolumes(pose3d(p, { kopfDrehen: 40 })));
  assert.equal(a.length, b.length);
  assert.ok(a.length > 500);
  for (let i = 0; i < a.length; i++) {
    assert.equal(a[i].group, b[i].group);
    const moved = dist(a[i].p, b[i].p);
    if (a[i].group === 'body' && a[i].p[0] < 520) assert.ok(moved < 1e-9, 'trunk curls stay');
  }
  const head = a.map((c, i) => [c, b[i]]).filter(([c]) => c.group === 'head');
  assert.ok(head.every(([c, d]) => dist(c.p, d.p) > 5), 'head curls turn with the head');
});

test('E4 curly edge: the outline is bumpy, not smooth', () => {
  const p = pose('locker');
  const len = l => l.loops.reduce((s, q) => s + q.reduce((t, pt, i) => t + Math.hypot(pt[0] - q[(i + 1) % q.length][0], pt[1] - q[(i + 1) % q.length][1]), 0), 0);
  const glatt = layers3d(p, { locken: false }).layers.find(l => l.name === 'koerper');
  const lockig = layers3d(p).layers.find(l => l.name === 'koerper');
  assert.ok(len(lockig) > 1.05 * len(glatt), `${len(lockig).toFixed(0)} vs ${len(glatt).toFixed(0)}`);
});

test('E4 beard: visible from the side, hidden from behind', () => {
  const p = pose('locker');
  const area = yaw => layers3d(p, { yaw, pitch: 12, cell: 4 }).layers.find(l => l.name === 'bart').loops.reduce((s, q) => s + Math.abs(flaeche(q)), 0);
  assert.ok(area(0) > 1500, `side ${area(0)}`);
  assert.ok(area(270) < 50, `behind ${area(270)}`); // 270° = the dog faces away
});

test('E4 breathing widens the rib cage', () => {
  const p = pose('locker');
  const rib = atem => posedVolumes(pose3d(p), { atem }).find(v => v.group === 'body' && v.type === 'ell');
  assert.ok(Math.hypot(...rib(1).axes[2]) > 1.03 * Math.hypot(...rib(0).axes[2]));
});
