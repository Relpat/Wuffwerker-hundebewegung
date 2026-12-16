import test from 'node:test';
import assert from 'node:assert/strict';
import { simulation } from '../src/animation/simulation.js';
import { wende } from '../src/animation/wende.js';
import { verhalten, kopfSenken, maulPunkt, nachEnergie } from '../src/animation/verhalten.js';
import { ball, BALL } from '../src/animation/ball.js';
import { pruefeGelenke } from '../src/skeleton/gelenke.js';
import { JOINTS } from '../src/skeleton/stand.js';

const DT = 1 / 120, BODEN = JOINTS.hindPaw[1];
const zufallVon = seed => () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };

test('Ball: flies, bounces, rolls out inside the field; ruhe() knows where', () => {
  const b = ball({ x: 1000, y: 200, feld: [400, 2600], boden: BODEN });
  b.werfen(3000, -2500);
  const vorher = b.ruhe();
  let t = 0;
  for (; t < 20 && b.zustand !== 'liegt'; t += DT) {
    b.schritt(DT);
    assert.ok(b.x >= 400 && b.x <= 2600 && b.y <= BODEN - b.r + 1e-9);
  }
  assert.equal(b.zustand, 'liegt');
  assert.ok(Math.abs(b.x - vorher) < 1e-6, `ruhe ${vorher} = ${b.x}`);
  // a hard throw is capped
  b.halten(1000, 200); b.werfen(1e5, 0);
  assert.ok(Math.hypot(b.vx, b.vy) <= BALL.vMax + 1e-6);
});

test('Kopf senken: mouth reaches the ball on the floor, paws stay, joints within limits', () => {
  const p = simulation().schritt(0);
  for (const a of [0, .25, .5, .75, 1]) {
    const q = kopfSenken(p, a), J = q.joints;
    assert.deepEqual(pruefeGelenke(J), [], `Gelenke bei ${a}`);
    for (const n of ['frontPaw', 'farFrontPaw', 'hindPaw', 'farHindPaw']) assert.ok(Math.hypot(J[n].x - p.joints[n].x, J[n].y - p.joints[n].y) < 1, `${n} bleibt bei ${a}`);
    for (const [u, v] of [['scapula', 'shoulder'], ['shoulder', 'elbow'], ['elbow', 'carpus'], ['occiput', 'nose'], ['neckMid', 'occiput']]) {
      const l0 = Math.hypot(p.joints[u].x - p.joints[v].x, p.joints[u].y - p.joints[v].y), l1 = Math.hypot(J[u].x - J[v].x, J[u].y - J[v].y);
      assert.ok(Math.abs(l0 - l1) < .5, `${u}–${v} gleich lang bei ${a}`);
    }
  }
  const m = maulPunkt(kopfSenken(p, 1).joints);
  assert.ok(m.y > BODEN - 2 * BALL.r && m.y < BODEN, `Maul ${m.y.toFixed(0)} auf Ballhöhe`);
});

/** One Lenny with brain and ball, like the page (world coordinates). */
function welt(seed, energie = .5, breite = 3000) {
  const sim = simulation({ antrieb: 'kraft' }), wd = wende(sim), feld = [-450, breite - 450];
  const hirn = verhalten(sim, wd, { feld, zufall: zufallVon(seed) });
  hirn.energie = energie;
  const b = ball({ x: 1600, feld: [-50, breite - 850], boden: BODEN });
  let p = sim.schritt(0), bild = wd.schritt(p, 0), out = hirn.schritt(bild, 0);
  const maul = (a = out.kopf) => {
    const J = kopfSenken(bild.pose, a).joints, m = maulPunkt(J);
    return [bild.P[0] + Math.cos(bild.h) * (m.x - J.withers.x), m.y];
  };
  const log = [];
  function schritt(n = 1) {
    for (let i = 0; i < n; i++) {
      p = sim.schritt(DT); bild = wd.schritt(p, DT);
      if (b.zustand !== 'hand') b.schritt(DT);
      out = hirn.schritt(bild, DT, { ballLiegt: b.zustand === 'liegt', ballX: b.amBoden ? b.x : null, hand: b.zustand === 'hand' ? { x: b.x, y: b.y } : null });
      if (out.ereignis === 'nehmen') log.push({ nehmen: maul(1)[0] - b.x, tempo: sim.tempoIst() });
      if (out.traegt) b.halten(...maul(), 'maul');
      if (out.ereignis === 'ablegen') b.loslassen();
      if (log.at(-1)?.zustand !== out.zustand) log.push({ zustand: out.zustand });
    }
  }
  return { sim, wd, hirn, b, schritt, log, feld, get bild() { return bild; } };
}

