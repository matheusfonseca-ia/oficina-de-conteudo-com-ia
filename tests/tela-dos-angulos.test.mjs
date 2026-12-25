import test from 'node:test';
import assert from 'node:assert/strict';
import { acompanharAjustes, esquecerMudado, seloDeMudado } from '../src/angulos.js';

const roteiros = ['historia', 'passos', 'erro'].map(angulo => ({ angulo, roteiro: { titulo: angulo } })), v = (etapa, nota, mais = {}) => ({ id: 'v', etapa, roteiros, historico: [{ nota }], ...mais });
const marcado = video => roteiros.map(r => r.angulo).filter(a => seloDeMudado(video, a).includes('Mudado agora'));
test('o roteiro ajustado fica marcado quando chega, só ele, até a pessoa sair', () => {
  const pedindo = v('roteiro', 'revisar', { revisao: 'mais curto', refazerAngulo: 'passos' }), pronto = v('aprovacao-roteiro', 'concluiu');
  acompanharAjustes([pronto]); assert.deepEqual(marcado(pronto), [], 'os que chegaram pela primeira vez não são mudança');
  acompanharAjustes([pedindo]); acompanharAjustes([{ ...pedindo, erro: {} }]); acompanharAjustes([pronto]); assert.deepEqual(marcado(pronto), ['passos']); acompanharAjustes([pronto]); assert.deepEqual(marcado(pronto), ['passos'], 'outra leitura não tira');
  esquecerMudado('v'); assert.deepEqual(marcado(pronto), []);
  acompanharAjustes([pedindo]); acompanharAjustes([v('aprovacao-roteiro', 'ficou com o que tinha')]); assert.deepEqual(marcado(pronto), [], 'desistiu: nada mudou');
});
