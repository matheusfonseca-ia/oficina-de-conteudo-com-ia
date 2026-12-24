import test from 'node:test';
import assert from 'node:assert/strict';
import { PASSOS, andarPassos } from '../lib/passos.mjs';

const resumo = r => r.lista.map(p => `${p.nome}:${p.situacao}`);

test('os seis passos, na ordem em que o motor trabalha', () => {
  assert.deepEqual(PASSOS.map(p => [p.id, p.nome]), [['transcricao', 'Transcrição'], ['cortes', 'Cortes'], ['graficos', 'Gráficos'],
    ['legendas', 'Legendas'], ['som', 'Som'], ['conferencia', 'Conferência']]);
});

test('sem passo, ou com um que não existe, não há lista', () => {
  for (const passo of [null, undefined, '', 'corte', 'constructor', 3, {}, ['cortes']]) assert.equal(andarPassos({ passo, passos: null, maior: -1 }), null, JSON.stringify(passo));
  assert.equal(andarPassos({}), null);
});

test('só aparecem os passos que o formato usa: feito, agora, falta', () => {
  const r = andarPassos({ passo: 'cortes', passos: ['transcricao', 'cortes', 'legendas'] });
  assert.deepEqual(resumo(r), ['Transcrição:feito', 'Cortes:agora', 'Legendas:falta']); assert.equal(r.maior, 1);
});

test('lista ausente, vazia ou estragada mostra todos; repetidos e desconhecidos não contam', () => {
  for (const passos of [null, undefined, [], 'cortes', 7, { a: 1 }, ['nada', 4, null]]) assert.equal(andarPassos({ passo: 'som', passos }).lista.length, 6, JSON.stringify(passos));
  assert.deepEqual(resumo(andarPassos({ passo: 'cortes', passos: ['legendas', 'x', 'cortes', 'cortes'] })), ['Cortes:agora', 'Legendas:falta']);
});

test('o passo que está sendo feito aparece mesmo fora da lista', () => {
  assert.deepEqual(resumo(andarPassos({ passo: 'som', passos: ['cortes', 'conferencia'] })), ['Cortes:feito', 'Som:agora', 'Conferência:falta']);
});

test('o motor volta um passo, ou esquece de dizer qual, e a lista não recua', () => {
  const passos = ['transcricao', 'cortes', 'legendas'];
  const { maior } = andarPassos({ passo: 'legendas', passos });
  for (const passo of ['cortes', null]) {
    const r = andarPassos({ passo, passos, maior });
    assert.deepEqual(resumo(r), ['Transcrição:feito', 'Cortes:feito', 'Legendas:agora']); assert.equal(r.maior, maior);
  }
});
