import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { abrirStudio, pastaDoProjeto, studioResponde } from '../lib/studio.mjs';

const video = (...projetos) => {
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'esc-studio-')); fs.mkdirSync(path.join(pasta, 'edit'));
  for (const p of projetos) { fs.mkdirSync(path.join(pasta, 'edit', p), { recursive: true }); fs.writeFileSync(path.join(pasta, 'edit', p, 'index.html'), '<div data-composition-id="main"></div>'); }
  return pasta;
};
const falso = codigo => () => ({ cmd: process.execPath, args: ['-e', codigo], opcoes: {} });

test('pastaDoProjeto: edit/projeto, edit/ itself, or the only folder with a composition', () => {
  const a = video('outro', 'projeto'); assert.equal(pastaDoProjeto(a), path.join(a, 'edit', 'projeto'));
  const b = video('meu-video'); assert.equal(pastaDoProjeto(b), path.join(b, 'edit', 'meu-video'));
  const c = video('.', 'work'); assert.equal(pastaDoProjeto(c), path.join(c, 'edit')); // everything straight in edit/
  const d = video(); fs.writeFileSync(path.join(d, 'edit', 'index.html'), '<p>outra coisa</p>'); assert.equal(pastaDoProjeto(d), null);
  assert.equal(pastaDoProjeto(video('um', 'dois')), null); assert.equal(pastaDoProjeto(video()), null);
});

test('abrirStudio: the new link, only when it really opens; an expired key does not count as open', async () => {
  const s = http.createServer((q, r) => { r.writeHead(q.url.includes('hf_key=boa') ? 200 : 401); r.end('x'); }); await new Promise(r => s.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${s.address().port}/`, erro = console.error; console.error = () => {};
  try {
    assert.equal(await studioResponde(base + '?hf_key=boa'), true); assert.equal(await studioResponde(base + '?hf_key=vencida'), false); assert.equal(await studioResponde('http://127.0.0.1:1/'), false);
    const responde = url => falso(`console.log(${JSON.stringify(JSON.stringify({ ok: true, result: { studioUrl: url } }))})`), pastaVideo = video('projeto');
    assert.equal(await abrirStudio({ pastaVideo, chamar: responde(base + '?hf_key=boa#project/projeto') }), base + '?hf_key=boa#project/projeto');
    for (const chamar of [responde(base + '?hf_key=vencida'), responde('https://fora.exemplo/'), falso('console.log("Studio running")'), falso('process.exit(1)'), () => ({ cmd: 'nao-existe-esse-programa', args: [], opcoes: {} })])
      assert.equal(await abrirStudio({ pastaVideo, chamar }), null);
    assert.equal(await abrirStudio({ pastaVideo: video(), chamar: () => { throw new Error('nem chama'); } }), null);
  } finally { console.error = erro; s.close(); }
});
