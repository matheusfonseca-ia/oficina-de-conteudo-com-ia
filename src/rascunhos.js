// What was written and not sent yet, by field (`data-rascunho`). It outlives a repaint and a closed window and, kept by the browser for this tab, the
// page loaded again. A browser that keeps nothing (denied, or full) only loses that last part.
const CHAVE = 'ofc-rascunhos';
const soAqui = new Set(); // the ones the browser never keeps: a field that saves itself would come back with an old text over what the server has
function lerGuardados() { try { return Object.entries(JSON.parse(sessionStorage.getItem(CHAVE)) || {}).filter(([, t]) => typeof t === 'string'); } catch { return []; } }
const rascunhos = new Map(lerGuardados());
const daPropriaPagina = new Map(); // what the page itself put in a field: while it is still that, nobody wrote anything
const escrito = ([chave, texto]) => daPropriaPagina.get(chave) !== texto;
function guardar() {
  const l = [...rascunhos].filter(r => !soAqui.has(r[0]) && escrito(r));
  try { if (l.length) sessionStorage.setItem(CHAVE, JSON.stringify(Object.fromEntries(l))); else sessionStorage.removeItem(CHAVE); } catch { /* only the page loaded again loses them */ }
}
export const rascunho = chave => rascunhos.get(chave) || '';
export const temRascunho = chave => rascunhos.has(chave); // an empty one counts: she took everything out
export const foiEscrito = chave => rascunhos.has(chave) && escrito([chave, rascunhos.get(chave)]);
export function esquecer(chave) { daPropriaPagina.delete(chave); const tinha = rascunhos.delete(chave); if (tinha) guardar(); return tinha; }
// `daPagina`: a field that opens already filled with what is saved.
export function preencherRascunho(chave, valor, { salvaSozinho = false, daPagina = false } = {}) { rascunhos.set(chave, valor); if (salvaSozinho) soAqui.add(chave); if (daPagina) daPropriaPagina.set(chave, valor); guardar(); }
export const algumRascunho = () => [...rascunhos].some(r => r[1]?.trim() && escrito(r));
