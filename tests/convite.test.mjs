import test from 'node:test';
import assert from 'node:assert/strict';
import { botaoDoChefe, salaDoConvite, textoDaPlaca } from '../src/convite.js';
import { itensEsperando, salasComoEstao } from '../lib/esperando.mjs';
import { criarCarrossel, criarFicha } from '../lib/ficha.mjs';
import { resumoDasSalas } from '../lib/resumo.mjs';
import { carregarSalas } from '../lib/salas.mjs';

const erro = { sala: 'x', mensagem: 'Não deu', em: 1 };
const video = (etapa, extra = {}) => ({ ...criarFicha({ id: etapa, porta: 'ideia', tema: `Tema ${etapa}`, agora: 1 }), etapa, ...extra });
const carrossel = (etapa, extra = {}) => ({ ...criarCarrossel({ id: `c-${etapa}`, tema: 'Slides', agora: 1 }), etapa, ...extra });
// The state as the server sends it: the rooms by lib/resumo.mjs and the counts of the idea bank.
const VAZIO = { novas: { pesquisa: 0, roteiro: 0 }, erros: { pesquisa: 0, roteiro: 0 }, ideiasComErro: { pesquisa: 0, roteiro: 0 } };
function estado(videos = [], { ideias = {}, checagem = { ok: true }, trabalhos = {} } = {}) {
  const i = { ...VAZIO, ...ideias };
  return { videos, checagem, resumo: null, ideias: i, estilos: { comErro: 0 }, estilosDeCarrossel: { total: 0, desenhando: 0, praVer: 0, comErro: 0 },
    salas: resumoDasSalas(carregarSalas(), videos, checagem, { ideias: { trabalhos, erros: {}, novas: i.novas, feitas: 0 } }) };
}
const placa = (sala, e) => textoDaPlaca(sala, itensEsperando(e));
const cena = e => Object.fromEntries(salasComoEstao(e, itensEsperando(e)).map(s => [s.chave, s]));

test('o convite aponta pra sala do primeiro que espera; sem ninguém esperando, pra Pesquisa', () => {
  assert.equal(salaDoConvite([]), 'pesquisa');
  assert.equal(salaDoConvite(itensEsperando(estado([video('aprovacao-video', { criadaEm: 2 }), video('aprovacao-roteiro', { criadaEm: 1 })]))), 'roteiro');
  assert.equal(salaDoConvite(itensEsperando(estado([video('editando', { trabalhando: true })]))), 'pesquisa');
});

test('o chefe não é uma sala: o convite pula ele, e o botão dele diz que espera', () => {
  const doChefe = { chave: 'estrategia', sala: 'chefe', nome: 'Vamos alinhar janeiro?', falta: 'Escolher do que falar', quantos: 1 }, daSala = { chave: 'video:a', sala: 'edicao', nome: 'A', falta: 'Aprovar vídeo', quantos: 1 };
  assert.equal(salaDoConvite([doChefe]), 'pesquisa'); assert.equal(salaDoConvite([doChefe, daSala]), 'edicao');
  assert.deepEqual(botaoDoChefe([]), { espera: false, chama: false, rotulo: 'Falar com o chefe' });
  assert.deepEqual(botaoDoChefe([daSala, doChefe]), { espera: true, chama: false, rotulo: 'Falar com o chefe: Vamos alinhar janeiro?' }); assert.equal(botaoDoChefe([doChefe]).chama, true, 'sozinho, é ele que chama');
});

test('a placa diz Abrir e, quando algo espera, o que falta no primeiro, preenchida', () => {
  assert.deepEqual(placa('edicao', estado()), { texto: 'Abrir ›', cheio: false });
  assert.deepEqual(placa('edicao', estado([video('aprovacao-video')])), { texto: 'Aprovar vídeo ›', cheio: true });
  assert.deepEqual(placa('postagem', estado([video('aprovacao-pacote')])), { texto: 'Escolher legenda ›', cheio: true });
  assert.deepEqual(placa('postagem', estado([carrossel('aprovacao-pacote')])), { texto: 'Aprovar carrossel ›', cheio: true });
  assert.deepEqual(placa('edicao', estado([video('editando', { erro })])), { texto: 'Resolver ›', cheio: true });
  assert.deepEqual(placa('roteiro', estado([video('aprovacao-video')])), { texto: 'Abrir ›', cheio: false });
  const dois = estado([video('escolhas-edicao', { criadaEm: 5 }), video('aprovacao-video', { criadaEm: 4 })]);
  assert.equal(placa('edicao', dois).texto, 'Aprovar vídeo ›'); assert.equal(cena(dois).edicao.texto, 'Tema aprovacao-video e mais 1');
});

