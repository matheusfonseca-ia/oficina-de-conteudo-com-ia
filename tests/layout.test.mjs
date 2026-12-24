import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { ORDEM, LAYOUT, LADO_PLACA, CORES, NOMES, ROBOS, LARGURA_COLUNA } from '../src/layout.js';
import { ORDEM_SALAS } from '../lib/salas.mjs';

// The floor as the camera of src/main.js sees it (isometric, looking from (1, 0.92, 1)).
const E = 0.92 / Math.hypot(1, 1, 0.92);
const naTela = (x, z) => [(x - z) / Math.SQRT2, (x + z) / Math.SQRT2 * E];
const cantos = ({ pos: [x, z], w, d }) => [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => naTela(x + i * w / 2, z + j * d / 2));
const pontoAoLado = ([px, py], [ax, ay], [bx, by]) => {
  const dx = bx - ax, dy = by - ay, t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(px - ax - t * dx, py - ay - t * dy);
};
const vao = (a, b) => { let menor = Infinity; for (const [P, Q] of [[a, b], [b, a]]) for (const p of P) for (let i = 0; i < 4; i++) menor = Math.min(menor, pontoAoLado(p, Q[i], Q[(i + 1) % 4])); return menor; };

test('cinco salas, na mesma ordem de salas.json, todas com lugar, cor, robô e placa', () => {
  assert.deepEqual(ORDEM, ORDEM_SALAS);
  for (const k of ORDEM) assert.ok(LAYOUT[k] && CORES[k] && NOMES[k] && ROBOS[k] && LADO_PLACA[k], k);
});

test('a coluna tem a mesma largura na cena e no CSS', () => {
  assert.equal(Number(/--coluna: (\d+)px/.exec(fs.readFileSync('src/shell.html', 'utf8'))?.[1]), LARGURA_COLUNA);
});

test('todas as salas ficam à mesma distância do Cérebro e com o mesmo vão entre vizinhas na tela', () => {
  const raios = ORDEM.map(k => Math.hypot(...LAYOUT[k].pos));
  assert.ok(Math.max(...raios) - Math.min(...raios) < 0.05, 'distâncias: ' + raios.map(r => r.toFixed(2)));
  const vaos = ORDEM.map((k, i) => vao(cantos(LAYOUT[k]), cantos(LAYOUT[ORDEM[(i + 1) % ORDEM.length]])));
  assert.ok(Math.max(...vaos) - Math.min(...vaos) < 0.5, 'vãos: ' + vaos.map(v => v.toFixed(2)));
  assert.ok(Math.min(...vaos) > 8, 'as salas não encostam');
});

test('a cena é simétrica: o que está à esquerda espelha o que está à direita', () => {
  const [, roteiro, edicao, postagem, analise] = ORDEM.map(k => naTela(...LAYOUT[k].pos));
  for (const [a, b] of [[roteiro, analise], [edicao, postagem]]) { assert.ok(Math.abs(a[0] + b[0]) < 0.05); assert.ok(Math.abs(a[1] - b[1]) < 0.05); }
});
