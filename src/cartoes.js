// The structure shared by the rooms: the list on the left (a folder for each video) and what was chosen on the right, with one card
// at a time, arrows and all the numbers on top. Each room says what its folders and cards are. Also what a video, or a script, shows
// the same way wherever it is.
import { $, comeco, esc, dois, oMesmo, pintar, quemE, guardarRascunhos, avisar } from './util.js';
import { ETAPAS, ehCarrossel, HORA_PASSOU, podeDescartar, podeDesfazer, podeLargar, podeVoltarPraAprovacao, salaDaEtapa, textoDaEspera } from '../lib/ficha.mjs';
import { salaDoVideo } from '../lib/esperando.mjs';
import { roteirosDe, textoDosAngulos } from '../lib/angulos.mjs';
import { NOMES, ORDEM } from './layout.js';
import { camadaDeCima } from './camadas.js';
import { segurarSegundoClique } from './cliques.js';
import { aoMudarSala, mostrarSala, podeAbrirSala, salaAberta } from './janela.js';
import { ondeDeuErro, paradoNoComputador } from './no-computador.js';

export const campo = (rotulo, html) => (html ? `<div class="campo"><dt>${rotulo}</dt><dd>${html}</dd></div>` : '');
export const grupo = (nome, html) => (html ? `<div class="grupo">${nome}</div>${html}` : '');
export const paragrafos = texto => esc(texto).replace(/\n/g, '<br>');

// The picture of a finished video, or the cover of a carousel. With no file any more (the student moved it) there is only the box.
export const enderecoDoSlide = (id, slide, digital) => `/api/carrosseis/${encodeURIComponent(id)}/slides/${encodeURIComponent(slide)}.png?v=${encodeURIComponent(digital)}`;
export const enderecoDaImagem = v => (ehCarrossel(v) ? enderecoDoSlide(v.id, v.capa, v.capaEm) : `/api/videos/${encodeURIComponent(v.id)}/miniatura.jpg?v=${v.exportadoEm}`);
export const imagem = v => ((ehCarrossel(v) ? v.capaEm : v.exportadoEm) ? `<img src="${esc(enderecoDaImagem(v))}" alt="" loading="lazy">` : '');
// The cover of the small pictures of the column and of the card that crosses the scene: also of a video that only has its preview so far.
export const enderecoDaCapa = v => ((ehCarrossel(v) ? v.capaEm : v.exportadoEm) ? enderecoDaImagem(v) : v.previaEm ? `/api/videos/${encodeURIComponent(v.id)}/previa.jpg?v=${v.previaEm}` : null);
export const capaDe = v => { const onde = enderecoDaCapa(v); return onde ? `<img src="${esc(onde)}" alt="">` : ''; };
export const seloDoTipo = v => selo(ehCarrossel(v) ? 'Carrossel' : 'Vídeo');

// A folder on the list. `espera` paints it as waiting for the student; `aqui`, as the one on the right.
export function pasta({ id, nome, etapa = '', sobre = '', conta = '', img = '', espera = false, aqui = false }) {
  return `<button class="pasta${espera ? ' espera' : ''}${img ? ' com-imagem' : ''}${aqui ? ' aqui' : ''}" data-pasta="${esc(id)}" data-foco="pasta-${esc(id)}"${aqui ? ' aria-current="true"' : ''}>${img ? `<span class="mini">${img}</span>` : ''}<span class="pasta-topo"><b>${esc(comeco(nome))}</b>${conta ? `<span class="conta">${esc(conta)}</span>` : ''}</span>${sobre ? `<small>${esc(comeco(sobre))}</small>` : ''}${etapa ? `<span class="etapa">${esc(etapa)}</span>` : ''}</button>`;
}
export const pastas = lista => (lista.length ? `<div class="pastas">${lista.map(pasta).join('')}</div>` : '');
// A name the student wrote may be a whole text: the title has its start and, under it, all of it, in a box that scrolls.
export const NO_TITULO = 200;
export const inteiro = texto => (comeco(texto, NO_TITULO) !== String(texto ?? '').trim() ? `<div class="nome-inteiro" tabindex="0" role="group" aria-label="O texto inteiro">${paragrafos(texto)}</div>` : '');
// `para`: back to a place of the right side itself, so the button also shows in the wide window.
export const voltar = (nome, sobre = '', para = '') => `<button class="link voltar${para ? ' dentro' : ''}" data-pasta="${esc(para)}" data-foco="voltar">‹ Voltar</button><h2 class="nome-pasta">${esc(comeco(nome, NO_TITULO))}</h2>${sobre ? `<div class="etapa">${esc(sobre)}</div>` : ''}${inteiro(nome)}`;

