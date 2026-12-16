/** Stage E5 – Lenny's comic head on the 3D body.
 *
 * Patrick (14.12.2026): a computed 3D face looks surreal; the drawn comic
 * head ("Kopf A", half profile with human-like eyes and mimik) should stay.
 * So the body is computed in 3D, the head is drawn: Kopf A and four more
 * drawn views in the same style. Which view is shown follows the direction
 * the head points to, seen from the camera:
 *
 *   seite       pure profile, one eye
 *   halb        Kopf A (the website head, unchanged)
 *   vorn        facing the viewer, both eyes, both ears
 *   halbHinten  turned away, near ear, a bit of nose and beard at the edge
 *   hinten      back of the head, both ears, no face
 *   oben        seen from above: skull and muzzle, brows, ears to the sides
 *
 * Views to the other side are mirrored. Between two views the head is
 * squeezed a little for a few degrees ("Comic-Wechsel"), so the swap reads
 * as a quick turn and not as a jump.
 *
 * All drawings face left with the nose to the left, like Kopf A; `PIVOT` is
 * the point that sits on the skull centre of the 3D skeleton.
 */
import { lennyKopf, mimiken } from '../vendor/baukasten/lenny.mjs';
import { wolke, rund } from '../vendor/baukasten/formen.mjs';
import { farben as STIL } from '../vendor/baukasten/stil.mjs';
import { mulMV } from './skeleton3d.js';
import { posedFace } from './volumes.js';

const r1 = v => Math.round(v * 10) / 10;
const deg = r => r * 180 / Math.PI;

/** Skull centre of each drawing (drawing units). */
export const PIVOT = Object.freeze({
  seite: [205, -45], halb: [205, -45], vorn: [0, -40], halbHinten: [190, -45], hinten: [0, -40], oben: [205, 0],
});

/** Azimuth borders (deg, 0 = profile, +90 = facing the viewer, −90 = away)
 * and the elevation above which the top view is used. */
export const GRENZEN = Object.freeze([-67.5, -22.5, 22.5, 67.5]);
const NAMEN = ['hinten', 'halbHinten', 'seite', 'halb', 'vorn'];
export const OBEN_AB = 72;
/** Squeeze of the comic swap: width (deg) and depth. */
export const WECHSEL = Object.freeze({ breite: 9, tiefe: .22 });

/** Size of the drawn head: drawing units per px (Kopf A: 250 units from the
 * nose to the back of the skull, scaled like the 2D generator). */
export const KOPF_MASS = 1.3;

/** Which view, where and how big. `sk` = pose3d skeleton, `cam` = view(). */
export function kopfAnsicht(sk, cam, { mass = KOPF_MASS } = {}) {
  const R = sk.bones['occiput>nose'].R;
  const M = cam.M;
  const toCam = v => mulMV(M, mulMV(R, v));
  const f = toCam([1, 0, 0]), u = toCam([0, -1, 0]);
  // azimuth in the plane of the head: profile 0, towards the viewer +90
  let a = deg(Math.atan2(-f[2], f[0]));
  const spiegeln = Math.abs(a) <= 90; // drawings face left; nose to the right → mirror
  if (!spiegeln) a = Math.sign(a) * (180 - Math.abs(a));
  const e = deg(Math.asin(Math.max(-1, Math.min(1, -u[2])))); // looking down on the head
  const F = posedFace(sk);
  const c = cam.project(...F.skull);
  const s = Math.hypot(...[0, 1, 2].map(k => sk.pos.nose[k] - sk.pos.occiput[k])) / 250 * mass;
  const bump = d => Math.max(0, 1 - Math.abs(d) / WECHSEL.breite);
  let ansicht, dreh, quetsch;
  if (e > OBEN_AB) {
    ansicht = 'oben';
    // the drawing faces left; turn it so the nose points along the head
    dreh = deg(Math.atan2(f[1], f[0])) - 180;
    quetsch = 1 - WECHSEL.tiefe * bump(e - OBEN_AB);
    return { ansicht, spiegeln: false, x: r1(c.x), y: r1(c.y), d: c.d, dreh: r1(dreh), s, quetsch, azimut: a, hoehe: e };
  }
  const i = GRENZEN.findIndex(g => a < g);
  ansicht = NAMEN[i < 0 ? NAMEN.length - 1 : i];
  // roll of the head in the picture: where its "up" points on screen
  dreh = deg(Math.atan2(u[0], -u[1]));
  quetsch = 1 - WECHSEL.tiefe * Math.max(bump(e - OBEN_AB), ...GRENZEN.map(g => bump(a - g)));
  return { ansicht, spiegeln, x: r1(c.x), y: r1(c.y), d: c.d, dreh: r1(dreh), s, quetsch, azimut: a, hoehe: e };
}

