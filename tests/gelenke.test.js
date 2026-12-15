import test from 'node:test';
import assert from 'node:assert/strict';
import { GELENKE, gelenkWinkel, winkelAlle, pruefeGelenke, begrenzeGelenke } from '../src/skeleton/gelenke.js';
import { pose, PRESETS } from '../src/poses/presets.js';
import { generatePose } from '../src/poses/generator.js';
import { poseAt, GAITS } from '../src/animation/gaits.js';
import { JOINTS } from '../src/skeleton/stand.js';
import { PX_PER_CM } from '../src/skeleton/measures.js';
import { ARTBOARD } from '../src/geometry/contour.js';

const stand = () => pose('locker', 0).joints;
const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}: ${a.toFixed(1)} statt ${b}`);

test('stand angles match the FCI standard and the bind directions', () => {
  const w = winkelAlle(stand());
  near(w.schulter, 110, 1, 'Schulter');   // FCI 110–115
  near(w.ellbogen, 142, 1, 'Ellbogen');
  near(w.handwurzel, 192, 1, 'Handwurzel'); // slightly overstretched in the stand
  near(w.knie, 132, 1, 'Knie');           // FCI 130–135
  near(w.sprunggelenk, 144, 1, 'Sprunggelenk'); // FCI ≈ 140
  assert.deepEqual(winkelAlle(stand(), true), w, 'ferne Seite = nahe Seite');
});

test('every stand angle lies inside its limits', () => {
  assert.deepEqual(pruefeGelenke(stand()), []);
  for (const g of Object.values(GELENKE)) assert.ok(g.min < g.max && g.min > 0 && g.max <= 210);
});

test('a knee bent forwards counts as overstretched, not as bent', () => {
  const j = stand();
  // mirror the hock across the femur line: the knee now opens to the front
  const { hip, stifle, hock } = j;
  const ux = stifle.x - hip.x, uy = stifle.y - hip.y, L = Math.hypot(ux, uy);
  const nx = ux / L, ny = uy / L, vx = hock.x - stifle.x, vy = hock.y - stifle.y;
  const d = vx * nx + vy * ny;
  j.hock = { x: stifle.x + 2 * d * nx - vx, y: stifle.y + 2 * d * ny - vy };
  assert.ok(gelenkWinkel(j, 'knie') > 180, 'Knie nach vorn = über 180°');
  assert.ok(pruefeGelenke(j).some(v => v.gelenk === 'knie' && v.seite === 'nah'));
});

test('begrenzeGelenke brings every joint back inside, keeps bone lengths', () => {
  for (const name of Object.keys(PRESETS)) {
    const j = pose(name, 1).joints;
    const len = (a, b) => Math.hypot(j[b].x - j[a].x, j[b].y - j[a].y);
    const before = [len('shoulder', 'elbow'), len('elbow', 'carpus'), len('stifle', 'hock'), len('hock', 'hindPaw')];
    begrenzeGelenke(j);
    assert.deepEqual(pruefeGelenke(j, { toleranz: 1e-6 }), [], name);
    const after = [len('shoulder', 'elbow'), len('elbow', 'carpus'), len('stifle', 'hock'), len('hock', 'hindPaw')];
    after.forEach((v, i) => near(v, before[i], 1e-6, name + ' Knochenlänge'));
  }
});

test('generatePose clamps by default and only reports when switched off', () => {
  const spec = { beine: { vorn: { winkel: [55, 125, -30, -30, -30] } } }; // forearm folded far past the elbow limit
  const frei = generatePose(spec, 1, { gelenkgrenzen: false });
  assert.ok(frei.gelenke.some(v => v.gelenk === 'ellbogen'));
  assert.deepEqual(frei.begrenzt, []);
  const fest = generatePose(spec, 1);
  assert.ok(fest.begrenzt.some(v => v.gelenk === 'ellbogen'));
  assert.deepEqual(fest.gelenke, []);
});

test('every preset ends inside the limits; transitions need at most small clamps', () => {
  for (const name of Object.keys(PRESETS)) for (let s = 0; s <= 20; s++) {
    const p = pose(name, s / 20);
    assert.deepEqual(p.gelenke, [], `${name} ${s / 20}`);
    for (const b of p.begrenzt ?? []) assert.ok(Math.abs(b.von - b.auf) < 6, `${name} ${s / 20} ${b.gelenk} geklemmt um ${(b.von - b.auf).toFixed(1)}°`);
  }
});

test('order of movements: lying down rear first, give paw only after sitting', () => {
  const stand = pose('locker', 0).joints;
  const pl = pose('platz', .3).joints;
  assert.ok(pl.hip.y - stand.hip.y > 25, 'Platz: hinten schon unten');
  assert.ok(Math.abs(pl.scapula.y - stand.scapula.y) < 3, 'Platz: vorn noch oben');
  const pf = pose('pfote', .55).joints, sitz = pose('sitz', 1).joints;
  assert.ok(Math.abs(pf.hip.y - sitz.hip.y) < 3, 'Pfote: sitzt schon');
  assert.ok(Math.abs(pf.frontPaw.y - sitz.frontPaw.y) < 1, 'Pfote: Pfote noch am Boden');
});

test('front paw in the gait: no flick, sticks to the ground in stance', () => {
  for (const g of ['walk', 'trot', 'run', 'pace']) {
    const G = GAITS[g], dt = G.period / 400; let prev = null, pv = null;
    for (let i = 0; i <= 400; i++) {
      const p = poseAt(g, i * dt), q = p.joints.frontPaw;
      if (p.support.front) assert.ok(Math.abs(q.y - JOINTS.frontPaw[1]) < .01, `${g} Ballen am Boden`);
      if (prev) {
        const v = { x: (q.x - prev.x) / dt, y: (q.y - prev.y) / dt };
        if (pv) assert.ok(Math.hypot(v.x - pv.x, v.y - pv.y) / dt / PX_PER_CM / 100 < 45, `${g} Beschleunigung`);
        pv = v;
      }
      prev = q;
    }
  }
});

test('gaits stay inside the limits', () => {
  for (const g of ['walk', 'trot', 'run', 'pace']) for (let t = 0; t < 2; t += .05)
    assert.deepEqual(pruefeGelenke(poseAt(g, t).joints), [], `${g} t=${t.toFixed(2)}`);
});

test('no bone passes through the floor, in any preset at any step', () => {
  const floor = ARTBOARD.groundY;
  for (const name of Object.keys(PRESETS)) for (let s = 0; s <= 50; s++) {
    const j = pose(name, s / 50).joints;
    for (const [k, q] of Object.entries(j)) if (!k.startsWith('tail') && q.y !== undefined)
      assert.ok(q.y < floor, `${name} ${s / 50}: ${k} ${(q.y - floor).toFixed(1)} px unter dem Boden`);
  }
});
