import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { carregarSalas, ORDEM_SALAS, salasInativas } from '../lib/salas.mjs';
import { resumoDasSalas } from '../lib/resumo.mjs';
import { criarCarrossel, criarFicha } from '../lib/ficha.mjs';

test('salas.json: five rooms in clockwise order, all of them active (etapa 4 turns the Análise on)', () => {
  const s = carregarSalas();
  assert.deepEqual(s.map(x => x.chave), ORDEM_SALAS);
  assert.deepEqual(s.filter(x => x.ativa).map(x => x.chave), ['pesquisa', 'roteiro', 'edicao', 'postagem', 'analise']);
  assert.deepEqual(salasInativas(s), []);
});

test('carregarSalas refuses a missing room or a bad colour, in pt-BR', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'esc-salas-'));
  const base = JSON.parse(fs.readFileSync(new URL('../salas.json', import.meta.url)));
  const sem = { salas: base.salas.slice(1) }; fs.writeFileSync(path.join(dir, 'a.json'), JSON.stringify(sem));
  assert.throws(() => carregarSalas(path.join(dir, 'a.json')), /Falta a sala pesquisa/);
  base.salas[0].chip = 'azul'; fs.writeFileSync(path.join(dir, 'b.json'), JSON.stringify(base));
  assert.throws(() => carregarSalas(path.join(dir, 'b.json')), /cor inválida/);
});

const f = (id, etapa, extra = {}) => ({ ...criarFicha({ id, porta: 'bruto', agora: 1 }), etapa, ...extra });

test('resumo: problema beats esperando beats trabalhando; fila counts every ficha in the room', () => {
  const salas = carregarSalas();
  const fichas = [f('a', 'editando'), f('b', 'bruto-recebido'), f('c', 'aprovacao-pacote'), f('d', 'concluido')];
  const r = Object.fromEntries(resumoDasSalas(salas, fichas).map(x => [x.chave, x]));
  assert.equal(r.edicao.estado, 'trabalhando'); assert.equal(r.edicao.fila, 2);
  assert.equal(r.edicao.texto, 'Editando o vídeo');
  assert.equal(r.postagem.estado, 'esperando'); assert.equal(r.postagem.texto, 'Aprove o post');
  assert.equal(r.edicao.contador, 2); // c (aprovacao-pacote) e d (concluido) já passaram pela edição
  assert.equal(r.analise.estado, 'ocioso'); assert.equal(r.analise.texto, 'Nada na sala agora'); // ninguém na Análise agora
  const comErro = resumoDasSalas(salas, [...fichas, f('e', 'aprovacao-video', { erro: { sala: 'edicao', mensagem: 'x', em: 1 } })]);
  assert.equal(comErro.find(x => x.chave === 'edicao').estado, 'problema');
});

test('resumo: failed tool check puts edição in problema with the message', () => {
  const r = resumoDasSalas(carregarSalas(), [], { ok: false, mensagem: 'Falta instalar o FFmpeg' });
  const ed = r.find(x => x.chave === 'edicao');
  assert.equal(ed.estado, 'problema'); assert.equal(ed.texto, 'Falta instalar o FFmpeg');
  assert.equal(r.find(x => x.chave === 'postagem').estado, 'ocioso');
});

test('resumo: Pesquisa and Roteiro count only videos that went through them', () => {
  const salas = carregarSalas();
  const porIdeia = { ...criarFicha({ id: 'i', porta: 'ideia', tema: 't', agora: 1 }), etapa: 'aguardando-gravacao' };
  porIdeia.historico.push({ em: 2, etapa: 'roteiro', nota: 'concluiu' });
  const porBruto = f('b', 'concluido');
  const r = Object.fromEntries(resumoDasSalas(salas, [porIdeia, porBruto]).map(x => [x.chave, x]));
  assert.equal(r.pesquisa.contador, 1); assert.equal(r.roteiro.contador, 1);
  assert.equal(r.edicao.contador, 1); // só o b passou pela edição
  assert.equal(r.roteiro.estado, 'ocioso'); // aguardando-gravacao é da "gravação", não do Roteiro
});

test('resumo: a Análise está ativa, mostra a espera dos números e conta leituras + resumos como Relatórios', () => {
  const salas = carregarSalas();
  const analise = x => Object.fromEntries(resumoDasSalas(salas, x.fichas, undefined, x.opcoes).map(s => [s.chave, s])).analise;
  const leitura = marco => ({ marco, em: '2026-11-22T12:00:00.000Z', numeros: null, resumo: 'ok', funcionou: [], melhorar: [], nota: 3 });
  const a = { ...f('a', 'aguardando-numeros'), analise: { proxima: null, leituras: [leitura('48h'), leitura('7d')] } };
  const b = { ...f('b', 'concluido'), analise: { proxima: null, leituras: [leitura('7d')] } };
  const sem = f('c', 'concluido'); // nunca foi lida: analise null
  const r = analise({ fichas: [a, b, sem], opcoes: { resumos: 1 } });
  assert.equal(r.ativa, true); assert.equal(r.rotuloContador, 'Relatórios');
  assert.equal(r.contador, 4); // 3 leituras de duas fichas + 1 resumo
  assert.equal(r.estado, 'esperando'); assert.equal(r.texto, 'Esperando 7 dias'); assert.equal(r.fila, 1);
  assert.equal(analise({ fichas: [a, b, sem] }).contador, 3); // sem resumos
  assert.equal(analise({ fichas: [] }).contador, 0);
  const lendo = analise({ fichas: [f('d', 'analise')] });
  assert.equal(lendo.estado, 'trabalhando'); assert.equal(lendo.texto, 'Lendo os números');
});

