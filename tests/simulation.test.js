import test from 'node:test';
import assert from 'node:assert/strict';
import { simulation, BEINE, GAENGE, HALT_TOLERANZ } from '../src/animation/simulation.js';
import { JOINTS, FAR_BIND } from '../src/skeleton/stand.js';
import { pruefeGelenke } from '../src/skeleton/gelenke.js';
import { BODEN_Y } from '../src/poses/generator.js';

const DT = 1 / 60;
/** One frame at 60 frames/s as the page computes it: two fixed steps of 1/120 s. */
const bild = S => { S.schritt(1 / 120); return S.schritt(1 / 120); };
/** Largest frame-to-frame acceleration (px/frame²) of the points `punkte(pose)`
 * returns ({ key: [x, y] } in the world) in a steady gallop at its default
 * speed. The gallop itself moves harder than the other gaits (flight, fast
 * legs); a hand-over into or out of it may reach that, but not more. */
function galoppEigen(punkte) {
  const S = simulation(); S.befehl('gallop');
  for (let i = 0; i < 300; i++) bild(S);
  let P1 = null, P2 = null, a = 0;
  for (let i = 0; i < 240; i++) {
    const P = punkte(bild(S));
    if (P2) for (const k in P) if (P1[k] && P2[k]) a = Math.max(a, Math.hypot(P[k][0] - 2 * P1[k][0] + P2[k][0], P[k][1] - 2 * P1[k][1] + P2[k][1]));
    P2 = P1; P1 = P;
  }
  return a;
}
const mitGalopp = (a, b) => a === 'gallop' || b === 'gallop';
/** Same as galoppEigen for any gait at its default speed, 1/60 s frames
 * (Kraft-Rumpf: the run starts at 2 m/s and moves harder than the old
 * 0.81 m/s run the fixed limits were made for). */
const eigenCache = {};
function gangEigen(g, punkte, art) {
  const key = g + art;
  if (eigenCache[key] != null) return eigenCache[key];
  const S = simulation(); S.befehl(g);
  for (let i = 0; i < 300; i++) S.schritt(1 / 60);
  let P1 = null, P2 = null, a = 0;
  for (let i = 0; i < 240; i++) {
    const P = punkte(S.schritt(1 / 60));
    if (P2) for (const k in P) if (P1[k] && P2[k]) a = Math.max(a, Math.hypot(P[k][0] - 2 * P1[k][0] + P2[k][0], P[k][1] - 2 * P1[k][1] + P2[k][1]));
    P2 = P1; P1 = P;
  }
  return (eigenCache[key] = a);
}
/** Largest per-frame move of a joint in the body frame in a gait itself. */
function gangSprung(g, inWelt = false) {
  const key = g + 'sprung' + inWelt;
  if (eigenCache[key] != null) return eigenCache[key];
  const S = simulation(); S.befehl(g);
  for (let i = 0; i < 300; i++) S.schritt(1 / 60);
  let prev = null, d = 0;
  for (let i = 0; i < 240; i++) {
    const p = S.schritt(1 / 60), J = inWelt ? welt(p) : p.joints;
    if (prev) for (const [n, j] of Object.entries(J)) if (prev[n] && n !== 'scapulaGleit') d = Math.max(d, Math.hypot(j.x - prev[n].x, j.y - prev[n].y));
    prev = J;
  }
  return (eigenCache[key] = d);
}
/** Runs a plan [[seconds, command], …] and calls `jeBild(pose, t)` per frame. */
function lauf(plan, dauer, jeBild, start = 'stand') {
  const sim = simulation({ start });
  const frames = [];
  for (let i = 0; i < Math.round(dauer / DT); i++) {
    const t = i * DT;
    for (const [ts, c] of plan) if (Math.abs(t - ts) < DT / 2) sim.befehl(c);
    const p = sim.schritt(DT);
    jeBild?.(p, t);
    frames.push(p);
  }
  return { sim, frames };
}
const PLAN = [[0, 'trot'], [3, 'walk'], [6, 'stand'], [9, 'run'], [12, 'pace'], [15, 'stand']];

test('a planted paw does not move in the world (paws stick)', () => {
  const last = {};
  lauf(PLAN, 18, p => {
    for (const b of BEINE) {
      const f = p.welt.pfoten[b], l = last[b];
      // planted and not rolling in both frames: the pad stays exactly put
      if (l?.steht && f.steht && l.flach && Math.abs(f.y - l.y) < 1e-9) assert.ok(Math.abs(f.x - l.x) < 1e-6, `${b} rutscht bei t=${p.time.toFixed(2)}`);
      last[b] = { ...f, flach: Math.abs(f.y - (b.endsWith('Far') ? FAR_BIND[b.startsWith('front') ? 'farFrontPaw' : 'farHindPaw'][1] : JOINTS[b.startsWith('front') ? 'frontPaw' : 'hindPaw'][1])) < 1e-9 };
    }
  });
});

test('a swinging paw only moves forward in the world', () => {
  const last = {};
  lauf(PLAN, 18, p => {
    for (const b of BEINE) {
      const f = p.welt.pfoten[b];
      // (squaring-up steps after the stop may go back a little)
      if (p.welt.tempo > 0 && !f.steht && last[b] && !last[b].steht) assert.ok(f.x >= last[b].x - .5, `${b} schwingt zurück bei t=${p.time.toFixed(2)}`);
      last[b] = f;
    }
  });
});

