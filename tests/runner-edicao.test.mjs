import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { argsEdicao, lerEstado, rodarEdicao, prepararPasta, COMANDOS } from '../lib/runner-edicao.mjs';

const FAKE = path.resolve('tests/fixtures/claude-falso.mjs');
const config = { claude: { command: process.execPath, prefixArgs: [FAKE] }, skillsDir: '/s', maquinaDir: '/m', modeloEdicao: null };
const pasta = () => { const p = fs.mkdtempSync(path.join(os.tmpdir(), 'esc-ed-')); prepararPasta(p, 'v1'); return p; };

test('argsEdicao: first run creates the session, later runs resume it; terminal on, MCP off', () => {
  const a = argsEdicao({ sessao: 'u-1', retomar: false, skillsDir: '/s', maquinaDir: '/m' });
  assert.deepEqual(a.slice(0, 2), ['-p', '--output-format']); // -p has no value: the request comes through stdin
  assert.ok(a.includes('--session-id') && a[a.indexOf('--session-id') + 1] === 'u-1');
  assert.ok(!a.includes('--resume'));
  assert.equal(a[a.indexOf('--permission-mode') + 1], 'dontAsk');
  for (const t of ['Bash', 'Read', 'Write', 'Edit', 'Glob', 'Grep', 'Skill', 'WebSearch', 'WebFetch'])
    assert.ok(a[a.indexOf('--allowedTools') + 1].split(',').includes(t), t);
  assert.ok(a.includes('--strict-mcp-config'));
  assert.deepEqual(a.slice(a.indexOf('--add-dir') + 1, a.indexOf('--add-dir') + 3), ['/s', '/m']);
  assert.ok(!a.includes('--no-session-persistence') && !a.includes('--disable-slash-commands'));
  const b = argsEdicao({ sessao: 'u-1', retomar: true, skillsDir: '/s', maquinaDir: '/m', modelo: 'opus' });
  assert.equal(b[b.indexOf('--resume') + 1], 'u-1'); assert.ok(!b.includes('--session-id'));
  assert.equal(b[b.indexOf('--model') + 1], 'opus');
});

test('prepararPasta writes edit/escritorio.json', () => {
  const p = pasta();
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(p, 'edit', 'escritorio.json'))), { versao: 1, fichaId: 'v1' });
});

test('lerEstado: missing or corrupted file is null, fields get defaults', () => {
  const p = pasta(); assert.equal(lerEstado(p), null);
  fs.writeFileSync(path.join(p, 'edit', 'estado.json'), '{'); assert.equal(lerEstado(p), null);
  fs.writeFileSync(path.join(p, 'edit', 'estado.json'), '{"etapa":"montando"}');
  assert.deepEqual(lerEstado(p), { etapa: 'montando', progresso: 0, mensagem: '', erro: null, passo: null, passos: null });
});

test('lerEstado: passo e passos vêm de um agente; só entra o que a Oficina conhece', () => {
  const p = pasta(), ler = extra => { fs.writeFileSync(path.join(p, 'edit', 'estado.json'), JSON.stringify({ etapa: 'montando', mensagem: 'Cortando', ...extra })); return lerEstado(p); };
  const e = ler({ passo: 'cortes', passos: ['legendas', 'cortes', 'x', 'cortes', 3, 'transcricao'] });
  assert.equal(e.passo, 'cortes'); assert.deepEqual(e.passos, ['transcricao', 'cortes', 'legendas']);
  for (const ruim of [{}, { passo: 'outro', passos: [] }, { passo: 2, passos: 'cortes' }, { passo: ['cortes'], passos: ['x'] }, { passo: null, passos: { length: 1 } }]) {
    const r = ler(ruim); assert.deepEqual([r.passo, r.passos, r.mensagem], [null, null, 'Cortando'], JSON.stringify(ruim));
  }
});

test('rodarEdicao PREPARAR with a new session returns the state and the session id', async () => {
  const p = pasta(); const ficha = { id: 'v1', edicao: { sessao: null } };
  const r = await rodarEdicao({ pastaVideo: p, ficha, comando: COMANDOS.preparar, config });
  assert.equal(r.estado.etapa, 'aguardando-escolhas'); assert.match(r.sessao, /^[0-9a-f-]{36}$/);
});

