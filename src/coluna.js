// The column on the right: only a summary. What waits for the student, what the rooms are doing and the way to what is ready or
// was cancelled. Nothing is solved here: each line opens its room, right on that item.
import { esperandoVoce, estiloSaindo, itensEsperando, salaDoVideo } from '../lib/esperando.mjs';
import { textoDaEspera } from '../lib/ficha.mjs';
import { resumoVisto } from './analise.js';
import { barra, grupo, selo, seloDoTipo } from './cartoes.js';
import { abrirHistorico, prontos } from './historico.js';
import { abrirSala } from './janela.js';
import { naHora } from './posts.js';
import { $, esc, pintar } from './util.js';

// The one list of what waits: the column, the counts of the rooms and the room that opens without an item read it.
export const itensDaColuna = estado => itensEsperando(estado, { resumoVisto });
// Posts already scheduled or out only wait for the networks and for the clock: they are in the Postagem and in the Análise.
const PARADOS = ['agendado', 'aguardando-numeros', 'concluido', 'cancelado'];

const linha = ({ sala, item = null, chave, nome, resto, espera = false }) => `<button class="linha${espera ? ' espera' : ''}" data-abrir="${sala}"${item ? ` data-item="${esc(item)}"` : ''} data-chave="${esc(chave)}" data-foco="coluna-${esc(chave)}"><b>${esc(nome)}</b>${resto}</button>`;
function esperando(i, estado) {
  const v = i.item && estado.videos.find(x => x.id === i.item), falta = v && i.chave.startsWith('video:') && naHora(v) ? 'Hora de postar!' : i.falta;
  return linha({ ...i, espera: true, resto: `<span class="o-que">${i.tipo ? selo(i.tipo) : ''}<span class="${i.erro ? 'erro' : 'falta'}">${esc(falta)}</span></span>` });
}
const trabalhando = (v, estado) => linha({ sala: salaDoVideo(v), item: v.id, chave: `andando:${v.id}`, nome: v.tema || v.id,
  resto: `<span class="o-que">${seloDoTipo(v)}<span>${esc(estiloSaindo(v, estado) ? 'A Edição está desenhando o seu estilo' : v.andamento?.mensagem || textoDaEspera(v))}</span></span>${barra(v)}${v.tempo ? `<small>${esc(v.tempo.texto)}</small>` : ''}` });

export function desenharColuna(estado) {
  const itens = itensDaColuna(estado), feitos = prontos(estado).length, cancelados = estado.videos.filter(v => v.etapa === 'cancelado').length;
  const andando = estado.videos.filter(v => !PARADOS.includes(v.etapa) && !v.erro && !esperandoVoce(v, estado));
  pintar($('#lista'), grupo('Esperando você', itens.map(i => esperando(i, estado)).join('')) + grupo('Trabalhando', andando.map(v => trabalhando(v, estado)).join(''))
    + (estado.videos.length || itens.length ? '' : '<p class="etapa">Nada por aqui ainda. Clique em <b>Já gravei</b>, solte uma gravação em qualquer lugar da tela ou comece um <b>Novo carrossel</b>.</p>')
    + (feitos || cancelados ? `<div class="guardados">${feitos ? `<button class="linha" data-acao-lista="historico"><b>Prontos (${feitos})</b></button>` : ''}${cancelados ? linha({ sala: 'edicao', chave: 'cancelados', nome: `Cancelados (${cancelados})`, resto: '' }) : ''}</div>` : ''));
}
export function iniciarColuna() {
  $('#lista').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.acaoLista === 'historico') abrirHistorico();
    else if (b.dataset.abrir) abrirSala(b.dataset.abrir, { item: b.dataset.item || null, chave: b.dataset.chave });
  });
}
