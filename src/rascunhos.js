// What was written and not sent yet, by field (`data-rascunho`). It outlives a repaint and a closed window and, kept by the browser for this tab, the
// page loaded again. A browser that keeps nothing (denied, or full) only loses that last part.
const CHAVE = 'ofc-rascunhos';
const soAqui = new Set(); // the ones the browser never keeps: a field that saves itself would come back with an old text over what the server has
function lerGuardados() { try { return Object.entries(JSON.parse(sessionStorage.getItem(CHAVE)) || {}).filter(([, t]) => typeof t === 'string'); } catch { return []; } }
const rascunhos = new Map(lerGuardados());
function guardar() {
  const l = [...rascunhos].filter(([chave]) => !soAqui.has(chave));
  try { if (l.length) sessionStorage.setItem(CHAVE, JSON.stringify(Object.fromEntries(l))); else sessionStorage.removeItem(CHAVE); } catch { /* only the page loaded again loses them */ }
}
export const rascunho = chave => rascunhos.get(chave) || '';
export const temRascunho = chave => rascunhos.has(chave); // an empty one counts: she took everything out
export function esquecer(chave) { const tinha = rascunhos.delete(chave); if (tinha) guardar(); return tinha; }
export function preencherRascunho(chave, valor, { salvaSozinho = false } = {}) { rascunhos.set(chave, valor); if (salvaSozinho) soAqui.add(chave); guardar(); } // also a field that opens already filled
export const algumRascunho = () => [...rascunhos.values()].some(t => t?.trim());
