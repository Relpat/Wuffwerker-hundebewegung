/** Ball for the interaction page (Patrick 16.12.2026): pick it up, wave it
 * in front of Lenny, throw it. Pure physics in the side view, no DOM.
 *
 * Units are rig px (278 px = 45 cm, PX_PRO_M). x runs along the field,
 * y is the height (down = +, the floor of the ball's lane is `boden`).
 * The ball flies with gravity, bounces off the floor and the field walls,
 * then rolls out with rolling friction.
 *
 *   const b = ball({ x: 1800, feld: [500, 3200], boden: 471 });
 *   b.werfen(vx, vy);     // px/s, from where it is held
 *   b.schritt(dt);
 *   b.ruhe();             // where it will lie still (same physics, ahead)
 */
import { PX_PRO_M } from './simulation.js';

export const BALL = Object.freeze({
  /** Radius (px): a tennis ball (6.7 cm ≈ 21 px) drawn bigger, to see it on a phone. */
  r: 30,
  /** Gravity (px/s²). */
  g: 9.81 * PX_PRO_M,
  /** Bounce: share of the vertical speed kept, and of the horizontal speed. */
  springen: .45, reibungStoss: .85,
  /** Rolling friction (px/s²) on grass. */
  rollen: 2.2 * PX_PRO_M,
  /** Fastest throw (px/s): about 9 m/s, a throw of some 6 m. */
  vMax: 9 * PX_PRO_M,
  /** Below this vertical speed (px/s) a bounce ends: the ball rolls. */
  vRuhe: 60,
});

export function ball({ x = 0, y = null, feld = [-Infinity, Infinity], boden = 0, r = BALL.r } = {}) {
  const s = { x, y: y ?? boden - r, vx: 0, vy: 0, zustand: 'liegt' };
  const [links, rechts] = feld;
  const unten = () => boden - r;

  function schritt(dt) {
    if (s.zustand === 'fliegt') {
      s.vy += BALL.g * dt;
      s.x += s.vx * dt; s.y += s.vy * dt;
      wand();
      if (s.y >= unten()) {
        s.y = unten();
        if (s.vy > BALL.vRuhe) { s.vy *= -BALL.springen; s.vx *= BALL.reibungStoss; }
        else { s.vy = 0; s.zustand = Math.abs(s.vx) > 1 ? 'rollt' : 'liegt'; }
      }
    } else if (s.zustand === 'rollt') {
      const dv = BALL.rollen * dt;
      s.vx = Math.abs(s.vx) <= dv ? 0 : s.vx - Math.sign(s.vx) * dv;
      s.x += s.vx * dt;
      wand();
      if (s.vx === 0) s.zustand = 'liegt';
    }
  }
  function wand() {
    if (s.x < links + r) { s.x = links + r; s.vx = Math.abs(s.vx) * BALL.springen; }
    if (s.x > rechts - r) { s.x = rechts - r; s.vx = -Math.abs(s.vx) * BALL.springen; }
  }

  return {
    schritt,
    /** Throw from where it is now (px/s; capped at BALL.vMax). */
    werfen(vx, vy) {
      const v = Math.hypot(vx, vy), k = v > BALL.vMax ? BALL.vMax / v : 1;
      Object.assign(s, { vx: vx * k, vy: vy * k, zustand: 'fliegt' });
    },
    /** Held by the hand or Lenny's mouth: follows that point. */
    halten(x, y, wer = 'hand') { Object.assign(s, { x, y: Math.min(y, unten()), vx: 0, vy: 0, zustand: wer }); },
    /** Let go without a throw: it falls. */
    loslassen() { Object.assign(s, { vx: 0, vy: 0, zustand: 'fliegt' }); },
    /** Where the ball will come to rest (simulated ahead with the same steps). */
    ruhe(dt = 1 / 120) {
      if (s.zustand === 'liegt' || s.zustand === 'hand' || s.zustand === 'maul') return s.x;
      const k = ball({ x: s.x, y: s.y, feld, boden, r });
      k.setze({ ...s });
      for (let i = 0; i < 20 / dt && k.zustand !== 'liegt'; i++) k.schritt(dt);
      return k.x;
    },
    setze(w) { Object.assign(s, w); },
    set boden(b) { boden = b; },
    get boden() { return boden; },
    get x() { return s.x; }, get y() { return s.y; }, get vx() { return s.vx; }, get vy() { return s.vy; },
    get zustand() { return s.zustand; }, get r() { return r; },
    /** On the floor (lying or rolling). */
    get amBoden() { return s.zustand === 'liegt' || s.zustand === 'rollt'; },
  };
}
