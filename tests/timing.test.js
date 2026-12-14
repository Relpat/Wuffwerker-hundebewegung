import test from 'node:test';
import assert from 'node:assert/strict';
import { ablauf, zurueck, schwung } from '../src/poses/timing.js';
import { pose } from '../src/poses/presets.js';
import { straffen } from '../src/render/fell.js';

test('schwung accelerates, arrives at full speed and settles at 1', () => {
  assert.equal(schwung(0), 0);
  assert.ok(schwung(.2) < .2 * .5, 'slow start');
  assert.ok(schwung(.78) - schwung(.7) > schwung(.1) - schwung(.02), 'fast at the end');
  assert.ok(Math.max(...[.8, .85, .9].map(t => schwung(t))) > 1, 'small overshoot');
  assert.ok(Math.abs(schwung(1) - 1) < 1e-9, 'rests at 1');
});

test('versatz: trunk leads, head and tail follow; back to the stand', () => {
  const a = ablauf(.3);
  assert.ok(a.rumpf > a.kopf && a.kopf >= a.rute);
  for (const v of Object.values(ablauf(1))) assert.ok(Math.abs(v - 1) < 1e-9);
  for (const v of Object.values(zurueck(1))) assert.ok(Math.abs(v) < 1e-9);
  assert.equal(ablauf(.5, 'gleichmaessig'), .5);
  const p = pose('platz', ablauf(.85));
  assert.ok(Object.values(p.joints).every(j => Number.isFinite(j.x) && Number.isFinite(j.y)));
});

test('straffen rounds sharp inward corners, keeps convex ones and flat pads', () => {
  // square, clockwise on screen, with a notch pushed inwards on the top edge
  const pts = [[0, 0], [10, 0], [20, 12], [30, 0], [40, 0], [40, 40], [0, 40]].map(([x, y], i) => ({ p: { x, y }, flach: i === 5 }));
  const out = straffen(pts, 1);
  assert.ok(out[2].p.y < 6, 'notch pulled out');
  assert.deepEqual(out[5].p, pts[5].p, 'flat anchor stays');
  assert.deepEqual(out[6].p, pts[6].p, 'convex corner stays');
});
