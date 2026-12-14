import test from 'node:test';
import assert from 'node:assert/strict';
import { view } from '../src/3d/view.js';
import { posedVolumes } from '../src/3d/volumes.js';
import { pose3d } from '../src/3d/skeleton3d.js';
import { project2d, outline } from '../src/3d/silhouette.js';
import { layers3d } from '../src/3d/render3d.js';
import { flaeche } from '../src/render/formen.js';
import { pose } from '../src/poses/presets.js';

test('E0 camera: yaw 0, pitch 0 is today\'s side view', () => {
  const { project } = view({ yaw: 0, pitch: 0 });
  const q = project(612, 230, 40);
  assert.ok(Math.abs(q.x - 612) < 1e-9 && Math.abs(q.y - 230) < 1e-9 && q.d === 40);
  // from above, farther points appear higher
  const c = view({ yaw: 0, pitch: 30 }).project;
  assert.ok(c(500, 300, 40).y < c(500, 300, -40).y);
  // yaw 90: the dog faces the viewer (its nose is nearer than its tail)
  const f = view({ yaw: 90, pitch: 0 }).project;
  assert.ok(f(750, 200, 0).d < f(260, 340, 0).d);
});

test('E0 volumes follow the pose: leg cones end in the rig joints', () => {
  const p = pose('sitz');
  const v = posedVolumes(pose3d(p)).filter(x => x.type === 'cone' && x.group === 'near-front');
  const elbow = p.joints.elbow;
  assert.ok(v.some(c => Math.hypot(c.b[0] - elbow.x, c.b[1] - elbow.y) < 1e-6 && c.b[2] < 0), 'near leg on the near side');
});

test('E0 outline: a projected sphere gives one clockwise circle', () => {
  const cam = view();
  const s = project2d([{ type: 'cone', group: 'x', a: [500, 300, 0], b: [500, 300, 0], ra: 40, rb: 40 }], cam);
  const loops = outline(s, { cell: 2 });
  assert.equal(loops.length, 1);
  const area = flaeche(loops[0]);
  assert.ok(area > 0 && Math.abs(area - Math.PI * 1600) / (Math.PI * 1600) < .03, `area ${area}`);
});

test('E0 layers: one connected body, far legs swap sides when the dog turns', () => {
  const p = pose('locker');
  for (const yaw of [0, 40, 90, 180, 270]) {
    const { layers } = layers3d(p, { yaw, pitch: 12 });
    const body = layers.find(l => l.name === 'koerper');
    assert.equal(body.loops.length, 1, `yaw ${yaw}: body in one piece`);
  }
  // legs behind the body: drawn before it and darker (since E3 a colour mix)
  const fern = yaw => { const L = layers3d(p, { yaw }).layers, kb = L.findIndex(l => l.name === 'koerper');
    return L.filter((l, i) => i < kb && l.fill.t < 1).map(l => l.name).sort(); };
  assert.deepEqual(fern(0), ['bein-far-front', 'bein-far-hind']);
  assert.deepEqual(fern(180), ['bein-near-front', 'bein-near-hind']);
});
