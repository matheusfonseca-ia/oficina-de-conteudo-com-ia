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

// What the room does apart from the student (`fazendo`); what waits for them, and the text the room shows, is in tests/convite.test.mjs (salasComoEstao).
const resumo = (fichas, opcoes = {}, checagem) => Object.fromEntries(resumoDasSalas(carregarSalas(), fichas, checagem, opcoes).map(x => [x.chave, x]));
const fazendo = r => [r.fazendo.estado, r.fazendo.texto], NADA = ['ocioso', 'Nada na sala agora'], falhou = mensagem => ({ erro: { sala: 'x', mensagem, em: 1 } });
const banco = (mais = {}) => ({ ideias: { trabalhos: {}, feitas: 0, ...mais } });

test('resumo: diz o que a sala faz sozinha, e não o que espera a pessoa nem o que deu errado', () => {
  const fichas = [f('a', 'editando'), f('b', 'bruto-recebido'), f('c', 'aprovacao-pacote'), f('d', 'concluido')], r = resumo(fichas);
  assert.deepEqual(fazendo(r.edicao), ['trabalhando', 'Editando o vídeo']);
  assert.deepEqual(fazendo(r.postagem), NADA); assert.deepEqual(fazendo(r.analise), NADA);
  assert.equal(r.edicao.contador, 2); // c (aprovacao-pacote) and d (concluido) have already been through the Edição
  assert.deepEqual(fazendo(resumo([f('e', 'editando', falhou('x'))]).edicao), NADA);
  // The only answer about the room: who shows it adds what waits (salasComoEstao).
  for (const s of Object.values(r)) assert.deepEqual(['estado', 'texto', 'fila'].filter(k => k in s), [], s.chave);
});

test('resumo: programa faltando é problema da Edição, com o nome dele', () => {
  const r = resumo([], {}, { ok: false, mensagem: 'Falta instalar o FFmpeg' });
  assert.deepEqual(fazendo(r.edicao), ['problema', 'Falta instalar o FFmpeg']); assert.deepEqual(fazendo(r.postagem), NADA);
  assert.deepEqual(fazendo(resumo([], {}, { ok: false, mensagem: 'x', itens: [{ nome: 'Node', ok: true }, { nome: 'FFmpeg', ok: false }] }).edicao), ['problema', 'Falta: FFmpeg']);
});

test('resumo: a Pesquisa parada conta as ideias que tem guardadas', () => {
  const pesquisa = ideias => fazendo(resumo([], banco(ideias)).pesquisa); assert.deepEqual(pesquisa({ guardadas: 0 }), NADA); assert.deepEqual(pesquisa({ guardadas: 1 }), ['ocioso', '1 ideia guardada']); assert.deepEqual(pesquisa({ guardadas: 3 }), ['ocioso', '3 ideias guardadas']);
  assert.deepEqual(pesquisa({ guardadas: 3, trabalhos: { pesquisa: true } }), ['trabalhando', 'Pesquisando ideias']); assert.deepEqual(fazendo(resumo([], banco({ guardadas: 3 })).roteiro), NADA);
});

test('resumo: Pesquisa and Roteiro count only videos that went through them', () => {
  const porIdeia = { ...criarFicha({ id: 'i', porta: 'ideia', tema: 't', agora: 1 }), etapa: 'aguardando-gravacao' };
  porIdeia.historico.push({ em: 2, etapa: 'roteiro', nota: 'concluiu' });
  const r = resumo([porIdeia, f('b', 'concluido')]);
  assert.equal(r.pesquisa.contador, 1); assert.equal(r.roteiro.contador, 1);
  assert.equal(r.edicao.contador, 1); // only b went through the Edição
  assert.deepEqual(fazendo(r.roteiro), NADA); // aguardando-gravacao belongs to the "gravação", not to the Roteiro
});

