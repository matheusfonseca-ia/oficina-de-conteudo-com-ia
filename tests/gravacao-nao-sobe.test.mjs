// With the editing on the student's computer a recording never comes in: the two routes that take one refuse it before reading the body. A file of 1.5 GB, of zeros.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { loadConfig } from '../config.mjs';
import { criarFicha } from '../lib/ficha.mjs';
import { FichasStore } from '../lib/fichas-store.mjs';
import { criarServidor } from '../serve.mjs';

const TAM = 1_500_000_000, POUCO = 8e6; // what the system already took from who sends, before anybody read it
async function abrir(t, edicao) {
  const dados = fs.mkdtempSync(path.join(os.tmpdir(), 'ofc-nao-sobe-')); if (edicao) fs.writeFileSync(path.join(dados, 'config.json'), JSON.stringify({ edicao }));
  const store = new FichasStore(dados); store.garantirPastas(); fs.mkdirSync(store.pasta('espera'), { recursive: true }); store.salvar({ ...criarFicha({ id: 'espera', porta: 'ideia', tema: 'Espera' }), etapa: 'aguardando-gravacao' });
  const app = criarServidor({ config: loadConfig({ OFC_DATA: dados, OFC_SKILLS: path.join(dados, 's'), OFC_MAQUINA: path.join(dados, 'm') }), checagem: () => ({ ok: true, mensagem: null, itens: [] }), intervaloCaixa: 0, relogio: false }), sockets = [];
  app.server.on('connection', s => sockets.push(s)); await new Promise(r => app.server.listen(0, '127.0.0.1', r)); t.after(async () => { app.server.closeAllConnections(); await app.fechar(); fs.rmSync(dados, { recursive: true, force: true }); });
  return { app, dados, store, porta: app.server.address().port, leu: () => sockets.reduce((n, s) => n + s.bytesRead, 0) };
}
// Sends it all, or until the other side hangs up. → { status, corpo, conexao }
function mandar(porta, caminho, tamanho) {
  return new Promise(ok => {
    let r = null; const bloco = Buffer.alloc(1 << 20), req = http.request({ host: '127.0.0.1', port: porta, method: 'POST', path: caminho, headers: { host: `127.0.0.1:${porta}`, 'x-oficina': '1', 'x-nome-arquivo': 'aula.mp4', 'content-length': tamanho } }, res => { let t = ''; res.on('data', d => { t += d; }); res.on('error', () => {}); res.on('close', () => { r = { status: res.statusCode, corpo: t, conexao: res.headers.connection }; ok(r); }); });
    let foi = 0, parou = false; req.on('error', () => { parou = true; setTimeout(() => ok(r), 50); }); req.on('close', () => { parou = true; });
    const vai = () => { while (!parou && foi < tamanho) { const n = Math.min(bloco.length, tamanho - foi); foi += n; if (!req.write(n === bloco.length ? bloco : bloco.subarray(0, n))) return void req.once('drain', vai); } if (!parou) req.end(); }; vai();
  });
}
for (const caminho of ['/api/upload', '/api/videos/espera/bruto']) test(`${caminho}: recusa antes de ler, e a conexão acaba ali`, async t => {
  const { porta, leu, store, dados } = await abrir(t, 'no-computador'), r = await mandar(porta, caminho, TAM); await new Promise(ok => setTimeout(ok, 100));
  assert.ok(leu() < POUCO, `passaram ${(leu() / 1e6).toFixed(1)} de ${TAM / 1e6} MB`); if (r) { assert.equal(r.status, 409); assert.equal(r.conexao, 'close'); assert.match(r.corpo, /a gravação fica nele/); }
  assert.equal(store.carregar('espera').etapa, 'aguardando-gravacao'); assert.deepEqual(fs.readdirSync(store.caixaDir), []); assert.ok(!fs.readdirSync(path.join(dados, 'videos', 'espera')).some(n => /parcial|bruto/.test(n)));
});
test('com o modo desligado, a gravação sobe como sempre', async t => { const { porta, store } = await abrir(t, null), r = await mandar(porta, '/api/videos/espera/bruto', 3e6); assert.equal(r.status, 200); assert.ok(store.carregar('espera').bruto); });
