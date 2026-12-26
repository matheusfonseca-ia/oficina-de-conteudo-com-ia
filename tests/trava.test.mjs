import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { criarFicha } from '../lib/ficha.mjs';
import { FichasStore } from '../lib/fichas-store.mjs';

const FAKE = path.resolve('tests/fixtures/claude-falso.mjs'), livre = () => new Promise(r => { const s = http.createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => r(port)); }); });
const ate = async (fn, oQue) => { for (let i = 0; i < 200; i++) { const v = await fn(); if (v) return v; await new Promise(r => setTimeout(r, 25)); } throw new Error('não aconteceu: ' + oQue); };
// The Oficina as it is opened, in a process of its own. Each one has its port, like two containers.
async function abrir(t, dados, { porta, env = {} } = {}) {
  porta ??= await livre(); const p = spawn(process.execPath, ['serve.mjs'], { env: { PATH: process.env.PATH, HOME: dados, OFC_DATA: dados, PORT: String(porta), OFC_CLAUDE_COMMAND: process.execPath, OFC_CLAUDE_PREFIX_ARGS: JSON.stringify([FAKE]), OFC_SKILLS: path.join(dados, 's'), OFC_MAQUINA: path.join(dados, 'm'), OFC_TEST_LOG: path.join(dados, 'chamadas.txt'), ...env } });
  const o = { p, porta, saida: '', codigo: undefined }; for (const s of [p.stdout, p.stderr]) s.on('data', d => { o.saida += d; }); o.fim = new Promise(r => p.on('close', c => { o.codigo = c; r(c); })); t.after(() => { p.kill('SIGKILL'); return o.fim; });
  o.noAr = async () => { try { return (await fetch(`http://127.0.0.1:${porta}/api/estado`)).status === 200; } catch { return false; } }; return o;
}
const pasta = t => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'ofc-trava-')); t.after(() => fs.rmSync(d, { recursive: true, force: true })); return d; };

test('duas Oficinas nos mesmos dados: a segunda não abre nada, e diz por quê', { timeout: 30_000 }, async t => {
  const dados = pasta(t), a = await abrir(t, dados, { env: { OFC_TEST_MODO: 'lento' } }); await ate(a.noAr, 'a primeira'); assert.doesNotMatch(a.saida, /Warning/);
  const store = new FichasStore(dados); fs.mkdirSync(store.pasta('v')); store.salvar(criarFicha({ id: 'v', porta: 'bruto', bruto: 'b.mp4' })); const antes = fs.readFileSync(path.join(store.pasta('v'), 'ficha.json'), 'utf8');
  const b = await abrir(t, dados, { env: { OFC_TRAVA_MS: '700' } }); assert.equal(await b.fim, 1); assert.match(b.saida, /Outra Oficina está aberta com estes mesmos dados/); assert.match(b.saida, /Não abri/); assert.equal(await b.noAr(), false); assert.equal(await a.noAr(), true);
  assert.doesNotMatch(fs.readFileSync(path.join(dados, 'chamadas.txt'), 'utf8'), /PREPARAR/, 'nem começou a trabalhar'); assert.equal(fs.readFileSync(path.join(store.pasta('v'), 'ficha.json'), 'utf8'), antes);
});
test('uma atualização: a nova espera a de antes sair, e abre com os dados que ela deixou', { timeout: 30_000 }, async t => {
  const dados = pasta(t), a = await abrir(t, dados); await ate(a.noAr, 'a primeira'); const b = await abrir(t, dados); await ate(() => /Esperando ela responder ou fechar/.test(b.saida), 'a segunda esperar'); assert.equal(await b.noAr(), false);
  await fetch(`http://127.0.0.1:${a.porta}/api/tema`, { method: 'POST', headers: { 'x-oficina': '1' }, body: '{"tema":"claro"}' }); a.p.kill('SIGTERM'); assert.equal(await a.fim, 0); await ate(b.noAr, 'a segunda abrir'); assert.equal((await (await fetch(`http://127.0.0.1:${b.porta}/api/estado`)).json()).inicio.tema, 'claro');
});
test('a de antes caiu sem fechar: a seguinte abre na hora', { timeout: 30_000 }, async t => {
  const dados = pasta(t), a = await abrir(t, dados); await ate(a.noAr, 'a primeira'); a.p.kill('SIGKILL'); await a.fim; const t0 = Date.now(), b = await abrir(t, dados); await ate(b.noAr, 'a segunda'); assert.ok(Date.now() - t0 < 3000); assert.doesNotMatch(b.saida, /Outra Oficina/);
});
test('no computador, clicar pra abrir de novo continua dizendo na hora que ela já está aberta', { timeout: 30_000 }, async t => {
  const dados = pasta(t), a = await abrir(t, dados); await ate(a.noAr, 'a primeira'); const t0 = Date.now(), b = await abrir(t, dados, { porta: a.porta }); assert.equal(await b.fim, 0); assert.ok(Date.now() - t0 < 3000); assert.match(b.saida, /já está aberta em/); assert.doesNotMatch(b.saida, /Esperando/);
});
// While it checks the tools, right after it opens, the first one answers nobody: here for longer than one question waits.
test('aberta duas vezes com a primeira ainda ocupada: espera ela responder, e diz que já está aberta', { timeout: 40_000 }, async t => {
  const dados = pasta(t), lento = path.join(dados, 'lento.mjs'); fs.writeFileSync(lento, "if (process.argv.includes('--version')) await new Promise(r => setTimeout(r, 7000));");
  const env = { OFC_CLAUDE_PREFIX_ARGS: JSON.stringify([lento]), OFC_TRAVA_MS: '15000' }, a = await abrir(t, dados, { env }); await ate(() => /Oficina de Conteúdo \d/.test(a.saida), 'a primeira abrir');
  const b = await abrir(t, dados, { porta: a.porta, env }); assert.equal(await b.fim, 0, b.saida); assert.match(b.saida, /já está aberta em/); assert.doesNotMatch(b.saida, /Não abri|Feche/); assert.equal(await a.noAr(), true);
});
