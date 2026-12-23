import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { apagarPrevia, arqPrevia, fazerPrevia, pastaDoProjeto, previaEm } from '../lib/previa.mjs';

const video = (...projetos) => {
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'esc-previa-')); fs.mkdirSync(path.join(pasta, 'edit'));
  for (const p of projetos) { fs.mkdirSync(path.join(pasta, 'edit', p), { recursive: true }); fs.writeFileSync(path.join(pasta, 'edit', p, 'index.html'), '<div data-composition-id="main"></div>'); }
  return pasta;
};
const falso = (codigo, pedidos = []) => args => { pedidos.push(args); return { cmd: process.execPath, args: ['-e', codigo, ...args], opcoes: {} }; };
const GRAVA = 'const a=process.argv;require("fs").writeFileSync(a[a.indexOf("--output")+1],"video");';

test('pastaDoProjeto: where the engine said, edit/projeto, edit/ itself, or the only folder with a composition', () => {
  const a = video('outro', 'projeto'); assert.equal(pastaDoProjeto(a), path.join(a, 'edit', 'projeto'));
  const diz = projeto => fs.writeFileSync(path.join(a, 'edit', 'estado.json'), JSON.stringify({ projeto }));
  diz('edit/outro'); assert.equal(pastaDoProjeto(a), path.join(a, 'edit', 'outro'));
  for (const ruim of ['../..', 'edit/nao-existe', '/tmp', 7]) { diz(ruim); assert.equal(pastaDoProjeto(a), path.join(a, 'edit', 'projeto')); }
  const b = video('meu-video'); assert.equal(pastaDoProjeto(b), path.join(b, 'edit', 'meu-video'));
  const c = video('.', 'work'); assert.equal(pastaDoProjeto(c), path.join(c, 'edit')); // everything straight in edit/
  const d = video(); fs.writeFileSync(path.join(d, 'edit', 'index.html'), '<p>outra coisa</p>'); assert.equal(pastaDoProjeto(d), null);
  assert.equal(pastaDoProjeto(video('um', 'dois')), null); assert.equal(pastaDoProjeto(video()), null);
});

test('fazerPrevia: renders a light MP4 of the project, tells how far it is and replaces the old one', async () => {
  const pasta = video('projeto'), pedidos = [], passos = [];
  assert.equal(previaEm(pasta), null); fs.writeFileSync(arqPrevia(pasta), 'velha');
  await fazerPrevia({ pastaVideo: pasta, aoAndar: n => passos.push(n), chamar: falso(`console.log('@hf-progress {"code":"capture","pct":40}');console.log('@hf-progress {"code":"encode","pct":90}');${GRAVA}`, pedidos) });
  assert.equal(fs.readFileSync(arqPrevia(pasta), 'utf8'), 'video'); assert.ok(previaEm(pasta) > 0); assert.deepEqual(passos, [0.4, 0.9]);
  assert.deepEqual(pedidos[0], ['render', '--quality', 'draft', '--fps', '30', '--output', path.join('..', 'previa.parcial.mp4')]);
  apagarPrevia(pasta); assert.equal(previaEm(pasta), null);
  // An engine that opened the Studio anyway: it is closed before the preview.
  fs.writeFileSync(path.join(pasta, 'edit', 'estado.json'), JSON.stringify({ studioUrl: 'http://127.0.0.1:3002/' })); pedidos.length = 0;
  await fazerPrevia({ pastaVideo: pasta, chamar: falso(`if(process.argv.includes("render")){${GRAVA}}`, pedidos) });
  assert.deepEqual(pedidos.map(p => p[0]), ['preview', 'render']); assert.deepEqual(pedidos[0], ['preview', '--stop', '--json']);
});

test('fazerPrevia: a render that fails, or leaves nothing, is an error and leaves no half file', async () => {
  const pasta = video('projeto');
  await assert.rejects(fazerPrevia({ pastaVideo: pasta, chamar: falso(`${GRAVA}console.error("quebrou");process.exit(1)`) }), /quebrou/);
  await assert.rejects(fazerPrevia({ pastaVideo: pasta, chamar: falso('') }), /sem resposta/);
  await assert.rejects(fazerPrevia({ pastaVideo: video(), chamar: () => { throw new Error('nem chama'); } }), /Não achei o projeto/);
  assert.deepEqual(fs.readdirSync(path.join(pasta, 'edit')), ['projeto']);
});

test('fazerPrevia: stopping it also stops the programs the render started', { skip: process.platform === 'win32', timeout: 15000 }, async () => {
  const pasta = video('projeto'), arq = path.join(pasta, 'neto.pid'), ctrl = new AbortController();
  const p = fazerPrevia({ pastaVideo: pasta, signal: ctrl.signal, chamar: falso(`const f=require("child_process").spawn(process.execPath,["-e","setTimeout(()=>{},60000)"]);require("fs").writeFileSync(${JSON.stringify(arq)},String(f.pid));setTimeout(()=>{},60000)`) });
  const fim = assert.rejects(p, /parou/);
  while (!fs.existsSync(arq) || !fs.readFileSync(arq, 'utf8')) await new Promise(r => setTimeout(r, 30));
  const neto = Number(fs.readFileSync(arq, 'utf8')); ctrl.abort(new Error('parou')); await fim;
  const vivo = () => { try { process.kill(neto, 0); return true; } catch { return false; } };
  for (let i = 0; i < 60 && vivo(); i++) await new Promise(r => setTimeout(r, 50));
  assert.equal(vivo(), false);
});
