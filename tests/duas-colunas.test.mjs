import test from 'node:test';
import assert from 'node:assert/strict';
import { duas, itemInicial } from '../src/cartoes.js';

test('itemInicial: o que está aberto, se ainda existe; senão o único; com vários, nenhum', () => {
  assert.equal(itemInicial(['a', 'b'], 'b'), 'b');
  assert.equal(itemInicial(['a', 'b'], 'sumiu'), null);
  assert.equal(itemInicial(['a'], 'sumiu'), 'a');
  assert.equal(itemInicial(['a'], null), 'a');
  assert.equal(itemInicial(['a', 'b'], null), null);
  assert.equal(itemInicial([], 'a'), null);
});

test('duas: a lista e o detalhe são partes separadas, e só o detalhe aberto ocupa a tela estreita', () => {
  const partes = html => [...html.matchAll(/class="([^"]*)" data-parte="(\w+)"/g)].map(m => `${m[2]}:${m[1]}`);
  assert.deepEqual(partes(duas({ lista: 'L', detalhe: 'D', aberto: false })), ['lista:lado-lista', 'detalhe:lado-detalhe']);
  assert.deepEqual(partes(duas({ lista: 'L', detalhe: 'D', aberto: true })), ['lista:lado-lista', 'detalhe:lado-detalhe aberto']);
  assert.ok(!/lado-lista/.test(duas({ lista: '', detalhe: 'D', aberto: false })), 'sem lista, o detalhe fica com a janela toda');
});