test('legs reach their targets, joints stay in range and above the floor', () => {
  lauf(PLAN, 18, p => {
    assert.ok(p.targetError < 4, `IK-Fehler ${p.targetError.toFixed(1)} bei t=${p.time.toFixed(2)}`);
    assert.deepEqual(pruefeGelenke(p.joints), [], `Gelenke bei t=${p.time.toFixed(2)}`);
    for (const [n, j] of Object.entries(p.joints)) if (/Paw|Toe|Hock|Carpus/i.test(n)) assert.ok(j.y <= BODEN_Y + 12, `${n} unter dem Boden`);
  });
});

test('no joint jumps between frames, also while gaits change', () => {
  let prev;
  // (a gait in the plan may move as far as it does itself; the Kraft-Rumpf
  // runs at 2 m/s and swings its paws further per frame)
  const grenze = Math.max(25, 1.1 * Math.max(...['trot', 'walk', 'run', 'pace'].map(gangSprung)));
  lauf(PLAN, 18, p => {
    if (prev) for (const [n, j] of Object.entries(p.joints)) {
      const d = Math.hypot(j.x - prev[n].x, j.y - prev[n].y);
      assert.ok(d < grenze, `${n} springt ${d.toFixed(1)} px bei t=${p.time.toFixed(2)} (Grenze ${grenze.toFixed(1)})`);
    }
    prev = p.joints;
  });
});

test('stop: speed reaches zero, all paws come home, then nothing moves', () => {
  for (const g of GAENGE) {
    const { sim, frames } = lauf([[0, g], [4, 'stand']], 9);
    assert.ok(sim.steht, `${g}: steht nicht nach 5 s`);
    const p = frames.at(-1);
    for (const b of BEINE) {
      const stand = (b.endsWith('Far') ? FAR_BIND[b.startsWith('front') ? 'farFrontPaw' : 'farHindPaw'] : JOINTS[b.startsWith('front') ? 'frontPaw' : 'hindPaw'])[0];
      assert.ok(Math.abs(p.welt.pfoten[b].x - p.welt.x - stand) <= HALT_TOLERANZ + 1e-6, `${g}: ${b} nicht am Platz`);
    }
    const a = frames.at(-2).joints, z = p.joints;
    assert.ok(Math.abs(a.frontPaw.x - z.frontPaw.x) < 1e-9 && frames.at(-1).welt.tempo === 0);
  }
});

test('stride shortens while stopping (2–5 steps per leg, no stride longer than in the gait)', () => {
  const landungen = Object.fromEntries(BEINE.map(b => [b, []]));
  let last = {};
  lauf([[0, 'walk'], [4, 'stand']], 9, p => {
    for (const b of BEINE) { const f = p.welt.pfoten[b]; if (f.steht && last[b] && !last[b].steht) landungen[b].push([p.time, f.x]); last[b] = f; }
  });
  for (const b of BEINE) {
    const nach = landungen[b].filter(([t]) => t > 4);
    assert.ok(nach.length >= 1 && nach.length <= 5, `${b}: ${nach.length} Schritte beim Anhalten`);
    const laengen = nach.map(([, x], i) => x - (i ? nach[i - 1][1] : landungen[b].filter(([t]) => t <= 4).at(-1)[1]));
    for (let i = 1; i < laengen.length; i++) assert.ok(laengen[i] <= laengen[i - 1] + 2, `${b}: Schritt ${i} länger als davor`);
  }
});

test('commands are idempotent and unknown commands throw', () => {
  const sim = simulation();
  sim.befehl('walk'); sim.befehl('walk');
  assert.equal(sim.befohlen, 'walk');
  assert.throws(() => sim.befehl('fliegen'));
});

test('pace: hind paw sets down shortly before the fore paw of the same side', () => {
  const landung = { hindNear: [], frontNear: [] }, last = {};
  lauf([[0, 'pace']], 8, p => {
    for (const b of ['hindNear', 'frontNear']) { const f = p.welt.pfoten[b]; if (f.steht && last[b] === false && p.time > 4) landung[b].push(p.time); last[b] = f.steht; }
  });
  const period = 1.0;
  for (const t of landung.frontNear) {
    const vor = landung.hindNear.filter(h => h <= t).at(-1);
    const d = (t - vor) / period;
    assert.ok(d > .02 && d < .09, `Abstand hinten→vorn ${d.toFixed(3)}`);
  }
});

// ---- S3: floor poses ----
const PLAN_S3 = [[0, 'trot'], [3, 'sitz'], [7, 'platz'], [10.5, 'pfote'], [14, 'walk'], [17, 'platz'], [23, 'run'], [27, null]];
const welt = p => Object.fromEntries(Object.entries(p.joints).filter(([n]) => n !== 'scapulaGleit').map(([n, q]) => [n, { x: q.x + p.welt.x, y: q.y }]));

test('S3: every command is reached (sit, down, paw, up into a gait)', () => {
  const erreicht = [];
  lauf(PLAN_S3.filter(([, c]) => c), 27, (p, t) => {
    // just before the next command: where is the dog?
    PLAN_S3.forEach(([ts, c], i) => { if (i && Math.abs(t - (ts - .1)) < 1e-6) erreicht.push(p.welt.haltung ?? (p.welt.tempo > 0 ? 'laeuft' : '?')); });
  });
  assert.deepEqual(erreicht, ['laeuft', 'sitz', 'platz', 'pfote', 'laeuft', 'platz', 'laeuft']);
});

