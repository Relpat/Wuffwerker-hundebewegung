import test from 'node:test';
import assert from 'node:assert/strict';
import { simulation, BEINE, PX_PRO_M } from '../src/animation/simulation.js';
import { kraftRumpf, G, MU, MAX_KRAFT } from '../src/animation/kraftrumpf.js';
import { absprungPhysik } from '../src/animation/absprung.js';
import { pruefeGelenke } from '../src/skeleton/gelenke.js';
import { BODEN_Y } from '../src/poses/generator.js';

const H = 1 / 120;
/** Kraft-Rumpf simulation: commands [[s, command]], speeds { gait: m/s }. */
function lauf(plan, dauer, jeBild, tempi = {}) {
  const sim = simulation({ antrieb: 'kraft' });
  for (const [g, v] of Object.entries(tempi)) sim.tempo(g, v);
  for (let i = 0; i < Math.round(dauer / H); i++) {
    const t = i * H;
    for (const [ts, c] of plan) if (Math.abs(t - ts) < H / 2) sim.befehl(c);
    const p = sim.schritt(H);
    jeBild?.(p, t, sim);
  }
  return sim;
}

test('Kraft-Rumpf: without paws on the floor the trunk falls with g', () => {
  const R = kraftRumpf();
  R.schritt(.1, [], { vSoll: 0, duty: 1, k: 0 });
  const z = R.zustand;
  assert.ok(Math.abs(z.vzh - G * .1) < 1 && Math.abs(z.vzf - G * .1) < 1, `Fall ${z.vzh.toFixed(0)} statt ${(G * .1).toFixed(0)} px/s`);
});

test('Kraft-Rumpf: standing, the paws carry the trunk at rest', () => {
  lauf([], 3, (p, t, sim) => {
    if (t < 1) return;
    const z = sim.kraft.zustand;
    assert.ok(Math.abs(z.zh) < .5 && Math.abs(z.zf) < .5 && Math.abs(z.vx) < 1e-6, `Stand bewegt sich bei t=${t.toFixed(2)}`);
  });
});

// Walking gaits: trunk steady within a few px. Bounding gaits (run from
// 2 m/s, gallop): the trunk flies, each end rises and falls with its legs.
const RUHIG = [-4, 12], FLUG = [-15, 44];
const FAELLE = [['walk', .31, RUHIG], ['walk', 1.3, RUHIG], ['trot', .69, RUHIG], ['trot', 2.4, RUHIG], ['pace', .49, RUHIG], ['pace', 2, RUHIG],
  ['run', 2, FLUG], ['run', 3.4, FLUG], ['gallop', 3, FLUG]];
for (const [g, v, [zMin, zMax]] of FAELLE) test(`Kraft-Rumpf: ${g} at ${v} m/s, speed comes from the pushes, trunk steady`, () => {
  const tempo = [], last = {};
  const sim = lauf([[0, g]], 8, (p, t, S) => {
    // (bounding gaits: from the steady gait on; the start from the stand is open, see docs)
    if (zMax === RUHIG[1] || t >= 5) assert.ok(p.targetError < 4, `IK-Fehler ${p.targetError.toFixed(1)} bei t=${t.toFixed(2)}`);
    assert.deepEqual(pruefeGelenke(p.joints), [], `Gelenke bei t=${t.toFixed(2)}`);
    for (const [n, j] of Object.entries(p.joints)) if (/Paw|Toe|Hock|Carpus/i.test(n)) assert.ok(j.y <= BODEN_Y + 12, `${n} unter dem Boden`);
    // paws stick: a pad on the floor in two frames stays put
    for (const b of BEINE) {
      const f = p.welt.pfoten[b];
      if (last[b]?.steht && f.steht && Math.abs(f.y - last[b].y) < 1e-9) assert.ok(Math.abs(f.x - last[b].x) < 1e-6, `${b} rutscht bei t=${t.toFixed(2)}`);
      last[b] = f;
    }
    if (t < 4) return;
    const r = p.welt.rumpf;
    assert.ok(r.zh > zMin && r.zh < zMax && r.zf > zMin && r.zf < zMax, `Rumpf ${r.zh.toFixed(1)}/${r.zf.toFixed(1)} px bei t=${t.toFixed(2)}`);
    assert.ok(Math.abs(r.th) < 3 / 57.3, `Nicken ${(r.th * 57.3).toFixed(1)}°`);
    tempo.push(r.vx / PX_PRO_M);
  }, g === 'gallop' ? { gallop: v, run: 3.4 } : { [g]: v });
  assert.ok(!sim.kraft.zustand.anschlag, 'Rumpf am Anschlag');
  const mittel = tempo.reduce((a, b) => a + b, 0) / tempo.length;
  assert.ok(Math.abs(mittel - v) < .04 * v, `Tempo ${mittel.toFixed(2)} statt ${v} m/s`);
});

