import test from 'node:test';
import assert from 'node:assert/strict';
import { sobraDaRajada } from '../src/cliques.js';

const janela = aberta => ({ checkVisibility: () => aberta }), r = (mais = {}) => ({ quando: 1000, x: 100, y: 100, janela: janela(false), ...mais }), e = (timeStamp, clientX = 100, clientY = 100) => ({ timeStamp, clientX, clientY });
test('o resto de um clique duplo que fechou uma janela não é de quem estava embaixo dela', () => {
  for (const ms of [0, 150, 550]) assert.equal(sobraDaRajada(r(), e(1000 + ms)), true, `${ms} ms`);
  assert.equal(sobraDaRajada(r(), e(1700)), false, 'depois, é outro clique'); assert.equal(sobraDaRajada(r(), e(1150, 160)), false, 'em outro lugar também');
  assert.equal(sobraDaRajada(r({ janela: janela(true) }), e(1150)), false, 'com a janela ainda aberta, vale a regra dela'); assert.equal(sobraDaRajada(r({ janela: null }), e(1150)), false, 'o primeiro clique não foi numa janela'); assert.equal(sobraDaRajada(null, e(1150)), false);
});
