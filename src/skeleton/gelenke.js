/** Joint limits of the legs: in which direction each joint bends and how far.
 *
 * Every joint is measured on its FLEXION side, as in veterinary goniometry:
 * 180° = straight, smaller = bent, above 180° = overstretched (only the
 * carpus does that, the paw "sinks" in the stand). The side the joint closes
 * to is fixed per joint, so a knee can never bend forwards:
 *
 *   shoulder  closes backwards (caudal)  scapula ↔ humerus
 *   elbow     closes forwards  (cranial) humerus ↔ forearm
 *   carpus    closes backwards (palmar)  forearm ↔ metacarpus
 *   hip       closes forwards  (cranial) pelvis axis (ischium → ilium) ↔ femur
 *   stifle    closes backwards (caudal)  femur ↔ tibia
 *   hock      closes forwards  (cranial) tibia ↔ metatarsus
 *
 * The dog faces right (+x), y points down. Limits are passive maxima of
 * healthy dogs (goniometry, dog lying, joint moved by hand):
 *  - Formenton et al. 2019, French Bulldogs (PMC6923198): shoulder 51–160,
 *    elbow 50–175, carpus 32–204, hip 58–180, stifle 58–173, tarsus 40–188.
 *  - Thomovsky et al. 2016, Miniature Dachshunds (PMC4925976): hip 50–155,
 *    stifle 50–160, hock 39–169.
 *  - Jaegger et al. 2002, Labrador Retrievers (AJVR 63:979), as commonly
 *    quoted: shoulder 57–165, elbow 36–165, carpus 32–196, hip 50–162,
 *    stifle 42–162, tarsus 39–164 (original text not checked).
 * Chosen values lie inside these ranges, leaning to the Labrador (closest in
 * build to a Lagotto).
 *
 * The scapula has no joint to the trunk (no collar bone): it hangs in a
 * muscle sling, turns about a point near its upper edge and slides. Its
 * limit is its tilt against the trunk relative to the stand. The values are
 * an ESTIMATE from gait studies (about 30–40° of swing in walk and trot,
 * Pit Bull kinematics 2021, PMC11927105), not a measured passive maximum.
 */
const DEG = Math.PI / 180;
const P = p => Array.isArray(p) ? { x: p[0], y: p[1] } : p;

/** name → { label, a: proximal point, j: joint, b: distal point, side,
 *  min, max }. side +1: flexion side is the one reached by turning from the
 *  proximal ray clockwise on screen; computed so the stand values come out
 *  as in the FCI standard (shoulder 110°, stifle 132° …). `axis` replaces the
 *  proximal ray by a direction (pelvis: ischium → ilium). */
export const GELENKE = Object.freeze({
  schulter:      { label: 'Schulter', kind: 'front', a: 'scapula', j: 'shoulder', b: 'elbow', side: -1, min: 55, max: 165 },
  ellbogen:      { label: 'Ellbogen', kind: 'front', a: 'shoulder', j: 'elbow', b: 'carpus', side: 1, min: 38, max: 168 },
  handwurzel:    { label: 'Handwurzel', kind: 'front', a: 'elbow', j: 'carpus', b: 'frontPaw', side: -1, min: 32, max: 200 },
  huefte:        { label: 'Hüfte', kind: 'hind', axis: ['ischium', 'ilium'], j: 'hip', b: 'stifle', side: 1, min: 50, max: 180 },
  knie:          { label: 'Knie', kind: 'hind', a: 'hip', j: 'stifle', b: 'hock', side: -1, min: 42, max: 165 },
  sprunggelenk:  { label: 'Sprunggelenk', kind: 'hind', a: 'stifle', j: 'hock', b: 'hindPaw', side: 1, min: 39, max: 175 },
});

/** Scapula tilt against the trunk (thorax → withers), degrees relative to
 * the stand; negative = upper edge back / joint forward (limb reaching
 * forward), positive = joint back (limb pushing back). Estimate, see above. */
export const SCHULTERBLATT = Object.freeze({ label: 'Schulterblatt', vor: -30, zurueck: 25 });

const far = n => 'far' + n[0].toUpperCase() + n.slice(1);
const name = (n, fern) => fern ? far(n) : n;
/** Joints not duplicated on the far side (trunk landmarks). */
const TRUNK = new Set(['ischium', 'ilium', 'thorax', 'withers']);
const pick = (joints, n, fern) => P(joints[TRUNK.has(n) ? n : name(n, fern)]);

