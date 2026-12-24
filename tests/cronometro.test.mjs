import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Cronometro } from '../lib/cronometro.mjs';

const pasta = () => fs.mkdtempSync(path.join(os.tmpdir(), 'esc-crono-'));
const MIN = 60e3;

test('conta só o trabalho: pausa não soma e a prévia entra na mesma edição', () => {
  let t = 0; const c = new Cronometro(pasta(), { agora: () => t });
  c.comecar('v', 'edicao'); t = 600e3; c.pausar('v'); t = 900e3;
  c.comecar('v', 'edicao'); t = 960e3; c.terminar('v', { gravacaoSeg: 60 });
  assert.deepEqual(c.amostras('edicao').map(a => [a.ms, a.gravacaoSeg]), [[660e3, 60]]);
});

test('Oficina fechada à força no meio: aquela edição não vira amostra', () => {
  const dir = pasta(); let t = 0;
  new Cronometro(dir, { agora: () => t }).comecar('v', 'edicao'); // sem pausar: o processo morreu
  const c = new Cronometro(dir, { agora: () => t }); t = 60e3;
  c.comecar('v', 'edicao'); t = 120e3; c.terminar('v', { gravacaoSeg: 60 });
  assert.deepEqual(c.amostras('edicao'), []);
  c.comecar('v', 'edicao'); t = 180e3; c.terminar('v'); assert.equal(c.amostras('edicao').length, 1); // the next one is a new measurement
});

test('Oficina fechada do jeito certo: ao abrir, continua de onde parou e vira amostra', () => {
  const dir = pasta(); let t = 0; const antes = new Cronometro(dir, { agora: () => t });
  antes.comecar('v', 'edicao'); t = 5 * MIN; antes.pausar('v'); t = 500 * MIN;
  const c = new Cronometro(dir, { agora: () => t }); assert.deepEqual(c.andando('v'), { tipo: 'edicao', ms: 5 * MIN });
  c.comecar('v', 'edicao'); t += 2 * MIN; c.terminar('v', { gravacaoSeg: 30 });
  assert.deepEqual(new Cronometro(dir).amostras('edicao'), [{ ms: 7 * MIN, gravacaoSeg: 30, em: 502 * MIN }]);
});

test('erro ou cancelamento descarta, e tentar de novo também não vira amostra', () => {
  const dir = pasta(); let t = 0; const c = new Cronometro(dir, { agora: () => t });
  c.comecar('v', 'edicao'); t = MIN; c.descartar('v'); t = 9 * MIN;
  assert.deepEqual(c.andando('v'), { tipo: 'edicao', ms: 0 }); // stopped, and what it took does not count for the next try
  const depois = new Cronometro(dir, { agora: () => t }); // remembered after closing too
  depois.comecar('v', 'edicao'); t = 10 * MIN; assert.deepEqual(depois.andando('v'), { tipo: 'edicao', ms: MIN }); depois.terminar('v', { gravacaoSeg: 60 });
  assert.deepEqual(depois.amostras('edicao'), []); assert.equal(depois.andando('v'), null);
  c.descartar('n'); c.comecar('n', 'edicao'); c.terminar('n'); assert.deepEqual(c.amostras('edicao'), []); // cancelled before it started
});

test('até onde o trabalho chegou fica com a medida: vale depois de fechar, e não passa pra outra nem pra nova tentativa', () => {
  const dir = pasta(); let t = 0; const abrir = () => new Cronometro(dir, { agora: () => t }), c = abrir(), novo = { vistos: [], usados: null, progresso: 0, desde: 0 };
  assert.equal(c.marca('v'), null); c.comecar('v', 'edicao'); assert.deepEqual(c.marca('v'), novo);
  t = 2 * MIN; c.anotar('v', { vistos: ['cortes'], usados: ['cortes', 'som'], progresso: 0.3, desde: 2 * MIN }); t = 3 * MIN; c.pausar('v'); t = 90 * MIN;
  const d = abrir(); d.comecar('v', 'edicao'); assert.deepEqual(d.marca('v'), { vistos: ['cortes'], usados: ['cortes', 'som'], progresso: 0.3, desde: 2 * MIN }); assert.equal(d.andando('v').ms, 3 * MIN);
  d.descartar('v'); d.comecar('v', 'edicao'); assert.deepEqual(d.marca('v'), novo);
  d.anotar('v', { progresso: 0.5 }); d.terminar('v'); d.comecar('v', 'ajuste'); assert.deepEqual(d.marca('v'), novo);
  // What is on the disk may have been touched: nothing that does not make sense gets in.
  fs.writeFileSync(path.join(dir, 'tempos.json'), JSON.stringify({ abertas: { v: { tipo: 'edicao', ms: 5, marca: { vistos: ['x', 'som', 3], usados: 'y', progresso: 7, desde: -1 } } } }));
  assert.deepEqual(abrir().marca('v'), { vistos: ['som'], usados: null, progresso: 0, desde: 0 });
});

