import test from 'node:test';
import assert from 'node:assert/strict';
import { estimar, textoPorVideo, textoDoTempo, numerosDaEdicao } from '../lib/estimativa.mjs';
import { aplicar, criarCarrossel, criarFicha, separarVersao } from '../lib/ficha.mjs';

const a = (min, seg) => ({ ms: min * 60e3, gravacaoSeg: seg });

test('estimar: mediana de trabalho por minuto de gravação, só das 10 últimas', () => {
  assert.deepEqual(estimar({ tipo: 'edicao', amostras: [a(10, 60), a(20, 60), a(60, 60)], gravacaoSeg: 30, decorridoMs: 60e3 }), { restanteMs: 9 * 60e3 });
  assert.equal(estimar({ tipo: 'edicao', amostras: [], gravacaoSeg: 30, decorridoMs: 0 }), null);
  assert.equal(estimar({ tipo: 'edicao', amostras: [a(10, 60)], gravacaoSeg: null, decorridoMs: 0 }), null);
  assert.deepEqual(estimar({ tipo: 'edicao', amostras: [a(10, 60)], gravacaoSeg: 60, decorridoMs: 600e3 }), { passou: true });
  const dez = Array.from({ length: 10 }, () => a(10, 60)), velhas = Array.from({ length: 30 }, () => a(90, 60));
  assert.deepEqual(estimar({ tipo: 'edicao', amostras: [...dez, ...velhas], gravacaoSeg: 60, decorridoMs: 0 }), { restanteMs: 600e3 });
  // an edit whose recording length nobody knew says nothing about time per minute
  assert.deepEqual(estimar({ tipo: 'edicao', amostras: [a(10, 60), a(99, null)], gravacaoSeg: 60, decorridoMs: 0 }), { restanteMs: 600e3 });
  assert.equal(estimar({ tipo: 'edicao', amostras: [a(99, null)], gravacaoSeg: 60, decorridoMs: 0 }), null);
});

test('estimar: ajuste e exportação usam a mediana do tempo total', () => {
  for (const tipo of ['ajuste', 'exportacao']) {
    assert.deepEqual(estimar({ tipo, amostras: [a(6, 10), a(2, 500), a(4, null)], gravacaoSeg: null, decorridoMs: 60e3 }), { restanteMs: 3 * 60e3 });
    assert.deepEqual(estimar({ tipo, amostras: [a(2, 1), a(4, 1)], gravacaoSeg: 60, decorridoMs: 0 }), { restanteMs: 3 * 60e3 }); // two in the middle
    assert.equal(estimar({ tipo, amostras: [], gravacaoSeg: 60, decorridoMs: 0 }), null);
  }
});

test('textoDoTempo', () => {
  assert.equal(textoDoTempo({ restanteMs: 30e3 }), 'Falta menos de 1 min');
  assert.equal(textoDoTempo({ restanteMs: 60e3 }), 'Falta cerca de 1 min');
  assert.equal(textoDoTempo({ restanteMs: 8.2 * 60e3 }), 'Faltam uns 9 min');
  assert.equal(textoDoTempo({ restanteMs: 23 * 60e3 }), 'Faltam uns 25 min');
  assert.equal(textoDoTempo({ restanteMs: 68 * 60e3 }), 'Falta cerca de 1h10');
  assert.equal(textoDoTempo({ passou: true }), 'Está demorando mais que o costume');
  assert.equal(textoDoTempo(null), null);
  const em = min => textoDoTempo({ restanteMs: min * 60e3 });
  assert.deepEqual([9.5, 10, 12, 57, 58, 62, 118, 125].map(em), ['Faltam uns 10 min', 'Faltam uns 10 min', 'Faltam uns 10 min', 'Faltam uns 55 min', 'Falta cerca de 1h', 'Falta cerca de 1h', 'Falta cerca de 2h', 'Falta cerca de 2h10']);
});

