import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { lerInicio, marcarGuiaVisto, marcarNovidadeVista, marcarSalaAberta } from '../lib/inicio.mjs';
import { criarRotasIdeias } from '../lib/rotas-ideias.mjs';
import { DUVIDAS } from '../src/duvidas.js';
import { PASSOS } from '../src/guia.js';

const pasta = () => fs.mkdtempSync(path.join(os.tmpdir(), 'ofc-inicio-'));

test('o convite vale até a primeira sala aberta, também pra quem já viu o guia', () => {
  const novo = path.join(pasta(), 'nova'), antigo = pasta();
  assert.equal(lerInicio(novo).convite, true);
  fs.writeFileSync(path.join(antigo, 'inicio.json'), JSON.stringify({ guiaVistoEm: '2026-11-20T10:00:00.000Z', novidade: '0.8.0' }));
  assert.equal(lerInicio(antigo).convite, true, 'quem já usa também vê uma vez');
  marcarSalaAberta(antigo); assert.deepEqual(lerInicio(antigo), { guia: true, novidade: true, convite: false, tema: 'escuro' }, 'abrir uma sala não conta como ler o aviso');
  const gravado = fs.readFileSync(path.join(antigo, 'inicio.json'), 'utf8'); marcarSalaAberta(antigo);
  assert.equal(fs.readFileSync(path.join(antigo, 'inicio.json'), 'utf8'), gravado, 'abrir outra sala não grava de novo');
  marcarGuiaVisto(antigo); marcarNovidadeVista(antigo); assert.equal(lerInicio(antigo).convite, false, 'rever o guia não traz o convite de volta');
  marcarSalaAberta(novo); assert.deepEqual([lerInicio(novo).convite, lerInicio(novo).guia], [false, false]);
});

test('POST /api/convite grava que a primeira sala já abriu', async () => {
  const dados = pasta(), atender = criarRotasIdeias({ pesquisador: {}, banco: {}, config: { dados } });
  assert.deepEqual(await atender('POST', '/api/convite', async () => ({})), { status: 200, corpo: { ok: true } });
  assert.equal(lerInicio(dados).convite, false);
});

// ---- the notice of the news: only for who saw the guide of before ----
const comInicio = d => { const dados = pasta(); fs.writeFileSync(path.join(dados, 'inicio.json'), typeof d === 'string' ? d : JSON.stringify(d)); return dados; }, VIU = { guiaVistoEm: '2026-11-20T10:00:00.000Z' };
test('quem vem da 0.8.0, ou de antes, vê a novidade uma vez e não refaz o guia', () => {
  for (const [de, antes] of [['0.8.0', { ...VIU, novidade: '0.8.0' }], ['0.8.0, sem ter lido o aviso dela', VIU], ['0.8.0, no modo claro e com uma sala já aberta', { ...VIU, novidade: '0.8.0', tema: 'claro', salaAbertaEm: '2026-12-24T10:00:00.000Z' }]]) {
    const dados = comInicio(antes); assert.deepEqual([lerInicio(dados).guia, lerInicio(dados).novidade], [true, true], de);
    marcarNovidadeVista(dados); assert.deepEqual([lerInicio(dados).guia, lerInicio(dados).novidade], [true, false], de);
    const { novidade, ...resto } = JSON.parse(fs.readFileSync(path.join(dados, 'inicio.json'), 'utf8')), { novidade: _, ...tinha } = antes; assert.deepEqual(resto, tinha, `${de}: o que já estava lá fica`);
  }
});
test('quem chega agora vê o guia, e não a novidade; rever o guia até o fim também conta como ler', () => {
  const novo = path.join(pasta(), 'nova'); assert.deepEqual([lerInicio(novo).guia, lerInicio(novo).novidade], [false, false]);
  marcarGuiaVisto(novo); assert.deepEqual([lerInicio(novo).guia, lerInicio(novo).novidade], [true, false]);
  const antigo = comInicio({ ...VIU, novidade: '0.8.0' }); marcarGuiaVisto(antigo); assert.equal(lerInicio(antigo).novidade, false);
  assert.deepEqual([lerInicio(comInicio('{')).guia, lerInicio(comInicio('{')).novidade], [false, false], 'arquivo estragado: é como quem chega agora');
});

// ---- the texts say what the screen does ----
const TELA = [...fs.readdirSync('src').filter(f => f.endsWith('.js') && f !== 'duvidas.js').map(f => path.join('src', f)), 'src/shell.html', 'lib/estimativa.mjs', 'lib/esperando.mjs'].map(f => fs.readFileSync(f, 'utf8')).join('\n');
test('Dúvidas: as perguntas da tela nova, e todo nome em negrito existe na tela', () => {
  const todas = DUVIDAS.flatMap(([, itens]) => itens), perguntas = todas.map(([p]) => p);
  for (const p of ['Como eu abro uma sala?', 'Como uso o estilo de um vídeo que já fiz?', 'O tempo que falta é exato?', 'Como troco pro modo claro?']) assert.ok(perguntas.includes(p), p);
  assert.equal(new Set(perguntas).size, perguntas.length);
  for (const [p, r] of todas) for (const [, nome] of r.matchAll(/<b>(.*?)<\/b>/g)) assert.ok(TELA.includes(nome), `${p}: “${nome}” não está na tela`);
});
test('o guia ensina a abrir cada sala', () => {
  for (const p of PASSOS.filter(x => x.sala && x.sala !== 'cerebro')) assert.match(p.voce, /^Clique na sala pra abrir/, p.sala);
  assert.match(PASSOS.find(p => p.sala === 'cerebro').voce, /^Clique em mim/, 'o chefe não é uma sala: a janela dele abre clicando nele');
});