test('rodarEdicao fails in pt-BR when the Máquina reports an error', async () => {
  const p = pasta(); process.env.OFC_TEST_MODO = 'erro';
  try {
    await assert.rejects(rodarEdicao({ pastaVideo: p, ficha: { id: 'v1', edicao: { sessao: 's' } }, comando: COMANDOS.montar, config }), /Falta instalar o FFmpeg/);
  } finally { delete process.env.OFC_TEST_MODO; }
});

test('rodarEdicao fails clearly when estado.json is missing, corrupted or Claude returns nothing', async () => {
  for (const [modo, msg] of [['sem-estado', /não deixou o andamento/], ['corrompido', /não deixou o andamento/], ['sem-resultado', /resultado/]]) {
    const p = pasta(); process.env.OFC_TEST_MODO = modo;
    try { await assert.rejects(rodarEdicao({ pastaVideo: p, ficha: { id: 'v1', edicao: { sessao: 's' } }, comando: COMANDOS.exportar, config }), msg, modo); }
    finally { delete process.env.OFC_TEST_MODO; }
  }
});

test('rodarEdicao ignores a stale estado.json left by a previous run', async () => {
  const p = pasta();
  const antigo = path.join(p, 'edit', 'estado.json');
  fs.writeFileSync(antigo, JSON.stringify({ etapa: 'revisao' }));
  const velho = new Date('2020-01-01T00:00:00Z');
  fs.utimesSync(antigo, velho, velho);
  process.env.OFC_TEST_MODO = 'sem-estado';
  try {
    await assert.rejects(rodarEdicao({ pastaVideo: p, ficha: { id: 'v1', edicao: { sessao: 's' } }, comando: COMANDOS.montar, config }), /não deixou o andamento/);
  } finally { delete process.env.OFC_TEST_MODO; }
});

test('rodarEdicao REVISAR: keeps the prefix and reaches revisao', async () => {
  const p = pasta();
  const r = await rodarEdicao({ pastaVideo: p, ficha: { id: 'v1', edicao: { sessao: 's' } }, comando: 'REVISAR: legenda maior', config });
  assert.equal(r.estado.etapa, 'revisao');
});

test('o ajuste pedido chega inteiro pela entrada, por maior que seja', async t => {
  const p = pasta(), log = path.join(p, 'log.jsonl'), grande = 'á"\\\n'.repeat(15_000); // 60 mil letras
  process.env.OFC_TEST_LOG = log; t.after(() => { delete process.env.OFC_TEST_LOG; });
  await rodarEdicao({ pastaVideo: p, ficha: { id: 'v1', edicao: { sessao: 's' } }, comando: `REVISAR: ${grande}`, config });
  const visto = JSON.parse(fs.readFileSync(log, 'utf8').trim());
  assert.ok(visto.entrada.startsWith(`/oficina-de-conteudo-motor REVISAR: ${grande}\n\n(Recado da Oficina: não abra o Studio`));
  assert.ok(visto.args.every(a => a.length < 2000));
});

test('rodarEdicao rejects an unknown comando before running Claude', async () => {
  const p = pasta();
  await assert.rejects(rodarEdicao({ pastaVideo: p, ficha: { id: 'v1', edicao: { sessao: 's' } }, comando: 'FOO', config }), /Comando desconhecido para a Máquina: FOO/);
});

test('rodarEdicao refuses a run that stops in the wrong etapa', async () => {
  const p = pasta();
  const run = async ({ cwd }) => { fs.writeFileSync(path.join(cwd, 'edit', 'estado.json'), JSON.stringify({ etapa: 'montando', progresso: 0.3 })); return { text: 'ok' }; };
  await assert.rejects(rodarEdicao({ pastaVideo: p, ficha: { id: 'v1', edicao: { sessao: 's' } }, comando: COMANDOS.montar, config, run }), /parou em "montando"/);
});

