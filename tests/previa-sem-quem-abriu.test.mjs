// The Oficina with everything on one computer, opened by a shell (as Claude Code does) that leaves in the middle of a render: the one of a
// preview, which the Oficina makes, or the one of the export, which the agent starts.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { criarFicha } from '../lib/ficha.mjs';
import { FichasStore } from '../lib/fichas-store.mjs';
import { runClaude } from '../lib/claude-runner.mjs';
import { rodarEdicao, TEMPO_EDICAO } from '../lib/runner-edicao.mjs';

const FIX = path.join(import.meta.dirname, 'fixtures'), vivo = pid => { try { process.kill(pid, 0); return true; } catch { return false; } };
async function ate(cond, oQue) { for (let i = 0; i < 300; i++) { const r = await cond(); if (r) return r; await new Promise(x => setTimeout(x, 40)); } throw new Error(`não aconteceu: ${oQue}`); }
async function abrir(t, etapa = 'aprovacao-video') {
  const raiz = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'ofc-abriu-'))), hf = path.join(raiz, 'npm/_npx/a/node_modules/hyperframes'), PORT = await new Promise(ok => { const s = net.createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => ok(String(port))); }); });
  fs.mkdirSync(hf, { recursive: true }); fs.writeFileSync(path.join(hf, 'package.json'), JSON.stringify({ version: '9.9.9', bin: 'hf.mjs', type: 'module' })); fs.copyFileSync(path.join(FIX, 'render-que-vigia.mjs'), path.join(hf, 'hf.mjs'));
  const store = new FichasStore(path.join(raiz, 'dados')), projeto = path.join(store.pasta('v'), 'edit/projeto'); store.garantirPastas(); fs.mkdirSync(projeto, { recursive: true }); fs.writeFileSync(path.join(projeto, 'index.html'), '<div data-composition-id="main"></div>'); fs.writeFileSync(path.join(store.pasta('v'), 'bruto.mp4'), 'x');
  store.salvar({ ...criarFicha({ id: 'v', porta: 'bruto', tema: 'V', bruto: 'bruto.mp4' }), etapa });
  // The shell says the pid of the Oficina, and leaves when it is told to.
  const shell = spawn('/bin/sh', ['-c', '"$0" "$1" >/dev/null 2>&1 & echo $!; while [ ! -f "$2" ]; do sleep 0.05; done', process.execPath, path.join(FIX, 'oficina-de-teste.mjs'), path.join(raiz, 'sai')], { detached: true, stdio: ['ignore', 'pipe', 'ignore'],
    env: { ...process.env, PORT, OFC_DATA: path.join(raiz, 'dados'), OFC_SKILLS: raiz, OFC_MAQUINA: raiz, OFC_CLAUDE_COMMAND: process.execPath, OFC_CLAUDE_PREFIX_ARGS: JSON.stringify([path.join(FIX, 'claude-que-exporta.mjs')]), OFC_TEST_RENDER: path.join(hf, 'hf.mjs'), npm_config_cache: path.join(raiz, 'npm') } }), saiu = new Promise(r => shell.on('exit', r)), oficina = Number(await new Promise(r => shell.stdout.once('data', r)));
  let pids = []; t.after(() => { for (const p of [oficina, shell.pid, ...pids]) try { process.kill(p, 'SIGKILL'); } catch {} fs.rmSync(raiz, { recursive: true, force: true, maxRetries: 5 }); });
  pids = JSON.parse(await ate(() => { try { return fs.readFileSync(path.join(hf, 'comecou'), 'utf8'); } catch { return null; } }, 'o render começar'));
  const url = `http://127.0.0.1:${PORT}/api/`; return { oficina, pids, soltar: () => fs.writeFileSync(path.join(hf, 'solta'), ''), sair: async () => { fs.writeFileSync(path.join(raiz, 'sai'), ''); await saiu; await new Promise(r => setTimeout(r, 300)); },
    video: async () => (await (await fetch(`${url}estado`)).json()).videos[0], cancelar: () => fetch(`${url}videos/v/evento`, { method: 'POST', headers: { 'x-oficina': '1' }, body: '{"tipo":"cancelou-edicao"}' }), pararam: () => ate(() => !pids.some(vivo), 'o render e o que ele abriu pararem') };
}
const opcoes = { timeout: 40_000, skip: process.platform === 'win32' };

