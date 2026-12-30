// How heavy the scene is: frames per second and memory, with nothing going on, with two rooms at work, and with a party and a trip on top of that.
// `node scripts/medir-visual.mjs [--segundos=8]`. The first number is what the person sees (the screen gives the limit); `livre`, the same without the limit
// of the screen: how much room is left. A temporary data folder and the fake programs; the numbers are of the computer it runs on, with nothing else heavy open.
import path from 'node:path';
import { chromium } from 'playwright-core';
import { abrir, fichasDeTeste, pastaTemporaria, videoDeTeste } from './comum.mjs';

const segundos = +(process.argv.find(a => a.startsWith('--segundos='))?.split('=')[1] || 8), dados = pastaTemporaria('medir'), MP4 = videoDeTeste(path.join(dados, 'teste.mp4')); process.env.OFC_TEST_MP4 = MP4;
const { app, page, url, ok, terminar } = await abrir({ dados }), { por, roteiro } = fichasDeTeste(app, dados, MP4, '{}'); await page.close(); por('Um roteiro', 'aprovacao-roteiro', { roteiro });
const TRABALHO = (id, etapa) => ({ id, tema: `Fazendo ${id}`, etapa, pular: [], historico: [], criadaEm: 1, erro: null, trabalhando: true, andamento: { progresso: 0.4, mensagem: 'Colocando as legendas', passos: [] }, tempo: null });
const medir = (q, s) => q.evaluate(async s => { const l = []; let antes = await new Promise(requestAnimationFrame); const fim = antes + s * 1000; while (antes < fim) { const t = await new Promise(requestAnimationFrame); l.push(t - antes); antes = t; } l.sort((a, b) => a - b); return { fps: +(1000 * l.length / l.reduce((x, y) => x + y, 0)).toFixed(1), pior1: +l[Math.floor(l.length * 0.99)].toFixed(1) }; }, s);
const memoria = async q => { const c = await q.context().newCDPSession(q); await c.send('HeapProfiler.collectGarbage'); const { usedSize } = await c.send('Runtime.getHeapUsage'); await c.detach(); return +(usedSize / 1048576).toFixed(1); };
const LIVRE = ['--disable-frame-rate-limit', '--disable-gpu-vsync'];
for (const [nome, args] of [['na tela', []], ['livre', LIVRE]]) {
  let b; for (const channel of ['chrome', 'msedge']) try { b = await chromium.launch({ channel, args }); break; } catch {}
  const q = await (await b.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 })).newPage(); let trabalhos = [];
  await q.route('**/api/estado', async r => { const x = await r.fetch(), j = await x.json(); j.videos.push(...trabalhos); Object.assign(j.inicio, { convite: false, novidade: false }); await r.fulfill({ response: x, json: j }); });
  await q.goto(url); await q.waitForFunction(() => !!window.ESC?.ultimoEstado); await q.waitForTimeout(1500);
  if (!args.length) console.log(await q.evaluate(() => { const g = document.createElement('canvas').getContext('webgl2'), e = g.getExtension('WEBGL_debug_renderer_info'); return e ? g.getParameter(e.UNMASKED_RENDERER_WEBGL) : '?'; }));
  const parado = await medir(q, segundos), m0 = await memoria(q); trabalhos = [TRABALHO('j1', 'editando'), TRABALHO('j2', 'pesquisa')]; await q.evaluate(() => window.ESC.lerEstado()); await q.waitForTimeout(1500);
  const duas = await medir(q, segundos), leve = await q.evaluate(() => window.ESC.efeitos.leve());
  await q.evaluate(() => { const E = window.ESC, f = () => { E.efeitos.festejar({ sala: 'edicao', frase: 'Vídeo pronto!', nome: 'x' }); E.pacotes.aoMudar('t', 'edicao', 'postagem'); E.pacotes.aoMudar('u', 'pesquisa', 'roteiro'); }; f(); window.__f = setInterval(f, 3500); });
  const tudo = await medir(q, segundos); await q.evaluate(() => clearInterval(window.__f)); await q.waitForTimeout(100); await q.waitForFunction(() => !window.ESC.efeitos.estado().festa.sala && !window.ESC.pacotes.estado().length, null, { timeout: 20_000 }); const m1 = await memoria(q);
  console.log(`${nome.padEnd(8)} parada ${JSON.stringify(parado)} · duas salas trabalhando ${JSON.stringify(duas)} · com festa e viagem ${JSON.stringify(tudo)} · memória ${m0} → ${m1} MB${leve ? ' · reduziu os efeitos sozinha' : ''}`);
  if (!args.length) ok(duas.fps >= 55 && !leve, `perto de 60 quadros por segundo com duas salas trabalhando (${duas.fps})`); ok(m1 - m0 < 6, `a memória não cresce com as festas (${m0} → ${m1} MB)`); await b.close();
}
await terminar();
