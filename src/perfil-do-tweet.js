// The photo and the name that a Tweet carries. The photo is asked for in the window of a new carousel, lives in "Sua marca" and can also be
// sent from a carousel that waits for a style: the same circle everywhere, cropped the way the slide crops it (lib/pagina-de-slides.mjs).
// The crop shows up while the hand moves and saves itself. It never goes into the HTML that is compared: pintarRetratos() puts it on the
// screen, so saving does not redraw the circle under the mouse.
import { api } from './api.js';
import { botaoDeArquivo, campoDeArquivo } from './arquivo.js';
import { avisar, comAviso, esc, esquecer } from './util.js';

const PADRAO = { x: 50, y: 50, zoom: 1 }, MAIS_PERTO = 3, ESPERA = 350, PASSO = 0.04; // PASSO: how much of the circle one arrow key moves
let marca = null, perfil = { nome: '', instagram: '' }; // what the server said last; null: not read yet
let recorte = null, relogio = null, salvando = null; // the crop that the server does not have yet
let enviando = null, erro = '', nova = false; // `nova`: the photo was sent a moment ago, so its crop is still on the table
let versao = Date.now(), vez = 0; // of the photo, for its address; of what was changed here, so that an older reading does not undo it
const ouvintes = [];
export const aoMudarPerfil = fn => ouvintes.push(fn);
const mudou = () => { for (const fn of ouvintes) fn(); pintarRetratos(); };

// ---- what is known ----
export const vezDaMarca = () => vez;
export function receberMarca(m, daVez = vez) { if (daVez !== vez) return; const antes = JSON.stringify(marca); marca = m; if (JSON.stringify(m) !== antes) mudou(); }
export const aMarca = () => marca;
export const temFoto = () => !!marca?.foto;
export const enviandoFoto = () => !!enviando;
export const nomeNoTweet = () => marca?.nomeNoTweet || perfil.nome || '';
export const arrobaNoTweet = () => perfil.instagram || '';
export async function lerPerfil() { try { const p = (await api.get('/api/cerebro')).perfil; if (p?.nome !== perfil.nome || p?.instagram !== perfil.instagram) { perfil = { nome: p?.nome || '', instagram: p?.instagram || '' }; mudou(); } } catch (e) { console.warn('perfil:', e.message); } }
// Opening the window again: what was said about the last sending is over.
export function recomecarFoto() { nova = false; if (!enviando) erro = ''; }
const recorteAtual = () => recorte || marca?.foto || PADRAO;

// ---- drawing ----
const primeiraLetra = nome => (nome.match(/[\p{L}\p{N}]/u)?.[0] || [...nome][0] || '').toUpperCase(); // as in lib/desenho-do-tweet.mjs
const foto = () => `<img data-retrato src="/api/marca/foto?v=${versao}" alt="" draggable="false">`;
export const retrato = () => `<span class="retrato">${temFoto() ? foto() : esc(primeiraLetra(nomeNoTweet()))}</span>`;
const erroDaFoto = () => (erro ? `<div class="erro" role="alert">${esc(erro)}</div>` : '');
const botaoDaFoto = texto => botaoDeArquivo('foto-de-perfil', enviando ? 'Enviando…' : texto, { ocupado: !!enviando });
// `mais`: other buttons for the same row.
export const ajustarFoto = (mais = '') => `<div class="ajustar-foto"><div class="retrato" data-enquadrar tabindex="0" data-foco="enquadrar" role="group" aria-label="Recorte da sua foto. As setas do teclado mudam de lugar.">${foto()}</div>
  <div><small data-dica-do-recorte></small><label class="aproximar">Aproximar<input type="range" min="1" max="${MAIS_PERTO}" step="0.05" data-aproximar data-foco="aproximar"></label><div class="botoes">${botaoDaFoto('Trocar a foto')}${mais}</div></div></div>${erroDaFoto()}`;
// Where a Tweet is about to be made: the photo to send, or the one just sent to adjust. One that was already there asks for nothing.
const SEM_FOTO = 'Sem foto, vai a primeira letra do seu nome.';
export const pedirFoto = ({ texto = SEM_FOTO, titulo = '', mais = '' } = {}) => (temFoto() ? (nova ? ajustarFoto() : '') : !marca ? ''
  : `<div class="pedir-foto">${retrato()}<div>${titulo ? `<b>${esc(titulo)}</b>` : ''}<small>${esc(texto)}</small></div><div class="botoes">${botaoDaFoto('Mandar a foto')}${mais}</div></div>${erroDaFoto()}`);
// How far the photo goes past the circle on each side (px): with nothing past it, there is nowhere to drag to.
function sobra(img) {
  const lado = img.parentElement.clientWidth, { naturalWidth: w, naturalHeight: h } = img, k = lado / Math.min(w, h) * recorteAtual().zoom; return w && h ? { x: w * k - lado, y: h * k - lado } : { x: 0, y: 0 };
}
export function pintarRetratos(raiz = document) {
  const { x, y, zoom } = recorteAtual();
  for (const i of raiz.querySelectorAll('[data-retrato]')) { i.style.objectPosition = i.style.transformOrigin = `${x}% ${y}%`; i.style.transform = `scale(${zoom})`; }
  for (const c of raiz.querySelectorAll('[data-aproximar]')) if (Number(c.value) !== zoom) c.value = zoom;
  for (const d of raiz.querySelectorAll('[data-dica-do-recorte]')) {
    const i = d.closest('.ajustar-foto').querySelector('img'), s = sobra(i), texto = i.naturalWidth && s.x < 1 && s.y < 1 ? 'Aproxime a foto pra poder mudar de lugar.' : 'Arraste a foto, ou use as setas do teclado, até o rosto ficar no meio.'; if (d.textContent !== texto) d.textContent = texto;
  }
}