const dia = (d, mes = 11) => new Date(2026, mes, d, 12).getTime(); // the month is the one of this computer
const exportado = (id, em) => {
  const f = { ...criarFicha({ id, porta: 'bruto', bruto: 'b.mp4', pular: ['postagem', 'analise'], agora: em }), etapa: 'aprovacao-video' };
  return aplicar(aplicar(f, { tipo: 'aprovou' }, em), { tipo: 'concluiu' }, em);
};
const noMes = (...fichas) => numerosDaEdicao({ fichas, amostras: [], agora: dia(24) }).noMes;

test('noMes: primeira exportação de cada vídeo, versão nova conta, carrossel e exportação com erro não', () => {
  assert.equal(noMes(), 0);
  const v = exportado('v', dia(3)), velho = exportado('velho', dia(28, 10));
  assert.equal(noMes(v, velho), 1);
  // a change on a finished video: the put-away version and the new one, each with its own first export
  const { guardada, nova } = separarVersao(v, { idDaGuardada: 'g', tema: 'T', texto: 'muda', agora: dia(10) });
  assert.equal(noMes(guardada, nova), 1); // the new one was not exported yet
  const pronta = aplicar(aplicar(aplicar(nova, { tipo: 'concluiu' }, dia(10)), { tipo: 'aprovou' }, dia(10)), { tipo: 'concluiu' }, dia(10));
  assert.equal(noMes(guardada, pronta), 2);
  // last month's video changed now: only the version made this month counts
  const antiga = separarVersao(velho, { idDaGuardada: 'g2', tema: 'T', texto: 'muda', agora: dia(2) });
  const refeita = aplicar(aplicar(aplicar(antiga.nova, { tipo: 'concluiu' }, dia(2)), { tipo: 'aprovou' }, dia(2)), { tipo: 'concluiu' }, dia(2));
  assert.equal(noMes(antiga.guardada, refeita), 1);
  const exportando = aplicar({ ...criarFicha({ id: 'x', porta: 'bruto', pular: ['postagem', 'analise'], agora: dia(1) }), etapa: 'aprovacao-video' }, { tipo: 'aprovou' }, dia(4));
  const falhou = aplicar(exportando, { tipo: 'falhou', mensagem: 'x' }, dia(4)), cancelado = aplicar(exportando, { tipo: 'cancelou-edicao' }, dia(4));
  assert.equal(noMes(exportando, falhou, cancelado), 0);
  // tried again and brought back: counts once, on the day it really came out
  assert.equal(noMes(aplicar(aplicar(falhou, { tipo: 'tentar-de-novo' }, dia(5)), { tipo: 'concluiu' }, dia(5)), aplicar(aplicar(cancelado, { tipo: 'voltar-pra-edicao' }, dia(5)), { tipo: 'concluiu' }, dia(5))), 2);
  const c = criarCarrossel({ id: 'c', tema: 'x', agora: dia(1) }); c.historico.push({ em: dia(2), etapa: 'exportando', nota: '' }, { em: dia(2), etapa: 'postagem', nota: '' });
  assert.equal(noMes(c), 0);
  assert.equal(noMes({ id: 'sem-historico', etapa: 'concluido' }), 0);
});

test('porVideoMs: mediana das 10 edições mais novas, a mesma janela da estimativa; sem nenhuma, null', () => {
  const porVideo = amostras => numerosDaEdicao({ fichas: [], amostras, agora: dia(24) }).porVideoMs;
  assert.equal(porVideo([]), null); assert.equal(porVideo([a(10, 60), a(20, 60), a(60, 60)]), 20 * 60e3); assert.equal(porVideo([a(10, 60), a(20, 60)]), 15 * 60e3);
  assert.equal(porVideo([...Array.from({ length: 10 }, () => a(10, 60)), ...Array.from({ length: 30 }, () => a(90, 60))]), 600e3);
});

test('textoPorVideo: em palavras que se entende, e null sem nenhuma edição medida', () => {
  const de = min => textoPorVideo(min === null ? null : min * 60e3);
  assert.deepEqual([null, 0.4, 1, 24.4, 59.6, 60, 65, 125].map(de), [null, 'menos de 1 min', '1 min', '24 min', '1h', '1h', '1h05', '2h05']);
});
