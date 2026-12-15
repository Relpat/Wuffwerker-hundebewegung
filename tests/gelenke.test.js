import test from 'node:test';
import assert from 'node:assert/strict';
import { GELENKE, gelenkWinkel, winkelAlle, pruefeGelenke, begrenzeGelenke } from '../src/skeleton/gelenke.js';
import { pose, PRESETS } from '../src/poses/presets.js';
import { generatePose } from '../src/poses/generator.js';
import { poseAt } from '../src/animation/gaits.js';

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

test('generatePose reports violations and clamps only when asked', () => {
  const spec = { beine: { vorn: { winkel: [55, 125, -30, -30, -30] } } }; // forearm folded far past the elbow limit
  const frei = generatePose(spec, 1);
  assert.ok(frei.gelenke.some(v => v.gelenk === 'ellbogen'));
  assert.deepEqual(frei.begrenzt, []);
  const fest = generatePose(spec, 1, { gelenkgrenzen: true });
  assert.ok(fest.begrenzt.some(v => v.gelenk === 'ellbogen'));
  assert.deepEqual(fest.gelenke, []);
});

test('gaits stay inside the limits', () => {
  for (const g of ['walk', 'trot', 'run', 'pace']) for (let t = 0; t < 2; t += .05)
    assert.deepEqual(pruefeGelenke(poseAt(g, t).joints), [], `${g} t=${t.toFixed(2)}`);
});