// ---- the crop ----
const cortar = (n, min, max) => Math.min(max, Math.max(min, Math.round(n * 100) / 100));
function mudarRecorte(novo) {
  const era = recorteAtual(); recorte = { x: cortar(novo.x ?? era.x, 0, 100), y: cortar(novo.y ?? era.y, 0, 100), zoom: cortar(novo.zoom ?? era.zoom, 1, MAIS_PERTO) };
  vez++; pintarRetratos(); clearTimeout(relogio); relogio = setTimeout(() => guardarRecorte().catch(e => avisar(e.message)), ESPERA);
}
// The photo goes with the hand: `dx` and `dy` in px.
function andar(img, dx, dy) { const s = sobra(img), { x, y } = recorteAtual(); mudarRecorte({ x: s.x >= 1 ? x - dx / s.x * 100 : x, y: s.y >= 1 ? y - dy / s.y * 100 : y }); }
function guardarRecorte() {
  clearTimeout(relogio);
  return (salvando ||= (async () => { while (recorte) { const este = recorte, m = await api.post('/api/marca', { foto: este }); marca = m; if (recorte === este) { recorte = null; vez++; } } })().finally(() => { salvando = null; }));
}
// Before anything uses the photo: what is going up arrived and the crop on the screen is kept. A photo that did not go up says why (its place on
// the screen says it too).
export async function perfilGuardado() { if (enviando) { await enviando; if (erro) throw new Error(erro); } if (recorte) await guardarRecorte(); }

// ---- the file and the name ----
const mandar = arquivo => (enviando ||= (async () => {
  erro = ''; vez++; const daVez = vez;
  try { marca = await comAviso(arquivo.name, () => api.uploadFotoDePerfil(arquivo)); if (vez === daVez) vez++; clearTimeout(relogio); recorte = null; versao++; nova = true; }
  catch (e) { erro = e instanceof TypeError ? 'Não consegui enviar a foto. Tente de novo.' : e.message; } // TypeError: the sending itself fell, in the browser's English
  if (erro && ![...document.querySelectorAll('.pedir-foto, .ajustar-foto')].some(c => c.checkVisibility())) avisar(erro); // the window it was sent from is closed
})().finally(() => { enviando = null; mudou(); }));
export async function tirarFoto() { clearTimeout(relogio); recorte = null; erro = ''; marca = await api.del('/api/marca/foto'); vez++; nova = false; mudou(); }
const NOME = 'nome-no-tweet';
export const campoDoNome = () => `<input type="text" data-nome-no-tweet data-rascunho="${NOME}" value="${esc(nomeNoTweet())}" autocomplete="off" aria-label="Nome no tweet">`;
// The same as in the profile (or nothing) goes on following the profile.
async function guardarNome(c) {
  const nome = c.value.trim(), novo = nome === perfil.nome ? '' : nome;
  try { if (novo !== (marca?.nomeNoTweet || '')) { marca = await api.post('/api/marca', { nomeNoTweet: novo }); vez++; } if (c.value.trim() !== nome) return; esquecer(NOME); c.value = nomeNoTweet(); mudou(); } catch (e) { avisar(e.message); }
}

export function iniciarPerfilDoTweet() {
  campoDeArquivo('foto-de-perfil', { aceita: 'image/*', enviar: ([f]) => { mandar(f); mudou(); } });
  let mao = null; // the photo being dragged
  document.addEventListener('pointerdown', e => { const c = e.target.closest?.('[data-enquadrar]'); if (!c || e.button) return; c.setPointerCapture(e.pointerId); mao = { img: c.querySelector('img'), x: e.clientX, y: e.clientY }; });
  document.addEventListener('pointermove', e => { if (!mao) return; andar(mao.img, e.clientX - mao.x, e.clientY - mao.y); Object.assign(mao, { x: e.clientX, y: e.clientY }); });
  for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) document.addEventListener(ev, () => { mao = null; });
  document.addEventListener('keydown', e => {
    const seta = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key], c = e.target;
    if (seta && c.matches?.('[data-enquadrar]')) { e.preventDefault(); e.stopPropagation(); const p = c.clientWidth * PASSO; andar(c.querySelector('img'), seta[0] * p, seta[1] * p); }
    else if (e.key === 'Enter' && c.dataset?.nomeNoTweet !== undefined) { e.preventDefault(); guardarNome(c); }
  });
  document.addEventListener('input', e => { if (e.target.dataset?.aproximar !== undefined) mudarRecorte({ zoom: Number(e.target.value) }); });
  document.addEventListener('change', e => { if (e.target.dataset?.nomeNoTweet !== undefined) guardarNome(e.target); });
  document.addEventListener('load', e => { if (e.target.dataset?.retrato !== undefined) pintarRetratos(); }, true); // only now its size is known
  lerPerfil(); addEventListener('perfil-salvo', lerPerfil);
}
