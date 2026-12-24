import test from 'node:test';
import assert from 'node:assert/strict';
import { calcularMovimentos } from '../src/movimentos.js';
import { salaDaEtapa, SEQUENCIA_CARROSSEL } from '../lib/ficha.mjs';

const REAIS = ['pesquisa', 'roteiro', 'edicao', 'postagem', 'analise'];
const run = (m, videos) => calcularMovimentos(m, videos, salaDaEtapa, REAIS);

test('roteiro -> gravacao -> edicao gives exactly one move roteiro -> edicao', () => {
  const m = new Map(); const todas = [];
  for (const etapa of ['roteiro', 'aguardando-gravacao', 'escolhas-edicao']) todas.push(...run(m, [{ id: 'a', etapa }]));
  assert.deepEqual(todas, [{ id: 'a', de: 'roteiro', para: 'edicao' }]);
});
test('edicao -> fim gives no move and keeps the last room', () => {
  const m = new Map();
  run(m, [{ id: 'a', etapa: 'escolhas-edicao' }]);
  assert.deepEqual(run(m, [{ id: 'a', etapa: 'concluido' }]), []);
  assert.equal(m.get('a'), 'edicao');
});
test('carrossel vai do Roteiro pra Edição e pra Postagem, sem passar pela gravação', () => {
  const m = new Map(), todas = [];
  for (const etapa of SEQUENCIA_CARROSSEL) todas.push(...run(m, [{ id: 'c', tipo: 'carrossel', etapa }]).map(x => `${x.de}>${x.para}`));
  assert.deepEqual(todas, ['roteiro>edicao', 'edicao>postagem', 'postagem>analise']); assert.ok(!SEQUENCIA_CARROSSEL.some(e => salaDaEtapa(e) === 'gravacao'));
});
test('a vanished id is pruned', () => {
  const m = new Map();
  run(m, [{ id: 'a', etapa: 'escolhas-edicao' }, { id: 'b', etapa: 'roteiro' }]);
  run(m, [{ id: 'b', etapa: 'roteiro' }]);
  assert.deepEqual([...m.keys()], ['b']);
});