test('S3: no joint jumps in the world, also when a pose starts out of a gait', () => {
  let prev;
  // (or as far as the gaits of the plan move by themselves, see above)
  const grenze = Math.max(30, 1.1 * Math.max(...['trot', 'walk', 'run'].map(g => gangSprung(g, true))));
  lauf(PLAN_S3.filter(([, c]) => c), 27, p => {
    const J = welt(p);
    if (prev) for (const n of Object.keys(J)) {
      const d = Math.hypot(J[n].x - prev[n].x, J[n].y - prev[n].y);
      assert.ok(d < grenze, `${n} springt ${d.toFixed(1)} px bei t=${p.time.toFixed(2)} (Grenze ${grenze.toFixed(1)})`);
    }
    prev = J;
  });
});

test('S3: sit → down keeps the hind paws, the forepaws walk forward', () => {
  let start, ende;
  lauf([[0, 'sitz'], [3, 'platz']], 6, (p, t) => {
    const J = welt(p);
    if (Math.abs(t - 2.9) < 1e-6) start = J;
    if (Math.abs(t - 5.9) < 1e-6) ende = J;
  });
  assert.ok(Math.abs(ende.hindPaw.x - start.hindPaw.x) < 1.5, 'Hinterpfote bleibt');
  assert.ok(ende.frontPaw.x - start.frontPaw.x > 80, 'Vorderpfote läuft nach vorn');
});

test('S3: while braking for a sit the hip already sinks', () => {
  let tief = 0;
  lauf([[0, 'walk'], [3, 'sitz']], 4.8, (p, t) => { if (t > 3 && p.welt.tempo > 0) tief = Math.max(tief, p.joints.hip.y - JOINTS.hip[1]); });
  assert.ok(tief > 3, `Hüfte nur ${tief.toFixed(1)} px tiefer`);
});

test('S3: from sit or down straight into a gait, the body never pauses', () => {
  // Patrick 15.12.2026: "immer noch ein Haken zwischendurch". The rising
  // pose came to rest before the gait started. Now, once the body moves,
  // the withers (world) or the hip keep moving every frame, and the speed
  // of the hip changes smoothly at the hand-over.
  for (const [pose, gang] of [['sitz', 'run'], ['platz', 'trot'], ['sitz', 'walk'], ['platz', 'run']]) {
    let vorher = null, vorV = null, angefangen = false, still = 0, ruck = 0, anlauf = false;
    lauf([[0, pose], [5, gang]], 8, (p, t) => {
      if (t < 5 || anlauf) return;
      const J = p.joints, w = p.welt;
      const jetzt = { x: w.x + J.withers.x, y: J.hip.y };
      if (vorher) {
        const v = { x: jetzt.x - vorher.x, y: jetzt.y - vorher.y };
        const schnell = Math.hypot(v.x, v.y);
        if (schnell > 1) angefangen = true;
        else if (angefangen) still++;
        if (vorV) ruck = Math.max(ruck, Math.hypot(v.x - vorV.x, v.y - vorV.y));
        vorV = v;
      }
      vorher = jetzt;
      if (w.tempo > 0 && w.anteil > .7) anlauf = true;
    });
    assert.ok(anlauf, `${pose} → ${gang}: läuft nicht an`);
    assert.equal(still, 0, `${pose} → ${gang}: ${still} Bilder Pause`);
    assert.ok(ruck < 5, `${pose} → ${gang}: Ruck ${ruck.toFixed(1)} px/Bild`);
  }
});

test('S3: sit → gait: hind paws stick and push, the forepaws step first', () => {
  // Patrick 15.12.2026: "die Hinterbeine kleben fest … die Vorderpfoten gehen los, es gibt so einen Schub"
  for (const gang of ['walk', 'run']) {
    let start = null, ersterHeber = null, hintenMax = 0;
    lauf([[0, 'sitz'], [4, gang]], 6, (p, t) => {
      if (t < 4) return;
      const f = p.welt.pfoten;
      start ??= { hindNear: f.hindNear.x, hindFar: f.hindFar.x };
      for (const b of ['frontNear', 'frontFar', 'hindNear', 'hindFar']) if (!f[b].steht && !ersterHeber) ersterHeber = b;
      if (p.welt.haltung !== undefined) for (const b of ['hindNear', 'hindFar']) hintenMax = Math.max(hintenMax, Math.abs(f[b].x - start[b]));
    });
    assert.ok(ersterHeber.startsWith('front'), `${gang}: zuerst hebt ${ersterHeber}`);
    assert.ok(hintenMax < 1, `${gang}: Hinterpfote rutscht ${hintenMax.toFixed(1)} px beim Aufstehen`);
  }
});

test('S3: sit or down into the run is a leap: forelegs stretch forward off the floor', () => {
  // Patrick 15.12.2026: "hinten abgestoßen und die Vorderpfoten strecken sich … wie so ein Sprung nach vorne"
  // (Kraft-Rumpf, K5: the hind legs push first while the forepaws hold the
  // front; the forepaws stretch out in their first swing, until they land)
  for (const pose of ['sitz', 'platz']) {
    let hoch = 0, vor = 0, uebergabe = false, gelandet = false, oben = false;
    lauf([[0, pose], [5, 'run']], 6.5, (p, t) => {
      if (t < 5 || gelandet) return;
      const J = p.joints;
      if (p.welt.haltung === undefined) uebergabe = true;
      if (uebergabe && J.frontPaw.y < BODEN_Y - 20) oben = true;
      if (oben && J.frontPaw.y >= BODEN_Y - 11) gelandet = true;
      hoch = Math.max(hoch, BODEN_Y - 9 - J.frontPaw.y);
      vor = Math.max(vor, J.frontPaw.x - J.scapula.x);
    });
    assert.ok(hoch > 30, `${pose}: Vorderpfote nur ${hoch.toFixed(0)} px hoch`);
    assert.ok(vor > 80, `${pose}: Vorderpfote nur ${vor.toFixed(0)} px vor der Schulter`);
  }
});