test('Kraft-Rumpf: speed never jumps (start, change, stop)', () => {
  let vor = null, groesst = 0;
  lauf([[0, 'walk'], [3, 'trot'], [6, 'pace'], [9, 'stand']], 13, p => {
    const v = p.welt.rumpf?.vx ?? 0;
    if (vor != null) groesst = Math.max(groesst, Math.abs(v - vor) / PX_PRO_M);
    vor = v;
  });
  // 1/120 s at most 6 m/s² (a dog accelerates harder only in a sprint start)
  assert.ok(groesst < 6 * H, `Tempo springt um ${groesst.toFixed(3)} m/s je Schritt`);
});

test('Kraft-Rumpf: stop, sit and up again into a trot', () => {
  const sim = lauf([[0, 'trot'], [3, 'stand'], [7, 'sitz'], [10, 'trot']], 14);
  assert.equal(sim.befohlen, 'trot');
  const sim2 = lauf([[0, 'walk'], [3, 'stand']], 8);
  assert.ok(sim2.steht, 'steht nicht nach dem Anhalten');
  const z = sim2.kraft.zustand;
  assert.ok(Math.abs(z.vx) < 1 && Math.abs(z.zh) < 1 && Math.abs(z.zf) < 1, 'Rumpf kommt nicht zur Ruhe');
});

test('Kraft-Rumpf: trunk, neck, head and tail never jerk through gaits and poses', () => {
  const plan = [[0, 'walk'], [3, 'trot'], [6, 'pace'], [9, 'stand'], [12, 'sitz'], [15, 'trot'], [18, 'platz'], [21, 'walk']];
  let P1, P2, i = 0, schlimmst = { a: 0 };
  lauf(plan, 24, (p, t) => {
    if (i++ % 2) return;   // frames at 60/s as the old tests count
    const P = Object.fromEntries(['withers', 'hip', 'scapula', 'occiput', 'tail3'].map(n => [n, [p.joints[n].x + p.welt.x, p.joints[n].y]]));
    if (P2) for (const n in P) {
      const a = Math.hypot(P[n][0] - 2 * P1[n][0] + P2[n][0], P[n][1] - 2 * P1[n][1] + P2[n][1]);
      if (a > schlimmst.a) schlimmst = { a, n, t };
    }
    P2 = P1; P1 = P;
  });
  assert.ok(schlimmst.a < 8, `${schlimmst.n} ruckt ${schlimmst.a.toFixed(1)} px/Bild² bei t=${schlimmst.t.toFixed(2)}`);
});

// ---- K3: the leg clocks follow the real speed of the body ------------------
const PFOTE = { hindNear: 'hindPaw', frontNear: 'frontPaw', hindFar: 'farHindPaw', frontFar: 'farFrontPaw' };

test('K3: gallop 3 to 8 m/s, every paw stands on its print, legs reach, joints in range', () => {
  for (const v of [3.02, 4, 5.5, 6.5, 8]) {
    let last = {};
    const sim = lauf([[0, 'gallop']], 7, (p, t) => {
      if (t < 5) return;
      assert.ok(p.targetError < 1, `${v} m/s: IK-Fehler ${p.targetError.toFixed(1)} bei t=${t.toFixed(2)}`);
      assert.deepEqual(pruefeGelenke(p.joints), [], `${v} m/s: Gelenke bei t=${t.toFixed(2)}`);
      for (const b of BEINE) {
        const f = p.welt.pfoten[b], j = p.joints[PFOTE[b]];
        if (f.steht) assert.ok(Math.hypot(f.x - p.welt.x - j.x, f.y - j.y) < 1, `${v} m/s: ${b} steht nicht auf seinem Abdruck bei t=${t.toFixed(2)}`);
        if (f.steht && last[b]?.steht && Math.abs(f.y - last[b].y) < 1e-9) assert.ok(Math.abs(f.x - last[b].x) < 1e-6, `${v} m/s: ${b} rutscht`);
        last[b] = f;
      }
    }, { gallop: v, run: 3.4 });
    assert.ok(!sim.kraft.zustand.anschlag, `${v} m/s: Rumpf am Anschlag`);
  }
});