// ---- the two columns ----
// `lista` and `detalhe` are redrawn apart (pintar). `aberto` only counts under 900 px, where one of them shows at a time and Voltar
// goes back to the list. With nothing to list, the other one has the whole window.
export const duas = ({ lista, detalhe, aberto }) => `<div class="duas">${lista ? `<div class="lado-lista" data-parte="lista">${lista}</div>` : ''}<div class="lado-detalhe${aberto || !lista ? ' aberto' : ''}" data-parte="detalhe">${detalhe}</div></div>`;
// What the room shows on the right: what is open, while it exists; the only one there is; or nothing, and the person chooses.
export const itemInicial = (ids, aberta) => (ids.includes(aberta) ? aberta : ids.length === 1 ? ids[0] : null);
// Nothing chosen yet: what this place is for and where to start.
export const nadaAberto = (titulo, texto, botao = '') => `<div class="nada-aberto"><h2>${esc(titulo)}</h2><p>${texto}</p>${botao}</div>`;
export const comecarPor = (lista, texto = lista.length === 1 ? 'Abrir' : 'Começar pelo primeiro') => `<button class="forte" data-pasta="${esc(lista[0].id)}">${texto}</button>`;

// An item with one thing to do now: it scrolls, and the bar with the main button stays under it, always in view (`barra`: '' for none).
export const comBarra = (id, corpo, barra) => `<div class="post"${id ? ` data-id="${esc(id)}"` : ''}><div class="rolagem" data-parte="corpo">${corpo}</div><div class="barra-do-post" data-parte="barra">${barra}</div></div>`;

// ---- a player inside a room (.post-midia) ----
// `dica`: what to do when the browser cannot play it.
export function cuidarDosPlayers(s, dica = '') {
  s.el.addEventListener('error', e => { if (e.target.matches?.('.post-midia video')) { e.target.hidden = true; e.target.insertAdjacentHTML('afterend', `<div class="sem-video nao-tocou">O navegador não conseguiu tocar este vídeo.${dica}</div>`); } }, true);
  // Until it knows its own size, Chrome draws the player with none: src/shell.html keeps the place.
  s.el.addEventListener('loadedmetadata', e => { e.target.dataset.tamanho = 'sabe'; }, true);
  // Every way into the room is another try for a player that failed.
  aoMudarSala(() => { for (const v of s.el.querySelectorAll('.post-midia video[hidden]')) { v.parentElement.querySelector('.nao-tocou')?.remove(); v.hidden = false; v.load(); } });
}