const RUND0 = 'stroke-linecap="round" fill="none"';

/** Eye, brow and mouth of a mimik (same shapes as Kopf A). */
function gesicht(m, F) {
  const auge = ([cx, cy], g, blick = 0.35) => {
    const rx = 15 * g, ry = 17 * g;
    switch (m.auge) {
      case 'zu': return `<path d="M${cx - rx} ${cy}q${rx} ${ry * 0.8} ${rx * 2} 0" stroke="${F.navy}" stroke-width="${5 * g}" ${RUND0}/>`;
      case 'lachen': return `<path d="M${cx - rx} ${cy + 4}q${rx} ${-ry * 1.3} ${rx * 2} 0" stroke="${F.navy}" stroke-width="${6 * g}" ${RUND0}/>`;
      case 'halb': return `<ellipse cx="${cx}" cy="${cy + 3}" rx="${rx}" ry="${ry * 0.85}" fill="${F.navy}"/><path d="M${cx - rx - 3} ${cy - 2}h${rx * 2 + 6}V${cy - ry - 6}H${cx - rx - 3}Z" fill="${F.fell}"/><path d="M${cx - rx - 2} ${cy - 1}h${rx * 2 + 4}" stroke="${F.navy}" stroke-width="${4 * g}" ${RUND0}/>`;
      case 'angst': return `<ellipse cx="${cx}" cy="${cy}" rx="${rx * 1.15}" ry="${ry * 1.15}" fill="#FFFFFF"/><circle cx="${cx + rx * blick}" cy="${cy + 2}" r="${rx * 0.72}" fill="${F.navy}"/>`;
      default: {
        const gross = m.auge === 'glanz' ? 1.25 : m.auge === 'gross' ? 1.12 : 1;
        return `<ellipse cx="${cx}" cy="${cy}" rx="${rx * gross}" ry="${ry * gross}" fill="${F.navy}"/><circle cx="${cx + rx * blick}" cy="${cy - ry * 0.4}" r="${(m.auge === 'glanz' ? 7 : 5.5) * g}" fill="${F.creme}"/><circle cx="${cx - rx * blick}" cy="${cy + ry * 0.4}" r="${(m.auge === 'glanz' ? 4 : 2.6) * g}" fill="${F.creme}"/>`;
      }
    }
  };
  // `innen` = -1 when the inner end (towards the nose) is on the left
  const braue = ([cx, cy], g, nah, innen = -1) => {
    let [i, mi, a] = { weich: [0, -4, 0], hoch: [-4, -10, -4], eine: nah ? [-6, -14, -2] : [0, -2, 2], sorge: [-14, -4, 8], tief: [4, 2, 4] }[m.braue];
    if (innen > 0) [i, a] = [a, i];
    const w = 18 * g, h = cy - 26 * g;
    return `<path d="M${cx - w} ${h + i}Q${cx} ${h + mi - 6} ${cx + w} ${h + a}" stroke="${F.fellOhrDunkel}" stroke-width="${8 * g}" ${RUND0}/>`;
  };
  return { auge, braue };
}

/** Kopf A's ear, hanging at (x, y); `seite` = +1 normal, −1 mirrored. */
function ohr(m, F, x, y, { seite = 1, schmal = 1, name }) {
  const lageO = m.ohr < 0 ? `translate(${x + 12 * seite} ${y + m.ohr * 1.4}) rotate(${-m.ohr * 0.35 * seite}) scale(${seite * schmal} .9)`
    : `translate(${x} ${y}) rotate(${-m.ohr * seite})${m.ohr > 40 ? ` scale(${.88 * seite * schmal} .74)` : ` scale(${seite * schmal} 1)`}`;
  return `<g class="l-ohr l-o-${name}"><g transform="${lageO}"><path d="${wolke([[-26, -6], [10, -14], [38, 20], [46, 80], [36, 150], [6, 176], [-30, 160], [-46, 100], [-44, 40]], 22)}" fill="${F.fellOhr}"/>`
    + `<path d="${rund([[-8, 30], [20, 40], [24, 110], [0, 150], [-22, 120], [-26, 60]])}" fill="${F.fellOhrDunkel}" fill-opacity=".55"/></g></g>`;
}

/** Muzzle of the front view (beard, nose, mouth) a bit smaller (Patrick 14.12.2026). */
const FANG = 'translate(0 40) scale(.8) translate(0 -40)';

