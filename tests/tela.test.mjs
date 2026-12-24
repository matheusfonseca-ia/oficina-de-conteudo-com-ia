import test from 'node:test';
import assert from 'node:assert/strict';

// A canvas that writes down what is drawn: each letter is 20 wide.
const textos = []; let limpezas = 0;
const ctx = { fillRect: (x, y, w, h) => { if (w === 512 && h === 320) limpezas++; }, fillText: (t, x, y) => textos.push([t, y]), measureText: t => ({ width: t.length * 20 }) };
globalThis.document = { createElement: () => ({ getContext: () => ctx }) };
const { criarTela } = await import('../src/tela.js');
const desenho = (tela, o) => { textos.length = 0; const antes = limpezas, versao = tela.tex.version; tela.desenhar(o); return { desenhou: limpezas > antes, avisou: tela.tex.version > versao, linhas: textos.map(([t]) => t.trim()), y: Object.fromEntries(textos.map(([t, y]) => [t.trim(), y])) }; };

test('a TV mostra título, mensagem e quanto falta, e só redesenha quando algo muda', () => {
  const tela = criarTela('#fff'), o = { titulo: 'Três automações', linha: 'Colocando legendas', progresso: 0.6, tempo: 'Faltam uns 9 min' };
  const r = desenho(tela, o); assert.deepEqual(r.linhas, ['Três automações', 'Colocando legendas', 'Faltam uns 9 min']); assert.ok(r.avisou);
  assert.ok(r.y['Colocando legendas'] < r.y['Faltam uns 9 min'] && r.y['Faltam uns 9 min'] < 262, 'o tempo fica entre a mensagem e a barra');
  assert.deepEqual([desenho(tela, { ...o }).desenhou, desenho(tela, { ...o, progresso: 0.601 }).avisou], [false, false]);
  assert.ok(desenho(tela, { ...o, tempo: 'Faltam uns 8 min' }).desenhou, 'mudou só o tempo: redesenha');
  assert.deepEqual(desenho(tela, { titulo: 'Edição', linha: 'Nada na sala agora' }).linhas, ['Edição', 'Nada na sala agora']);
});

test('nome e mensagem compridos não passam um por cima do outro nem do tempo', () => {
  const tela = criarTela('#fff'), r = desenho(tela, { titulo: 'Por que o cliente some depois do orçamento e o que fazer pra ele voltar', linha: 'Conferindo se a legenda não cobre o rosto em nenhum momento do vídeo inteiro', progresso: 0.5, tempo: 'Está demorando mais que o costume' });
  const ys = Object.values(r.y); assert.equal(new Set(ys).size, ys.length); assert.ok(ys.every((y, i) => !i || y - ys[i - 1] >= 28)); assert.ok(ys.at(-1) < 262 && r.linhas.some(l => l.endsWith('…')));
  assert.ok(r.linhas.every(l => l.length * 20 <= 480), 'nenhuma linha passa da largura');
});