// ---- a script, to be read whole ----
export const folha = r => `<article class="folha"><h3>${esc(r.titulo)}</h3><h4>Gancho <small>a primeira frase</small></h4><p>${paragrafos(r.gancho)}</p><h4>Desenvolvimento</h4><ol>${r.desenvolvimento.map(b => `<li>${paragrafos(b)}</li>`).join('')}</ol>${r.cta ? `<h4>Chamada</h4><p>${paragrafos(r.cta)}</p>` : ''}</article>`;
// The script on one side and what to do with it on the other.
export const leitura = (texto, decidir) => `<div class="leitura-lados"><div class="lado-do-texto">${texto}</div><aside class="decidir">${decidir}</aside></div>`;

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
// Working without saying how much is done (a carousel, or a step that just began) is not zero: the bar only moves.
export const barra = v => (v.andamento ? (v.andamento.progresso ? `<div class="barra"><b style="width:${Math.round(v.andamento.progresso * 100)}%"></b></div>` : '<div class="barra sem-conta"><b></b></div>') : '');
export const ajuste = (v, dica) => `<textarea data-campo="revisao" data-rascunho="revisao-${esc(v.id)}" placeholder="${dica}" aria-label="O que mudar"></textarea>`;
export const situacaoDe = v => (!paradoNoComputador(v) && v.andamento?.mensagem) || (textoDosAngulos(v) ?? textoDaEspera(v)); // what is being done with it, or what it waits for
export const trabalho = v => `<div class="trabalho">${esc(situacaoDe(v))}…</div>${barra(v)}`;
// The scripts from before the request that failed are still on the ficha. A first writing has none to go back to.
const podeFicarComOQueTinha = v => v.etapa === 'roteiro' && (!!v.maisAngulos || (!!v.revisao && roteirosDe(v).length > 0));
// What went wrong and every way out of it. (A carousel in the Edição has "Cancelar este carrossel" right below.)
// A schedule whose hour is gone only has one way out: trying again would say the same.
const soVoltando = v => v.etapa === 'publicando' && podeVoltarPraAprovacao(v.publicacao) && v.erro.mensagem.startsWith(HORA_PASSOU);
const onde = v => { const t = ondeDeuErro(v); return t && `<div class="etapa onde-deu-erro">${esc(t)}</div>`; };
export const blocoDeErro = v => (soVoltando(v) ? `<div class="erro">${esc(v.erro.mensagem)}</div><div class="acoes"><button class="forte" data-acao="voltar-pra-aprovacao">Voltar pra aprovação</button></div>` : `${onde(v)}<div class="erro">${esc(v.erro.mensagem)}</div><div class="acoes"><button class="forte" data-acao="tentar">Tentar de novo</button>${podeDesfazer(v) ? '<button data-acao="desfazer-carrossel">Desfazer</button>' : ''}${podeFicarComOQueTinha(v) ? '<button data-acao="desistir-dos-angulos">Ficar com o que eu tinha</button>' : ''}${v.etapa === 'publicando' && podeVoltarPraAprovacao(v.publicacao) ? '<button data-acao="voltar-pra-aprovacao">Voltar pra aprovação</button>' : ''}${podeDescartar(v) && salaDaEtapa(v.etapa) !== 'edicao' ? '<button data-acao="descartar-carrossel">Descartar</button>' : ''}${v.erro.sala === 'pesquisa' ? '<button data-acao="pular-pesquisa">Seguir sem pesquisa</button>' : ''}</div>`);
// For any video that has not got to the Postagem yet, where there is something to decide: not while a room works on it, nor under what went wrong.
export const pularPostagem = v => (!ehCarrossel(v) && ORDEM.indexOf(salaDaEtapa(v.etapa)) < ORDEM.indexOf('postagem') && ETAPAS[v.etapa].tipo === 'espera' && !v.erro && !v.trabalhando && !v.pular.includes('postagem')
  ? '<div class="acoes"><button data-acao="pular-postagem">Pular postagem (eu mesmo posto)</button></div>' : '');
// A video in the hands of the Roteiro, whatever it is doing with it. It goes to Cancelados and comes back to the same step.
export const naoQueroMais = v => (podeLargar(v) ? '<button class="link nao-quero" data-acao="nao-quero-mais">Não quero mais este vídeo</button>' : '');
// The folder of a video on the list of its room.
export const pastaDoVideo = (v, espera = false) => ({ id: v.id, nome: v.tema || v.id, espera, sobre: ehCarrossel(v) ? 'Carrossel' : '', etapa: v.erro ? 'Precisa de você' : situacaoDe(v) });
// The video on the screen went on to another room by itself: say where, with the way there.
export function foiPraOutraSala(v) {
  const sala = salaDoVideo(v), destino = v.etapa === 'cancelado' ? 'Cancelados' : sala ? NOMES[sala] : 'Prontos';
  const pra = destino === NOMES.roteiro ? 'pro' : 'pra', ir = sala ? `<button class="forte" data-abrir="${sala}" data-item="${esc(v.id)}">Ir ${pra} ${destino}</button>` : '<button class="forte" data-acao="assistir">Ver em Prontos</button>';
  return `<div class="foi" data-id="${esc(v.id)}">${voltar(v.tema || v.id, v.erro?.mensagem || situacaoDe(v))}<div class="ficha"><h3>Foi ${pra} ${destino}</h3><div class="acoes">${ir}</div></div></div>`;
}