const NASE = (F, x, y, rx = 27, ry = 22) => `<g class="l-nase"><ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" fill="${F.nase}"/><ellipse cx="${x - rx * .3}" cy="${y - ry * .36}" rx="${rx * .33}" ry="${ry * .23}" fill="#FFFFFF" fill-opacity=".45"/></g>`;

/** Drawings of the views (facing left, nose left), as SVG markup. */
const ZEICHNUNG = {
  halb: (name) => lennyKopf({ x: 0, y: 0, mimik: name }),
  seite(name, m, F) {
    const { auge, braue } = gesicht(m, F);
    const kopf = [[-22, -22], [34, -46], [92, -74], [116, -124], [168, -162], [236, -166], [292, -136], [324, -80], [328, -20], [306, 34], [256, 64], [190, 74], [128, 70], [66, 66], [14, 50], [-22, 18]];
    const bart = [[-18, 10], [30, 2], [84, 10], [126, 28], [140, 56], [114, 74], [60, 74], [10, 58], [-18, 34]];
    const maul = { laecheln: `<path d="M8 24q10 12 30 8" stroke="${F.maul}" stroke-width="4.5" ${RUND0}/>`, zu: `<path d="M8 24q14 8 34 2" stroke="${F.maul}" stroke-width="4.5" ${RUND0}/>`, eng: `<path d="M12 26q10 -2 22 0" stroke="${F.maul}" stroke-width="4.5" ${RUND0}/>`,
      offen: `<path d="M4 22Q10 60 40 58Q62 54 66 26Q34 34 4 22Z" fill="${F.maul}"/><g class="l-zunge"><path d="M14 44Q22 74 42 68Q54 62 52 44Q34 52 14 44Z" fill="${F.zunge}"/></g>` }[m.maul];
    return `<path d="${wolke(kopf, 28)}" fill="${F.fell}"/><path d="${wolke(bart, 26)}" fill="${F.fellBart}" fill-opacity=".42"/>`
      + `<ellipse cx="176" cy="-22" rx="17" ry="10" fill="${F.rotHell}" fill-opacity=".3"/>`
      + `<g class="l-augen l-a-${name}">${auge([140, -66], 1, .5)}</g><g class="l-brauen l-b-${name}">${braue([140, -66], 1, true)}</g>`
      + maul + NASE(F, -8, -6, 22, 20) + ohr(m, F, 246, -114, { name });
  },
  vorn(name, m, F) {
    const { auge, braue } = gesicht(m, F);
    // narrow, long Lagotto face (Patrick: front view was too wide and round)
    const kopf = [[-112, -60], [-104, -128], [-66, -172], [-22, -184], [22, -184], [66, -172], [104, -128], [112, -60], [100, 0], [76, 50], [48, 88], [0, 100], [-48, 88], [-76, 50], [-100, 0]];
    const bart = [[-58, 14], [-26, 4], [26, 4], [58, 14], [66, 52], [38, 92], [-38, 92], [-66, 52]];
    const maul = { laecheln: `<path d="M-26 38q12 14 26 2q14 12 26 -2" stroke="${F.maul}" stroke-width="4.5" ${RUND0}/>`, zu: `<path d="M-18 40q18 8 36 0" stroke="${F.maul}" stroke-width="4.5" ${RUND0}/>`, eng: `<path d="M-12 42h24" stroke="${F.maul}" stroke-width="4.5" ${RUND0}/>`,
      offen: `<path d="M-30 34Q-26 76 0 76Q26 76 30 34Q0 44 -30 34Z" fill="${F.maul}"/><g class="l-zunge"><path d="M-18 56Q-16 88 0 88Q16 88 18 56Q0 64 -18 56Z" fill="${F.zunge}"/></g>` }[m.maul];
    // ears laid back (fear) seen from the front: narrow, close to the head, not spread out
    const mo = m.ohr > 40 ? { ...m, ohr: 10 } : m, schmal = m.ohr > 40 ? .6 : 1;
    return ohr(mo, F, -96, -116, { seite: -1, schmal: schmal * .85, name }) + ohr(mo, F, 96, -116, { seite: 1, schmal: schmal * .85, name })
      + `<path d="${wolke(kopf, 28)}" fill="${F.fell}"/><g transform="${FANG}"><path d="${wolke(bart, 26)}" fill="${F.fellBart}" fill-opacity=".42"/></g>`
      + `<ellipse cx="-58" cy="-20" rx="13" ry="8" fill="${F.rotHell}" fill-opacity=".3"/><ellipse cx="58" cy="-20" rx="13" ry="8" fill="${F.rotHell}" fill-opacity=".3"/>`
      + `<g class="l-augen l-a-${name}">${auge([-40, -70], .9, .2)}${auge([40, -70], .9, .2)}</g>`
      + `<g class="l-brauen l-b-${name}">${braue([-40, -70], .9, false, 1)}${braue([40, -70], .9, true, -1)}</g>`
      + `<g transform="${FANG}">` + maul + NASE(F, 0, 14, 24, 19) + '</g>';
  },
  halbHinten(name, m, F) {
    const kopf = [[40, -60], [90, -110], [160, -160], [236, -170], [296, -140], [330, -84], [334, -20], [310, 36], [258, 66], [190, 74], [128, 66], [70, 44], [40, 0]];
    // nose and beard just peek out at the front edge, behind the skull
    return `<path d="${wolke([[10, 4], [56, -4], [96, 14], [96, 56], [50, 66], [10, 40]], 24)}" fill="${F.fell}"/>`
      + `<path d="${wolke([[12, 22], [56, 18], [92, 34], [80, 62], [36, 62], [12, 44]], 22)}" fill="${F.fellBart}" fill-opacity=".42"/>`
      + NASE(F, 8, 0, 18, 18)
      + `<path d="${wolke(kopf, 28)}" fill="${F.fell}"/>`
      + `<path d="M120 -118q22 -10 44 -2" stroke="${F.fellOhrDunkel}" stroke-width="8" ${RUND0}/>`
      + ohr(m, F, 196, -112, { name, schmal: 1.05 });
  },
  hinten(name, m, F) {
    const kopf = [[-146, -40], [-136, -112], [-90, -164], [-28, -180], [28, -180], [90, -164], [136, -112], [146, -40], [126, 30], [80, 70], [0, 84], [-80, 70], [-126, 30]];
    return `<path d="${wolke(kopf, 28)}" fill="${F.fell}"/>`
      + ohr(m.ohr > 40 ? { ...m, ohr: 10 } : m, F, -122, -110, { seite: 1, schmal: m.ohr > 40 ? .6 : 1, name }) + ohr(m.ohr > 40 ? { ...m, ohr: 10 } : m, F, 122, -110, { seite: -1, schmal: m.ohr > 40 ? .6 : 1, name });
  },
  oben(name, m, F) {
    const kopf = [[-14, 0], [6, -46], [70, -70], [140, -100], [220, -116], [296, -92], [334, -40], [338, 40], [296, 92], [220, 116], [140, 100], [70, 70], [6, 46]];
    const ohrOben = sgn => `<g class="l-ohr l-o-${name}"><path d="${wolke([[180, sgn * 90], [250, sgn * 96], [272, sgn * 150], [240, sgn * 196], [196, sgn * 180], [176, sgn * 130]].map(([x, y]) => [x, y]), 22)}" fill="${F.fellOhr}"/></g>`;
    const { braue } = gesicht(m, F);
    return ohrOben(-1) + ohrOben(1)
      + `<path d="${wolke(kopf, 28)}" fill="${F.fell}"/>`
      + `<g transform="rotate(90 128 -60)">${braue([128, -40], .9, false)}</g><g transform="rotate(-90 128 60)" >${braue([128, 80], .9, false)}</g>`
      + NASE(F, -14, 0, 22, 28);
  },
};