test('quem abriu a Oficina sai no meio: a prévia vai até o fim', opcoes, async t => {
  const o = await abrir(t); await o.sair(); assert.ok(o.pids.every(vivo), 'o render continua'); o.soltar(); const v = await ate(async () => { const x = await o.video(); return !x.trabalhando && x; }, 'terminar'); assert.ok(v.previaEm); assert.equal(v.erro, null);
});
test('e a exportação, que é o agente quem abre, também', opcoes, async t => {
  const o = await abrir(t, 'exportando'); await o.sair(); await new Promise(r => setTimeout(r, 300)); assert.ok(o.pids.every(vivo), 'o render continua'); assert.equal((await o.video()).erro, null); o.soltar(); assert.ok((await ate(async () => { const x = await o.video(); if (x.erro) throw new Error(x.erro.mensagem); return x.exportadoEm && x; }, 'exportar')).exportadoEm);
});
test('o agente pode pedir 55 minutos pra um comando: menos que o tempo da edição inteira, que ainda acaba com tudo', opcoes, async t => {
  const pasta = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'ofc-tempo-'))); let pids = []; t.after(() => { for (const p of pids) try { process.kill(p, 'SIGKILL'); } catch {} fs.rmSync(pasta, { recursive: true, force: true }); }); fs.mkdirSync(path.join(pasta, 'edit')); const hf = path.join(pasta, 'hf.mjs'); fs.copyFileSync(path.join(FIX, 'render-que-vigia.mjs'), hf);
  // The real runner with the environment of a real edit, and only the hour shorter: the render is in a group of its own, out of reach of who is killed.
  let pedido; const curto = p => { pedido = p; return runClaude({ ...p, timeout: 1500, env: { ...p.env, OFC_TEST_RENDER: hf } }); };
  await assert.rejects(rodarEdicao({ pastaVideo: pasta, ficha: { id: 'v' }, comando: 'EXPORTAR', config: { claude: { command: process.execPath, prefixArgs: [path.join(FIX, 'claude-que-exporta.mjs')] }, skillsDir: pasta, maquinaDir: pasta }, run: curto }), /demorou mais de/);
  assert.equal(pedido.timeout, TEMPO_EDICAO); assert.equal(pedido.env.BASH_MAX_TIMEOUT_MS, '3300000'); assert.ok(Number(pedido.env.BASH_MAX_TIMEOUT_MS) < TEMPO_EDICAO); assert.equal('BASH_DEFAULT_TIMEOUT_MS' in pedido.env, 'BASH_DEFAULT_TIMEOUT_MS' in process.env); pids = JSON.parse(fs.readFileSync(path.join(pasta, 'comecou'), 'utf8')); await ate(() => !pids.some(vivo), 'o render parar com a edição');
});
test('o motor manda o render rodar em primeiro plano, na regra e onde ele exporta', () => {
  const t = fs.readFileSync(path.join(import.meta.dirname, '../motor/oficina-de-conteudo-motor/referencias/modo-escritorio.md'), 'utf8'), exportar = t.slice(t.indexOf('### EXPORTAR'), t.indexOf('### CRIAR_ESTILO')), regra = t.split('\n- ').find(l => l.startsWith('**`npx hyperframes render`')).replace(/\s+/g, ' ');
  assert.match(regra, /primeiro plano, esperando terminar[^]*55 minutos[^]*`timeout: 3300000`[^]*nunca com `&`, `nohup` ou `--background`, nem em segundo plano/); assert.match(exportar, /render[^.]*primeiro plano[^.]*`timeout: 3300000`/); assert.doesNotMatch(regra, /sozinha/); assert.match(t.split('\n- ').find(l => l.includes('uns 2 minutos roda em segundo plano')), /menos o render/);
});
for (const etapa of ['aprovacao-video', 'exportando']) for (const [como, fazer] of [['fechar a Oficina', o => process.kill(o.oficina, 'SIGTERM')], ['a Oficina morta de uma vez', o => process.kill(o.oficina, 'SIGKILL')], ['cancelar', o => o.cancelar()]]) test(`${etapa === 'exportando' ? 'exportando, ' : ''}${como}, com quem abriu já fora: nada fica rodando`, opcoes, async t => { const o = await abrir(t, etapa); await o.sair(); await fazer(o); await o.pararam(); if (como !== 'cancelar') await ate(() => !vivo(o.oficina), 'a Oficina sair'); });
