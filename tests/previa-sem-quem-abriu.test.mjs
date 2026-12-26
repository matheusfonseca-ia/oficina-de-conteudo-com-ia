// The Oficina with everything on one computer, opened by a shell (as Claude Code does) that leaves in the middle of a preview.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { criarFicha } from '../lib/ficha.mjs';
import { FichasStore } from '../lib/fichas-store.mjs';

const FIX = path.join(import.meta.dirname, 'fixtures'), vivo = pid => { try { process.kill(pid, 0); return true; } catch { return false; } };
async function ate(cond, oQue) { for (let i = 0; i < 300; i++) { const r = await cond(); if (r) return r; await new Promise(x => setTimeout(x, 40)); } throw new Error(`não aconteceu: ${oQue}`); }
async function abrir(t) {
  const raiz = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'ofc-abriu-'))), hf = path.join(raiz, 'npm/_npx/a/node_modules/hyperframes'), PORT = await new Promise(ok => { const s = net.createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => ok(String(port))); }); });
  fs.mkdirSync(hf, { recursive: true }); fs.writeFileSync(path.join(hf, 'package.json'), JSON.stringify({ version: '9.9.9', bin: 'hf.mjs', type: 'module' })); fs.copyFileSync(path.join(FIX, 'render-que-vigia.mjs'), path.join(hf, 'hf.mjs'));
  const store = new FichasStore(path.join(raiz, 'dados')), projeto = path.join(store.pasta('v'), 'edit/projeto'); store.garantirPastas(); fs.mkdirSync(projeto, { recursive: true }); fs.writeFileSync(path.join(projeto, 'index.html'), '<div data-composition-id="main"></div>'); fs.writeFileSync(path.join(store.pasta('v'), 'bruto.mp4'), 'x');
  store.salvar({ ...criarFicha({ id: 'v', porta: 'bruto', tema: 'V', bruto: 'bruto.mp4' }), etapa: 'aprovacao-video' });
  // The shell says the pid of the Oficina, and leaves when it is told to.
  const shell = spawn('/bin/sh', ['-c', '"$0" "$1" >/dev/null 2>&1 & echo $!; while [ ! -f "$2" ]; do sleep 0.05; done', process.execPath, path.join(FIX, 'oficina-de-teste.mjs'), path.join(raiz, 'sai')], { detached: true, stdio: ['ignore', 'pipe', 'ignore'],
    env: { ...process.env, PORT, OFC_DATA: path.join(raiz, 'dados'), OFC_SKILLS: raiz, OFC_MAQUINA: raiz, OFC_CLAUDE_COMMAND: '/nao/ha', npm_config_cache: path.join(raiz, 'npm') } }), saiu = new Promise(r => shell.on('exit', r)), oficina = Number(await new Promise(r => shell.stdout.once('data', r)));
  let pids = []; t.after(() => { for (const p of [oficina, shell.pid, ...pids]) try { process.kill(p, 'SIGKILL'); } catch {} fs.rmSync(raiz, { recursive: true, force: true, maxRetries: 5 }); });
  pids = JSON.parse(await ate(() => { try { return fs.readFileSync(path.join(hf, 'comecou'), 'utf8'); } catch { return null; } }, 'a prévia começar'));
  const url = `http://127.0.0.1:${PORT}/api/`; return { oficina, pids, soltar: () => fs.writeFileSync(path.join(hf, 'solta'), ''), sair: async () => { fs.writeFileSync(path.join(raiz, 'sai'), ''); await saiu; await new Promise(r => setTimeout(r, 300)); },
    video: async () => (await (await fetch(`${url}estado`)).json()).videos[0], cancelar: () => fetch(`${url}videos/v/evento`, { method: 'POST', headers: { 'x-oficina': '1' }, body: '{"tipo":"cancelou-edicao"}' }), pararam: () => ate(() => !pids.some(vivo), 'o render e o que ele abriu pararem') };
}
const opcoes = { timeout: 40_000, skip: process.platform === 'win32' };

test('quem abriu a Oficina sai no meio: a prévia vai até o fim', opcoes, async t => {
  const o = await abrir(t); await o.sair(); assert.ok(o.pids.every(vivo), 'o render continua'); o.soltar(); const v = await ate(async () => { const x = await o.video(); return !x.trabalhando && x; }, 'terminar'); assert.ok(v.previaEm); assert.equal(v.erro, null);
});
for (const [como, fazer] of [['fechar a Oficina', o => process.kill(o.oficina, 'SIGTERM')], ['a Oficina morta de uma vez', o => process.kill(o.oficina, 'SIGKILL')], ['cancelar', o => o.cancelar()]]) test(`${como}, com quem abriu já fora: nada fica rodando`, opcoes, async t => { const o = await abrir(t); await o.sair(); await fazer(o); await o.pararam(); if (como !== 'cancelar') await ate(() => !vivo(o.oficina), 'a Oficina sair'); });