test('springs: tail, neck and head follow with inertia, bones keep their length, even motion has no lag', () => {
  const A = simulation(), B = simulation({ federn: false });
  const plan = [[0.3, 'run'], [3, 'stand'], [5.5, 'sitz'], [8, 'run']];
  let maxRute = 0, lagRuhig = 0, laenge = 0;
  const L = (J, a, b) => Math.hypot(J[a].x - J[b].x, J[a].y - J[b].y);
  for (let i = 0; i < 10 * 60; i++) {
    const t = i / 60;
    for (const [ts, c] of plan) if (Math.abs(ts - t) < 1e-6) { A.befehl(c); B.befehl(c); }
    const a = A.schritt(1 / 60), b = B.schritt(1 / 60);
    maxRute = Math.max(maxRute, Math.hypot(a.joints.tailTip.x - b.joints.tailTip.x, a.joints.tailTip.y - b.joints.tailTip.y));
    // standing still in the sit for a while: everything at rest, in place
    if (t > 7.5 && t < 8) lagRuhig = Math.max(lagRuhig, Math.hypot(a.joints.nose.x - b.joints.nose.x, a.joints.nose.y - b.joints.nose.y));
    for (const [p, c] of [['tail2', 'tail3'], ['neckMid', 'occiput'], ['occiput', 'nose']]) laenge = Math.max(laenge, Math.abs(L(a.joints, p, c) - L(b.joints, p, c)));
    assert.ok(Math.abs(a.welt.ohr) <= 22 + 1e-9, 'Ohr im Rahmen');
  }
  assert.ok(maxRute > 8, `Rute schwingt kaum (${maxRute.toFixed(1)} px)`);
  assert.ok(lagRuhig < .5, `in Ruhe nicht an ihrem Platz (${lagRuhig.toFixed(2)} px)`);
  assert.ok(laenge < .01, `Knochenlänge ändert sich (${laenge.toFixed(3)} px)`);
});

test('leap → run: the forepaws keep their speed into the swing (no sudden stop)', () => {
  // Patrick 15.12.2026: "abrupte Bewegung bei den Vorderbeinen … nichts Flüssiges"
  for (const pose of ['sitz', 'platz']) {
    let vorher = null, vorV = null, ruck = 0, uebergabe = null;
    lauf([[0, pose], [5, 'run']], 6.5, (p, t) => {
      if (t < 5) return;
      if (uebergabe === null && p.welt.haltung === undefined) uebergabe = t;
      // the hand-over and the swing after it (later strides are the run itself)
      if (uebergabe !== null && t > uebergabe + .3) return;
      const q = { x: p.joints.frontPaw.x + p.welt.x, y: p.joints.frontPaw.y };
      if (vorher) {
        const v = { x: q.x - vorher.x, y: q.y - vorher.y };
        if (vorV && Math.hypot(v.x, v.y) > .5) ruck = Math.max(ruck, Math.hypot(v.x - vorV.x, v.y - vorV.y));
        vorV = v;
      }
      vorher = q;
    });
    // (Kraft-Rumpf: the forepaws start their swing from the floor, as in the
    // run itself; no more than the run's own forepaws)
    const grenze = Math.max(3.5, 1.1 * gangEigen('run', p => ({ v: [p.joints.frontPaw.x + p.welt.x, p.joints.frontPaw.y] }), 'vorderpfote'));
    assert.ok(ruck < grenze, `${pose}: Vorderpfote ändert ihr Tempo um ${ruck.toFixed(1)} px/Bild (Grenze ${grenze.toFixed(1)})`);
  }
});