test('Verhalten: wanders on his own, sniffs or lies down, stays in the field', () => {
  for (const seed of [1, 7]) {
    const w = welt(seed);
    let min = Infinity, max = -Infinity;
    for (let i = 0; i < 70 * 120; i++) { w.schritt(); min = Math.min(min, w.bild.P[0]); max = Math.max(max, w.bild.P[0]); }
    const zustaende = new Set(w.log.map(l => l.zustand));
    assert.ok(zustaende.has('bummeln'), 'läuft herum');
    assert.ok(zustaende.has('schnuppern') || zustaende.has('liegen'), `schnuppert oder liegt: ${[...zustaende]}`);
    // the body (≈ 300 px behind, 250 px ahead of the withers) stays in view
    assert.ok(min > w.feld[0] + 250 && max < w.feld[1] - 250, `im Feld: ${min.toFixed(0)}…${max.toFixed(0)}`);
  }
});

test('Verhalten: only a keen Lenny fetches; he takes the ball at his mouth and brings it back', () => {
  for (const seed of [2, 3]) {
    const w = welt(seed);
    w.schritt(30 * 120);
    // a throw without waving: he does not care
    w.b.halten(w.bild.P[0] + 300, 150, 'hand');
    assert.equal(w.hirn.geworfen(1000, 1000), false);
    // waving in front of his face makes him keen
    for (let i = 0; i < 300 && !w.hirn.animiert; i++) { w.hirn.wedeln(12); w.schritt(); }
    assert.ok(w.hirn.animiert, 'animiert');
    w.schritt(120);
    // throw away from where he looks
    const werfer = w.b.x;
    w.b.werfen(Math.cos(w.bild.h) * 2200, -1800);
    const rest = w.b.ruhe();
    assert.ok(w.hirn.geworfen(rest, werfer));
    let t = 0;
    for (; t < 45 && w.hirn.zustand !== 'warten'; t += DT) w.schritt();
    assert.equal(w.hirn.zustand, 'warten', `bringt zurück: ${w.log.map(l => l.zustand || '').join(' ')}`);
    const nehmen = w.log.find(l => 'nehmen' in l).nehmen;
    assert.ok(Math.abs(nehmen) < 60, `Maul am Ball: ${nehmen.toFixed(0)} px`);
    w.schritt(3 * 120);
    assert.equal(w.b.zustand, 'liegt');
    assert.ok(Math.abs(w.b.x - werfer) < 400, `Ball beim Werfer: ${w.b.x.toFixed(0)} / ${werfer.toFixed(0)}`);
    assert.equal(w.sim.haltung, 'sitz');
  }
});

/** Wave, throw away from where he looks, run until he waits again (s). */
function holen(w) {
  for (let i = 0; i < 400 && !w.hirn.animiert; i++) { w.hirn.wedeln(12); w.schritt(); }
  w.schritt(120);
  const werfer = w.b.x;
  w.b.halten(w.bild.P[0] + Math.cos(w.bild.h) * 300, 150, 'hand');
  w.b.werfen(Math.cos(w.bild.h) * 2200, -1800);
  w.hirn.geworfen(w.b.ruhe(), werfer);
  let t = 0;
  for (; t < 60 && w.hirn.zustand !== 'warten'; t += DT) w.schritt();
  return t;
}

