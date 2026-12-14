import test from 'node:test';
import assert from 'node:assert/strict';
import { layers3d } from '../src/3d/render3d.js';
import { flaeche } from '../src/render/formen.js';
import { pose } from '../src/poses/presets.js';

const frames = (name, pitch) => {
  const p = pose(name), out = [];
  for (let yaw = 0; yaw <= 360; yaw += 3) out.push(layers3d(p, { yaw, pitch, cell: 4 }).layers);
  return out;
};
const tOf = l => (typeof l.fill === 'string' ? 1 : l.fill.t);
const area = l => l.loops.reduce((s, q) => s + Math.abs(flaeche(q)), 0);

for (const [name, pitch] of [['locker', 12], ['sitz', 30], ['locker', 60]]) {
  test(`E3 no jumps while turning (${name}, ${pitch}°)`, () => {
    const F = frames(name, pitch);
    for (let i = 1; i < F.length; i++) {
      const a = F[i - 1], b = F[i];
      const ka = a.findIndex(l => l.name === 'koerper'), kb = b.findIndex(l => l.name === 'koerper');
      for (const leg of ['bein-near-front', 'bein-near-hind', 'bein-far-front', 'bein-far-hind']) {
        const ia = a.findIndex(l => l.name === leg), ib = b.findIndex(l => l.name === leg);
        const la = a[ia], lb = b[ib];
        // colour changes gradually
        // ≤ 0.3 of the far/body colour difference per 3° (≈ 10 RGB levels)
        assert.ok(Math.abs(tOf(la) - tOf(lb)) < .3, `${leg} colour jump ${tOf(la).toFixed(2)} → ${tOf(lb).toFixed(2)} at ${i * 3}°`);
        // it may only move between behind and in front of the body in (nearly) body colour: ≤ 10 % of the colour difference ≈ 3 RGB levels
        if ((ia < ka) !== (ib < kb)) assert.ok(tOf(la) > .9 && tOf(lb) > .9, `${leg} order change in a visible colour at ${i * 3}°`);
      }
      for (const ear of ['ohr', 'ohr-hinten']) {
        const ea = area(a.find(l => l.name === ear)), eb = area(b.find(l => l.name === ear));
        assert.ok(Math.abs(ea - eb) < 900, `${ear} area jumps ${ea.toFixed(0)} → ${eb.toFixed(0)} at ${i * 3}°`);
      }
    }
  });
}