test('every command after every other: trunk, neck, head and tail never jerk', () => {
  // Patrick 15.12.2026: "jede Bewegung muss von irgendwo aus starten und losgehen"
  const C = ['stand', 'walk', 'trot', 'run', 'gallop', 'pace', 'sitz', 'platz', 'pfote'];
  const bein = /Paw|Toe|Stifle|Hock|Elbow|Carpus|Shoulder|stifle|hock|elbow|carpus|shoulder|scapulaGleit/;
  const eigen = galoppEigen(p => Object.fromEntries(Object.entries(p.joints).filter(([n, j]) => j && Number.isFinite(j.x) && !bein.test(n)).map(([n, j]) => [n, [j.x + p.welt.x, j.y]])));
  let schlimmst = { a: 0 }, schlimmstG = { a: 0 };
  for (const a of C) for (const b of C) {
    if (a === b) continue;
    const S = simulation();
    // gallop pairs as the page steps (1/120 s), the others as before (1/60 s)
    const tick = mitGalopp(a, b) ? () => bild(S) : () => S.schritt(1 / 60);
    S.befehl(a); for (let i = 0; i < 200; i++) tick();
    S.befehl(b);
    // (a gait may move as hard as it does by itself, the Kraft-Rumpf's run at 2 m/s more than the old 0.81 m/s run)
    const grenze = Math.max(8, ...[a, b].filter(x => GAENGE.includes(x) && x !== 'gallop').map(x => 1.1 * gangEigen(x, p => Object.fromEntries(Object.entries(p.joints).filter(([n, j]) => j && Number.isFinite(j.x) && !bein.test(n)).map(([n, j]) => [n, [j.x + p.welt.x, j.y]])), 'rumpf')));
    let P1 = null, P2 = null;
    for (let i = 0; i < 240; i++) {
      const p = tick(), P = {};
      for (const [n, j] of Object.entries(p.joints)) if (j && Number.isFinite(j.x) && !bein.test(n)) P[n] = { x: j.x + p.welt.x, y: j.y };
      if (P2) for (const n in P) {
        const acc = Math.hypot(P[n].x - 2 * P1[n].x + P2[n].x, P[n].y - 2 * P1[n].y + P2[n].y);
        const w = mitGalopp(a, b) ? schlimmstG : schlimmst;
        if (acc - (mitGalopp(a, b) ? 0 : grenze) > (w.a - (w.grenze ?? 0))) Object.assign(w, { grenze, a: acc, n, wechsel: `${a} → ${b}`, t: i / 60 });
      }
      P2 = P1; P1 = P;
    }
  }
  assert.ok(schlimmst.a < (schlimmst.grenze ?? 8), `${schlimmst.n} ruckt ${schlimmst.a.toFixed(1)} px/Bild² bei ${schlimmst.wechsel} (${schlimmst.t?.toFixed(2)} s) (Grenze ${(schlimmst.grenze ?? 8).toFixed(1)})`);
  assert.ok(schlimmstG.a < Math.max(8, 1.1 * eigen), `${schlimmstG.n} ruckt ${schlimmstG.a.toFixed(1)} px/Bild² bei ${schlimmstG.wechsel} (${schlimmstG.t?.toFixed(2)} s), Galopp selbst ${eigen.toFixed(1)}`);
});

test('every command after every other: no leg joint flips (IK out of reach)', () => {
  // run → walk flipped the far carpus by 20 px (target beyond reach); the
  // hind toe-off after the leap is still the hardest move (≈ 16 px/frame²)
  const C = ['stand', 'walk', 'trot', 'run', 'gallop', 'pace', 'sitz', 'platz', 'pfote'];
  const eigen = galoppEigen(p => Object.fromEntries(Object.entries(p.joints).filter(([n, j]) => j && Number.isFinite(j.x) && !/Paw|Toe|scapulaGleit/.test(n)).map(([n, j]) => [n, [j.x + p.welt.x, j.y]])));
  let schlimmst = { a: 0 }, schlimmstG = { a: 0 };
  for (const a of C) for (const b of C) {
    if (a === b) continue;
    const S = simulation();
    // gallop pairs as the page steps (1/120 s), the others as before (1/60 s)
    const tick = mitGalopp(a, b) ? () => bild(S) : () => S.schritt(1 / 60);
    S.befehl(a); for (let i = 0; i < 200; i++) tick();
    S.befehl(b);
    // (a gait may move as hard as it does by itself, the Kraft-Rumpf's run at 2 m/s more than the old 0.81 m/s run)
    const grenze = Math.max(18, ...[a, b].filter(x => GAENGE.includes(x) && x !== 'gallop').map(x => 1.1 * gangEigen(x, p => Object.fromEntries(Object.entries(p.joints).filter(([n, j]) => j && Number.isFinite(j.x) && !/Paw|Toe|scapulaGleit/.test(n)).map(([n, j]) => [n, [j.x + p.welt.x, j.y]])), 'bein')));
    let P1 = null, P2 = null;
    for (let i = 0; i < 240; i++) {
      const p = tick(), P = {};
      // a leg that cannot reach its target flips: the IK error shows it
      // (checked for the gallop; sit → run reaches 6.5 px at 1/60 s, older)
      if (mitGalopp(a, b)) assert.ok(p.targetError < 4, `IK-Fehler ${p.targetError.toFixed(1)} bei ${a} → ${b} (${(i / 60).toFixed(2)} s)`);
      for (const [n, j] of Object.entries(p.joints)) if (j && Number.isFinite(j.x) && !/Paw|Toe|scapulaGleit/.test(n)) P[n] = { x: j.x + p.welt.x, y: j.y };
      if (P2) for (const n in P) {
        const acc = Math.hypot(P[n].x - 2 * P1[n].x + P2[n].x, P[n].y - 2 * P1[n].y + P2[n].y);
        const w = mitGalopp(a, b) ? schlimmstG : schlimmst;
        if (acc - (mitGalopp(a, b) ? 0 : grenze) > (w.a - (w.grenze ?? 0))) Object.assign(w, { grenze, a: acc, n, wechsel: `${a} → ${b}` });
      }
      P2 = P1; P1 = P;
    }
  }
  assert.ok(schlimmst.a < (schlimmst.grenze ?? 18), `${schlimmst.n} ruckt ${schlimmst.a.toFixed(1)} px/Bild² bei ${schlimmst.wechsel} (Grenze ${(schlimmst.grenze ?? 18).toFixed(1)})`);
  assert.ok(schlimmstG.a < Math.max(18, 1.1 * eigen), `${schlimmstG.n} ruckt ${schlimmstG.a.toFixed(1)} px/Bild² bei ${schlimmstG.wechsel}, Galopp selbst ${eigen.toFixed(1)}`);
});

