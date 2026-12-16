/** Momente – still images taken out of the simulation (Patrick 15.12.2026:
 * "Aus der Simulation kann man auch die Bilder generieren").
 *
 * A moment is stored as a recipe, not as joint values: which drive, every
 * call the simulation page made (button, speed slider …) at the step it was
 * made, and the step the picture was taken at. The simulation runs in fixed
 * steps of 1/120 s and uses no randomness, so replaying the recipe gives
 * exactly the same pose. Because the pose is recomputed on every export, a
 * moment follows each later improvement of the rig.
 *
 *   rezept = { antrieb: 'kraft', ablauf: [[0, 'schritt0'], [0, 'befehl', 'sitz'], [240, 'befehl', 'gallop']], bei: 270 }
 *     ablauf  [step, call, ...args]: the call happens after `step` steps
 *     bei     step of the picture (seconds = bei / 120)
 *
 * aufnahme(sim, antrieb) wraps a simulation and writes this log by itself,
 * so the simulation page only has to swap `sim` for the wrapped one.
 */
import { simulation } from '../animation/simulation.js';
import { JOINTS } from '../skeleton/stand.js';
import { verschiebe } from './generator.js';

export const SCHRITT = 1 / 120;
/** Calls of the simulation that change what it does (they are recorded). */
export const AUFRUFE = Object.freeze(['befehl', 'tempo', 'automatik', 'fahrt']);
/** Longest replay (steps): 3 minutes of simulation take about 4 s to recompute. */
export const MAX_SCHRITTE = 120 * 180;

/** Wraps a simulation: every call in AUFRUFE and every schritt(0) is logged
 * with the number of steps done so far. rezept(extra) gives the recipe for
 * the current moment. */
export function aufnahme(sim, antrieb = 'kraft') {
  const ablauf = [];
  let n = 0;
  return new Proxy(sim, {
    get(ziel, key) {
      if (key === 'rezept') return (extra = {}) => ({ antrieb, ablauf: ablauf.map(e => [...e]), bei: n, ...extra });
      if (key === 'schritte') return n;
      if (key === 'schritt') return dt => {
        if (dt === 0) ablauf.push([n, 'schritt0']);
        else if (Math.abs(dt - SCHRITT) < 1e-9) n++;
        else throw new Error('Aufnahme braucht feste Schritte von 1/120 s');
        return ziel.schritt(dt);
      };
      if (AUFRUFE.includes(key)) return (...args) => { ablauf.push([n, key, ...args]); return ziel[key](...args); };
      const v = Reflect.get(ziel, key);
      return typeof v === 'function' ? v.bind(ziel) : v;
    },
  });
}

/** Replays a recipe. Returns the poses of the steps von…bis (inclusive),
 * each as a fresh copy, keyed by step. */
export function nachrechnen(rezept, von = rezept.bei, bis = von) {
  pruefeRezept(rezept);
  const sim = simulation({ start: 'stand', antrieb: rezept.antrieb });
  const posen = new Map();
  let n = 0, pose = null;
  const ablauf = [...rezept.ablauf].sort((a, b) => a[0] - b[0]);
  // the page made its first schritt(0) before any command; old recipes may lack it
  if (!ablauf.some(e => e[1] === 'schritt0')) ablauf.unshift([0, 'schritt0']);
  let i = 0;
  const merke = () => { if (n >= von && n <= bis) posen.set(n, structuredClone(pose)); };
  const ende = Math.min(bis, MAX_SCHRITTE);
  while (n <= ende) {
    for (; i < ablauf.length && ablauf[i][0] === n; i++) {
      const [, f, ...args] = ablauf[i];
      if (f === 'schritt0') { pose = sim.schritt(0); continue; }
      sim[f](...args);
    }
    if (pose && !posen.has(n)) merke();
    if (n === ende) break;
    pose = sim.schritt(SCHRITT); n++;
  }
  if (!posen.has(ende)) merke();
  return posen;
}

function pruefeRezept(r) {
  if (!r || !Array.isArray(r.ablauf) || !Number.isInteger(r.bei) || r.bei < 0) throw new Error('Rezept unvollständig');
  if (r.bei > MAX_SCHRITTE) throw new Error(`Moment zu spät (${(r.bei / 120).toFixed(0)} s, höchstens ${MAX_SCHRITTE / 120} s)`);
  for (const [n, f] of r.ablauf) if (!Number.isInteger(n) || !(f === 'schritt0' || AUFRUFE.includes(f))) throw new Error('Unbekannter Schritt im Rezept: ' + f);
}

/** Still image of a simulation pose: the withers come where the stand has
 * them (like the camera of the simulation page), the head looks as it did
 * (blick, ear swing), mimik from the recipe. Same shape as pose() of
 * presets.js, so lennyLayers, lennyGroup and poseSvg draw it unchanged. */
export function standbild(simPose, { mimik } = {}) {
  const p = structuredClone(simPose);
  verschiebe(p.joints, JOINTS.withers[0] - p.joints.withers.x, p.correctives);
  if (p.welt?.pfoten) for (const f of Object.values(p.welt.pfoten)) f.x += JOINTS.withers[0] - simPose.joints.withers.x;
  p.render = { ...(p.render || {}), ...(mimik ? { mimik } : {}),
    kopf: { blick: +(p.welt?.blick || 0).toFixed(3), ohrSchwung: +(p.welt?.ohr || 0).toFixed(3) } };
  return p;
}

/** Pose of a moment, `versatz` steps before (−) or after (+) its picture. */
export function momentPose(moment, versatz = 0) {
  const n = Math.max(0, moment.bei + versatz);
  return standbild(nachrechnen(moment, n).get(n), moment);
}

/** Curated moments, exported to the website like the presets
 * (scripts/export-baukasten.mjs). Picked by scripts/momente.mjs; new ones
 * come from the button „Moment festhalten“ on the simulation page. */
const GALOPP_6 = [[0, 'schritt0'], [0, 'tempo', 'gallop', 6], [0, 'befehl', 'gallop']];
export const MOMENTE = Object.freeze({
  absprung: { label: 'Absprung', gruppe: 'Aus der Bewegung', text: 'Aus dem Sitz los: die Hinterbeine drücken, die Vorderpfoten sind schon in der Luft.',
    antrieb: 'kraft', ablauf: [[0, 'schritt0'], [0, 'befehl', 'sitz'], [300, 'befehl', 'gallop']], bei: 360 },
  'galopp-gestreckt': { label: 'Galopp gestreckt', gruppe: 'Aus der Bewegung', text: 'Galopp mit 6 m/s: gestreckte Flugphase, Vorder- und Hinterbeine weit auseinander.',
    antrieb: 'kraft', ablauf: GALOPP_6, bei: 735, mimik: 'freude' },
  'galopp-gesammelt': { label: 'Galopp gesammelt', gruppe: 'Aus der Bewegung', text: 'Galopp mit 6 m/s: gesammelte Flugphase, alle Beine unter dem Körper.',
    antrieb: 'kraft', ablauf: GALOPP_6, bei: 750, mimik: 'freude' },
});