const sub = (a, b) => ({ x: a.x - b.x, y: a.y - b.y });
const ang = v => Math.atan2(v.y, v.x);
const norm360 = d => ((d % 360) + 360) % 360;

/** Flexion-side angle (degrees, 180 = straight) of joint `key`. */
export function gelenkWinkel(joints, key, fern = false) {
  const g = GELENKE[key];
  const J = pick(joints, g.j, fern), B = pick(joints, g.b, fern);
  const prox = g.axis ? ang(sub(pick(joints, g.axis[1], fern), pick(joints, g.axis[0], fern))) : ang(sub(pick(joints, g.a, fern), J));
  const dist = ang(sub(B, J));
  // turning from the proximal ray to the distal one, clockwise on screen = +
  const cw = norm360((dist - prox) / DEG);
  return g.side > 0 ? cw : 360 - cw;
}

/** Scapula tilt against the trunk relative to the stand (degrees). */
export function schulterblattKippung(joints, bind, fern = false) {
  const tilt = j => ang(sub(pick(j, 'shoulder', fern), pick(j, 'scapula', fern))) - ang(sub(pick(j, 'withers', fern), pick(j, 'thorax', fern)));
  let d = (tilt(joints) - tilt(bind)) / DEG;
  d = ((d + 540) % 360) - 180;
  return -d; // joint backwards = positive
}

/** All angles of one side: { schulter: 110, … }. */
export function winkelAlle(joints, fern = false) {
  return Object.fromEntries(Object.keys(GELENKE).map(k => [k, gelenkWinkel(joints, k, fern)]));
}

/** Violations of the limits: [{ gelenk, seite, winkel, grenze, um }]. */
export function pruefeGelenke(joints, { toleranz = 0.5 } = {}) {
  const out = [];
  for (const fern of [false, true]) {
    if (fern && !joints.farScapula) continue;
    for (const [k, g] of Object.entries(GELENKE)) {
      const w = gelenkWinkel(joints, k, fern);
      if (w < g.min - toleranz) out.push({ gelenk: k, seite: fern ? 'fern' : 'nah', winkel: w, grenze: g.min, um: g.min - w });
      else if (w > g.max + toleranz) out.push({ gelenk: k, seite: fern ? 'fern' : 'nah', winkel: w, grenze: g.max, um: w - g.max });
    }
  }
  return out;
}

const rotAround = (p, c, a) => {
  const dx = p.x - c.x, dy = p.y - c.y, co = Math.cos(a), si = Math.sin(a);
  return { x: c.x + dx * co - dy * si, y: c.y + dx * si + dy * co };
};
/** Distal points of each joint, in chain order. */
const DISTAL = Object.freeze({
  schulter: ['elbow', 'carpus', 'frontPaw', 'frontToe'],
  ellbogen: ['carpus', 'frontPaw', 'frontToe'],
  handwurzel: ['frontPaw', 'frontToe'],
  huefte: ['stifle', 'hock', 'hindPaw', 'hindToe'],
  knie: ['hock', 'hindPaw', 'hindToe'],
  sprunggelenk: ['hindPaw', 'hindToe'],
});

/** Keeps every leg joint inside its limits: walks each leg from the body
 * outwards and turns the rest of the leg back to the limit where a joint is
 * bent or stretched too far. The paw then does not reach an impossible
 * target, as with a real dog. Mutates and returns `joints`; the result
 * lists what was corrected. */
export function begrenzeGelenke(joints) {
  const korrigiert = [];
  for (const fern of [false, true]) {
    if (fern && !joints.farScapula) continue;
    for (const [k, g] of Object.entries(GELENKE)) {
      const w = gelenkWinkel(joints, k, fern);
      const ziel = Math.min(g.max, Math.max(g.min, w));
      if (Math.abs(ziel - w) < 1e-6) continue;
      // flexion-side angle grows when the distal ray turns clockwise (side +1)
      const delta = (ziel - w) * DEG * (g.side > 0 ? 1 : -1);
      const J = pick(joints, g.j, fern);
      for (const n of DISTAL[k]) {
        const key = name(n, fern);
        if (joints[key]) joints[key] = rotAround(P(joints[key]), J, delta);
      }
      korrigiert.push({ gelenk: k, seite: fern ? 'fern' : 'nah', von: w, auf: ziel });
    }
  }
  return korrigiert;
}