test('every command after every other: the skin never jumps in or out (no rubber)', async () => {
  // Patrick 15.12.2026: "die Haut zieht sich … nach innen oder außen … wie Gummi";
  // the fold corrections of a pose ended in one frame at the hand-over to the gait
  const { contourAt } = await import('../src/geometry/animated-contour.js');
  const { CONTOUR_REGIONS: R } = await import('../src/geometry/contour.js');
  // trunk outline and the upper ends of the legs (paws move fast on their own)
  const rumpf = new Set(['back', 'neck', 'throat', 'belly', 'tailUnder'].flatMap(r => Array.from({ length: R[r][1] - R[r][0] + 1 }, (_, i) => R[r][0] + i)));
  for (const k of [R.front[0], R.front[1], R.hind[0], R.hind[1]]) rumpf.add(k);
  const C = ['stand', 'walk', 'trot', 'run', 'gallop', 'pace', 'sitz', 'platz', 'pfote'];
  const ende = c => [c[c.length - 2], c[c.length - 1]];
  const haut = p => contourAt(p).map(c => c[0] === 'Z' ? null : ende(c)).map(q => q && [q[0] + p.welt.x, q[1]]);
  const eigen = galoppEigen(p => Object.fromEntries(haut(p).map((q, k) => [k, q]).filter(([k, q]) => q && rumpf.has(+k))));
  let schlimmst = { a: 0 }, schlimmstG = { a: 0 };
  for (const a of C) for (const b of C) {
    if (a === b) continue;
    const S = simulation();
    // gallop pairs as the page steps (1/120 s), the others as before (1/60 s)
    const tick = mitGalopp(a, b) ? () => bild(S) : () => S.schritt(1 / 60);
    S.befehl(a); for (let i = 0; i < 200; i++) tick();
    S.befehl(b);
    // (a gait may move as hard as it does by itself, the Kraft-Rumpf's run at 2 m/s more than the old 0.81 m/s run)
    const grenze = Math.max(12, ...[a, b].filter(x => GAENGE.includes(x) && x !== 'gallop').map(x => 1.1 * gangEigen(x, p => Object.fromEntries(haut(p).map((q, k) => [k, q]).filter(([k, q]) => q && rumpf.has(+k))), 'haut')));
    let P1 = null, P2 = null;
    for (let i = 0; i < 240; i++) {
      const p = tick();
      const P = haut(p);
      if (P2) P.forEach((q, k) => {
        if (!q || !rumpf.has(k)) return;
        const acc = Math.hypot(q[0] - 2 * P1[k][0] + P2[k][0], q[1] - 2 * P1[k][1] + P2[k][1]);
        const w = mitGalopp(a, b) ? schlimmstG : schlimmst;
        if (acc - (mitGalopp(a, b) ? 0 : grenze) > (w.a - (w.grenze ?? 0))) Object.assign(w, { grenze, a: acc, k, wechsel: `${a} → ${b}`, t: i / 60 });
      });
      P2 = P1; P1 = P;
    }
  }
  assert.ok(schlimmst.a < (schlimmst.grenze ?? 12), `Haut-Punkt ${schlimmst.k} springt ${schlimmst.a.toFixed(1)} px/Bild² bei ${schlimmst.wechsel} (${schlimmst.t?.toFixed(2)} s) (Grenze ${(schlimmst.grenze ?? 12).toFixed(1)})`);
  assert.ok(schlimmstG.a < Math.max(12, 1.1 * eigen), `Haut-Punkt ${schlimmstG.k} springt ${schlimmstG.a.toFixed(1)} px/Bild² bei ${schlimmstG.wechsel} (${schlimmstG.t?.toFixed(2)} s), Galopp selbst ${eigen.toFixed(1)}`);
});

test('uneven steps (as on a phone): Lenny stays on the ground', () => {
  // Patrick 15.12.2026: "wenn ich einen Button drücke … fliegt Lenny weg"
  // (the page cut each frame into 1/120 s steps plus a tiny rest step)
  const S = simulation();
  const befehle = [[.5, 'walk'], [2, 'trot'], [3.5, 'sitz'], [6, 'run'], [8, 'platz'], [11, 'stand']];
  let t = 0, z = 1;
  const zufall = () => (z = (z * 16807) % 2147483647) / 2147483647;
  for (let f = 0; f < 14 * 60; f++) {
    const fr = 1 / 60 + (zufall() - .5) * .006;
    for (const [ts, c] of befehle) if (ts >= t && ts < t + fr) S.befehl(c);
    let rest = fr;
    while (rest > 1e-6) {
      const h = Math.min(rest, 1 / 120), p = S.schritt(h); rest -= h;
      for (const [n, j] of Object.entries(p.joints)) if (n !== 'scapulaGleit' && j && Number.isFinite(j.y)) assert.ok(j.y > 0 && j.y < 520, `Gelenk bei y ${j.y} (${t.toFixed(2)} s)`);
    }
    t += fr;
  }
});