test('desligado de uma vez, o que já tinha andado até a última marca não se perde', () => {
  const dir = pasta(); let t = 0; const abrir = () => new Cronometro(dir, { agora: () => t }), c = abrir();
  c.comecar('v', 'edicao'); t = 15 * MIN; c.anotar('v', { progresso: 0.5, desde: 15 * MIN }); t = 16 * MIN; assert.equal(c.andando('v').ms, 16 * MIN); // it goes on counting
  const d = abrir(); t = 500 * MIN; d.comecar('v', 'edicao'); assert.deepEqual([d.andando('v').ms, d.marca('v').desde], [15 * MIN, 15 * MIN]);
  c.pausar('v'); c.anotar('v', { progresso: 0.6 }); t = 900 * MIN; assert.equal(c.andando('v').ms, 500 * MIN); // paused, a mark does not start it
});

test('cada tipo tem a sua conta, e o descarte de um não passa pro outro', () => {
  let t = 0; const c = new Cronometro(pasta(), { agora: () => t });
  c.comecar('v', 'ajuste'); c.descartar('v');
  c.comecar('v', 'exportacao'); t = MIN; assert.deepEqual(c.andando('v'), { tipo: 'exportacao', ms: MIN }); c.terminar('v');
  assert.deepEqual([c.amostras('ajuste').length, c.amostras('exportacao').length, c.amostras('edicao').length], [0, 1, 0]);
  c.pausar('v'); c.terminar('v'); assert.equal(c.andando('v'), null); // nothing going on: nothing happens
});

test('guarda só as 50 mais novas de cada tipo, a mais nova primeiro', () => {
  const dir = pasta(); let t = 0; const c = new Cronometro(dir, { agora: () => t });
  for (let i = 1; i <= 53; i++) { c.comecar('v', 'edicao'); t += i; c.terminar('v'); }
  const ms = new Cronometro(dir).amostras('edicao').map(a => a.ms); assert.equal(ms.length, 50); assert.deepEqual([ms[0], ms[49]], [53, 4]);
});

test('tempos.json corrompido: começa vazio, sem derrubar', () => {
  const erro = console.error; console.error = () => {};
  try {
    for (const lixo of ['{', 'null', '[]', '{"amostras":{"edicao":[null,{"ms":"x"}],"ajuste":3},"abertas":{"v":null}}']) {
      const dir = pasta(); fs.writeFileSync(path.join(dir, 'tempos.json'), lixo);
      const c = new Cronometro(dir); assert.deepEqual([c.amostras('edicao'), c.amostras('ajuste'), c.andando('v')], [[], [], null]);
      c.comecar('v', 'edicao'); c.terminar('v'); assert.equal(new Cronometro(dir).amostras('edicao').length, 1);
    }
  } finally { console.error = erro; }
});

test('não conseguir ler ou gravar o arquivo não para a edição nem apaga o que está nele', () => {
  const erro = console.error; console.error = () => {};
  try {
    const dir = pasta(); fs.mkdirSync(path.join(dir, 'tempos.json')); // a folder in the place of the file: neither reads nor writes
    const c = new Cronometro(dir); c.comecar('v', 'edicao'); c.terminar('v', { gravacaoSeg: 1 });
    assert.equal(c.amostras('edicao').length, 1); assert.ok(fs.statSync(path.join(dir, 'tempos.json')).isDirectory());
  } finally { console.error = erro; }
});