/** The head as SVG at its anchor (from kopfAnsicht). */
export function kopfSvg(a, { mimik = 'freundlich', farben = {} } = {}) {
  const F = { ...STIL, ...farben };
  const name = mimiken[mimik] ? mimik : 'freundlich';
  const [px, py] = PIVOT[a.ansicht];
  const sx = a.s * a.quetsch * (a.spiegeln ? -1 : 1);
  return `<g class="kopf-${a.ansicht}" transform="translate(${a.x} ${a.y}) rotate(${a.dreh}) scale(${r1(sx * 1000) / 1000} ${r1(a.s * 1000) / 1000}) translate(${-px} ${-py})">`
    + `<g class="l-kopf l-k-${name}">${ZEICHNUNG[a.ansicht](name, mimiken[name], F)}</g></g>`;
}

/** Mimik per preset, as in the 2D Lenny look (render/lenny.js). */
const MIMIK = Object.freeze({
  locker: 'freundlich', sitz: 'freundlich', platz: 'freundlich', pfote: 'freude',
  spielverbeugung: 'freude', schnueffeln: 'konzentriert', starr: 'starr', angst: 'angst',
  wegsehen: 'wegsehen', schlafen: 'schlafen',
});
export const mimikFuer = pose => pose.render?.mimik || MIMIK[pose.preset] || 'freundlich';