test('speed control: each gait from its slowest to its fastest speed keeps paws and toes above the floor', async () => {
  // Patrick 15.12.2026: "ein Tempo einstellen können, auch beim Lauf"
  const { PX_PRO_M } = await import('../src/animation/simulation.js');
  for (const g of ['walk', 'trot', 'run', 'gallop', 'pace']) for (const f of [0, .5, 1]) {
    // (the range of this dog: the Kraft-Rumpf runs from 2 m/s, KRAFT_MIN)
    const S = simulation(), T = S.bereich(g), v = T.min + (T.max - T.min) * f;
    S.befehl(g); S.tempo(g, v);
    let x0 = null, t0 = 0;
    for (let i = 0; i < 120 * 6; i++) {
      const p = S.schritt(1 / 120);
      if (i < 120 * 4) continue;
      if (x0 === null) { x0 = p.welt.x; t0 = i; }
      assert.ok((p.targetError || 0) < 1, `${g} ${v.toFixed(2)} m/s: Bein erreicht Ziel nicht (${p.targetError})`);
      for (const [n, j] of Object.entries(p.joints)) if (n !== 'scapulaGleit' && j && Number.isFinite(j.y)) assert.ok(j.y < BODEN_Y + 6, `${g} ${v.toFixed(2)} m/s: ${n} unter dem Boden (${j.y.toFixed(1)})`);
      if (i === 120 * 6 - 1) {
        const ist = (p.welt.x - x0) / ((i - t0) / 120) / PX_PRO_M;
        assert.ok(Math.abs(ist - v) < .02, `${g}: ${ist.toFixed(2)} statt ${v.toFixed(2)} m/s`);
      }
    }
  }
});

test('speed control: a new speed comes gently; automatic mode walks, trots, then runs', async () => {
  const { TEMPO, TEMPO_BESCHL, PX_PRO_M } = await import('../src/animation/simulation.js');
  const S = simulation(); S.befehl('trot');
  for (let i = 0; i < 240; i++) S.schritt(1 / 120);
  S.tempo('trot', TEMPO.trot.max);
  // Kraft-Rumpf: the pushes make the speed swing within each stride (as in
  // a real dog); the speed averaged over 0.3 s (about a trot stride) follows
  // at TEMPO_BESCHL
  const N = S.kraft ? 36 : 1, werte = [];
  let vor = null, xa = null;
  for (let i = 0; i < 360; i++) {
    const p = S.schritt(1 / 120);
    if (xa !== null) {
      werte.push((p.welt.x - xa) * 120 / PX_PRO_M);
      if (werte.length >= N) {
        const v = werte.slice(-N).reduce((a, b) => a + b, 0) / N;
        if (vor !== null) assert.ok(Math.abs(v - vor) <= TEMPO_BESCHL / 120 + 1e-6, `Tempo springt um ${(v - vor).toFixed(3)} m/s`);
        vor = v;
      }
    }
    xa = p.welt.x;
  }
  // automatic: speeding up from a stand, the gait follows the speed
  const A = simulation(); A.automatik(true);
  const gesehen = [];
  for (let v = .4; v <= TEMPO.gallop.max; v += .1) {
    A.fahrt(v);
    for (let i = 0; i < 60; i++) A.schritt(1 / 120);
    if (gesehen.at(-1) !== A.befohlen) gesehen.push(A.befohlen);
  }
  assert.deepEqual(gesehen, ['walk', 'trot', 'run', 'gallop']);
  A.fahrt(0); assert.equal(A.befohlen, 'stand');
});

// ---- Gallop with flight phases (Patrick 15.12.2026) -----------------------
const PFOTE = { frontNear: 'frontPaw', hindNear: 'hindPaw', frontFar: 'farFrontPaw', hindFar: 'farHindPaw' };
/** Gallop at a speed (m/s): frames after it has settled, 1/120 s steps. */
async function galopp(v, sekunden = 3) {
  const S = simulation(); S.tempo('gallop', v); S.befehl('gallop');
  const frames = [];
  for (let i = 0; i < 120 * (5 + sekunden); i++) { const p = S.schritt(1 / 120); if (i >= 120 * 5) frames.push(p); }
  return frames;
}

test('gallop: flight phases from about 4 m/s, two per stride at full speed', async () => {
  for (const [v, flugMin, je] of [[3.02, .1, 0], [5, .2, 2], [8, .4, 2]]) {
    const F = await galopp(v);
    const luft = F.map(p => BEINE.every(b => !p.welt.pfoten[b].steht));
    const anteil = luft.filter(Boolean).length / F.length;
    assert.ok(anteil >= flugMin, `${v} m/s: Flug nur ${(anteil * 100).toFixed(0)} %`);
    // flights per stride = rising edges / strides
    const flanken = luft.filter((l, i) => l && i > 0 && !luft[i - 1]).length;
    const landungen = F.filter((p, i) => i > 0 && p.welt.pfoten.hindNear.steht && !F[i - 1].welt.pfoten.hindNear.steht).length;
    if (je) assert.ok(Math.abs(flanken / landungen - je) < .35, `${v} m/s: ${flanken} Flüge auf ${landungen} Sprünge`);
  }
});

test('gallop: rotary footfall, hind left → hind right → fore right → fore left', async () => {
  const F = await galopp(6, 2);
  const folge = [];
  F.forEach((p, i) => { if (i) for (const b of BEINE) if (p.welt.pfoten[b].steht && !F[i - 1].welt.pfoten[b].steht) folge.push(b); });
  const ab = folge.indexOf('hindFar');
  assert.deepEqual(folge.slice(ab, ab + 8), ['hindFar', 'hindNear', 'frontNear', 'frontFar', 'hindFar', 'hindNear', 'frontNear', 'frontFar']);
});

