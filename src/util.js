// Small helpers shared by the page's parts.
export const $ = s => document.querySelector(s);
export const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
// Only http(s) links go into an href (already escaped for the double-quoted attribute).
export const urlSegura = u => (typeof u === 'string' && /^https?:\/\//i.test(u) ? esc(u) : null);

export const dois = n => String(n).padStart(2, '0');
export const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;
export const horaTexto = iso => new Date(iso).toLocaleString('pt-BR', { weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
export const diaTexto = quando => new Date(quando).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' });

// Repaints `el` only when its HTML changed. What the person is typing (fields with data-rascunho), the focus and
// the cursor survive the repaint.
const rascunhos = new Map(), ultimos = new WeakMap();
export const rascunho = chave => rascunhos.get(chave) || '';
export const esquecer = chave => rascunhos.delete(chave);
export const preencherRascunho = (chave, valor) => rascunhos.set(chave, valor); // a field that opens already filled
export function pintar(el, html) {
  if (ultimos.get(el) === html) return false;
  const foco = document.activeElement, dentro = el.contains(foco), chave = dentro ? foco.dataset.rascunho : null, marca = dentro && !chave ? foco.dataset.foco : null;
  const cursor = chave ? [foco.selectionStart, foco.selectionEnd, foco.scrollTop] : null;
  ultimos.set(el, html); el.innerHTML = html;
  for (const c of el.querySelectorAll('[data-rascunho]')) if (rascunhos.has(c.dataset.rascunho)) c.value = rascunhos.get(c.dataset.rascunho);
  const novo = chave && el.querySelector(`[data-rascunho="${CSS.escape(chave)}"]`);
  if (novo) { novo.focus({ preventScroll: true }); if (cursor[0] != null) novo.setSelectionRange(cursor[0], cursor[1]); novo.scrollTop = cursor[2]; }
  if (marca) el.querySelector(`[data-foco="${CSS.escape(marca)}"]`)?.focus({ preventScroll: true }); // buttons that stay in place (the arrows)
  return true;
}
export const guardarRascunhos = el => el.addEventListener('input', e => { const c = e.target.dataset?.rascunho; if (c) rascunhos.set(c, e.target.value); });

// "Enviando…" while a file goes up.
export async function comAviso(nome, fn) {
  const el = $('#envio'); el.textContent = `Enviando ${nome}…`; el.hidden = false;
  try { return await fn(); } finally { el.hidden = true; }
}

// A short notice at the bottom of the screen, with an optional button.
let sumir;
// `de`: what it is about; opening that takes the notice out of the way.
export function avisar(texto, botao = null, aoClicar = null, de = '') {
  const el = $('#aviso'); clearTimeout(sumir); el.dataset.de = de;
  el.innerHTML = `<span>${esc(texto)}</span>${botao ? `<button type="button">${esc(botao)}</button>` : ''}`;
  if (botao) el.querySelector('button').addEventListener('click', () => { el.hidden = true; aoClicar(); });
  el.hidden = false;
  sumir = setTimeout(() => { el.hidden = true; }, 7000);
}
export const tirarAvisoDe = id => { const el = $('#aviso'); if (id && el.dataset.de === id) el.hidden = true; };