test('K3: from every gait the dog stops and the trunk comes to rest', () => {
  for (const g of ['walk', 'trot', 'run', 'gallop', 'pace']) {
    const sim = lauf([[0, g], [4, 'stand']], 9, null, g === 'gallop' ? { gallop: 6 } : {});
    assert.ok(sim.steht, `${g}: steht nicht`);
    const z = sim.kraft.zustand;
    assert.ok(z.ruht && z.vx === 0, `${g}: Rumpf kommt nicht zur Ruhe (vx ${z.vx})`);
  }
});

test('K3: starting from the stand, a swinging paw never goes back', () => {
  for (const g of ['walk', 'trot', 'run', 'pace']) {
    const last = {};
    lauf([[0, g]], 3, (p, t) => {
      for (const b of BEINE) {
        const f = p.welt.pfoten[b];
        if (!f.steht && last[b] && !last[b].steht) assert.ok(f.x >= last[b].x - .5, `${g}: ${b} schwingt zurück bei t=${t.toFixed(2)}`);
        last[b] = f;
      }
    });
  }
});

test('K3: out of the leap the trunk hops instead of falling to its stop', () => {
  for (const pose of ['sitz', 'platz']) {
    const sim = lauf([[0, pose], [5, 'run']], 8);
    assert.ok(!sim.kraft.zustand.anschlag, `${pose} → run: Rumpf am Anschlag`);
  }
});

test('K5: the leap is pushed by the paws: they only push, never slip, never pull harder than MAX_KRAFT', () => {
  // a pose path the paws cannot follow: the trunk goes its own way
  const ziel = t => ({ hip: { x: 350 + 200 * t, y: 425 - 170 * t }, scapula: { x: 445 + 320 * t, y: 255 - 50 * t }, vorn: t < .1 ? { x: 564, y: 471 } : null });
  const P = absprungPhysik({ ziel, dauer: .6, hinten: { x: 455, y: 470 }, vorn: { x: 564, y: 471 }, reichweite: { vorn: 292, hinten: 247 } });
  let n = 0;
  while (P.schritt(1 / 120) && n++ < 200) {
    for (const f of [P.kraefte.hinten, P.kraefte.vorn]) if (f) {
      assert.ok(f.y <= 1e-9, `Pfote zieht (${f.y.toFixed(0)})`);
      assert.ok(Math.abs(f.x) <= MU * -f.y + 1e-6, 'Pfote rutscht');
      assert.ok(Math.hypot(f.x, f.y) <= MAX_KRAFT * G + 1e-6, 'zu stark');
    }
  }
  assert.ok(n < 200, 'Absprung endet nicht');
});

test('K5: in the leap the paws on the floor stay on their spots, the trunk goes on smoothly into the run', () => {
  for (const pose of ['sitz', 'platz']) {
    let start = null, rutsch = 0, vorV = null, ruck = 0, vor = null, haltung = true;
    lauf([[0, pose], [5, 'run']], 6.5, (p, t) => {
      if (t < 5) return;
      const J = p.joints, w = p.welt.x;
      const hinten = { x: J.hindPaw.x + w, y: J.hindPaw.y };
      // the leap itself (pose part): the hind paws do not move
      if (p.welt.haltung === undefined) haltung = false;
      if (haltung) { start ??= hinten; rutsch = Math.max(rutsch, Math.hypot(hinten.x - start.x, hinten.y - start.y)); }
      // the trunk (withers) never jerks, from the leap into the run
      const q = { x: J.withers.x + w, y: J.withers.y };
      if (vor) { const v = { x: q.x - vor.x, y: q.y - vor.y }; if (vorV) ruck = Math.max(ruck, Math.hypot(v.x - vorV.x, v.y - vorV.y)); vorV = v; }
      vor = q;
    });
    assert.ok(start, `${pose}: kein Absprung`);
    assert.ok(rutsch < 1, `${pose}: Hinterpfote rutscht im Absprung ${rutsch.toFixed(1)} px`);
    assert.ok(ruck < 3, `${pose}: Widerrist ruckt ${ruck.toFixed(1)} px/Bild²`);
  }
});