test('Energie: a lively Lenny fetches faster than a sluggish one, and turns faster', () => {
  assert.ok(nachEnergie(1).drehTempo > nachEnergie(0).drehTempo && nachEnergie(1).schwung > nachEnergie(0).schwung);
  for (const seed of [4, 5]) {
    const traege = welt(seed, 0), munter = welt(seed, 1);
    // same start for both (after 20 s of wandering they stand in different
    // places, may be asleep, and the throw may hit a wall: not an energy matter)
    traege.schritt(120); munter.schritt(120);
    const t0 = holen(traege), t1 = holen(munter);
    assert.ok(t0 < 60 && t1 < 60, `beide bringen zurück (${t0.toFixed(1)} / ${t1.toFixed(1)} s)`);
    assert.ok(t1 < t0, `munter schneller: ${t1.toFixed(1)} s < ${t0.toFixed(1)} s`);
    for (const w of [traege, munter]) { const n = w.log.find(l => 'nehmen' in l); assert.ok(Math.abs(n.nehmen) < 60, `Maul am Ball ${n.nehmen.toFixed(0)} px bei ${n.tempo.toFixed(1)} m/s`); }
  }
});

test('Wende: a faster turn (drehTempo) keeps the joints within their limits', () => {
  const sim = simulation({ antrieb: 'kraft' }), wd = wende(sim);
  wd.drehTempo = 1;
  let p = sim.schritt(0); wd.schritt(p, 0); wd.umdrehen();
  let t = 0, fehler = 0;
  for (; t < 10 && !(wd.phase === 'gerade' && t > 1); t += DT) { p = sim.schritt(DT); wd.schritt(p, DT); fehler += pruefeGelenke(p.joints).length; }
  assert.equal(fehler, 0);
  assert.ok(t < 3.5, `Wende in ${t.toFixed(1)} s`);
});

test('Antritt: chasing a far ball he speeds up in the turn and leaves it trotting', () => {
  for (const schnell of [false, true]) {
    const sim = simulation({ antrieb: 'kraft' }), wd = wende(sim);
    wd.drehTempo = .8;
    let p = sim.schritt(0); wd.schritt(p, 0); wd.umdrehen({ schnell });
    let t = 0, fehler = 0, v = 0, gang = null;
    for (; t < 10 && !(wd.phase === 'ausblenden'); t += DT) { p = sim.schritt(DT); wd.schritt(p, DT); fehler += pruefeGelenke(p.joints).length; v = sim.tempoIst(); gang = sim.befohlen; }
    assert.equal(fehler, 0, `Gelenke (schnell ${schnell})`);
    if (schnell) {
      assert.equal(gang, 'trot', 'verlässt die Wende im Trab');
      assert.ok(v > 1.4, `Tempo am Ende der Wende ${v.toFixed(2)} m/s`);
    } else assert.equal(gang, 'stand');
  }
});

for (const wurf of [1400, 1900, 2600]) test(`Antritt: a ball thrown behind him (${wurf} px/s) is fetched, quick turn when far`, () => {
  // a wandering Lenny with room behind him (the first such seed)
  let w;
  for (let seed = 1; seed < 40; seed++) {
    w = welt(seed, 1, 6000); w.schritt(15 * 120);
    for (let i = 0; i < 400 && !w.hirn.animiert; i++) { w.hirn.wedeln(12); w.schritt(); }
    w.schritt(120);
    const hinten = Math.cos(w.bild.h) > 0 ? w.bild.P[0] + 50 : 5150 - w.bild.P[0];
    if (w.wd.phase === 'gerade' && hinten > 3200) break;
  }
  const werfer = w.b.x, r = Math.cos(w.bild.h) > 0 ? 1 : -1;
  // thrown far behind him: he has to turn round
  w.b.halten(w.bild.P[0] - r * 150, 150, 'hand');
  w.b.werfen(-r * wurf, -1400);
  w.hirn.geworfen(w.b.ruhe(), werfer);
  let t = 0, trab = false;
  for (; t < 45 && w.hirn.zustand !== 'warten'; t += DT) { w.schritt(); if (w.wd.dreht && w.sim.befohlen === 'trot') trab = true; }
  if (wurf >= 1900) assert.ok(trab, 'trabt schon in der Wende');
  assert.equal(w.hirn.zustand, 'warten', `bringt zurück: ${w.log.map(l => l.zustand || '').join(' ')}`);
  const n = w.log.find(l => 'nehmen' in l);
  assert.ok(Math.abs(n.nehmen) < 60, `Maul am Ball ${n.nehmen.toFixed(0)} px`);
});
