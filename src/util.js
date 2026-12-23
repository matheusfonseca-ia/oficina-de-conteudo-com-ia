// Small helpers shared by the page's parts.
export const $ = s => document.querySelector(s);
export const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
// Only http(s) links go into an href (already escaped for the double-quoted attribute).
export const urlSegura = u => (typeof u === 'string' && /^https?:\/\//i.test(u) ? esc(u) : null);

// Repaints `el` only when its HTML changed. What the person is typing (fields with data-rascunho), the focus and
// the cursor survive the repaint.
const rascunhos = new Map(), ultimos = new WeakMap();
export const rascunho = chave => rascunhos.get(chave) || '';
export const esquecer = chave => rascunhos.delete(chave);
export function pintar(el, html) {
  if (ultimos.get(el) === html) return false;
  const foco = document.activeElement, chave = el.contains(foco) ? foco.dataset.rascunho : null;
  const cursor = chave ? [foco.selectionStart, foco.selectionEnd, foco.scrollTop] : null;
  ultimos.set(el, html); el.innerHTML = html;
  for (const c of el.querySelectorAll('[data-rascunho]')) if (rascunhos.has(c.dataset.rascunho)) c.value = rascunhos.get(c.dataset.rascunho);
  const novo = chave && el.querySelector(`[data-rascunho="${CSS.escape(chave)}"]`);
  if (novo) { novo.focus({ preventScroll: true }); if (cursor[0] != null) novo.setSelectionRange(cursor[0], cursor[1]); novo.scrollTop = cursor[2]; }
  return true;
}
export const guardarRascunhos = el => el.addEventListener('input', e => { const c = e.target.dataset?.rascunho; if (c) rascunhos.set(c, e.target.value); });

// A short notice at the bottom of the screen, with an optional button.
let sumir;
export function avisar(texto, botao = null, aoClicar = null) {
  const el = $('#aviso'); clearTimeout(sumir);
  el.innerHTML = `<span>${esc(texto)}</span>${botao ? `<button type="button">${esc(botao)}</button>` : ''}`;
  if (botao) el.querySelector('button').addEventListener('click', () => { el.hidden = true; aoClicar(); });
  el.hidden = false;
  sumir = setTimeout(() => { el.hidden = true; }, 7000);
}
