import test from 'node:test';
import assert from 'node:assert/strict';
import { escolherDeCima, registrarCamada, camadaDeCima } from '../src/camadas.js';

const c = (id, ordem, aberta) => ({ id, ordem, aberta: () => aberta });

test('a de maior ordem é a de cima; empate, a registrada por último; nenhuma aberta, null', () => {
  assert.equal(escolherDeCima([c('sala', 30, true), c('historico', 60, true)]).id, 'historico');
  assert.equal(escolherDeCima([c('historico', 60, true), c('sala', 30, true)]).id, 'historico');
  assert.equal(escolherDeCima([c('a', 60, true), c('b', 60, true)]).id, 'b');
  assert.equal(escolherDeCima([c('a', 60, true), c('b', 60, false)]).id, 'a');
  assert.equal(escolherDeCima([c('sala', 30, false)]), null);
});

test('a camada de cima sai das registradas, conforme o que está aberto na hora', () => {
  let aberta = false;
  registrarCamada(c('baixo', 30, true));
  registrarCamada({ id: 'cima', ordem: 65, aberta: () => aberta });
  assert.equal(camadaDeCima().id, 'baixo');
  aberta = true;
  assert.equal(camadaDeCima().id, 'cima');
});