test('a sala na cena espera a pessoa só quando a lista diz que espera', () => {
  // A carousel that failed while its slides were being changed is solved in the Postagem, not where it stopped.
  for (const etapa of ['roteiro', 'montando-carrossel']) {
    const c = cena(estado([carrossel(etapa, { erro, postagem: { legenda: 'x' } })]));
    assert.deepEqual([c.postagem.estado, c.postagem.falta, c.postagem.fila], ['problema', 'Resolver', 1], etapa);
    for (const s of ['roteiro', 'edicao']) assert.deepEqual([c[s].estado, c[s].texto, c[s].fila], ['ocioso', 'Nada na sala agora', 0], `${s}: ${etapa}`);
  }
  // An idea that failed.
  const ideia = cena(estado([], { ideias: { ideiasComErro: { pesquisa: 1, roteiro: 0 } } })).pesquisa;
  assert.deepEqual([ideia.estado, ideia.falta, ideia.texto], ['problema', 'Resolver', '1 ideia que deu errado']);
  // Waiting for the networks or for the clock is not waiting for the student.
  const parado = cena(estado([video('agendado'), video('aguardando-numeros')]));
  assert.deepEqual([parado.postagem.estado, parado.postagem.texto], ['ocioso', 'Agendado no Post for Me']);
  assert.deepEqual([parado.analise.estado, parado.analise.texto], ['ocioso', 'Esperando 48 horas']);
  // The recording is asked for by the Roteiro.
  assert.deepEqual([cena(estado([video('aguardando-gravacao')])).roteiro].map(s => [s.estado, s.fila])[0], ['esperando', 1]);
});

test('o que a sala faz continua à vista: trabalho, estilo sendo desenhado e programa faltando', () => {
  const c = cena(estado([video('editando', { trabalhando: true }), carrossel('montando-carrossel', { erro, postagem: { legenda: 'x' } })]));
  assert.deepEqual([c.edicao.estado, c.edicao.texto, c.postagem.estado], ['trabalhando', 'Editando o vídeo', 'problema']);
  const mudando = cena(estado([carrossel('roteiro', { trabalhando: true, postagem: { legenda: 'x' } })]));
  assert.deepEqual([mudando.roteiro.estado, mudando.roteiro.fila, mudando.postagem.estado], ['trabalhando', 1, 'ocioso']);
  assert.equal(cena(estado([], { trabalhos: { edicao: 'Desenhando o seu estilo de carrossel' } })).edicao.texto, 'Desenhando o seu estilo de carrossel');
  const falta = cena(estado([video('aprovacao-video')], { checagem: { ok: false, mensagem: 'Falta instalar o FFmpeg' } })).edicao;
  assert.deepEqual([falta.estado, falta.texto], ['problema', 'Falta instalar o FFmpeg']);
});

test('na hora marcada, a chamada do post muda, na coluna e na placa', () => {
  const post = horario => estado([video('pronto-pra-postar', { postagem: { horario } })]);
  assert.equal(placa('postagem', post('2099-01-01T18:00:00-03:00')).texto, 'Postar ›');
  assert.equal(itensEsperando(post('2020-01-01T18:00:00-03:00'))[0].falta, 'Hora de postar');
  assert.equal(placa('postagem', post('2020-01-01T18:00:00-03:00')).texto, 'Hora de postar ›');
});

test('com um programa faltando, a sala diz só qual é; a instrução inteira fica pra janela', () => {
  const falta = (nome, mensagem) => cena(estado([], { checagem: { ok: false, mensagem, itens: [{ nome: 'Node', ok: true }, { nome, ok: false }] } })).edicao;
  assert.deepEqual([falta('HyperFrames', 'Falta instalar o HyperFrames. Rode de novo o instalador.')].map(s => [s.estado, s.texto])[0], ['problema', 'Falta: HyperFrames']);
});
