// Small helpers shared by the page's parts.
export { comeco } from '../lib/comeco.mjs';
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
// `data-parte="name"`: a piece redrawn on its own. While what is around the pieces stays the same, only the ones that changed are
// touched: a list that changes neither stops the video next to it nor moves the scroll of the other side. Pieces go inside pieces.
// The class of a piece may change by itself.
const molde = html => { const t = document.createElement('template'); t.innerHTML = '<div></div>'; const el = t.content.firstChild; el.innerHTML = html; return el; }; // inert: nothing in it loads
const partesDe = el => [...el.querySelectorAll('[data-parte]')].filter(p => { const dona = p.parentElement.closest('[data-parte]'); return !dona || dona === el || !el.contains(dona); });
const emVolta = el => { const c = el.cloneNode(true); for (const p of partesDe(c)) { p.innerHTML = ''; p.className = ''; } return c.innerHTML; };
function trocar(vivo, antes, agora, mudaram = []) {
  if (antes.innerHTML === agora.innerHTML) return mudaram;
  const [velhas, novas, vivas] = [antes, agora, vivo].map(partesDe);
  if (novas.length && novas.length === vivas.length && emVolta(antes) === emVolta(agora)) novas.forEach((p, i) => { if (velhas[i].className !== p.className) vivas[i].className = p.className; trocar(vivas[i], velhas[i], p, mudaram); });
  else { vivo.replaceChildren(...document.importNode(agora, true).childNodes); mudaram.push(vivo); }
  return mudaram;
}
// Which button (or field) is this one? Where it is, whose it is and its own key or, without one, what it does: the same answer after it is
// drawn again. The owner (data-id, data-servico) has to be in what is drawn: on a box that stays, it would already be the next one's.
// Two that give the same answer cannot be told apart, and an Enter on the wrong one does it to something else: then there is no answer.
function chaveDe(c) {
  const { foco, rascunho: campo, ...faz } = c.dataset, onde = c.parentElement?.closest('[id]')?.id, dono = c.parentElement?.closest('[data-id], [data-servico]')?.dataset;
  return [onde, JSON.stringify([dono?.id ?? dono?.servico, c.id || foco || campo || [faz, c.name, c.getAttribute('href'), /^(radio|checkbox)$/.test(c.type) ? c.value : '', Object.keys(faz).length || !c.matches('button, a, summary') ? '' : c.textContent.replace(/\d+/g, '')]])];
}
export function quemE(c) {
  if (!c?.dataset || c === document.body) return null;
  const [onde, chave] = chaveDe(c), quem = { tag: c.tagName, onde, chave, marcado: !!(c.id || c.dataset.foco || c.dataset.rascunho || c.parentElement?.closest('[data-id], [data-servico]')) };
  return iguais(document, quem).length === 1 ? quem : null;
}
const iguais = (raiz, quem, emQualquerLugar = false) => [...raiz.querySelectorAll(quem.tag)].filter(c => { const [onde, chave] = chaveDe(c); return chave === quem.chave && (emQualquerLugar || onde === quem.onde); });
const oUnico = lista => (lista.length === 1 ? lista[0] : null);
export const oMesmo = (raiz, quem) => (quem ? oUnico(iguais(raiz, quem)) : null);
// The same thing, of the same owner, now in another part of the page (a card that went to another room). With neither an owner nor a key it
// would only be one that says the same. `serve`: which ones count.
export const emOutraParte = (quem, serve) => (quem?.marcado ? oUnico(iguais(document, quem, true).filter(serve)) : null);
const rascunhos = new Map(), ultimos = new WeakMap();
export const rascunho = chave => rascunhos.get(chave) || '';
export const esquecer = chave => rascunhos.delete(chave);
export const preencherRascunho = (chave, valor) => rascunhos.set(chave, valor); // a field that opens already filled
export function pintar(el, html) {
  if (ultimos.get(el) === html) return false;
  const foco = document.activeElement, dentro = el.contains(foco), chave = dentro ? foco.dataset.rascunho : null, quem = dentro && !chave ? quemE(foco) : null;
  const cursor = chave ? [foco.selectionStart, foco.selectionEnd, foco.scrollTop] : null;
  const mudaram = trocar(el, molde(ultimos.get(el) || ''), molde(html)); ultimos.set(el, html);
  for (const p of mudaram) for (const c of p.querySelectorAll('[data-rascunho]')) if (rascunhos.has(c.dataset.rascunho)) c.value = rascunhos.get(c.dataset.rascunho);
  if (!dentro || foco.isConnected) return true; // what had the focus was not touched
  const novo = chave && el.querySelector(`[data-rascunho="${CSS.escape(chave)}"]`);
  if (novo) { novo.focus({ preventScroll: true }); if (cursor[0] != null) novo.setSelectionRange(cursor[0], cursor[1]); novo.scrollTop = cursor[2]; }
  oMesmo(el, quem)?.focus({ preventScroll: true });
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