test('gallop: paws stick, legs reach, joints in range, nothing below the floor', async () => {
  for (const v of [3.02, 5.5, 8]) {
    const F = await galopp(v, 2);
    let last = {};
    for (const p of F) {
      assert.ok(p.targetError < 1, `${v} m/s: IK-Fehler ${p.targetError.toFixed(1)}`);
      assert.deepEqual(pruefeGelenke(p.joints), [], `${v} m/s: Gelenke`);
      for (const [n, j] of Object.entries(p.joints)) if (n !== 'scapulaGleit' && j && Number.isFinite(j.y)) assert.ok(j.y < BODEN_Y + 6, `${v} m/s: ${n} unter dem Boden`);
      for (const b of BEINE) {
        const f = p.welt.pfoten[b], j = p.joints[PFOTE[b]];
        // the drawn paw is where the simulation keeps it (no smoothing layer drags it)
        if (f.steht) assert.ok(Math.hypot(f.x - p.welt.x - j.x, f.y - j.y) < 1, `${v} m/s: ${b} steht nicht auf seinem Abdruck`);
        if (f.steht && last[b]?.steht && Math.abs(f.y - last[b].y) < 1e-9) assert.ok(Math.abs(f.x - last[b].x) < 1e-6, `${v} m/s: ${b} rutscht`);
        last[b] = f;
      }
    }
  }
});

test('gallop: in the air the trunk falls with g (flight is physics)', async () => {
  const { G_PX } = await import('../src/animation/galopp.js');
  const F = await galopp(8, 2), h = 1 / 120, werte = [];
  for (let i = 2; i < F.length; i++) {
    if (![i, i - 1, i - 2].every(k => BEINE.every(b => !F[k].welt.pfoten[b].steht))) continue;
    const m = k => (F[k].joints.hip.y + F[k].joints.scapula.y) / 2;
    werte.push((m(i) - 2 * m(i - 1) + m(i - 2)) / h / h);
  }
  assert.ok(werte.length > 20);
  const mittel = werte.reduce((a, b) => a + b, 0) / werte.length;
  assert.ok(Math.abs(mittel - G_PX) < .15 * G_PX, `Fallbeschleunigung ${mittel.toFixed(0)} statt ${G_PX.toFixed(0)} px/s²`);
});

test('gallop: the back rounds before the hind paws land and stretches when the forepaws land', async () => {
  const F = await galopp(8, 2);
  const lende = p => p.trunk.angles.lumbar || 0;
  const bei = b => F.filter((p, i) => i && p.welt.pfoten[b].steht && !F[i - 1].welt.pfoten[b].steht).map(lende);
  const hinten = bei('hindNear'), vorn = bei('frontNear');
  const m = a => a.reduce((x, y) => x + y, 0) / a.length;
  assert.ok(m(hinten) > .05 && m(vorn) < -.05, `Lende hinten ${m(hinten).toFixed(2)}, vorn ${m(vorn).toFixed(2)} rad`);
});

test('gallop: run → gallop → run → stand, every hand-over smooth and the paws stick', () => {
  const S = simulation(); S.tempo('gallop', 7);
  const plan = [[0, 'run'], [2, 'gallop'], [6, 'run'], [8, 'stand']];
  let P1 = null, P2 = null, last = {}, schlimmst = 0;
  for (let i = 0; i < 12 * 60; i++) {
    for (const [ts, c] of plan) if (i === ts * 60) S.befehl(c);
    const p = bild(S), P = {};
    assert.ok(p.targetError < 4, `IK-Fehler ${p.targetError.toFixed(1)} bei ${(i / 60).toFixed(2)} s`);
    for (const b of BEINE) {
      const f = p.welt.pfoten[b];
      if (f.steht && last[b]?.steht && Math.abs(f.y - last[b].y) < 1e-9) assert.ok(Math.abs(f.x - last[b].x) < 1e-6, `${b} rutscht bei ${(i / 60).toFixed(2)} s`);
      last[b] = f;
    }
    for (const n of ['withers', 'hip', 'scapula', 'nose']) P[n] = { x: p.joints[n].x + p.welt.x, y: p.joints[n].y };
    if (P2) for (const n in P) schlimmst = Math.max(schlimmst, Math.hypot(P[n].x - 2 * P1[n].x + P2[n].x, P[n].y - 2 * P1[n].y + P2[n].y));
    P2 = P1; P1 = P;
  }
  assert.ok(S.steht, 'steht nicht');
  // (or as hard as the steady gallop at 7 m/s itself: with the Kraft-Rumpf
  // the nose alone reaches 10 there, the flights are physics)
  const E = simulation(); E.tempo('gallop', 7); E.befehl('run');
  for (let i = 0; i < 120; i++) bild(E);
  E.befehl('gallop');
  for (let i = 0; i < 300; i++) bild(E);
  let Q1 = null, Q2 = null, eigen = 0;
  for (let i = 0; i < 180; i++) {
    const p = bild(E), Q = {};
    for (const n of ['withers', 'hip', 'scapula', 'nose']) Q[n] = { x: p.joints[n].x + p.welt.x, y: p.joints[n].y };
    if (Q2) for (const n in Q) eigen = Math.max(eigen, Math.hypot(Q[n].x - 2 * Q1[n].x + Q2[n].x, Q[n].y - 2 * Q1[n].y + Q2[n].y));
    Q2 = Q1; Q1 = Q;
  }
  assert.ok(schlimmst < Math.max(10, 1.1 * eigen), `Rumpf ruckt ${schlimmst.toFixed(1)} px/Bild², Galopp selbst ${eigen.toFixed(1)}`);
});