test('argsEdicao: --tools carries the same list as --allowedTools, PowerShell only on Windows, hooks off', () => {
  const win = argsEdicao({ sessao: 'u', retomar: false, skillsDir: '/s', maquinaDir: '/m', plataforma: 'win32' });
  const mac = argsEdicao({ sessao: 'u', retomar: false, skillsDir: '/s', maquinaDir: '/m', plataforma: 'darwin' });
  for (const a of [win, mac]) {
    assert.equal(a[a.indexOf('--tools') + 1], a[a.indexOf('--allowedTools') + 1]);
    assert.deepEqual(JSON.parse(a[a.indexOf('--settings') + 1]), { disableAllHooks: true });
  }
  assert.ok(win[win.indexOf('--tools') + 1].split(',').includes('PowerShell'));
  assert.ok(!mac[mac.indexOf('--tools') + 1].split(',').includes('PowerShell'));
});

test('desenhar ou corrigir um estilo de carrossel não tem internet; o resto da Edição continua como era', async () => {
  const pedir = async comando => { let visto; const p = pasta(), run = async o => { visto = o.args; fs.writeFileSync(path.join(o.cwd, 'edit', 'estado.json'), JSON.stringify({ etapa: { PREPARAR: 'aguardando-escolhas', CRIAR_ESTILO: 'estilo-pronto' }[comando] || (/CARROSSEL/.test(comando) ? 'estilo-pronto' : 'revisao') })); return { text: 'ok' }; };
    await rodarEdicao({ pastaVideo: p, ficha: { id: 'v1', edicao: { sessao: 's' } }, comando, config, run }); return ['--tools', '--allowedTools'].map(f => visto[visto.indexOf(f) + 1].split(',')); };
  for (const c of [COMANDOS.estiloDeCarrossel, COMANDOS.corrigirEstilo]) for (const l of await pedir(c)) { assert.ok(!l.some(x => x.startsWith('Web')), c); for (const f of ['Bash', 'Read', 'Write', 'Edit', 'Skill']) assert.ok(l.includes(f), `${c} ${f}`); }
  for (const c of [COMANDOS.preparar, COMANDOS.montar, COMANDOS.estilo, 'REVISAR: procura na web']) for (const l of await pedir(c)) assert.ok(l.includes('WebSearch') && l.includes('WebFetch'), c);
});

test('rodarEdicao runs the child without CLAUDECODE in its env', async () => {
  const p = pasta(); let env = null; const antes = process.env.CLAUDECODE; process.env.CLAUDECODE = '1';
  const run = async (o) => { env = o.env; fs.writeFileSync(path.join(o.cwd, 'edit', 'estado.json'), JSON.stringify({ etapa: 'revisao' })); return { text: 'ok' }; };
  try { await rodarEdicao({ pastaVideo: p, ficha: { id: 'v1', edicao: { sessao: 's' } }, comando: COMANDOS.montar, config, run }); }
  finally { if (antes === undefined) delete process.env.CLAUDECODE; else process.env.CLAUDECODE = antes; }
  assert.ok(env && !('CLAUDECODE' in env)); assert.equal(env.PATH ?? env.Path, process.env.PATH ?? process.env.Path);
});

test('EXPORTAR without edit/final.mp4 or edit/resumo.md fails in pt-BR', async () => {
  for (const [modo, msg] of [['sem-mp4', /sem o MP4 final \(edit\/final\.mp4\)/], ['sem-resumo', /sem o resumo do vídeo \(edit\/resumo\.md\)/]]) {
    const p = pasta(); process.env.OFC_TEST_MODO = modo;
    try { await assert.rejects(rodarEdicao({ pastaVideo: p, ficha: { id: 'v1', edicao: { sessao: 's' } }, comando: COMANDOS.exportar, config }), msg, modo); }
    finally { delete process.env.OFC_TEST_MODO; }
  }
});

test('EXPORTAR with an empty final.mp4 fails', async () => {
  const p = pasta();
  const run = async ({ cwd }) => {
    fs.writeFileSync(path.join(cwd, 'edit', 'estado.json'), JSON.stringify({ etapa: 'exportado' }));
    fs.writeFileSync(path.join(cwd, 'edit', 'final.mp4'), ''); fs.writeFileSync(path.join(cwd, 'edit', 'resumo.md'), 'Tema: x');
    return { text: 'ok' };
  };
  await assert.rejects(rodarEdicao({ pastaVideo: p, ficha: { id: 'v1', edicao: { sessao: 's' } }, comando: COMANDOS.exportar, config, run }), /sem o MP4 final/);
});

