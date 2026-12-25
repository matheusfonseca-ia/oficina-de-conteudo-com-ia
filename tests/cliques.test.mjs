import test from 'node:test';
import assert from 'node:assert/strict';
import { noControle, perdeOLugar, sobraDaRajada } from '../src/cliques.js';

const janela = aberta => ({ checkVisibility: () => aberta }), r = (mais = {}) => ({ quando: 1000, x: 100, y: 100, janela: janela(false), ...mais }), e = (timeStamp, clientX = 100, clientY = 100) => ({ timeStamp, clientX, clientY });
test('o resto de um clique duplo que fechou uma janela não é de quem estava embaixo dela', () => {
  for (const ms of [0, 150, 550]) assert.equal(sobraDaRajada(r(), e(1000 + ms)), true, `${ms} ms`);
  assert.equal(sobraDaRajada(r(), e(1700)), false, 'depois, é outro clique'); assert.equal(sobraDaRajada(r(), e(1150, 160)), false, 'em outro lugar também');
  assert.equal(sobraDaRajada(r({ janela: janela(true) }), e(1150)), false, 'com a janela ainda aberta, vale a regra dela'); assert.equal(sobraDaRajada(r({ janela: null }), e(1150)), false, 'o primeiro clique não foi numa janela'); assert.equal(sobraDaRajada(null, e(1150)), false);
});

test('o segundo clique não tira o cursor do campo que o primeiro abriu, e em qualquer texto dois cliques escolhem uma palavra', () => {
  const alvo = (...dentro) => ({ closest: s => dentro.find(x => s.split(', ').includes(x.nome)) || null }), campo = { nome: 'textarea' }, texto = alvo(), botao = alvo({ nome: 'button' }), deBotao = { controle: true }, deTexto = { controle: false };
  const perde = (detail, target, ativo, r) => perdeOLugar({ detail, target }, ativo, r);
  assert.equal(perde(1, texto, campo, deBotao), false, 'o primeiro clique é sempre dela');
  for (const n of [2, 3]) { assert.equal(perde(n, texto, campo, deBotao), true, 'começou num botão: o cursor fica no campo, e nada fica azul'); assert.equal(perde(n, botao, campo, deTexto), true, 'começou num texto e agora é um botão'); for (const r of [deTexto, null]) assert.equal(perde(n, texto, null, r), false, 'começou e continua num texto'); }
  assert.equal(perde(2, alvo(campo), campo, deTexto), false, 'uma palavra do que ela escreve'); assert.equal(perde(2, alvo(campo), campo, deBotao), true, 'o campo que acabou de abrir embaixo do mouse'); assert.equal(perde(2, alvo(campo), null, deBotao), false, 'um campo sem o cursor recebe ele');
  assert.deepEqual([noControle(botao), noControle(alvo({ nome: 'summary' })), noControle(alvo({ nome: 'canvas' })), noControle(alvo({ nome: 'label' })), noControle(alvo(campo, { nome: 'label' })), noControle(texto)], [true, true, true, true, false, false], 'o campo dentro do seu rótulo continua sendo campo');
});
