import test from 'node:test';
import assert from 'node:assert/strict';
import { pose3d, lift, BIND3, BONES3 } from '../src/3d/skeleton3d.js';
import { view } from '../src/3d/view.js';
import { pose } from '../src/poses/presets.js';

const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const ALLES = { seitbiegen: 25, kopfDrehen: 40, kopfNeigen: 20, rute: 35, abspreizen: { vornNah: 15, vornFern: 10, hintenNah: 45, hintenFern: 5 } };

test('E1 without 3D rotations the side view is exactly the 2D rig', () => {
  for (const name of ['locker', 'sitz', 'platz', 'spielverbeugung']) {
    const p = pose(name), sk = pose3d(p), { project } = view({ yaw: 0, pitch: 0 });
    for (const [n, q] of Object.entries(sk.pos)) {
      const s = project(...q);
      assert.ok(Math.abs(s.x - p.joints[n].x) < 1e-9 && Math.abs(s.y - p.joints[n].y) < 1e-9, `${name} ${n}`);
      assert.equal(q[2], BIND3[n][2]);
    }
  }
});

test('E1 rotations keep every bone length', () => {
  const p = pose('locker'), flat = lift(p).pos, sk = pose3d(p, ALLES);
  for (const [a, b] of BONES3) assert.ok(Math.abs(dist(sk.pos[a], sk.pos[b]) - dist(flat[a], flat[b])) < 1e-6, `${a}>${b}`);
});

test('E1 directions: + turns to the dog\'s left (+z), legs go outwards', () => {
  const p = pose('locker'), base = pose3d(p).pos;
  const z = (d, n) => pose3d(p, d).pos[n][2];
  assert.ok(z({ seitbiegen: 20 }, 'tailTip') > 20 && Math.abs(z({ seitbiegen: 20 }, 'nose')) < 1e-9);
  assert.ok(z({ kopfDrehen: 30 }, 'nose') > 20 && Math.abs(z({ kopfDrehen: 30 }, 'tailTip')) < 1e-9);
  assert.ok(z({ rute: 30 }, 'tailTip') > 20);
  assert.ok(Math.abs(z({ kopfNeigen: 20 }, 'chin')) > 3 && Math.abs(z({ kopfNeigen: 20 }, 'nose')) < 1e-6);
  assert.ok(z({ abspreizen: { hintenNah: 40 } }, 'hindPaw') < base.hindPaw[2] - 30);
  assert.ok(z({ abspreizen: { vornFern: 30 } }, 'farFrontPaw') > base.farFrontPaw[2] + 30);
  // mirror: -angle gives -z for midline joints
  assert.ok(Math.abs(z({ seitbiegen: 20, kopfDrehen: 30 }, 'tailTip') + z({ seitbiegen: -20, kopfDrehen: -30 }, 'tailTip')) < 1e-6);
});

test('E1 volumes follow the 3D bones (head turn moves the skull volume)', async () => {
  const { posedVolumes } = await import('../src/3d/volumes.js');
  const p = pose('locker');
  const skull = sk => posedVolumes(sk).find(v => v.group === 'head' && v.type === 'ell');
  assert.ok(skull(pose3d(p, { kopfDrehen: 40 })).c[2] > skull(pose3d(p)).c[2] + 20);
});
