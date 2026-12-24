import test from 'node:test';
import assert from 'node:assert/strict';
import { porQueFechou, viraQue } from '../lib/ideia.mjs';

test('ideia nova está aberta; aprovada e recusada dizem por que fecharam', () => {
  const i = (status, destinos = {}) => ({ status, destinos: { video: null, carrossel: null, ...destinos } });
  assert.equal(porQueFechou(i('nova')), null);
  assert.equal(porQueFechou(i('aprovada', { carrossel: 'c1' })), 'Essa ideia já virou carrossel.');
  assert.equal(porQueFechou(i('aprovada', { carrossel: 'c1', video: 'v1' })), 'Essa ideia já virou vídeo e carrossel.');
  assert.match(porQueFechou(i('recusada')), /Recusadas/);
  assert.equal(viraQue(i('aprovada')), 'vídeo');
});
