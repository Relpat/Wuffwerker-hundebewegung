import test from 'node:test';
import assert from 'node:assert/strict';
import { simulation, BEINE } from '../src/animation/simulation.js';
import { wende, wegKurve, zuWelt, zuLokal, seitenTausch, SPUR, WENDE } from '../src/animation/wende.js';
import { pose3d, pfoteVon } from '../src/3d/skeleton3d.js';
import { pruefeGelenke } from '../src/skeleton/gelenke.js';
import { layers3d } from '../src/3d/render3d.js';

const DT = 1 / 120;

/** Runs „hin und her“ for `sek` seconds and calls `jeBild(bild, t)` per step. */
function lauf(antrieb, sek, jeBild, { gang = 'walk' } = {}) {
  const sim = simulation({ start: 'stand', antrieb });
  const w = wende(sim);
  let p = sim.schritt(0);
  w.schritt(p, 0);
  w.hinUndHer(true, gang);
  for (let i = 1; i <= sek * 120; i++) {
    p = sim.schritt(DT);
    jeBild(w.schritt(p, DT), i * DT, sim);
  }
}

test('Wende: path is continuous, half a turn moves Lenny SPUR towards the viewer and back to the same X', () => {
  const k = wegKurve({ s0: 100, X0: 100, Z0: 50 });
  const a = k.pos(100), e = k.pos(100 + WENDE.weg);
  assert.ok(Math.abs(e[0] - a[0]) < 1, 'gleiches X nach der halben Drehung');
  assert.ok(Math.abs(a[1] - e[1] - SPUR) < 1e-6 && SPUR > 200 && SPUR < 400);
  for (let s = 0; s < 100 + WENDE.weg + 100; s += 1) {
    const p = k.pos(s), q = k.pos(s + 1);
    assert.ok(Math.abs(Math.hypot(q[0] - p[0], q[1] - p[1]) - 1) < .02, `Weg ohne Sprung bei ${s}`);
  }
  assert.equal(k.h(0), 0);
  assert.ok(Math.abs(k.h(1e4) - Math.PI) < 1e-12);
});

test('Wende: zuWelt and zuLokal are inverse; heading π mirrors the body', () => {
  const w = [550, 233, 0], P = [1000, 40];
  for (const h of [0, .7, Math.PI / 2, Math.PI, 4]) {
    const q = [420, 470, -34], W = zuWelt(q, w, P, h), r = zuLokal(W, w, P, h);
    for (let i = 0; i < 3; i++) assert.ok(Math.abs(r[i] - q[i]) < 1e-9);
  }
  const W = zuWelt([650, 0, 0], w, P, Math.PI);
  assert.ok(Math.abs(W[0] - 900) < 1e-9 && Math.abs(W[2] - 40) < 1e-9, 'nach links: vorn ist −X');
});

test('Wende: „hin und her“ walks, stops, turns, walks back, twice in 32 s', () => {
  for (const antrieb of ['kraft', 'kinematisch']) {
    const folge = [];
    let letzte = null;
    lauf(antrieb, 32, b => {
      if (b.phase !== letzte) folge.push({ phase: b.phase, h: b.h, P: b.P });
      letzte = b.phase;
    });
    const wenden = folge.filter(f => f.phase === 'ausblenden');
    assert.ok(wenden.length >= 2, `${antrieb}: zwei Wenden (${folge.map(f => f.phase).join(' ')})`);
    assert.ok(Math.abs(wenden[0].h - Math.PI) < 1e-9 && Math.abs(wenden[1].h - 2 * Math.PI) < 1e-9, 'erst nach links, dann wieder nach rechts');
    // first turn towards the viewer (near lane), second one back to the far lane
    assert.ok(Math.abs(wenden[0].P[1] + SPUR / 2) < 1 && Math.abs(wenden[1].P[1] - SPUR / 2) < 1, `${antrieb}: Spuren`);
    // every turn starts from standing: the phase before the fade-in is the stop
    for (let i = 0; i < folge.length; i++) if (folge[i].phase === 'einblenden') assert.equal(folge[i - 1].phase, 'anhalten');
  }
});