// `cartoes`: [{ id, numero, nome, selo, ok, corpo, acoes }]. `atual`: the id on screen.
export function leitor(cartoes, atual) {
  const pos = Math.max(0, cartoes.findIndex(c => c.id === atual)), c = cartoes[pos];
  if (!c) return '';
  const seta = (d, texto, rotulo) => { const alvo = cartoes[pos + d]; return `<button class="seta" data-foco="seta${d}" ${alvo ? `data-cartao="${esc(alvo.id)}"` : 'disabled'} aria-label="${rotulo}" title="${rotulo}">${texto}</button>`; };
  const varios = cartoes.length > 1;
  const numeros = varios ? `<div class="numeros-ideias">${cartoes.map(x => `<button data-cartao="${esc(x.id)}" data-foco="numero-${esc(x.id)}" aria-label="${esc(comeco(x.nome))}" class="${[x === c ? 'aqui' : '', x.ok ? 'ok' : ''].filter(Boolean).join(' ')}"${x === c ? ' aria-current="true"' : ''}>${esc(x.curto ?? dois(x.numero))}</button>`).join('')}</div>` : '';
  return `${numeros}<article class="ficha ideia"><header>${varios ? seta(-1, '‹', 'Anterior') : ''}<h3>${esc(c.nome)}</h3>${c.selo || ''}${varios ? `<span class="de">${pos + 1} de ${cartoes.length}</span>${seta(1, '›', 'Próxima')}` : ''}</header>${c.corpo}${c.acoes || ''}</article>`;
}
export const selo = (texto, ok = false) => `<span class="selo-ideia${ok ? ' ok' : ''}">${esc(texto)}</span>`;
export const decisao = botoes => `<div class="decisao">${botoes.join('')}</div>`;

const largo = () => matchMedia('(min-width: 900px)').matches; // the same width as in src/shell.html
const visivel = c => !!c?.checkVisibility();

