import test from 'node:test';
import assert from 'node:assert/strict';
import { simulation } from '../src/animation/simulation.js';
import { aufnahme, nachrechnen, standbild, momentPose, MOMENTE, SCHRITT, MAX_SCHRITTE } from '../src/poses/momente.js';
import { PRESETS } from '../src/poses/presets.js';
import { JOINTS } from '../src/skeleton/stand.js';
import { lennyLayers } from '../src/render/lenny.js';

test('Momente: a recorded run replays to exactly the same pose', () => {
  for (const antrieb of ['kraft', 'kinematisch']) {
    const sim = aufnahme(simulation({ start: 'stand', antrieb }), antrieb);
    let p = sim.schritt(0);
    const plan = { 0: s => s.befehl('sitz'), 200: s => s.tempo('run', 3), 260: s => s.befehl('run'), 400: s => { s.automatik(true); s.fahrt(5); }, 520: s => s.befehl('platz') };
    for (let n = 0; n < 700; n++) { plan[n]?.(sim); p = sim.schritt(SCHRITT); }
    const r = sim.rezept();
    assert.equal(r.bei, 700);
    const nach = nachrechnen(JSON.parse(JSON.stringify(r))).get(700);
    for (const [k, q] of Object.entries(p.joints)) if (q && typeof q.x === 'number') {
      assert.ok(Math.abs(q.x - nach.joints[k].x) < 1e-9 && Math.abs(q.y - nach.joints[k].y) < 1e-9, `${antrieb} ${k}`);
    }
  }
});

test('Momente: a window of poses around the picture, still image at the stand withers', () => {
  const m = MOMENTE['galopp-gestreckt'];
  const posen = nachrechnen(m, m.bei - 5, m.bei + 5);
  assert.equal(posen.size, 11);
  const b = standbild(posen.get(m.bei), m);
  assert.ok(Math.abs(b.joints.withers.x - JOINTS.withers[0]) < 1e-9);
  assert.equal(b.render.mimik, 'freude');
  // the simulation itself is not touched by the still image
  assert.notEqual(posen.get(m.bei).joints.withers.x, b.joints.withers.x);
});

test('Momente: curated moments show what their text says', () => {
  for (const k of Object.keys(MOMENTE)) assert.ok(!(k in PRESETS), 'Name doppelt: ' + k);
  const luft = p => Object.values(p.welt.pfoten).every(f => !f.steht);
  assert.ok(luft(momentPose(MOMENTE['galopp-gestreckt'])), 'gestreckter Galopp: alle Pfoten in der Luft');
  assert.ok(luft(momentPose(MOMENTE['galopp-gesammelt'])), 'gesammelter Galopp: alle Pfoten in der Luft');
  const a = momentPose(MOMENTE.absprung).welt.pfoten;
  assert.ok(a.hindNear.steht && a.hindFar.steht && !a.frontNear.steht && !a.frontFar.steht, 'Absprung: hinten am Boden, vorn in der Luft');
  // gestreckt = paws far apart, gesammelt = paws under the body
  const spanne = p => p.joints.frontPaw.x - p.joints.hindPaw.x;
  assert.ok(spanne(momentPose(MOMENTE['galopp-gestreckt'])) > spanne(momentPose(MOMENTE['galopp-gesammelt'])) + 100);
});

test('Momente: head looks ahead in the gallop (blick reaches the Baukasten head)', () => {
  const { kopf } = lennyLayers(momentPose(MOMENTE['galopp-gesammelt']));
  assert.ok(kopf.blick > .5, 'blick ' + kopf.blick);
  assert.equal(kopf.mimik, 'freude');
});

test('Momente: broken or too long recipes are refused', () => {
  assert.throws(() => nachrechnen({ antrieb: 'kraft', ablauf: [[0, 'loesche']], bei: 10 }), /Unbekannter Schritt/);
  assert.throws(() => nachrechnen({ antrieb: 'kraft', ablauf: [], bei: MAX_SCHRITTE + 1 }), /zu spät/);
  assert.throws(() => nachrechnen({ antrieb: 'kraft', ablauf: [], bei: 1.5 }), /unvollständig/);
});