test('Wende: standing paws keep their spot while the body turns above them', () => {
  for (const antrieb of ['kraft', 'kinematisch']) {
    let ikMax = 0, gedreht = 0, biegMax = 0;
    const zuvor = {}, eigen = {}, gesamt = {};
    lauf(antrieb, 13, b => {
      if (!b.dreh) { for (const k of BEINE) zuvor[k] = null; return; }
      gedreht = Math.max(gedreht, b.h);
      biegMax = Math.max(biegMax, Math.abs(b.dreh.seitbiegen));
      const sk = pose3d(b.pose3, b.dreh);
      for (const k of BEINE) {
        const f = b.pfoten[k], W = zuWelt(sk.pos[pfoteVon(k)], b.w, b.P, b.h);
        if (f.steht && b.dreh.ziele[k]) ikMax = Math.max(ikMax, Math.hypot(W[0] - f.W[0], W[2] - f.W[2]));
        if (f.steht && zuvor[k]) {
          gesamt[k] = (gesamt[k] || 0) + Math.hypot(W[0] - zuvor[k].W[0], W[2] - zuvor[k].W[2]);
          eigen[k] = (eigen[k] || 0) + Math.abs(b.pose.welt.pfoten[k].x - zuvor[k].x);
        }
        zuvor[k] = f.steht ? { W, x: b.pose.welt.pfoten[k].x } : null;
      }
    });
    assert.ok(gedreht >= Math.PI - 1e-9, `${antrieb}: Wende zu Ende`);
    assert.ok(ikMax < 3, `${antrieb}: Pfote liegt auf ihrem Fleck (${ikMax.toFixed(2)} px)`);
    assert.ok(biegMax <= WENDE.biegenMax + 1e-9);
    // a standing paw moves no more than the simulation moves it anyway
    // (rolling over the toes), plus a little drag on the outside of the turn
    for (const k of BEINE) assert.ok(gesamt[k] < eigen[k] + 25, `${antrieb} ${k}: ${gesamt[k].toFixed(0)} px, selbst ${eigen[k].toFixed(0)} px`);
  }
});

test('Wende: legs solved for the turn stay within their joint limits; 3D picture renders', () => {
  let n = 0;
  lauf('kraft', 10, b => {
    if (!b.dreh || b.pose3 === b.pose) return;
    const vorher = new Set(pruefeGelenke(b.pose.joints).map(f => f.gelenk + f.seite));
    const neu = pruefeGelenke(b.pose3.joints, { toleranz: 2 }).filter(f => !vorher.has(f.gelenk + f.seite));
    assert.deepEqual(neu, [], 'Gelenk außerhalb seiner Grenzen');
    if (n++ % 60 === 0) {
      const r = layers3d(b.pose3, { yaw: b.h * 180 / Math.PI, pitch: WENDE.pitch, cell: 5, dreh: b.dreh, kopf: 'comic', kopfMass: 1 });
      assert.ok(r.layers.length > 3 && r.layers.every(l => l.loops.every(lp => lp.every(([x, y]) => Number.isFinite(x) && Number.isFinite(y)))));
    }
  });
  assert.ok(n > 100);
});

test('Wende: 2D and 3D only blend while the heading is exactly left or right; withers move without jump', () => {
  let vorher = null;
  lauf('kraft', 14, b => {
    if (b.d3 > 0 && b.d3 < 1) assert.ok(Math.abs(Math.sin(b.h)) < 1e-9, `Überblenden bei h = ${b.h}`);
    if (vorher) assert.ok(Math.hypot(b.P[0] - vorher[0], b.P[1] - vorher[1]) < 6, 'Widerrist springt');
    vorher = b.P;
  });
});

test('Wende: a command during the turn waits for its end; mirrored picture swaps near and far legs', () => {
  const sim = simulation({ start: 'stand' });
  const w = wende(sim);
  let p = sim.schritt(0);
  w.schritt(p, 0);
  w.umdrehen();
  let b, gesehen = false;
  for (let i = 0; i < 120 * 8; i++) {
    p = sim.schritt(DT); b = w.schritt(p, DT);
    if (b.phase === 'dreht' && !gesehen) { w.befehl('sitz'); gesehen = true; assert.equal(sim.befohlen, 'walk'); }
  }
  assert.ok(gesehen);
  assert.equal(sim.befohlen, 'sitz', 'nach der Wende');
  assert.ok(b.gespiegelt);
  const t = seitenTausch(p);
  assert.deepEqual(t.joints.frontPaw, p.joints.farFrontPaw);
  assert.deepEqual(t.joints.farHindToe, p.joints.hindToe);
});
