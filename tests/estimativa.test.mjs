import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { estimar, textoPorVideo, textoDoTempo, numerosDaEdicao } from '../lib/estimativa.mjs';
import { aplicar, criarCarrossel, criarFicha, separarVersao } from '../lib/ficha.mjs';

const a = (min, seg) => ({ ms: min * 60e3, gravacaoSeg: seg });

const EDICOES = JSON.parse(fs.readFileSync(new URL('./fixtures/edicoes-de-verdade.json', import.meta.url), 'utf8'));

test('estimar: a edição tem uma parte fixa de 5 min de gravação, e a mediana é das 10 últimas', () => {
  const de = (amostras, gravacaoSeg = 60, trabalhadoMs = 0) => estimar({ tipo: 'edicao', amostras, gravacaoSeg, trabalhadoMs });
  assert.deepEqual(de([a(10, 60), a(20, 60), a(60, 60)]), { restanteMs: 20 * 60e3 });
  assert.deepEqual(de([a(36, 60)], 30, 60e3), { restanteMs: 32 * 60e3 }); // 36 min x 330 / 360, and a minute already worked
  assert.equal(de([]), null); assert.equal(de([a(10, 60)], null), null);
  assert.deepEqual(de([a(10, 60)], 60, 600e3), { passou: true });
  const dez = Array.from({ length: 10 }, () => a(10, 60)), velhas = Array.from({ length: 30 }, () => a(90, 60)); assert.deepEqual(de([...dez, ...velhas]), { restanteMs: 600e3 });
  // an edit whose recording length nobody knew cannot be compared with another one
  assert.deepEqual(de([a(10, 60), a(99, null)]), { restanteMs: 600e3 }); assert.equal(de([a(99, null)]), null);
});

test('estimar: ajuste e exportação usam a mediana do tempo total', () => {
  for (const tipo of ['ajuste', 'exportacao']) {
    assert.deepEqual(estimar({ tipo, amostras: [a(6, 10), a(2, 500), a(4, null)], gravacaoSeg: null, trabalhadoMs: 60e3 }), { restanteMs: 3 * 60e3 });
    assert.deepEqual(estimar({ tipo, amostras: [a(2, 1), a(4, 1)], gravacaoSeg: 60, trabalhadoMs: 0 }), { restanteMs: 3 * 60e3 }); // two in the middle
    assert.equal(estimar({ tipo, amostras: [], gravacaoSeg: 60, trabalhadoMs: 0 }), null);
  }
});

test('estimar: o que falta é a parte que a barra ainda não andou, menos o trabalho desde que ela andou', () => {
  for (const tipo of ['edicao', 'ajuste', 'exportacao']) {
    const de = (progresso, trabalhadoMs) => estimar({ tipo, amostras: [a(20, 60)], gravacaoSeg: 60, progresso, trabalhadoMs });
    assert.deepEqual(de(0.5, 0), { restanteMs: 10 * 60e3 }); assert.deepEqual(de(0.5, 4 * 60e3), { restanteMs: 6 * 60e3 }); assert.deepEqual(de(0.5, 10 * 60e3), { passou: true });
    // A full bar never says that it is late, nor ten minutes.
    for (const min of [0, 3, 90]) assert.equal(textoDoTempo(de(1, min * 60e3)), 'Falta menos de 1 min');
  }
});

// What the screen would have said along a real edit, sample by sample of 3 s: [seconds, minutes left by the estimate, minutes really left, a new progress just came].
function rever({ gravacaoSeg, ms, linha }, amostras) {
  const r = []; let progresso = 0, desde = 0, i = -1;
  for (let s = 0; s < ms / 1000; s += 3) {
    let novo = false; while (linha[i + 1]?.[0] <= s) { const [quando, etapa, p] = linha[++i], ate = etapa === 'previa' ? 1 : p; if (ate > progresso) { progresso = ate; desde = quando; novo = true; } }
    const e = estimar({ tipo: 'edicao', amostras, gravacaoSeg, progresso, trabalhadoMs: (s - desde) * 1000 }); r.push({ s, falta: e.passou ? 0 : e.restanteMs / 60e3, real: ms / 60e3 - s / 60, novo, progresso, texto: textoDoTempo(e) });
  }
  return r;
}
test('as edições de verdade: com a primeira como amostra, a segunda nunca promete uma hora, nem aumenta', () => {
  const { edicao1, edicao2 } = EDICOES, r = rever(edicao2, [{ ms: edicao1.ms, gravacaoSeg: edicao1.gravacaoSeg }]);
  assert.equal(r[0].texto, 'Faltam uns 35 min'); // it said 1h20
  r.slice(1).forEach((x, i) => assert.ok(x.falta <= r[i].falta, `aos ${x.s} s passou de ${r[i].falta} pra ${x.falta}`));
  // Each time the bar moves, at most twice what was really left plus 5 min. In between, right before it moves, a little more.
  for (const x of r) assert.ok(x.falta <= 2 * x.real + (x.novo ? 5 : 7), `aos ${x.s} s: ${x.falta.toFixed(1)} min, e faltavam ${x.real.toFixed(1)}`);
  for (const x of r) { assert.notEqual(x.texto, 'Está demorando mais que o costume', `aos ${x.s} s`); if (x.progresso === 1) assert.equal(x.texto, 'Falta menos de 1 min'); }
  // The first one, compared with an edit as long as itself.
  for (const x of rever(edicao1, [{ ms: edicao1.ms, gravacaoSeg: edicao1.gravacaoSeg }])) assert.ok(!/demorando/.test(x.texto) && x.falta <= 2 * x.real + 5, `edição 1 aos ${x.s} s: ${x.falta.toFixed(1)}, e faltavam ${x.real.toFixed(1)}`);
});

test('a edição 4 de verdade, com as outras duas como amostra: começa perto de 25 min e só desce', () => {
  const { edicao1, edicao2, edicao4 } = EDICOES, r = rever(edicao4, [edicao2, edicao1].map(({ ms, gravacaoSeg }) => ({ ms, gravacaoSeg })));
  assert.equal(r[0].texto, 'Faltam uns 25 min');
  // What the screen says: under the words, the number goes up by 17 s once (at 8:00, the bar moved after a slow scene).
  const naTela = x => Number(/uns (\d+) min/.exec(x.texto)?.[1] ?? 1); r.slice(1).forEach((x, i) => assert.ok(naTela(x) <= naTela(r[i]), `aos ${x.s} s passou de "${r[i].texto}" pra "${x.texto}"`));
  for (const x of r) assert.ok(!/demorando/.test(x.texto) && x.falta <= 2 * x.real + 5, `aos ${x.s} s: ${x.falta.toFixed(1)}, e faltavam ${x.real.toFixed(1)}`);
});

test('textoDoTempo', () => {
  assert.equal(textoDoTempo({ restanteMs: 0 }), 'Falta menos de 1 min');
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