test('a run that ends without a result but wrote the expected fresh estado.json counts as done', async () => {
  const p = pasta(); process.env.OFC_TEST_MODO = 'sem-resultado-feito';
  try {
    const r = await rodarEdicao({ pastaVideo: p, ficha: { id: 'v1', edicao: { sessao: 's' } }, comando: COMANDOS.exportar, config });
    assert.equal(r.estado.etapa, 'exportado');
  } finally { delete process.env.OFC_TEST_MODO; }
});

test('a run that ends without a result and a stale or wrong estado.json still fails', async () => {
  const p = pasta();
  const run = async ({ cwd }) => { fs.writeFileSync(path.join(cwd, 'edit', 'estado.json'), JSON.stringify({ etapa: 'montando' })); throw new Error('O Claude não devolveu um resultado concluído.'); };
  await assert.rejects(rodarEdicao({ pastaVideo: p, ficha: { id: 'v1', edicao: { sessao: 's' } }, comando: COMANDOS.montar, config, run }), /terminou sem resultado/);
});

test('conversa antiga que o Claude Code já apagou: continua do projeto numa conversa nova', async t => {
  process.env.OFC_TEST_MODO = 'sem-conversa'; const p = pasta(), log = path.join(p, 'log.jsonl'); process.env.OFC_TEST_LOG = log; t.after(() => { delete process.env.OFC_TEST_MODO; delete process.env.OFC_TEST_LOG; });
  const r = await rodarEdicao({ pastaVideo: p, ficha: { id: 'v1', edicao: { sessao: 'velha' } }, comando: 'REVISAR: legenda maior', config });
  assert.equal(r.estado.etapa, 'revisao'); assert.match(r.sessao, /^[0-9a-f-]{36}$/);
  const [velha, nova] = fs.readFileSync(log, 'utf8').trim().split('\n').map(l => JSON.parse(l)); assert.match(nova.entrada, /REVISAR: legenda maior/); assert.equal(nova.entrada, velha.entrada);
});

test('exportar de novo não deixa a fala da versão anterior passar pela nova; sem ela, a exportação vale', async t => {
  t.after(() => { delete process.env.OFC_TEST_MODO; }); const p = pasta(), arq = path.join(p, 'edit', 'transcricao.md'), rodar = comando => rodarEdicao({ pastaVideo: p, ficha: { id: 'v1', edicao: { sessao: 's' } }, comando, config });
  fs.mkdirSync(path.dirname(arq), { recursive: true }); fs.writeFileSync(arq, 'a fala antiga'); await rodar('REVISAR: legenda maior'); assert.equal(fs.readFileSync(arq, 'utf8'), 'a fala antiga', 'um ajuste não mexe nela');
  await rodar(COMANDOS.exportar); assert.match(fs.readFileSync(arq, 'utf8'), /caderno/);
  process.env.OFC_TEST_MODO = 'sem-transcricao'; assert.equal((await rodar(COMANDOS.exportar)).estado.etapa, 'exportado'); assert.equal(fs.existsSync(arq), false);
});

test('o motor sabe que só encerra o que abriu, só procura nas pastas dele e não fica preso num comando', () => {
  const regras = fs.readFileSync(path.join(import.meta.dirname, '..', 'motor', 'oficina-de-conteudo-motor', 'referencias', 'modo-escritorio.md'), 'utf8').split('## Comandos')[0];
  for (const x of [/pelo número \(PID\)/, /pkill/, /killall/, /taskkill \/IM/, /nunca no computador inteiro/, /2 minutos roda em segundo plano/]) assert.match(regras, x);
});

test('o motor sabe avisar que a primeira transcrição ainda baixa o modelo, com a frase inteira numa linha', () => {
  const regras = fs.readFileSync(path.join(import.meta.dirname, '..', 'motor', 'oficina-de-conteudo-motor', 'referencias', 'modo-escritorio.md'), 'utf8').split('## Comandos')[0], regra = regras.slice(regras.indexOf('- **Antes de transcrever'));
  for (const diz of ['~/.cache/hyperframes/whisper/models/', '"Baixando o modelo que transcreve a fala (só na primeira vez)"', 'volte pra "Transcrevendo a fala"']) assert.ok(regra.includes(diz), diz);
});
