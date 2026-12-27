// Small helpers shared by the page's parts.
import { algumRascunho, preencherRascunho, rascunho, temRascunho } from './rascunhos.js';
export { comeco } from '../lib/comeco.mjs';
export { esquecer, foiEscrito, preencherRascunho, rascunho, temRascunho } from './rascunhos.js';
export const $ = s => document.querySelector(s);
export const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
// Only http(s) links go into an href (already escaped for the double-quoted attribute).
export const urlSegura = u => (typeof u === 'string' && /^https?:\/\//i.test(u) ? esc(u) : null);

// The first sentence of a text. The dot of a number (1.5) or of an abbreviation (ex., máx. 3) does not end one, nor one that goes on in lower case.
const SEMPRE_SEGUE = /(?:^|[\s(“"])(?:ex|p|sr|sra|dr|dra|prof|vs|cf|obs|fig)\.$/i, ANTES_DE_NUMERO = /(?:^|[\s(“"])(?:aprox|máx|mín|pág|nº|n)\.$/i;
export function primeiraFrase(texto) {
  const t = String(texto ?? '').trim();
  for (const m of t.matchAll(/[.!?…]+["”’')]*(?=\s)/g)) {
    const fim = m.index + m[0].length, ate = t.slice(0, fim), depois = t.slice(fim).trimStart();
    if (/\p{L}{2}/u.test(ate) && !/^\p{Ll}/u.test(depois) && !SEMPRE_SEGUE.test(ate) && !(/^\d/.test(depois) && ANTES_DE_NUMERO.test(ate))) return ate;
  }
  return t;
}
// A rule of a style, in one line: whole when the owner wrote it (`dele`); of the others only the first sentence, which says that something was left out.
export function regraNaTela(regra, dele = false) { const r = String(regra ?? '').trim(), f = primeiraFrase(r); return dele || f === r ? r : /[^.]\.$/.test(f) ? `${f.slice(0, -1)}…` : `${f.replace(/…$/, '')} …`; }

export const dois = n => String(n).padStart(2, '0');
export const compacto = new Intl.NumberFormat('pt-BR', { notation: 'compact', maximumFractionDigits: 1 }); // 12000 → "12 mil"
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
// drawn again. The owner (data-id, or data-servico for a card of Conexões) has to be in what is drawn: on a box that stays, it would already be the next one's.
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
// ---- the scroll ----
// What is drawn again may be taller, or shorter, above what the person is looking at. `segurar(el)`, before, takes note of where things are in
// each column that scrolls; what it answers, after, puts one of them back where it was: what has the focus of the keyboard, when it is in
// view, or the first thing in view that is still there, on the side where the mouse is (two pieces side by side share one scroll). Reading from the top there is nothing to hold: what is new shows up there.
// Nothing moved, nothing is touched: writing the scroll would stop the one the person is in the middle of.
const ROLAM = '.rolagem, .lado-detalhe, .lado-lista, #sala-corpo', COISAS = 'button, a, input, textarea, select, summary, label, h2, h3, h4, p, li, dd, img';
const nomeDa = c => (c.dataset.foco ? c.tagName + c.dataset.foco : c.outerHTML), topoDe = c => c.getBoundingClientRect().top;
const daColuna = r => { const unicas = new Map(); for (const c of r.querySelectorAll(COISAS)) if (c.closest(ROLAM) === r) { const n = nomeDa(c); unicas.set(n, unicas.has(n) ? null : c); } return unicas; };
const preso = (c, r) => { for (let e = c; e !== r; e = e.parentElement) if (getComputedStyle(e).position === 'sticky') return true; return false; }; // it does not go along with the scroll
const vemAntes = (a, b) => !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
function segurar(el) {
  const foco = document.activeElement, colunas = [...el.querySelectorAll(ROLAM), el.closest(ROLAM)].filter(r => r?.clientHeight && /auto|scroll/.test(getComputedStyle(r).overflowY)).map(r => {
    const { top, bottom } = r.getBoundingClientRect(), naVista = (c, desde) => { const b = c.getBoundingClientRect(); return b.height > 0 && b.top < bottom && desde(b) >= top - 1; };
    const comFoco = foco.closest(ROLAM) === r && foco.matches(':focus-visible') && naVista(foco, b => b.bottom) && !preso(foco, r) ? topoDe(foco) : null;
    const lado = [...r.querySelectorAll('[data-parte]:hover')].at(-1); // the innermost
    return { r, comFoco, vistas: r.scrollTop > 0 ? [...daColuna(r)].filter(([, c]) => c && naVista(c, b => b.top) && !preso(c, r)).map(([nome, c]) => ({ nome, c, y: topoDe(c), doLado: !!lado?.contains(c) })) : [] };
  });
  return () => { for (const { r, comFoco, vistas } of colunas) {
    if (!r.isConnected) continue; // something else was opened there
    const agora = foco.isConnected ? foco : document.activeElement; let anda = comFoco !== null && r.contains(agora) && agora.checkVisibility() ? topoDe(agora) - comFoco : null;
    if (anda === null && vistas.length) {
      const novas = daColuna(r), todas = vistas.map(v => ({ ...v, c: v.c.isConnected ? v.c : novas.get(v.nome) })).filter(v => v.c?.checkVisibility()), doLado = todas.filter(v => v.doLado), ficaram = doLado.length ? doLado : todas;
      // One that went to another place of the list is not to be followed: the first one that keeps its order among the others is.
      const certas = ficaram.map((v, i) => ficaram.filter((o, k) => k !== i && vemAntes(o.c, v.c) === k < i).length), v = ficaram[certas.indexOf(Math.max(...certas))]; if (v) anda = topoDe(v.c) - v.y;
    }
    if (Math.abs(anda) >= 1) r.scrollTop += anda;
  } };
}
const ultimos = new WeakMap();
// `arrumar`: what still changes in it by hand, before anyone sees it.
export function pintar(el, html, arrumar = () => {}) {
  if (ultimos.get(el) === html) { arrumar(); return false; }
  const soltar = segurar(el), foco = document.activeElement, dentro = el.contains(foco), chave = dentro ? foco.dataset.rascunho : null, quem = dentro && !chave ? quemE(foco) : null;
  const cursor = chave ? [foco.selectionStart, foco.selectionEnd, foco.scrollTop] : null;
  const mudaram = trocar(el, molde(ultimos.get(el) || ''), molde(html)); ultimos.set(el, html);
  for (const p of mudaram) for (const c of p.querySelectorAll('[data-rascunho]')) if (temRascunho(c.dataset.rascunho)) c.value = rascunho(c.dataset.rascunho);
  if (dentro && !foco.isConnected) { // otherwise what had the focus was not touched
    const novo = chave && el.querySelector(`[data-rascunho="${CSS.escape(chave)}"]`);
    if (novo) { novo.focus({ preventScroll: true }); if (cursor[0] != null) novo.setSelectionRange(cursor[0], cursor[1]); novo.scrollTop = cursor[2]; }
    oMesmo(el, quem)?.focus({ preventScroll: true });
  }
  arrumar(); soltar(); return true;
}
// Something written and not sent yet, on the screen or kept for when its window opens again.
const GUARDAM = '#nc-tema, #nc-texto'; // out of the rooms, the fields that keep the text with their window closed
const guardam = []; // who else keeps a text with its window closed: functions that say if there is one now
export const tambemGuarda = fn => guardam.push(fn);
export const temTextoDigitado = () => guardam.some(fn => fn()) || algumRascunho() || [...document.querySelectorAll('textarea, input[type="text"], input[type="password"], input[type="email"]')].some(c => (c.matches(GUARDAM) || c.checkVisibility()) && c.value.trim() && c.value !== c.defaultValue);
const SE_SALVAM = '[data-campo-slide], [data-cor-texto], [data-nome-no-tweet]'; // on their own, a moment after the last key
export const guardarRascunhos = el => el.addEventListener('input', e => { const c = e.target.dataset?.rascunho; if (c) preencherRascunho(c, e.target.value, { salvaSozinho: e.target.matches(SE_SALVAM) }); });

// "Enviando…" while a file goes up.
export async function comAviso(nome, fn) {
  const el = $('#envio'); el.textContent = `Enviando ${nome}…`; el.hidden = false;
  try { return await fn(); } finally { el.hidden = true; }
}

// The clipboard only answers while the page has the focus; the old way works for the rest.
export async function copiar(texto) {
  try { await navigator.clipboard.writeText(texto); return; } catch {}
  const t = document.createElement('textarea'); t.value = texto; t.style.cssText = 'position:fixed;opacity:0'; (document.querySelector('.janela.aberta') || document.body).append(t);
  t.select(); const deu = document.execCommand('copy'); t.remove();
  if (!deu) throw new Error('O navegador não deixou copiar. Selecione o texto e copie na mão.');
}

// A short notice at the bottom of the screen, with an optional button.
let sumir, alto; // `alto`: how tall it is, for a window as tall as the screen to give it room (shell.html)
// `botao`: its text or, for more than one, a list of [text, what it does]. `de`: what it is about; opening that takes the notice out of the way.
// `fica`: until she closes it, or it is taken out of the way. One that comes by itself meanwhile (a video that got ready) shows, and then this one comes back.
let fixo = null;
const some = () => { const el = $('#aviso'); el.hidden = true; if (fixo && el.dataset.de !== fixo[3]) avisar(...fixo); };
export function avisar(texto, botao = null, aoClicar = null, de = '', fica = false) {
  if (fica) fixo = [texto, botao, aoClicar, de, fica]; else if (de.startsWith('dia-')) fixo = null; // about a day too: the last one is what counts
  const el = $('#aviso'), botoes = [...(Array.isArray(botao) ? botao : botao ? [[botao, aoClicar]] : []), ...(fica ? [['Fechar', () => {}]] : [])]; clearTimeout(sumir); el.dataset.de = de;
  el.innerHTML = `<span>${esc(texto)}</span>${botoes.map(([nome]) => `<button type="button">${esc(nome)}</button>`).join('')}`;
  el.querySelectorAll('button').forEach((b, i) => b.addEventListener('click', () => { if (fica) fixo = null; some(); botoes[i][1](); }));
  el.hidden = false; (alto ||= new ResizeObserver(() => document.documentElement.style.setProperty('--alto-do-aviso', `${el.offsetHeight}px`))).observe(el);
  if (!fica) sumir = setTimeout(some, 7000);
}
export const tirarAviso = () => { fixo = null; $('#aviso').hidden = true; };
export const tirarAvisoDe = id => { const el = $('#aviso'); if (id && fixo?.[3] === id) fixo = null; if (id && el.dataset.de === id) some(); };
