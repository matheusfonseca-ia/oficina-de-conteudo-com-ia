import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import childProcess from 'node:child_process';
import { EventEmitter } from 'node:events';
import { syncBuiltinESMExports } from 'node:module';
import { argsSala, extrairJSON, montarPedido, pedirJSON, rodarSala, secaoAprendizados } from '../lib/runner-sala.mjs';
import { runClaude } from '../lib/claude-runner.mjs';
import { rodarAgente } from '../lib/agente-runner.mjs';

const FAKE = path.join(import.meta.dirname, 'fixtures', 'claude-falso.mjs');
function preparar(t, env = {}) {
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'ofc-sala-')), log = path.join(pasta, 'log.jsonl'); Object.assign(process.env, { OFC_TEST_LOG: log, ...env });
  t.after(() => { for (const k of ['OFC_TEST_LOG', ...Object.keys(env)]) delete process.env[k]; fs.rmSync(pasta, { recursive: true, force: true }); });
  return { pasta, log, config: { claude: { command: process.execPath, prefixArgs: [FAKE] } } };
}

test('o pedido inteiro chega pela entrada, por maior que seja', async t => {
  const grande = 'á"\\\n'.repeat(60_000), { log, config, pasta } = preparar(t); // 240 mil letras
  await rodarSala({ prompt: grande, pastaVideo: pasta, config });
  const visto = JSON.parse(fs.readFileSync(log, 'utf8').trim());
  assert.ok(visto.entrada === grande); assert.ok(visto.args.every(a => a.length < 2000));
});

test('o programa que sai sem ler a entrada vira erro normal, não derruba a Oficina', async t => {
  const { config, pasta } = preparar(t, { OFC_TEST_MODO: 'sem-ler' });
  for (const prompt of ['oi', 'x'.repeat(5_000_000)]) await assert.rejects(rodarSala({ prompt, pastaVideo: pasta, config }), /O Claude saiu com código 1/);
});

test('cancelar com o pedido ainda sendo escrito encerra o programa', async () => {
  const motivo = new Error('Cancelado pelo dono.'), entrada = 'x'.repeat(5_000_000), surdo = ['-e', 'setTimeout(() => {}, 120000)', '--'];
  for (const rodar of [signal => runClaude({ command: process.execPath, prefixArgs: surdo, args: [], entrada, signal }),
    signal => rodarAgente({ config: { motor: 'codex', agente: { command: process.execPath, prefixArgs: surdo } }, args: [], entrada, signal })]) {
    const ctrl = new AbortController(); setTimeout(() => ctrl.abort(motivo), 100);
    await assert.rejects(rodar(ctrl.signal), e => e === motivo);
  }
});

test('programa que não abre, com ou sem os canais dele, vira erro normal', async t => {
  await assert.rejects(runClaude({ command: 'nao-existe-claude', args: [], entrada: 'x'.repeat(5_000_000) }), /não está instalado/);
  // Out of file handles: Node returns a child without stdin, stdout or stderr, and says why right after.
  t.mock.method(childProcess, 'spawn', () => { const c = new EventEmitter(); process.nextTick(() => c.emit('error', new Error('spawn EMFILE'))); return c; });
  syncBuiltinESMExports(); t.after(() => { t.mock.restoreAll(); syncBuiltinESMExports(); });
  await assert.rejects(runClaude({ args: [], entrada: 'oi' }), /EMFILE/);
  await assert.rejects(rodarAgente({ config: { motor: 'codex', agente: { command: 'x' } }, args: [], entrada: 'oi' }), /EMFILE/);
});

test('sem entrada, o programa não fica esperando por ela', async () => {
  const conta = `let n = 0; process.stdin.on('data', d => { n += d.length; }).on('end', () => console.log(JSON.stringify({ type: 'result', result: 'leu ' + n })));`;
  assert.equal((await runClaude({ command: process.execPath, prefixArgs: ['-e', conta, '--'], args: [], timeout: 10_000 })).text, 'leu 0');
});

test('nada do pedido fica de fora', () => {
  assert.equal(montarPedido(['a', '', null, 'b'.repeat(50_000)]).length, 50_002);
});

test('argsSala: no tools by default; listed tools are the only ones allowed', () => {
  const a = argsSala();
  assert.deepEqual(a.slice(0, 2), ['-p', '--output-format']); // -p has no value: the request comes through stdin
  assert.equal(a[a.indexOf('--tools') + 1], ''); assert.ok(!a.includes('--allowedTools'));
  assert.equal(a[a.indexOf('--max-turns') + 1], '2');
  const b = argsSala({ ferramentas: ['WebSearch', 'WebFetch'], maxTurnos: 30 });
  assert.equal(b[b.indexOf('--tools') + 1], 'WebSearch,WebFetch');
  assert.equal(b[b.indexOf('--allowedTools') + 1], 'WebSearch,WebFetch');
  assert.equal(b[b.indexOf('--max-turns') + 1], '30');
  for (const f of ['--strict-mcp-config', '--disable-slash-commands', '--no-session-persistence']) assert.ok(b.includes(f), f);
  assert.equal(b[b.indexOf('--settings') + 1], '{"disableAllHooks":true}');
});

test('extrairJSON finds the object inside text and returns null on garbage', () => {
  assert.deepEqual(extrairJSON('ok:\n```json\n{"a":1}\n```'), { a: 1 });
  assert.equal(extrairJSON('nada'), null);
  assert.equal(extrairJSON('{quebrado'), null);
});

test('secaoAprendizados is empty without lines and labelled as taste with them', () => {
  assert.equal(secaoAprendizados(''), '');
  assert.match(secaoAprendizados('- 2026-11-01: x'), /Ajustes que o dono já pediu em outros vídeos/);
});

test('pedirJSON entrega o que foi usado nas duas tentativas; rodarSala continua devolvendo só o texto', async () => {
  const usos = [[{ tool: 'WebFetch', input: { url: 'a' } }], [{ tool: 'WebFetch', input: { url: 'b' } }]], visto = []; let n = 0;
  const base = { prompt: 'x', config: { claude: { command: 'x' } } }, run = async () => ({ text: 'oi', toolResults: usos[n++] });
  await pedirJSON({ ...base, run, ler: (texto, usadas) => { visto.push(usadas); if (visto.length < 2) throw new Error('ruim'); return texto; } });
  assert.deepEqual(visto, [usos[0], usos.flat()]); n = 0; assert.equal(await rodarSala({ ...base, run }), 'oi');
  await pedirJSON({ ...base, run: async () => ({ text: 'oi' }), ler: (_, usadas) => assert.deepEqual(usadas, [], 'o Claude sempre diz: sem lista é nada usado') });
});
