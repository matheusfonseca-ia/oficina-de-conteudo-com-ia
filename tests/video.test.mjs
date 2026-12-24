import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { medirVideo, tirarMiniatura, Miniaturas, lerFaixa, enviarVideo, rodar } from '../lib/video.mjs';

const semFFmpeg = spawnSync('ffmpeg', ['-version']).status !== 0 && 'sem FFmpeg';
const pasta = () => fs.mkdtempSync(path.join(os.tmpdir(), 'ofc-video-'));
const clipe = (args, nome = 'v.mp4') => { const p = path.join(pasta(), nome); spawnSync('ffmpeg', ['-y', '-v', 'error', ...args, p]); return p; };
const EM_PE = ['-f', 'lavfi', '-i', 'testsrc=size=360x640:rate=10', '-t', '3', '-pix_fmt', 'yuv420p'];

test('medirVideo mede, e recusa um arquivo sem imagem', { skip: semFFmpeg }, async () => {
  const m = await medirVideo(clipe(EM_PE));
  assert.deepEqual([m.largura, m.altura, m.vertical], [360, 640, true]); assert.ok(Math.abs(m.duracao - 3) < 0.2);
  await assert.rejects(medirVideo(clipe(['-f', 'lavfi', '-i', 'sine', '-t', '1'], 'a.mp4')), /não tem imagem/);
});

test('miniatura: uma imagem de no máximo 480 px, até num clipe de 0,3 s, sem deixar arquivo temporário', { skip: semFFmpeg }, async () => {
  for (const args of [EM_PE, ['-f', 'lavfi', '-i', 'testsrc=size=1280x720:rate=30', '-t', '0.3', '-pix_fmt', 'yuv420p']]) {
    const mp4 = clipe(args), destino = path.join(path.dirname(mp4), 'miniatura.jpg');
    await tirarMiniatura(mp4, destino);
    const m = await medirVideo(destino);
    assert.equal(Math.max(m.largura, m.altura), 480);
    assert.deepEqual(fs.readdirSync(path.dirname(mp4)).sort(), ['miniatura.jpg', 'v.mp4']);
  }
});

test('Miniaturas: faz uma vez, junta os pedidos iguais, refaz quando o vídeo muda e não quebra com vídeo ruim', async () => {
  const dir = pasta(), mp4 = path.join(dir, 'final.mp4'); let vezes = 0;
  const m = new Miniaturas({ tirar: async (_, destino) => { vezes++; await new Promise(r => setTimeout(r, 20)); fs.writeFileSync(destino, 'jpg'); return destino; } });
  assert.equal(await m.de(mp4), null, 'sem vídeo não tem imagem');
  fs.writeFileSync(mp4, 'x'); fs.utimesSync(mp4, 1000, 1000);
  const [a, b] = await Promise.all([m.de(mp4), m.de(mp4)]);
  assert.equal(a, path.join(dir, 'miniatura.jpg')); assert.equal(b, a);
  await m.de(mp4); assert.equal(vezes, 1);
  const depois = Date.now() / 1000 + 60; fs.utimesSync(mp4, depois, depois);
  await m.de(mp4); assert.equal(vezes, 2);
  const ruim = new Miniaturas({ tirar: async () => { throw new Error('quebrado'); } });
  fs.rmSync(path.join(dir, 'miniatura.jpg')); assert.equal(await ruim.de(mp4), null);
});

test('rodar: o sinal mata o filho e programa que não existe não derruba', async () => {
  const ctrl = new AbortController(), p = rodar(process.execPath, ['-e', 'setTimeout(()=>{},60000)'], { signal: ctrl.signal });
  setTimeout(() => ctrl.abort(new Error('fechou')), 50);
  await assert.rejects(p, /fechou/);
  assert.equal((await rodar('programa-que-nao-existe', [])).error.code, 'ENOENT');
  assert.equal((await rodar(process.execPath, ['-e', 'setTimeout(()=>{},60000)'], { timeout: 50 })).estourou, true);
});

test('lerFaixa entende os pedidos do player', () => {
  assert.equal(lerFaixa(undefined, 100), null); assert.equal(lerFaixa('bytes=-', 100), null); assert.equal(lerFaixa('bytes=0-1,5-6', 100), null);
  assert.deepEqual(lerFaixa('bytes=0-', 100), { ini: 0, fim: 99 }); assert.deepEqual(lerFaixa('bytes=10-19', 100), { ini: 10, fim: 19 });
  assert.deepEqual(lerFaixa('bytes=90-500', 100), { ini: 90, fim: 99 }); assert.deepEqual(lerFaixa('bytes=-10', 100), { ini: 90, fim: 99 });
  assert.equal(lerFaixa('bytes=100-', 100), false); assert.equal(lerFaixa('bytes=5-2', 100), false); assert.equal(lerFaixa('bytes=0-', 0), false);
});

test('enviarVideo: a página desistiu antes de o arquivo abrir, e o servidor continua de pé', async t => {
  const arq = path.join(pasta(), 'v.mp4'); fs.writeFileSync(arq, '0123456789');
  const server = http.createServer((req, res) => { if (req.url === '/desiste') res.destroy(); enviarVideo(req, res, arq); }); await new Promise(r => server.listen(0, '127.0.0.1', r)); t.after(() => server.close());
  const base = `http://127.0.0.1:${server.address().port}`; await assert.rejects(fetch(`${base}/desiste`)); await new Promise(r => setTimeout(r, 50));
  assert.equal(await (await fetch(base)).text(), '0123456789');
});
test('enviarVideo: inteiro, em pedaços e fora do arquivo', async t => {
  const arq = path.join(pasta(), 'v.mp4'); fs.writeFileSync(arq, '0123456789');
  const server = http.createServer((req, res) => enviarVideo(req, res, arq)); await new Promise(r => server.listen(0, '127.0.0.1', r)); t.after(() => server.close());
  const pedir = range => fetch(`http://127.0.0.1:${server.address().port}/`, range ? { headers: { range } } : {});
  let r = await pedir(); assert.equal(r.status, 200); assert.equal(r.headers.get('accept-ranges'), 'bytes'); assert.equal(r.headers.get('content-length'), '10'); assert.equal(await r.text(), '0123456789');
  r = await pedir('bytes=2-4'); assert.equal(r.status, 206); assert.equal(r.headers.get('content-range'), 'bytes 2-4/10'); assert.equal(await r.text(), '234');
  r = await pedir('bytes=50-'); assert.equal(r.status, 416); assert.equal(r.headers.get('content-range'), 'bytes */10');
});
