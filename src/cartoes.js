// The structure shared by Edição, Postagem and Análise, the same one of the Ideias: a folder for each video and, inside it,
// one card at a time with arrows and all the numbers on top. Each section says what its folders and cards are.
import { $, esc, dois, pintar, guardarRascunhos, avisar } from './util.js';
import { ehCarrossel } from '../lib/ficha.mjs';
import { mostrarSecao, secaoAtual, aoMudarSecao } from './secoes.js';

export const campo = (rotulo, html) => (html ? `<div class="campo"><dt>${rotulo}</dt><dd>${html}</dd></div>` : '');
export const grupo = (nome, html) => (html ? `<div class="grupo">${nome}</div>${html}` : '');
export const paragrafos = texto => esc(texto).replace(/\n/g, '<br>');

// The picture of a finished video, or the cover of a carousel. With no file any more (the student moved it) there is only the box.
export const enderecoDoSlide = (id, slide, digital) => `/api/carrosseis/${encodeURIComponent(id)}/slides/${encodeURIComponent(slide)}.png?v=${encodeURIComponent(digital)}`;
export const enderecoDaImagem = v => (ehCarrossel(v) ? enderecoDoSlide(v.id, v.capa, v.capaEm) : `/api/videos/${encodeURIComponent(v.id)}/miniatura.jpg?v=${v.exportadoEm}`);
export const imagem = v => ((ehCarrossel(v) ? v.capaEm : v.exportadoEm) ? `<img src="${esc(enderecoDaImagem(v))}" alt="" loading="lazy">` : '');
export const seloDoTipo = v => selo(ehCarrossel(v) ? 'Carrossel' : 'Vídeo');

// A folder on the list. `espera` paints it as waiting for the student.
export function pasta({ id, nome, etapa = '', sobre = '', conta = '', img = '', espera = false }) {
  return `<button class="pasta${espera ? ' espera' : ''}${img ? ' com-imagem' : ''}" data-pasta="${esc(id)}" data-foco="pasta-${esc(id)}">${img ? `<span class="mini">${img}</span>` : ''}<span class="pasta-topo"><b>${esc(nome)}</b>${conta ? `<span class="conta">${esc(conta)}</span>` : ''}</span>${sobre ? `<small>${esc(sobre)}</small>` : ''}${etapa ? `<span class="etapa">${esc(etapa)}</span>` : ''}</button>`;
}
export const pastas = lista => (lista.length ? `<div class="pastas">${lista.map(pasta).join('')}</div>` : '');
export const voltar = (nome, sobre = '', para = '') => `<button class="link voltar" data-pasta="${esc(para)}" data-foco="voltar">‹ Voltar</button><h2 class="nome-pasta">${esc(nome)}</h2>${sobre ? `<div class="etapa">${esc(sobre)}</div>` : ''}`;

// `cartoes`: [{ id, numero, nome, selo, ok, corpo, acoes }]. `atual`: the id on screen.
export function leitor(cartoes, atual) {
  const pos = Math.max(0, cartoes.findIndex(c => c.id === atual)), c = cartoes[pos];
  if (!c) return '';
  const seta = (d, texto, rotulo) => { const alvo = cartoes[pos + d]; return `<button class="seta" data-foco="seta${d}" ${alvo ? `data-cartao="${esc(alvo.id)}"` : 'disabled'} aria-label="${rotulo}" title="${rotulo}">${texto}</button>`; };
  const varios = cartoes.length > 1;
  const numeros = varios ? `<div class="numeros-ideias">${cartoes.map(x => `<button data-cartao="${esc(x.id)}" data-foco="numero-${esc(x.id)}" aria-label="${esc(x.nome)}" class="${[x === c ? 'aqui' : '', x.ok ? 'ok' : ''].filter(Boolean).join(' ')}"${x === c ? ' aria-current="true"' : ''}>${esc(x.curto ?? dois(x.numero))}</button>`).join('')}</div>` : '';
  return `${numeros}<article class="ficha ideia"><header>${varios ? seta(-1, '‹', 'Anterior') : ''}<h3>${esc(c.nome)}</h3>${c.selo || ''}${varios ? `<span class="de">${pos + 1} de ${cartoes.length}</span>${seta(1, '›', 'Próxima')}` : ''}</header>${c.corpo}${c.acoes || ''}</article>`;
}
export const selo = (texto, ok = false) => `<span class="selo-ideia${ok ? ' ok' : ''}">${esc(texto)}</span>`;
export const decisao = botoes => `<div class="decisao">${botoes.join('')}</div>`;

// One section of the panel. `html(s, estado)` draws it; `s.aberta` is the open folder, `s.naTela` (folder → card) what is on
// screen and `s.modificando` the cards with the "what to change" field open. `clique(d, botao)` gets the other buttons.
export function criarSecao(secao, { html, clique, depois = null, aoTrocar = null, enviar = null }) {
  const el = $(`#sec-${secao}`); let compondo = false; // between the accent and its letter a repaint would lose the accent
  const s = { aberta: null, naTela: new Map(), modificando: new Set(), el };
  s.desenhar = () => {
    const estado = window.ESC.ultimoEstado;
    if (!estado || secaoAtual() !== secao || compondo) return;
    if (el.contains(document.activeElement) && document.activeElement.matches('input[type="datetime-local"], input[type="color"]')) return; // choosing the time or the colour: wait
    pintar(el, html(s, estado)); depois?.(el, estado);
  };
  s.abrir = (id, cartao = null) => { s.aberta = id || null; if (id && cartao !== null) s.naTela.set(id, String(cartao)); s.modificando.clear(); if (secaoAtual() !== secao) mostrarSecao(secao); else { s.desenhar(); $('#painel').scrollTop = 0; } };
  // Runs what a click asked for and shows the result right away, without waiting for the next reading of the state.
  s.fazer = async (fn, btn = null) => {
    if (btn) btn.disabled = true;
    try { await fn(); await window.ESC.lerEstado(); s.desenhar(); return true; }
    catch (e) { avisar(e.message); return false; }
    finally { if (btn) btn.disabled = false; }
  };
  guardarRascunhos(el);
  el.addEventListener('compositionstart', () => { compondo = true; }); el.addEventListener('compositionend', () => { compondo = false; });
  el.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b || b.disabled) return;
    const d = b.dataset;
    if (d.pasta !== undefined) s.abrir(d.pasta);
    else if (d.cartao !== undefined) { s.naTela.set(s.aberta, d.cartao); aoTrocar?.(s, d.cartao); s.desenhar(); }
    else if (d.modificar !== undefined) { clique({ abrirMudanca: d.modificar }, b); s.modificando.add(d.modificar); s.desenhar(); el.querySelector('.mudanca [data-rascunho]')?.focus(); }
    else if (d.desistir !== undefined) { s.modificando.delete(d.desistir); s.desenhar(); }
    else clique(d, b);
  });
  if (enviar) el.addEventListener('submit', e => { e.preventDefault(); enviar(e.target); });
  aoMudarSecao(s.desenhar);
  return s;
}
