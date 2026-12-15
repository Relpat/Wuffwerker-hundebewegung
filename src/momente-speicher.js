/** Moments kept in this browser (localStorage), shared by the simulation
 * page and the Posen-Generator (same origin). Newest first, at most MAX. */
const KEY = 'wuffwerker-momente', MAX = 20;

export function ladeMomente() {
  try { const l = JSON.parse(localStorage.getItem(KEY) || '[]'); return Array.isArray(l) ? l : []; }
  catch { return []; }
}

export function speichereMoment(rezept) {
  const id = 'm' + Date.now().toString(36);
  const liste = [{ id, ...rezept }, ...ladeMomente()].slice(0, MAX);
  try { localStorage.setItem(KEY, JSON.stringify(liste)); } catch { /* private mode: link still works this session */ }
  return id;
}

export function loescheMoment(id) {
  try { localStorage.setItem(KEY, JSON.stringify(ladeMomente().filter(m => m.id !== id))); } catch { /* ignore */ }
}