test('resumo: a Análise com erro vira problema com a mensagem', () => {
  const comErro = f('e', 'analise', { erro: { sala: 'analise', mensagem: 'O Post for Me não deixou ler os números', em: 1 } });
  const r = resumoDasSalas(carregarSalas(), [comErro]).find(s => s.chave === 'analise');
  assert.equal(r.estado, 'problema'); assert.match(r.texto, /não deixou ler/);
});

test('resumo: um vídeo enviando, agendado ou esperando os números continua nos contadores das salas por onde passou', () => {
  const salas = carregarSalas();
  const passou = (id, etapa) => {
    const x = { ...criarFicha({ id, porta: 'ideia', tema: 't', agora: 1 }), etapa };
    for (const e of ['roteiro', 'editando', 'aprovacao-pacote']) x.historico.push({ em: 2, etapa: e, nota: 'concluiu' });
    return x;
  };
  for (const etapa of ['publicando', 'agendado', 'aguardando-numeros', 'analise']) {
    const r = Object.fromEntries(resumoDasSalas(salas, [passou('a', etapa)]).map(x => [x.chave, x]));
    for (const chave of ['pesquisa', 'roteiro', 'edicao', 'postagem']) assert.equal(r[chave].contador, 1, `${chave} em ${etapa}`);
  }
});

test('resumoDasSalas: the idea bank keeps Pesquisa and Roteiro busy even without a video', () => {
  const salas = carregarSalas(), nada = { pesquisa: 0, roteiro: 0 }, sem = { pesquisa: null, roteiro: null };
  const ver = (ideias, fichas = []) => resumoDasSalas(salas, fichas, undefined, { ideias: { trabalhos: {}, erros: sem, novas: nada, feitas: 0, ...ideias } }).slice(0, 2).map(s => [s.estado, s.texto, s.contador]);
  assert.deepEqual(ver({ trabalhos: { pesquisa: true }, feitas: 4 }), [['trabalhando', 'Pesquisando ideias', 4], ['ocioso', 'Nada na sala agora', 0]]);
  assert.deepEqual(ver({ novas: { pesquisa: 1, roteiro: 3 } }).map(x => x.slice(0, 2)), [['esperando', '1 ideia nova pra você ver'], ['esperando', '3 roteiros novos pra você ver']]);
  assert.deepEqual(ver({ erros: { pesquisa: 'não achou', roteiro: null } })[0].slice(0, 2), ['problema', 'não achou']);
});

test('resumoDasSalas: a video waiting for its turn does not hide the style the Edição is studying', () => {
  const ideias = { trabalhos: { edicao: true }, erros: {}, novas: {}, feitas: 0 };
  const ver = (fichas, i = ideias) => resumoDasSalas(carregarSalas(), fichas, undefined, { ideias: i }).find(s => s.chave === 'edicao').texto;
  const v = (extra = {}) => ({ id: 'a', etapa: 'bruto-recebido', erro: null, historico: [], ...extra });
  assert.equal(ver([v({ naFila: true })]), 'Estudando um estilo de edição');
  assert.equal(ver([v()]), 'Preparando a edição');
  assert.equal(ver([v({ naFila: true })], { ...ideias, trabalhos: {} }), 'Preparando a edição');
});

test('resumo com carrossel: conta nas salas por onde passou e fala dos slides', () => {
  const c = (id, etapa, passou = []) => ({ ...criarCarrossel({ id, tema: 't', agora: 1 }), etapa, historico: ['roteiro', ...passou].map(e => ({ em: 1, etapa: e })) });
  const r = Object.fromEntries(resumoDasSalas(carregarSalas(), [c('a', 'esperando-estilo'), c('b', 'montando-carrossel'), c('d', 'aprovacao-pacote', ['montando-carrossel'])]).map(x => [x.chave, x]));
  assert.equal(r.roteiro.contador, 3); assert.equal(r.edicao.contador, 1); assert.equal(r.edicao.rotuloContador, 'Conteúdos prontos');
  assert.equal(r.edicao.texto, 'Crie o seu estilo de carrossel'); assert.equal(r.edicao.fila, 2);
  assert.equal(resumoDasSalas(carregarSalas(), [c('a', 'roteiro')]).find(x => x.chave === 'roteiro').texto, 'Escrevendo o texto dos slides');
});
test('estilo de carrossel sendo desenhado aparece antes do carrossel que espera por ele', () => {
  const c = { ...criarCarrossel({ id: 'a', tema: 't', agora: 1 }), etapa: 'esperando-estilo' }, ed = (ideias, fichas = [c]) => resumoDasSalas(carregarSalas(), fichas, undefined, { ideias: { erros: {}, trabalhos: {}, novas: {}, feitas: 0, ...ideias } }).find(x => x.chave === 'edicao');
  assert.deepEqual([ed({ trabalhos: { edicao: 'Desenhando o seu estilo de carrossel' } })].map(x => [x.estado, x.texto])[0], ['trabalhando', 'Desenhando o seu estilo de carrossel']);
  assert.equal(ed({ novas: { edicao: 1 } }).texto, 'Veja o seu estilo de carrossel'); assert.equal(ed({ novas: { edicao: 1 } }).estado, 'esperando');
  // a video that waits for the owner still comes first
  assert.equal(ed({ trabalhos: { edicao: 'x' } }, [c, f('v', 'aprovacao-video')]).texto, 'Assista e aprove');
});