test('resumo: a Análise está ativa, mostra a espera dos números e conta leituras + resumos como Relatórios', () => {
  const leitura = marco => ({ marco, em: '2026-11-22T12:00:00.000Z', numeros: null, resumo: 'ok', funcionou: [], melhorar: [], nota: 3 });
  const a = { ...f('a', 'aguardando-numeros'), analise: { proxima: null, leituras: [leitura('48h'), leitura('7d')] } };
  const b = { ...f('b', 'concluido'), analise: { proxima: null, leituras: [leitura('7d')] } }, sem = f('c', 'concluido'); // never read: analise null
  const r = resumo([a, b, sem], { resumos: 1 }).analise;
  assert.equal(r.ativa, true); assert.equal(r.rotuloContador, 'Relatórios'); assert.equal(r.contador, 4); // 3 readings of two fichas + 1 summary
  assert.deepEqual(fazendo(r), ['ocioso', 'Esperando 7 dias']);
  assert.equal(resumo([a, b, sem]).analise.contador, 3); assert.equal(resumo([]).analise.contador, 0);
  assert.deepEqual(fazendo(resumo([f('d', 'analise')]).analise), ['trabalhando', 'Lendo os números']);
});

test('resumo: um vídeo enviando, agendado ou esperando os números continua nos contadores das salas por onde passou', () => {
  const passou = (id, etapa) => {
    const x = { ...criarFicha({ id, porta: 'ideia', tema: 't', agora: 1 }), etapa };
    for (const e of ['roteiro', 'editando', 'aprovacao-pacote']) x.historico.push({ em: 2, etapa: e, nota: 'concluiu' });
    return x;
  };
  for (const etapa of ['publicando', 'agendado', 'aguardando-numeros', 'analise']) {
    const r = resumo([passou('a', etapa)]);
    for (const chave of ['pesquisa', 'roteiro', 'edicao', 'postagem']) assert.equal(r[chave].contador, 1, `${chave} em ${etapa}`);
  }
});

test('resumo: o banco de ideias deixa a Pesquisa e o Roteiro trabalhando mesmo sem vídeo', () => {
  const r = resumo([], banco({ trabalhos: { pesquisa: true }, feitas: 4 }));
  assert.deepEqual([fazendo(r.pesquisa), r.pesquisa.contador], [['trabalhando', 'Pesquisando ideias'], 4]); assert.deepEqual([fazendo(r.roteiro), r.roteiro.contador], [NADA, 0]);
  assert.deepEqual(fazendo(resumo([], banco({ trabalhos: { roteiro: true } })).roteiro), ['trabalhando', 'Escrevendo roteiros']);
});

test('resumo: um vídeo na fila não esconde o estilo que a Edição está estudando', () => {
  const estudando = banco({ trabalhos: { edicao: true } }), ver = (extra, opcoes) => fazendo(resumo([{ id: 'a', etapa: 'bruto-recebido', erro: null, historico: [], ...extra }], opcoes).edicao)[1];
  assert.equal(ver({ naFila: true }, estudando), 'Estudando um estilo de edição');
  assert.equal(ver({}, estudando), 'Preparando a edição');
  assert.equal(ver({ naFila: true }, banco()), 'Preparando a edição');
});

test('resumo com carrossel: conta nas salas por onde passou e fala dos slides', () => {
  const c = (id, etapa, passou = []) => ({ ...criarCarrossel({ id, tema: 't', agora: 1 }), etapa, historico: ['roteiro', ...passou].map(e => ({ em: 1, etapa: e })) });
  const r = resumo([c('a', 'esperando-estilo'), c('b', 'montando-carrossel'), c('d', 'aprovacao-pacote', ['montando-carrossel'])]);
  assert.equal(r.roteiro.contador, 3); assert.equal(r.edicao.contador, 1); assert.equal(r.edicao.rotuloContador, 'Conteúdos prontos');
  assert.equal(r.edicao.fazendo.estado, 'trabalhando');
  assert.deepEqual(fazendo(resumo([c('a', 'roteiro')]).roteiro), ['trabalhando', 'Escrevendo o texto dos slides']);
});
test('resumo: o estilo de carrossel sendo desenhado fala com as palavras dele', () => {
  const c = { ...criarCarrossel({ id: 'a', tema: 't', agora: 1 }), etapa: 'esperando-estilo' };
  assert.deepEqual(fazendo(resumo([c], banco({ trabalhos: { edicao: 'Desenhando o seu estilo de carrossel' } })).edicao), ['trabalhando', 'Desenhando o seu estilo de carrossel']);
  assert.deepEqual(fazendo(resumo([c], banco()).edicao), NADA);
});
