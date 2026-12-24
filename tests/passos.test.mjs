import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { PASSOS, andarPassos } from '../lib/passos.mjs';

const resumo = r => r.lista.map(p => `${p.nome}:${p.situacao}`);
const EDICOES = JSON.parse(fs.readFileSync(new URL('./fixtures/edicoes-de-verdade.json', import.meta.url), 'utf8')), TODOS = PASSOS.map(p => p.id);
// The marks of a sequence of steps, one after the other: 'T✓ C● G· L· S· F·'.
const LETRA = { 'Transcrição': 'T', Cortes: 'C', 'Gráficos': 'G', Legendas: 'L', Som: 'S', 'Conferência': 'F' }, SINAL = { feito: '✓', agora: '●', falta: '·' };
const seguir = (passosEmOrdem, passos = TODOS) => { let vistos = []; return passosEmOrdem.map(passo => { const r = andarPassos({ passo, passos, vistos }); if (!r) return null; vistos = r.vistos; return r.lista.map(p => LETRA[p.nome] + SINAL[p.situacao]).join(' '); }); };

test('os seis passos, na ordem da tela', () => {
  assert.deepEqual(PASSOS.map(p => [p.id, p.nome]), [['transcricao', 'Transcrição'], ['cortes', 'Cortes'], ['graficos', 'Gráficos'],
    ['legendas', 'Legendas'], ['som', 'Som'], ['conferencia', 'Conferência']]);
});

test('sem passo, ou com um que não existe, não há lista', () => {
  for (const passo of [null, undefined, '', 'corte', 'constructor', 3, {}, ['cortes']]) assert.equal(andarPassos({ passo, passos: null, vistos: [] }), null, JSON.stringify(passo));
  assert.equal(andarPassos({}), null);
});

test('só aparecem os passos que o formato usa, e só ganha ✓ o que foi feito de verdade', () => {
  const r = andarPassos({ passo: 'cortes', passos: ['transcricao', 'cortes', 'legendas'], vistos: ['transcricao'] });
  assert.deepEqual(resumo(r), ['Transcrição:feito', 'Cortes:agora', 'Legendas:falta']); assert.deepEqual(r.vistos, ['transcricao', 'cortes']);
  assert.deepEqual(resumo(andarPassos({ passo: 'cortes', passos: ['transcricao', 'cortes', 'legendas'] })), ['Transcrição:falta', 'Cortes:agora', 'Legendas:falta']);
});

test('o som antes dos gráficos: um passo que ainda não começou continua faltando, e o seguinte pode ser um de antes', () => {
  assert.deepEqual(seguir(['transcricao', 'cortes', 'som', 'graficos', 'legendas']), ['T● C· G· L· S· F·', 'T✓ C● G· L· S· F·', 'T✓ C✓ G· L· S● F·', 'T✓ C✓ G● L· S✓ F·', 'T✓ C✓ G✓ L● S✓ F·']);
});

test('na conferência, tudo que o formato usa antes dela já foi feito, mesmo o que nunca foi dito; e dali não volta', () => {
  assert.deepEqual(seguir(['cortes', 'conferencia', 'legendas', null]), ['T· C● G· L· S· F·', ...Array(3).fill('T✓ C✓ G✓ L✓ S✓ F●')]);
  assert.deepEqual(seguir(['cortes', 'conferencia'], ['cortes', 'legendas', 'conferencia']), ['C● L· F·', 'C✓ L✓ F●']);
});

test('lista ausente, vazia ou estragada mostra todos; repetidos e desconhecidos não contam', () => {
  for (const passos of [null, undefined, [], 'cortes', 7, { a: 1 }, ['nada', 4, null]]) assert.equal(andarPassos({ passo: 'som', passos }).lista.length, 6, JSON.stringify(passos));
  assert.deepEqual(resumo(andarPassos({ passo: 'cortes', passos: ['legendas', 'x', 'cortes', 'cortes'] })), ['Cortes:agora', 'Legendas:falta']);
});

test('o passo que está sendo feito, e o que já foi, aparecem mesmo fora da lista', () => {
  assert.deepEqual(resumo(andarPassos({ passo: 'som', passos: ['cortes', 'conferencia'], vistos: ['graficos'] })), ['Cortes:falta', 'Gráficos:feito', 'Som:agora', 'Conferência:falta']);
});

test('o motor volta a um passo já visto: é ele que está sendo feito, e os outros ficam com ✓; sem dizer qual, nada muda', () => {
  assert.deepEqual(seguir(['transcricao', 'cortes', 'legendas', 'cortes', null, 'legendas'], ['transcricao', 'cortes', 'legendas']).slice(2), ['T✓ C✓ L●', 'T✓ C● L✓', 'T✓ C● L✓', 'T✓ C✓ L●']);
});

test('as edições de verdade: nenhum ✓ antes da hora', () => {
  const marcas = ({ linha }) => seguir(linha.filter(([, etapa]) => etapa !== 'previa').map(l => l[3])).filter((x, i, l) => x !== l[i - 1]);
  assert.deepEqual(marcas(EDICOES.edicao1), [null, 'T· C● G· L· S· F·', 'T· C✓ G● L· S· F·', 'T✓ C✓ G✓ L✓ S✓ F●']);
  assert.deepEqual(marcas(EDICOES.edicao2), [null, 'T● C· G· L· S· F·', 'T✓ C● G· L· S· F·', 'T✓ C✓ G· L· S● F·', 'T✓ C✓ G● L· S✓ F·', 'T✓ C✓ G✓ L✓ S✓ F●']);
  // The graphics are planned, then comes the sound, and then the graphics are drawn.
  assert.deepEqual(marcas(EDICOES.edicao4), [null, 'T● C· G· L· S· F·', 'T✓ C● G· L· S· F·', 'T✓ C✓ G● L· S· F·', 'T✓ C✓ G✓ L· S● F·', 'T✓ C✓ G● L· S✓ F·', 'T✓ C✓ G✓ L✓ S✓ F●']);
});
