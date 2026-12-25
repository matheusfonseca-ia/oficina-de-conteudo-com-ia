import test from 'node:test';
import assert from 'node:assert/strict';
import { chegouOPedido, porQueFechou, situacaoDaIdeia } from '../lib/ideia.mjs';

const i = (status, destinos = {}) => ({ status, destinos: { video: null, carrossel: null, ...destinos } });
test('ideia nova está aberta; aprovada e recusada dizem por que fecharam', () => {
  assert.equal(porQueFechou(i('nova')), null);
  assert.equal(porQueFechou(i('aprovada', { carrossel: 'c1' })), 'Essa ideia já virou carrossel.');
  assert.equal(porQueFechou(i('aprovada', { carrossel: 'c1', video: 'v1' }), true), 'Essa ideia já virou vídeo e carrossel.');
  assert.match(porQueFechou(i('recusada')), /Recusadas/);
});
test('ninguém diz que virou vídeo antes de existir vídeo', () => {
  for (const destinos of [{ video: 'v1' }, { video: 'v1', carrossel: 'c1' }]) { assert.equal(porQueFechou(i('aprovada', destinos)), 'Essa ideia já está em produção.'); assert.equal(situacaoDaIdeia(i('aprovada', destinos), false), 'Em produção'); }
  assert.equal(situacaoDaIdeia(i('aprovada', { video: 'v1' }), true), 'Virou vídeo'); assert.equal(situacaoDaIdeia(i('aprovada', { video: 'v1', carrossel: 'c1' }), true), 'Virou vídeo e carrossel'); assert.equal(situacaoDaIdeia(i('aprovada', { carrossel: 'c1' }), false), 'Virou carrossel');
});
test('os outros ângulos só chegaram com mais de um roteiro e a ideia por decidir; o roteiro pedido, com ele', () => {
  const r = {}, tem = (status, quantos, mais = {}) => ({ ...i(status), roteiro: quantos ? r : null, roteiros: Array(quantos).fill(r), erro: null, ...mais });
  assert.equal(chegouOPedido(tem('nova', 3), 'angulos'), true); for (const [n, x] of [['recusada', tem('recusada', 1)], ['virou vídeo', tem('aprovada', 3)], ['parou no meio', tem('nova', 1)], ['deu erro', tem('nova', 1, { erro: {} })], ['sumiu', undefined]]) assert.equal(chegouOPedido(x, 'angulos'), false, n);
  assert.equal(chegouOPedido(tem('nova', 1), 'roteiro'), true); assert.equal(chegouOPedido(tem('aprovada', 1), 'roteiro'), true, 'virou carrossel, e o roteiro pedido chegou'); assert.equal(chegouOPedido(tem('recusada', 0), 'roteiro'), false);
});