// What one room shows inside the window. `html(s, estado, foi)` draws it; `s.aberta` is the open folder, `s.naTela` (folder → card)
// what is on screen and `s.modificando` the cards with the "what to change" field open. `clique(d, botao)` gets the other buttons.
// `tem(v)`: the video still belongs here. Otherwise `foi` says where it went, to be shown in the place of what was open.
// `colunas`: the room uses duas(). There Voltar goes to the list (`s.naLista`) and what was open stays open next to it.
export function criarSecao(secao, { html, clique, tem, colunas = false, depois = null, aoTrocar = null, enviar = null }) {
  const el = $(`#sec-${secao}`); let compondo = false; // between the accent and its letter a repaint would lose the accent
  const s = { aberta: null, naLista: true, naTela: new Map(), modificando: new Set(), el };
  s.vendo = id => salaAberta() === secao && s.aberta === id && (!colunas || !s.naLista || largo());
  // No sound from a player that is not on the screen: the other side of the narrow window, or a room that was left.
  const calar = () => { for (const v of el.querySelectorAll('video')) if (!visivel(v)) v.pause(); };
  s.desenhar = () => {
    const estado = window.ESC.ultimoEstado;
    if (!estado || salaAberta() !== secao || compondo) return;
    if (el.contains(document.activeElement) && document.activeElement.matches('input[type="datetime-local"], input[type="color"]')) return; // choosing the time or the colour: wait
    const v = estado.videos.find(x => x.id === s.aberta), era = el.contains(document.activeElement) ? document.activeElement : clicado?.b, quem = era && era === clicado?.b ? clicado.quem : quemE(era);
    pintar(el, html(s, estado, v && !tem(v) ? foiPraOutraSala(v) : null), () => { calar(); depois?.(el, estado); }); acolherFoco(era, quem);
  };
  // The keyboard goes on from somewhere: a repaint takes away the button that was clicked, or the field of a video that left.
  // `era`: who had the focus. The same button drawn again, or what it says comes after it (`data-depois`), or Voltar, or the folder the student came from.
  let clicado = null, daPasta = null; // the last button clicked and which one it is, until the focus goes elsewhere; the selector of the folder that was opened
  function acolherFoco(era, quem) {
    if (document.activeElement !== document.body || !era || camadaDeCima()?.id !== 'sala') return;
    if (era.isConnected && era.disabled) return; // whoever disabled it is still working: at the next drawing
    const alvo = [era.isConnected ? era : [oMesmo(el, quem)].find(c => c && !c.disabled), era.dataset?.depois && el.querySelector(era.dataset.depois), el.querySelector('.voltar'), el.querySelector('.foi button.forte'), el.querySelector('.pasta.aqui'), daPasta && el.querySelector(daPasta), el.querySelector('.pasta'), ...el.querySelectorAll('button:not(:disabled)')].find(visivel);
    clicado = null; alvo?.focus({ preventScroll: true });
  }
  for (const ev of ['focusin', 'pointerdown']) document.addEventListener(ev, () => { clicado = null; }, true);
  // Opening the room (aoAbrirItem): on `id`, on its list, or, when who opened did not ask for anything, on the only thing it has.
  let chegando = false;
  s.chegar = (id, chave = null) => { s.aberta = id || null; s.naLista = !id; chegando = !id && !chave; };
  s.escolher = ids => { s.aberta = itemInicial(ids, s.aberta); if (chegando && s.aberta) s.naLista = false; chegando = false; };
  s.abrir = (id, cartao = null) => { if (!podeAbrirSala()) return; s.naLista = !id; if (id || !colunas) s.aberta = id || null; if (id && cartao !== null) s.naTela.set(id, String(cartao)); mostrarSala(secao); };
  // Runs what a click asked for and shows the result right away, without waiting for the next reading of the state.
  s.fazer = async (fn, btn = null) => {
    if (btn) btn.disabled = true;
    try { await fn(); await window.ESC.lerEstado(); s.desenhar(); return true; }
    catch (e) { avisar(e.message); return false; }
    finally { if (btn) btn.disabled = false; }
  };
  guardarRascunhos(el);
  segurarSegundoClique(el);
  // Enter held down presses the button once, and not whatever takes its place.
  el.addEventListener('keydown', e => { if (e.repeat && e.key === 'Enter' && e.target.matches('button')) e.preventDefault(); });
  el.addEventListener('compositionstart', () => { compondo = true; }); el.addEventListener('compositionend', () => { compondo = false; });
  el.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b || b.disabled || b.ariaDisabled === 'true') return;
    const d = b.dataset; clicado = { b, quem: quemE(b) };
    if (b.matches('.pasta')) daPasta = `[data-pasta="${CSS.escape(d.pasta)}"]`;
    // The fields that were open close with Voltar, and not with the window: what was being written is still there.
    if (d.pasta !== undefined) { if (b.matches('.voltar')) s.modificando.clear(); s.abrir(d.pasta); }
    else if (d.cartao !== undefined) { s.naTela.set(s.aberta, d.cartao); aoTrocar?.(s, d.cartao); s.desenhar(); }
    // Several fields may be open: `data-de` says which one is this button's.
    else if (d.modificar !== undefined) { clique({ abrirMudanca: d.modificar }, b); s.modificando.add(d.modificar); s.desenhar(); (el.querySelector(`.mudanca[data-de="${CSS.escape(d.modificar)}"] [data-rascunho]`) || el.querySelector('.mudanca [data-rascunho]'))?.focus(); }
    else if (d.desistir !== undefined) { clique({ fecharMudanca: d.desistir }, b); s.modificando.delete(d.desistir); s.desenhar(); if (!b.isConnected) el.querySelector(`[data-modificar="${CSS.escape(d.desistir)}"]`)?.focus({ preventScroll: true }); }
    else clique(d, b);
  });
  if (enviar) el.addEventListener('submit', e => { e.preventDefault(); enviar(e.target); });
  aoMudarSala(sala => { compondo = false; if (sala !== secao) calar(); s.desenhar(); }); // closed in the middle of an accent, the field never says it ended
  return s;
}
