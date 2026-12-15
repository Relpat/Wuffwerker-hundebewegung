import test from 'node:test';
import assert from 'node:assert/strict';
import { simulation, BEINE, GAENGE, HALT_TOLERANZ } from '../src/animation/simulation.js';
import { JOINTS, FAR_BIND } from '../src/skeleton/stand.js';
import { pruefeGelenke } from '../src/skeleton/gelenke.js';
import { BODEN_Y } from '../src/poses/generator.js';

const DT = 1 / 60;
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
  lauf(PLAN, 18, p => {
    if (prev) for (const [n, j] of Object.entries(p.joints)) {
      const d = Math.hypot(j.x - prev[n].x, j.y - prev[n].y);
      assert.ok(d < 25, `${n} springt ${d.toFixed(1)} px bei t=${p.time.toFixed(2)}`);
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
  lauf(PLAN_S3.filter(([, c]) => c), 27, p => {
    const J = welt(p);
    if (prev) for (const n of Object.keys(J)) {
      const d = Math.hypot(J[n].x - prev[n].x, J[n].y - prev[n].y);
      assert.ok(d < 30, `${n} springt ${d.toFixed(1)} px bei t=${p.time.toFixed(2)}`);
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
  for (const pose of ['sitz', 'platz']) {
    let hoch = 0, vor = 0;
    lauf([[0, pose], [5, 'run']], 6.5, (p, t) => {
      if (t < 5 || p.welt.haltung === undefined) return; // the leap itself (pose part)
      const J = p.joints;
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
    assert.ok(ruck < 3.5, `${pose}: Vorderpfote ändert ihr Tempo um ${ruck.toFixed(1)} px/Bild`);
  }
});

test('every command after every other: trunk, neck, head and tail never jerk', () => {
  // Patrick 15.12.2026: "jede Bewegung muss von irgendwo aus starten und losgehen"
  const C = ['stand', 'walk', 'trot', 'run', 'pace', 'sitz', 'platz', 'pfote'];
  const bein = /Paw|Toe|Stifle|Hock|Elbow|Carpus|Shoulder|stifle|hock|elbow|carpus|shoulder|scapulaGleit/;
  let schlimmst = { a: 0 };
  for (const a of C) for (const b of C) {
    if (a === b) continue;
    const S = simulation(), dt = 1 / 60;
    S.befehl(a); for (let i = 0; i < 200; i++) S.schritt(dt);
    S.befehl(b);
    let P1 = null, P2 = null;
    for (let i = 0; i < 240; i++) {
      const p = S.schritt(dt), P = {};
      for (const [n, j] of Object.entries(p.joints)) if (j && Number.isFinite(j.x) && !bein.test(n)) P[n] = { x: j.x + p.welt.x, y: j.y };
      if (P2) for (const n in P) {
        const acc = Math.hypot(P[n].x - 2 * P1[n].x + P2[n].x, P[n].y - 2 * P1[n].y + P2[n].y);
        if (acc > schlimmst.a) schlimmst = { a: acc, n, wechsel: `${a} → ${b}`, t: i / 60 };
      }
      P2 = P1; P1 = P;
    }
  }
  assert.ok(schlimmst.a < 8, `${schlimmst.n} ruckt ${schlimmst.a.toFixed(1)} px/Bild² bei ${schlimmst.wechsel} (${schlimmst.t?.toFixed(2)} s)`);
});

test('every command after every other: no leg joint flips (IK out of reach)', () => {
  // run → walk flipped the far carpus by 20 px (target beyond reach); the
  // hind toe-off after the leap is still the hardest move (≈ 16 px/frame²)
  const C = ['stand', 'walk', 'trot', 'run', 'pace', 'sitz', 'platz', 'pfote'];
  let schlimmst = { a: 0 };
  for (const a of C) for (const b of C) {
    if (a === b) continue;
    const S = simulation(), dt = 1 / 60;
    S.befehl(a); for (let i = 0; i < 200; i++) S.schritt(dt);
    S.befehl(b);
    let P1 = null, P2 = null;
    for (let i = 0; i < 240; i++) {
      const p = S.schritt(dt), P = {};
      for (const [n, j] of Object.entries(p.joints)) if (j && Number.isFinite(j.x) && !/Paw|Toe|scapulaGleit/.test(n)) P[n] = { x: j.x + p.welt.x, y: j.y };
      if (P2) for (const n in P) {
        const acc = Math.hypot(P[n].x - 2 * P1[n].x + P2[n].x, P[n].y - 2 * P1[n].y + P2[n].y);
        if (acc > schlimmst.a) schlimmst = { a: acc, n, wechsel: `${a} → ${b}` };
      }
      P2 = P1; P1 = P;
    }
  }
  assert.ok(schlimmst.a < 18, `${schlimmst.n} ruckt ${schlimmst.a.toFixed(1)} px/Bild² bei ${schlimmst.wechsel}`);
});

test('every command after every other: the skin never jumps in or out (no rubber)', async () => {
  // Patrick 15.12.2026: "die Haut zieht sich … nach innen oder außen … wie Gummi";
  // the fold corrections of a pose ended in one frame at the hand-over to the gait
  const { contourAt } = await import('../src/geometry/animated-contour.js');
  const { CONTOUR_REGIONS: R } = await import('../src/geometry/contour.js');
  // trunk outline and the upper ends of the legs (paws move fast on their own)
  const rumpf = new Set(['back', 'neck', 'throat', 'belly', 'tailUnder'].flatMap(r => Array.from({ length: R[r][1] - R[r][0] + 1 }, (_, i) => R[r][0] + i)));
  for (const k of [R.front[0], R.front[1], R.hind[0], R.hind[1]]) rumpf.add(k);
  const C = ['stand', 'walk', 'trot', 'run', 'pace', 'sitz', 'platz', 'pfote'];
  const ende = c => [c[c.length - 2], c[c.length - 1]];
  let schlimmst = { a: 0 };
  for (const a of C) for (const b of C) {
    if (a === b) continue;
    const S = simulation(), dt = 1 / 60;
    S.befehl(a); for (let i = 0; i < 200; i++) S.schritt(dt);
    S.befehl(b);
    let P1 = null, P2 = null;
    for (let i = 0; i < 240; i++) {
      const p = S.schritt(dt);
      const P = contourAt(p).map(c => c[0] === 'Z' ? null : ende(c)).map(q => q && [q[0] + p.welt.x, q[1]]);
      if (P2) P.forEach((q, k) => {
        if (!q || !rumpf.has(k)) return;
        const acc = Math.hypot(q[0] - 2 * P1[k][0] + P2[k][0], q[1] - 2 * P1[k][1] + P2[k][1]);
        if (acc > schlimmst.a) schlimmst = { a: acc, k, wechsel: `${a} → ${b}`, t: i / 60 };
      });
      P2 = P1; P1 = P;
    }
  }
  assert.ok(schlimmst.a < 12, `Haut-Punkt ${schlimmst.k} springt ${schlimmst.a.toFixed(1)} px/Bild² bei ${schlimmst.wechsel} (${schlimmst.t?.toFixed(2)} s)`);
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
  const { TEMPO, PX_PRO_M } = await import('../src/animation/simulation.js');
  for (const g of ['walk', 'trot', 'run', 'pace']) for (const f of [0, .5, 1]) {
    const T = TEMPO[g], v = T.min + (T.max - T.min) * f;
    const S = simulation(); S.befehl(g); S.tempo(g, v);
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
  let vor = null, xa = null;
  for (let i = 0; i < 360; i++) {
    const p = S.schritt(1 / 120);
    if (xa !== null) { const v = (p.welt.x - xa) * 120 / PX_PRO_M; if (vor !== null) assert.ok(Math.abs(v - vor) <= TEMPO_BESCHL / 120 + 1e-6, `Tempo springt um ${(v - vor).toFixed(3)} m/s`); vor = v; }
    xa = p.welt.x;
  }
  // automatic: speeding up from a stand, the gait follows the speed
  const A = simulation(); A.automatik(true);
  const gesehen = [];
  for (let v = .4; v <= TEMPO.run.max; v += .1) {
    A.fahrt(v);
    for (let i = 0; i < 60; i++) A.schritt(1 / 120);
    if (gesehen.at(-1) !== A.befohlen) gesehen.push(A.befohlen);
  }
  assert.deepEqual(gesehen, ['walk', 'trot', 'run']);
  A.fahrt(0); assert.equal(A.befohlen, 'stand');
});
