// The structure shared by the rooms: a folder for each video and, inside it, one card at a time with arrows and all the numbers
// on top. Each room says what its folders and cards are. Also what a video shows the same way wherever it is.
import { $, esc, dois, pintar, guardarRascunhos, avisar } from './util.js';
import { ETAPAS, ehCarrossel, podeDesfazer, podeVoltarPraAprovacao, salaDaEtapa, textoDaEspera } from '../lib/ficha.mjs';
import { salaDoVideo } from '../lib/esperando.mjs';
import { NOMES, ORDEM } from './layout.js';
import { camadaDeCima } from './camadas.js';
import { aoMudarSala, mostrarSala, salaAberta } from './janela.js';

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

// ---- a video, in whatever room it is ----
export function trilha(v) {
  const sala = salaDaEtapa(v.etapa === 'cancelado' ? v.canceladoDe : v.etapa);
  // Esperando a gravação: o roteiro está feito e a edição ainda não começou.
  const atual = sala === 'gravacao' ? ORDEM.indexOf('roteiro') + 0.5 : ORDEM.indexOf(sala);
  return '<div class="trilha">' + ORDEM.map((s, i) => {
    // A carousel that did not come from an idea never went through the Pesquisa.
    const cls = v.pular.includes(s) || (s === 'pesquisa' && ehCarrossel(v) && !v.ideiaId) ? 'pulada' : v.etapa === 'concluido' || i < atual ? 'feita' : i === atual && v.etapa !== 'cancelado' ? 'aqui' : '';
    return `<i class="${cls}" title="${NOMES[s]}"></i>`;
  }).join('') + '</div>';
}
export const barra = v => (v.andamento ? `<div class="barra"><b style="width:${Math.round(v.andamento.progresso * 100)}%"></b></div>` : '');
export const ajuste = (v, dica) => `<textarea data-campo="revisao" data-rascunho="revisao-${esc(v.id)}" placeholder="${dica}" aria-label="O que mudar"></textarea>`;
export const trabalho = v => `<div class="trabalho">${esc(v.andamento?.mensagem || textoDaEspera(v))}…</div>${barra(v)}`;
// What went wrong and every way out of it.
export const blocoDeErro = v => `<div class="erro">${esc(v.erro.mensagem)}</div><div class="acoes"><button class="forte" data-acao="tentar">Tentar de novo</button>${podeDesfazer(v) ? '<button data-acao="desfazer-carrossel">Desfazer</button>' : ''}${v.etapa === 'publicando' && podeVoltarPraAprovacao(v.publicacao) ? '<button data-acao="voltar-pra-aprovacao">Voltar pra aprovação</button>' : ''}${v.erro.sala === 'pesquisa' ? '<button data-acao="pular-pesquisa">Seguir sem pesquisa</button>' : ''}</div>`;
// For any video that has not got to the Postagem yet.
export const pularPostagem = v => (!ehCarrossel(v) && ORDEM.indexOf(salaDaEtapa(v.etapa)) < ORDEM.indexOf('postagem') && ETAPAS[v.etapa].tipo !== 'fim' && !v.pular.includes('postagem')
  ? '<div class="acoes"><button data-acao="pular-postagem">Pular postagem (eu mesmo posto)</button></div>' : '');
// The folder of a video on the list of its room.
export const pastaDoVideo = (v, espera = false) => ({ id: v.id, nome: v.tema || v.id, espera, sobre: ehCarrossel(v) ? 'Carrossel' : '', etapa: v.erro ? 'Precisa de você' : v.andamento?.mensagem || textoDaEspera(v) });
// The video on the screen went on to another room by itself: say where, with the way there.
export function foiPraOutraSala(v) {
  const sala = salaDoVideo(v), destino = v.etapa === 'cancelado' ? 'Cancelados' : sala ? NOMES[sala] : 'Prontos';
  const pra = destino === NOMES.roteiro ? 'pro' : 'pra', ir = sala ? `<button class="forte" data-abrir="${sala}" data-item="${esc(v.id)}">Ir ${pra} ${destino}</button>` : '<button class="forte" data-acao="assistir">Ver em Prontos</button>';
  return `<div data-id="${esc(v.id)}">${voltar(v.tema || v.id, v.erro?.mensagem || v.andamento?.mensagem || textoDaEspera(v))}<div class="ficha"><h3>Foi ${pra} ${destino}</h3><div class="acoes">${ir}</div></div></div>`;
}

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

