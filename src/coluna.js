// The column on the right: only a summary. What waits for the student, what the rooms are doing and the way to what is ready or
// was cancelled. Nothing is solved here: each line opens its room, right on that item, or the window of the boss.
import { esperandoVoce, estiloSaindo, itensEsperando, salaDoVideo, salasSemVideo } from '../lib/esperando.mjs';
import { resumoVisto } from './analise.js';
import { barra, capaDe, grupo, selo, seloDoTipo, situacaoDe } from './cartoes.js';
import { abrirHistorico, prontos } from './historico.js';
import { icone } from './icones.js';
import { abrirSala } from './janela.js';
import { coresDaSala } from './layout.js';
import { edicaoNoComputador, oQueFaltaFazer, paradoNoComputador } from './no-computador.js';
import { ehCarrossel } from '../lib/ficha.mjs';
import { nomeDoMes } from '../lib/mes-da-estrategia.mjs';
import { $, comeco, esc, pintar } from './util.js';

// The one list of what waits: the column, the counts of the rooms and the room that opens without an item read it.
export const itensDaColuna = estado => itensEsperando(estado, { resumoVisto });
// Posts already scheduled or out only wait for the networks and for the clock: they are in the Postagem and in the Análise.
const PARADOS = ['agendado', 'aguardando-numeros', 'concluido', 'cancelado'];

// `foco`: what tells one line from the other, when `chave` does not. `img`: its cover; without one, `desenho` (src/icones.js) in the colour of the room.
// What changes while a room works is a piece of its own (data-parte): the cover next to it is not drawn again.
const linha = ({ sala, item = null, chave, nome, resto, espera = false, foco = chave, img = '', desenho = sala }) => `<button class="linha da-sala${espera ? ' espera' : ''}" style="${coresDaSala(sala === 'chefe' ? 'cerebro' : sala)}" data-abrir="${sala}"${item ? ` data-item="${esc(item)}"` : ''} data-chave="${esc(chave)}" data-foco="coluna-${esc(foco)}">${desenho ? `<span class="mini">${icone(desenho)}${img}</span>` : ''}<b>${esc(comeco(nome))}</b>${resto ? `<span class="resto" data-parte="resto">${resto}</span>` : ''}</button>`;
const doVideo = v => ({ img: capaDe(v), desenho: ehCarrossel(v) ? 'Carrossel' : 'Vídeo' });
const esperando = (i, videos) => linha({ ...i, ...(i.item && doVideo(videos.find(v => v.id === i.item))), espera: true, resto: `<span class="o-que">${i.tipo ? selo(i.tipo) : ''}<span class="${i.erro ? 'erro' : 'falta'}">${esc(i.falta)}</span></span>` });
const trabalhando = (v, estado) => linha({ ...doVideo(v), sala: salaDoVideo(v), item: v.id, chave: `andando:${v.id}`, nome: v.tema || v.id,
  resto: `<span class="o-que">${seloDoTipo(v)}<span>${esc(estiloSaindo(v, estado) ? 'A Edição está desenhando o seu estilo' : situacaoDe(v))}</span></span>${paradoNoComputador(v) ? '' : barra(v)}${v.tempo ? `<small>${esc(v.tempo.texto)}</small>` : ''}` });
// Nobody is working on it until her computer is on.
const noComputador = v => linha({ ...doVideo(v), sala: salaDoVideo(v), item: v.id, chave: `andando:${v.id}`, nome: v.tema || v.id, resto: `<span class="o-que">${seloDoTipo(v)}<span>${esc(oQueFaltaFazer(v))}</span></span>` });

const salaTrabalhando = s => linha({ sala: s.chave, chave: 'lista', foco: `sala:${s.chave}`, nome: s.nome, resto: `<span class="o-que"><span>${esc(s.texto)}</span></span>` });
const chefePensando = ({ mes }) => linha({ sala: 'chefe', chave: 'estrategia-pensando', nome: `Plano de ${nomeDoMes(mes)}`, resto: '<span class="o-que"><span>O chefe está montando o plano</span></span>' });

// `estado.salas` the way the page shows them (salasComoEstao).
export function desenharColuna(estado) {
  const itens = itensDaColuna(estado), feitos = prontos(estado).length, cancelados = estado.videos.filter(v => v.etapa === 'cancelado').length;
  const andando = estado.videos.filter(v => !PARADOS.includes(v.etapa) && !v.erro && !esperandoVoce(v, estado)), salas = salasSemVideo(estado.salas, andando), pensando = estado.estrategia?.pensando ? chefePensando(estado.estrategia) : '';
  pintar($('#lista'), grupo('Esperando você', itens.map(i => esperando(i, estado.videos)).join('')) + grupo('Esperando o seu computador', andando.filter(v => v.esperandoComputador).map(noComputador).join('')) + grupo('Trabalhando', andando.filter(v => !v.esperandoComputador).map(v => trabalhando(v, estado)).join('') + salas.map(salaTrabalhando).join('') + pensando)
    + (estado.videos.length || itens.length || salas.length || pensando ? '' : `<p class="etapa">Nada por aqui ainda. Clique em <b>Tenho uma ideia</b> ou em <b>Já gravei</b>${edicaoNoComputador() ? '' : ', solte uma gravação em qualquer lugar da tela'} ou comece um <b>Novo carrossel</b>.</p>`)
    + (feitos || cancelados ? `<div class="guardados">${feitos ? `<button class="linha" data-acao-lista="historico"><b>Prontos (${feitos})</b></button>` : ''}${cancelados ? linha({ sala: 'edicao', chave: 'cancelados', nome: `Cancelados (${cancelados})`, resto: '', desenho: null }) : ''}</div>` : ''));
}
// On a phone the column covers the scene, and with it the boss and the buttons at the bottom: the same ones, at the end of the column (src/shell.html says in which windows).
const ATALHOS = { chefe: () => dispatchEvent(new CustomEvent('abrir-chefe')), conexoes: () => dispatchEvent(new CustomEvent('abrir-chefe', { detail: { aba: 'conexoes' } })), duvidas: () => $('#ver-duvidas').click(), guia: () => $('#ver-guia').click(), tema: () => $('#ver-tema').click(), som: () => $('#ver-som').click() };
export function iniciarColuna() {
  $('#atalhos-da-coluna').addEventListener('click', e => { const b = e.target.closest('[data-atalho]'); if (b) ATALHOS[b.dataset.atalho](); });
  $('#lista').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.acaoLista === 'historico') abrirHistorico();
    else if (b.dataset.abrir === 'chefe') dispatchEvent(new CustomEvent('abrir-chefe', { detail: b.dataset.chave === 'login-do-zernio' ? { aba: 'conexoes' } : b.dataset.chave === 'computador' ? { aba: 'conexoes', servico: 'computador' } : { aba: 'estrategia' } })); // not a room: src/formularios.js
    else if (b.dataset.abrir) abrirSala(b.dataset.abrir, { item: b.dataset.item || null, chave: b.dataset.chave });
  });
}