// What one room shows inside the window. `html(s, estado)` draws it; `s.aberta` is the open folder, `s.naTela` (folder → card) what
// is on screen and `s.modificando` the cards with the "what to change" field open. `clique(d, botao)` gets the other buttons.
// `tem(v)`: the video still belongs here (otherwise the room says where it went).
export function criarSecao(secao, { html, clique, tem, depois = null, aoTrocar = null, enviar = null }) {
  const el = $(`#sec-${secao}`); let compondo = false; // between the accent and its letter a repaint would lose the accent
  const s = { aberta: null, naTela: new Map(), modificando: new Set(), el };
  s.desenhar = () => {
    const estado = window.ESC.ultimoEstado;
    if (!estado || salaAberta() !== secao || compondo) return;
    if (el.contains(document.activeElement) && document.activeElement.matches('input[type="datetime-local"], input[type="color"]')) return; // choosing the time or the colour: wait
    const v = estado.videos.find(x => x.id === s.aberta), era = el.contains(document.activeElement) ? document.activeElement : clicado;
    pintar(el, v && !tem(v) ? foiPraOutraSala(v) : html(s, estado)); depois?.(el, estado); acolherFoco(era);
  };
  // The keyboard goes on from somewhere: a repaint takes away the button that was clicked, or the field of a video that left.
  // `era`: who had the focus. The same button drawn again, or Voltar, or the folder the student came from.
  let clicado = null, daPasta = null; // the last button clicked, until the focus goes elsewhere; the selector of the folder that was opened
  const mesmoBotao = b => { const d = JSON.stringify(b.dataset); return d === '{}' ? null : [...el.querySelectorAll(b.tagName)].find(x => !x.disabled && JSON.stringify(x.dataset) === d); };
  function acolherFoco(era) {
    if (document.activeElement !== document.body || !era || camadaDeCima()?.id !== 'sala') return;
    if (era.isConnected && era.disabled) return; // whoever disabled it is still working: at the next drawing
    const alvo = (era.isConnected ? era : mesmoBotao(era)) || el.querySelector('.voltar') || (daPasta && el.querySelector(daPasta)) || el.querySelector('.pasta') || el.querySelector('button:not(:disabled)');
    clicado = null; alvo?.focus({ preventScroll: true });
  }
  for (const ev of ['focusin', 'pointerdown']) document.addEventListener(ev, () => { clicado = null; }, true);
  s.abrir = (id, cartao = null) => { s.aberta = id || null; if (id && cartao !== null) s.naTela.set(id, String(cartao)); mostrarSala(secao); };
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
    const d = b.dataset; clicado = b;
    if (b.matches('.pasta')) daPasta = ['pasta', 'pasta-abrir'].filter(k => b.hasAttribute(`data-${k}`)).map(k => `[data-${k}="${CSS.escape(b.getAttribute(`data-${k}`))}"]`)[0];
    // The fields that were open close with Voltar, and not with the window: what was being written is still there.
    if (d.pasta !== undefined) { if (b.matches('.voltar')) s.modificando.clear(); s.abrir(d.pasta); }
    else if (d.cartao !== undefined) { s.naTela.set(s.aberta, d.cartao); aoTrocar?.(s, d.cartao); s.desenhar(); }
    else if (d.modificar !== undefined) { clique({ abrirMudanca: d.modificar }, b); s.modificando.add(d.modificar); s.desenhar(); el.querySelector('.mudanca [data-rascunho]')?.focus(); }
    else if (d.desistir !== undefined) { s.modificando.delete(d.desistir); s.desenhar(); }
    else clique(d, b);
  });
  if (enviar) el.addEventListener('submit', e => { e.preventDefault(); enviar(e.target); });
  aoMudarSala(() => { compondo = false; s.desenhar(); }); // closed in the middle of an accent, the field never says it ended
  return s;
}
