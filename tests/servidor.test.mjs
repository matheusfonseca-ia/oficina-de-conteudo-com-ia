import { paginasFalsas } from './fixtures/paginas.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { FichasStore } from '../lib/fichas-store.mjs';
import { criarServidor } from '../serve.mjs';
import { loadConfig } from '../config.mjs';
import { criarFicha } from '../lib/ficha.mjs';
import { contarPorSala, itensEsperando, salasComoEstao } from '../lib/esperando.mjs';
import { guardarUltimas } from '../lib/mesmas-escolhas.mjs';
import { PERFIL } from './fixtures/perfil.mjs';
import { iniciarPostForMeFalso, CHAVE_PFM } from './fixtures/postforme-falso.mjs';

const FAKE = path.resolve('tests/fixtures/claude-falso.mjs');
// The room as the page shows it.
const naTela = (e, sala) => salasComoEstao(e, itensEsperando(e)).find(s => s.chave === sala);
const PAINEL = path.resolve('tests/fixtures/painel-falso.mjs');
// `relogio: false`: o relógio não anda sozinho nestes testes (os que precisam dele chamam app.relogio.volta()).
async function subir(t, { runners, relogio = false, env = {}, agora } = {}) {
  const dados = fs.mkdtempSync(path.join(os.tmpdir(), 'esc-srv-'));
  const config = loadConfig({ OFC_DATA: dados, PORT: '0', OFC_CLAUDE_COMMAND: process.execPath, OFC_CLAUDE_PREFIX_ARGS: JSON.stringify([FAKE]), OFC_SKILLS: path.join(dados, 'skills'), OFC_MAQUINA: path.join(dados, 'maquina'), ...env });
  const app = criarServidor({ config, checagem: () => ({ ok: true, mensagem: null, itens: [] }), painelScript: PAINEL, intervaloCaixa: 0, runners: { baixarPagina: paginasFalsas(), ...runners }, relogio, agora });
  await new Promise(r => app.server.listen(0, '127.0.0.1', r));
  app.iniciar();
  const base = `http://127.0.0.1:${app.server.address().port}`;
  t.after(() => app.fechar());
  const post = (p, body, headers = {}) => fetch(base + p, { method: 'POST', headers: { 'x-oficina': '1', 'content-type': 'application/json', ...headers }, body: typeof body === 'string' || body instanceof Uint8Array ? body : JSON.stringify(body ?? {}) });
  const estado = async () => (await fetch(base + '/api/estado')).json();
  const ate = async (cond) => { for (let i = 0; i < 100; i++) { const e = await estado(); if (cond(e)) return e; await new Promise(r => setTimeout(r, 50)); } throw new Error('timeout'); };
  return { base, post, estado, ate, dados, app };
}

test('upload → edição prepara → painel → prévia → aprovar → postagem → pronto-pra-postar → postado', { timeout: 30000 }, async t => {
  const { post, ate, base } = await subir(t);
  assert.equal((await post('/api/upload', new Uint8Array([1, 2, 3]), { 'x-nome-arquivo': encodeURIComponent('Minha aula.mp4'), 'content-type': 'application/octet-stream' })).status, 200);
  let e = await ate(e => e.videos[0]?.etapa === 'escolhas-edicao');
  const id = e.videos[0].id;
  assert.equal(naTela(e, 'edicao').estado, 'esperando');
  const { url } = await (await post(`/api/videos/${id}/painel`)).json();
  assert.equal(url, 'http://localhost:4517/');
  e = await ate(e => e.videos[0].etapa === 'aprovacao-video' && !e.videos[0].trabalhando);
  assert.equal((await post(`/api/videos/${id}/evento`, { tipo: 'aprovou' })).status, 200);
  e = await ate(e => e.videos[0].etapa === 'aprovacao-pacote');
  assert.equal(e.videos[0].postagem.legenda, 'Legenda de teste');
  await post(`/api/videos/${id}/evento`, { tipo: 'aprovou' });
  e = await ate(e => e.videos[0].etapa === 'pronto-pra-postar');
  const mp4 = await fetch(`${base}/api/videos/${id}/final.mp4`);
  assert.equal(mp4.status, 200); assert.equal(await mp4.text(), 'mp4');
  await post(`/api/videos/${id}/evento`, { tipo: 'postado' });
  await ate(e => e.videos[0].etapa === 'concluido');
});

test('POST without x-oficina, a foreign Host, a bad id or a forbidden event are refused', async t => {
  const { base, post } = await subir(t);
  assert.equal((await fetch(base + '/api/checagem', { method: 'POST' })).status, 403);
  const http = await import('node:http');
  const status = await new Promise(r => http.get(base + '/api/estado', { headers: { host: 'evil.com' } }, res => { res.resume(); r(res.statusCode); }));
  assert.equal(status, 403); // fetch() cannot override Host, node:http can
  assert.equal((await post('/api/videos/..%2F..%2Fx/evento', { tipo: 'aprovou' })).status, 404);
  assert.equal((await fetch(base + '/api/videos/..%2Fx/final.mp4')).status, 404);
  assert.equal((await post('/api/videos/nao-existe/evento', { tipo: 'aprovou' })).status, 404);
});

test('an event that does not fit the etapa answers 409 with the pt-BR reason', async t => {
  const { post, ate } = await subir(t);
  await post('/api/upload', new Uint8Array([1]), { 'x-nome-arquivo': 'a.mp4', 'content-type': 'application/octet-stream' });
  const e = await ate(e => e.videos[0]?.etapa === 'escolhas-edicao');
  const r = await post(`/api/videos/${e.videos[0].id}/evento`, { tipo: 'postado' });
  assert.equal(r.status, 409); assert.match((await r.json()).erro, /pronto pra postar/);
});

test('preview: made by itself, plays in pieces; when it fails, asked again', { timeout: 20000 }, async t => {
  let quebra = true;
  const { base, post, ate } = await subir(t, { runners: { previa: async ({ pastaVideo }) => { if (quebra) throw new Error('quebrou'); fs.writeFileSync(path.join(pastaVideo, 'edit', 'previa.mp4'), '0123456789'); } } });
  await post('/api/upload', new Uint8Array([1]), { 'x-nome-arquivo': 'b.mp4', 'content-type': 'application/octet-stream' });
  let e = await ate(e => e.videos[0]?.etapa === 'escolhas-edicao'); const id = e.videos[0].id, mp4 = `${base}/api/videos/${id}/previa.mp4`;
  assert.equal((await post(`/api/videos/${id}/previa`)).status, 409);
  await post(`/api/videos/${id}/painel`);
  e = await ate(e => e.videos[0].etapa === 'aprovacao-video' && !e.videos[0].trabalhando);
  assert.equal(e.videos[0].previaEm, null); assert.equal(e.videos[0].erro, null); assert.equal((await fetch(mp4)).status, 404);
  quebra = false; assert.equal((await post(`/api/videos/${id}/previa`)).status, 200);
  e = await ate(e => e.videos[0].previaEm); assert.ok(e.videos[0].previaEm > 0);
  const r = await fetch(mp4, { headers: { range: 'bytes=2-4' } }); assert.equal(r.status, 206); assert.equal(await r.text(), '234'); assert.equal(r.headers.get('content-disposition'), null);
  assert.equal((await post(`/api/videos/${id}/studio`)).status, 404);
});

test('forbidden event and non-video upload are refused with 400', async t => {
  const { post, ate } = await subir(t);
  assert.equal((await post('/api/upload', new Uint8Array([1]), { 'x-nome-arquivo': 'nota.txt', 'content-type': 'application/octet-stream' })).status, 400);
  assert.equal((await post('/api/upload', new Uint8Array([1]), { 'x-nome-arquivo': '%E0%A4%A', 'content-type': 'application/octet-stream' })).status, 400);
  await post('/api/upload', new Uint8Array([1]), { 'x-nome-arquivo': 'c.mp4', 'content-type': 'application/octet-stream' });
  const e = await ate(e => e.videos[0]?.etapa === 'escolhas-edicao');
  const id = e.videos[0].id;
  assert.equal((await post(`/api/videos/${id}/evento`, { tipo: 'concluiu' })).status, 400);
  assert.equal((await post(`/api/videos/${id}/evento`, 'null')).status, 400);
  assert.equal((await post(`/api/videos/${id}/evento`, '{x')).status, 400);
  assert.equal((await post('/api/videos/%E0%A4%A/evento', {})).status, 404);
});

test('an aborted upload leaves no .parcial file behind', async t => {
  const { base, app } = await subir(t);
  const http = await import('node:http');
  const req = http.request(base + '/api/upload', { method: 'POST', headers: { 'x-oficina': '1', 'x-nome-arquivo': 'x.mp4', 'content-length': '1000' } });
  req.on('error', () => {});
  req.write(Buffer.alloc(100));
  await new Promise(r => setTimeout(r, 150));
  req.destroy();
  await new Promise(r => setTimeout(r, 400));
  const sobras = fs.readdirSync(app.caixa.store.caixaDir).filter(n => n.startsWith('.parcial-'));
  assert.deepEqual(sobras, []);
});

test('Host must name this server: right port on 127.0.0.1 or localhost, anything else is refused', async t => {
  const { base, app } = await subir(t);
  const porta = app.server.address().port;
  const http = await import('node:http');
  const pedir = host => new Promise(r => http.get(base + '/api/estado', { headers: { host } }, res => { res.resume(); r(res.statusCode); }));
  assert.equal(await pedir(`127.0.0.1:${porta}`), 200);
  assert.equal(await pedir(`localhost:${porta}`), 200);
  assert.equal(await pedir(`localhost:${porta === 1 ? 2 : 1}`), 403);
  assert.equal(await pedir('localhost'), 403);
});

test('fechar() stops a running edição without marking the video as failed', { timeout: 20000 }, async t => {
  const { post, ate, app, dados } = await subir(t);
  const arqPid = path.join(dados, 'pid'); process.env.OFC_TEST_MODO = 'lento'; process.env.OFC_TEST_PID = arqPid;
  try {
    await post('/api/upload', new Uint8Array([1]), { 'x-nome-arquivo': 'e.mp4', 'content-type': 'application/octet-stream' });
    const e = await ate(e => e.videos[0]?.trabalhando && fs.existsSync(arqPid));
    const id = e.videos[0].id, pid = Number(fs.readFileSync(arqPid, 'utf8'));
    await app.fechar();
    assert.throws(() => process.kill(pid, 0), /ESRCH/);
    const ficha = JSON.parse(fs.readFileSync(path.join(dados, 'videos', id, 'ficha.json'), 'utf8'));
    assert.equal(ficha.erro, null); assert.equal(ficha.etapa, 'bruto-recebido');
  } finally { delete process.env.OFC_TEST_MODO; delete process.env.OFC_TEST_PID; }
});

const idDe = (e, id) => e.videos.find(v => v.id === id);
const enviarBruto = (post, id, nome, bytes = new Uint8Array([1, 2, 3])) =>
  post(`/api/videos/${id}/bruto`, bytes, { 'x-nome-arquivo': encodeURIComponent(nome), 'content-type': 'application/octet-stream' });

test('ideia door: pesquisa → escolher → roteiro → aprovar → enviar a gravação → edição', { timeout: 30000 }, async t => {
  const { post, ate, dados } = await subir(t);
  const r = await post('/api/ideia', { tema: 'Como usar o n8n v1.2' });
  assert.equal(r.status, 200);
  const { id } = await r.json();
  assert.match(id, /^\d{4}-\d{2}-\d{2}-como-usar-o-n8n-v1-2$/);
  let e = await ate(e => idDe(e, id)?.etapa === 'escolha-referencia');
  assert.ok(idDe(e, id).pesquisa.referencias.length >= 1);
  assert.equal((await post(`/api/videos/${id}/evento`, { tipo: 'escolheu-referencia', indice: 9 })).status, 409);
  assert.equal((await post(`/api/videos/${id}/evento`, { tipo: 'escolheu-referencia', indice: 0 })).status, 200);
  e = await ate(e => idDe(e, id)?.etapa === 'aprovacao-roteiro');
  const md = path.join(dados, 'videos', id, 'roteiro.md'), [, { angulo }] = idDe(e, id).roteiros; assert.ok(!fs.existsSync(md)); // three to choose from: the file is the chosen one
  const sem = await post(`/api/videos/${id}/evento`, { tipo: 'aprovou' }); assert.equal(sem.status, 409); assert.match((await sem.json()).erro, /Escolha qual roteiro/);
  assert.equal((await post(`/api/videos/${id}/evento`, { tipo: 'aprovou', angulo })).status, 200); assert.match(fs.readFileSync(md, 'utf8'), /Gancho de teste 2\n/);
  await ate(e => idDe(e, id)?.etapa === 'aguardando-gravacao');
  assert.equal((await enviarBruto(post, id, 'gravei.MOV')).status, 200);
  e = await ate(e => idDe(e, id)?.etapa === 'escolhas-edicao');
  assert.equal(idDe(e, id).bruto, 'bruto.mov');
  assert.ok(fs.existsSync(path.join(dados, 'videos', id, 'bruto.mov')));
});

test('ideia: empty idea is refused; pularPesquisa goes straight to the script', { timeout: 20000 }, async t => {
  const { post, ate } = await subir(t);
  const vazia = await post('/api/ideia', { tema: '  ' });
  assert.equal(vazia.status, 400); assert.match((await vazia.json()).erro, /Escreva a ideia/);
  const { id } = await (await post('/api/ideia', { tema: 'Sem pesquisa', pularPesquisa: true })).json();
  const e = await ate(e => idDe(e, id)?.etapa === 'aprovacao-roteiro');
  assert.ok(idDe(e, id).pular.includes('pesquisa'));
});

test('a recording for a video that is not waiting for it is refused and leaves no file behind', { timeout: 20000 }, async t => {
  const { post, dados } = await subir(t);
  const { id } = await (await post('/api/ideia', { tema: 'Ainda pesquisando' })).json();
  const r = await enviarBruto(post, id, 'a.mp4');
  assert.equal(r.status, 409); assert.match((await r.json()).erro, /não está esperando a gravação/);
  const sobras = fs.readdirSync(path.join(dados, 'videos', id)).filter(n => n.startsWith('bruto') || n.startsWith('.parcial'));
  assert.deepEqual(sobras, []);
});

test('cérebro: estado says empty, POST saves the profile, bad answers are 400 in pt-BR', async t => {
  const { post, estado, base, dados } = await subir(t);
  assert.deepEqual((await estado()).cerebro, { preenchido: false, completo: false });
  const ruim = await post('/api/cerebro', { ...PERFIL, nome: '' });
  assert.equal(ruim.status, 400); assert.match((await ruim.json()).erro, /seu nome/);
  assert.equal((await post('/api/cerebro', PERFIL)).status, 200);
  assert.deepEqual((await estado()).cerebro, { preenchido: true, completo: true });
  assert.ok(!(await (await fetch(base + '/api/estado')).text()).includes('ana@example.com')); // the page only gets it when the form opens
  const c = await (await fetch(base + '/api/cerebro')).json();
  assert.equal(c.perfil.instagram, '@ana.ia');
  assert.ok(fs.readFileSync(path.join(dados, 'cerebro', 'perfil.md'), 'utf8').includes('## Público\ndonos de loja'));
});

test('cérebro and ideia POSTs need the x-oficina header', async t => {
  const { base } = await subir(t);
  assert.equal((await fetch(base + '/api/cerebro', { method: 'POST', body: '{}' })).status, 403);
  assert.equal((await fetch(base + '/api/ideia', { method: 'POST', body: JSON.stringify({ tema: 'x' }) })).status, 403);
});

test('two recordings sent at once: one wins, the other is refused and does not delete the winner', { timeout: 30000 }, async t => {
  const { post, ate, dados, base } = await subir(t);
  const { id } = await (await post('/api/ideia', { tema: 'Duas gravações', pularPesquisa: true })).json();
  const pronto = await ate(e => idDe(e, id)?.etapa === 'aprovacao-roteiro');
  await post(`/api/videos/${id}/evento`, { tipo: 'aprovou', angulo: idDe(pronto, id).roteiros[0].angulo });
  await ate(e => idDe(e, id)?.etapa === 'aguardando-gravacao');
  // B: corpo em pedaços. Passa pela checagem de etapa (aguardando-gravacao) e fica no ar até A terminar.
  const http = await import('node:http');
  const respostaB = new Promise((ok, falha) => {
    const reqB = http.request(`${base}/api/videos/${id}/bruto`, { method: 'POST', headers: { 'x-oficina': '1', 'x-nome-arquivo': 'b.mp4', 'content-type': 'application/octet-stream', 'transfer-encoding': 'chunked' } },
      res => { let b = ''; res.on('data', d => b += d); res.on('end', () => ok({ status: res.statusCode, corpo: b })); });
    reqB.on('error', falha);
    reqB.write(Buffer.from([9, 9]));
    globalThis.__fecharB = () => reqB.end(Buffer.from([9]));
  });
  await new Promise(r => setTimeout(r, 200)); // o servidor já recebeu os cabeçalhos de B e passou da checagem de etapa
  const a = await enviarBruto(post, id, 'a.mp4', new Uint8Array([1, 2, 3]));
  assert.equal(a.status, 200);
  globalThis.__fecharB(); delete globalThis.__fecharB;
  const b = await respostaB;
  assert.equal(b.status, 409); assert.match(JSON.parse(b.corpo).erro, /não está esperando a gravação/);
  const e = await ate(e => ['bruto-recebido', 'escolhas-edicao'].includes(idDe(e, id)?.etapa));
  assert.notEqual(idDe(e, id).etapa, 'aguardando-gravacao');
  const pasta = path.join(dados, 'videos', id);
  assert.deepEqual([...fs.readFileSync(path.join(pasta, 'bruto.mp4'))], [1, 2, 3]); // o arquivo de A continua lá, intacto
  assert.deepEqual(fs.readdirSync(pasta).filter(n => n.startsWith('.parcial')), []);
});

test('ideia: a tema that is not a string is refused with 400', async t => {
  const { post } = await subir(t);
  for (const tema of [{ a: 1 }, ['x'], 5, null]) {
    const r = await post('/api/ideia', { tema }); assert.equal(r.status, 400); assert.match((await r.json()).erro, /Escreva a ideia/);
  }
});

async function ateAprovacaoDoPost(t, opcoes) {
  const s = await subir(t, opcoes);
  await s.post('/api/upload', new Uint8Array([1, 2, 3]), { 'x-nome-arquivo': encodeURIComponent('Capa.mp4'), 'content-type': 'application/octet-stream' });
  let e = await s.ate(e => e.videos[0]?.etapa === 'escolhas-edicao');
  const id = e.videos[0].id;
  await s.post(`/api/videos/${id}/painel`);
  await s.ate(e => e.videos[0].etapa === 'aprovacao-video');
  await s.post(`/api/videos/${id}/evento`, { tipo: 'aprovou' });
  await s.ate(e => e.videos[0].etapa === 'aprovacao-pacote');
  return { ...s, id };
}

// ---------- Etapa 4: Post for Me, relógio e Análise ----------

// Post for Me falso e OFC_POSTFORME_URL apontando pra ele durante o teste.
async function comPostForMe(t, opcoes) {
  const pfm = await iniciarPostForMeFalso(opcoes); t.after(() => pfm.fechar());
  const antes = process.env.OFC_POSTFORME_URL; process.env.OFC_POSTFORME_URL = pfm.base;
  t.after(() => { if (antes === undefined) delete process.env.OFC_POSTFORME_URL; else process.env.OFC_POSTFORME_URL = antes; });
  return pfm;
}
const conectarPostForMe = (post, chave = CHAVE_PFM) => post('/api/conexoes', { servico: 'postForMe', chave });
// Como ateAprovacaoDoPost, mas com o Post for Me já conectado (a chave certa do falso).
async function ateAprovacaoDoPostComPfm(t, opcoes) {
  const s = await ateAprovacaoDoPost(t, opcoes);
  assert.equal((await conectarPostForMe(s.post)).status, 200);
  return s;
}
const TT = { id: 'spc_tt', plataforma: 'tiktok', usuario: '@teste' };
const YT = { id: 'spc_yt', plataforma: 'youtube', usuario: 'Teste' };
const lerJson = arq => JSON.parse(fs.readFileSync(arq, 'utf8'));
// Agendado pra amanhã: só um agendamento com horário longe ainda pode ser cancelado.
const amanha = () => new Date(Date.now() + 86_400_000).toISOString();

test('conexões: conectar o Post for Me testa a chave, o estado nunca mostra a chave e traz os avisos e o último resumo', { timeout: 20000 }, async t => {
  await comPostForMe(t);
  const { post, estado, base } = await subir(t);
  const e0 = await estado();
  assert.deepEqual(e0.conexoes, { postForMe: false, zernio: false });
  assert.deepEqual(e0.avisos, { postForMe: null, zernio: null }); assert.equal(e0.resumo, null);
  const errada = await conectarPostForMe(post, 'chave-errada-1234567');
  assert.equal(errada.status, 400); assert.match((await errada.json()).erro, /não funcionou/);
  const certa = await conectarPostForMe(post);
  assert.equal(certa.status, 200); assert.deepEqual((await certa.json()).conexoes, { postForMe: true, zernio: false });
  const texto = await (await fetch(base + '/api/estado')).text();
  assert.ok(texto.includes('"postForMe":true') && !texto.includes(CHAVE_PFM));
  const sai = await fetch(base + '/api/conexoes/postForMe', { method: 'DELETE', headers: { 'x-oficina': '1' } });
  assert.deepEqual((await sai.json()).conexoes, { postForMe: false, zernio: false });
});

test('GET /api/postforme/contas: sem chave é 400; com chave traz as 3 contas e as redes do último post; sem internet é 502', { timeout: 20000 }, async t => {
  const pfm = await comPostForMe(t);
  const { post, base, dados } = await subir(t);
  const sem = await fetch(base + '/api/postforme/contas');
  assert.equal(sem.status, 400); assert.equal((await sem.json()).erro, 'Conecte o Post for Me primeiro.');
  await conectarPostForMe(post);
  let r = await (await fetch(base + '/api/postforme/contas')).json();
  assert.deepEqual(r.contas.map(c => c.id), ['spc_tt', 'spc_yt', 'spc_ig']);
  assert.deepEqual(r.contas[0], TT); assert.deepEqual(r.redes, []);
  assert.ok(!JSON.stringify(r).includes(CHAVE_PFM));
  const cfg = lerJson(path.join(dados, 'config.json')); cfg.redes = ['spc_yt']; fs.writeFileSync(path.join(dados, 'config.json'), JSON.stringify(cfg));
  r = await (await fetch(base + '/api/postforme/contas')).json();
  assert.deepEqual(r.redes, ['spc_yt']);
  await pfm.fechar();
  const fora = await fetch(base + '/api/postforme/contas');
  assert.equal(fora.status, 502); assert.match((await fora.json()).erro, /Não consegui falar com o Post for Me/);
});

test('aprovar com publicar: a ficha vai pra agendado pelo Post for Me, as redes ficam guardadas e a chave nunca aparece', { timeout: 30000 }, async t => {
  const pfm = await comPostForMe(t);
  const { post, base, dados, app, id } = await ateAprovacaoDoPostComPfm(t);
  const r = await post(`/api/videos/${id}/evento`, { tipo: 'aprovou', publicar: { contas: [TT], quando: null } });
  assert.equal(r.status, 200);
  await app.orquestrador.esperarOcioso();
  const e = await (await fetch(base + '/api/estado')).json();
  const v = e.videos[0];
  assert.equal(v.etapa, 'agendado'); assert.equal(v.erro, null);
  assert.equal(v.publicacao.contas.spc_tt.status, 'esperando'); assert.equal(v.publicacao.contas.spc_tt.postId, 'sp_1');
  assert.equal(v.analise, null); // a ficha completa sai em videos[]: publicacao e analise (ainda vazia)
  assert.deepEqual(lerJson(path.join(dados, 'config.json')).redes, ['spc_tt']);
  assert.equal(pfm.posts.length, 1); assert.deepEqual(pfm.posts[0].social_accounts, ['spc_tt']); assert.equal(pfm.posts[0].external_id, `${id}:1`);
  assert.ok(!JSON.stringify(e).includes(CHAVE_PFM));
  assert.deepEqual([naTela(e, 'postagem').estado, naTela(e, 'postagem').texto], ['ocioso', 'Agendado no Post for Me']); // it waits for the network, not for the student
  assert.equal(e.salas.find(s => s.chave === 'analise').ativa, true);
});

test('aprovar com publicar sem nenhuma rede marcada é 409 e não grava as redes', { timeout: 30000 }, async t => {
  await comPostForMe(t);
  const { post, dados, id, estado } = await ateAprovacaoDoPostComPfm(t);
  const r = await post(`/api/videos/${id}/evento`, { tipo: 'aprovou', publicar: { contas: [], quando: null } });
  assert.equal(r.status, 409); assert.match((await r.json()).erro, /pelo menos uma rede/);
  const cfg = lerJson(path.join(dados, 'config.json'));
  assert.equal('redes' in cfg, false);
  assert.equal((await estado()).videos[0].etapa, 'aprovacao-pacote');
});

test('aprovar sem publicar continua levando ao "Postar na mão" e não toca no Post for Me', { timeout: 30000 }, async t => {
  const pfm = await comPostForMe(t);
  const { post, ate, id } = await ateAprovacaoDoPostComPfm(t);
  assert.equal((await post(`/api/videos/${id}/evento`, { tipo: 'aprovou' })).status, 200);
  await ate(e => e.videos[0].etapa === 'pronto-pra-postar');
  assert.equal(pfm.posts.length, 0);
});

test('cancelar o agendamento apaga o post no Post for Me e a ficha volta pra aprovação do post', { timeout: 30000 }, async t => {
  const pfm = await comPostForMe(t);
  const { post, ate, app, id, base } = await ateAprovacaoDoPostComPfm(t);
  // fora de agendado: 409
  const antes = await post(`/api/videos/${id}/cancelar`);
  assert.equal(antes.status, 409); assert.equal((await antes.json()).erro, 'Este vídeo não está agendado.');
  await post(`/api/videos/${id}/evento`, { tipo: 'aprovou', publicar: { contas: [TT, YT], quando: amanha() } });
  await app.orquestrador.esperarOcioso();
  assert.equal((await (await fetch(base + '/api/estado')).json()).videos[0].etapa, 'agendado');
  assert.equal((await fetch(`${base}/api/videos/${id}/cancelar`, { method: 'POST' })).status, 403, 'sem x-oficina é recusado');
  const r = await post(`/api/videos/${id}/cancelar`);
  assert.equal(r.status, 200);
  const e = await ate(e => e.videos[0].etapa === 'aprovacao-pacote');
  assert.equal(e.videos[0].publicacao, null);
  const apagados = pfm.chamadas.filter(c => c.metodo === 'DELETE');
  assert.deepEqual(apagados.map(c => c.caminho), ['/v1/social-posts/sp_1']); // um post só, mesmo com duas redes
  // aprovar de novo depois de cancelar não repete o external_id
  await post(`/api/videos/${id}/evento`, { tipo: 'aprovou', publicar: { contas: [TT], quando: null } });
  await app.orquestrador.esperarOcioso();
  assert.equal(pfm.posts.length, 2); assert.equal(pfm.posts[1].external_id, `${id}:2`);
});

test('cancelar com o Post for Me fora do ar é 502 e a ficha continua agendada', { timeout: 30000 }, async t => {
  const pfm = await comPostForMe(t);
  const { post, app, id, base } = await ateAprovacaoDoPostComPfm(t);
  await post(`/api/videos/${id}/evento`, { tipo: 'aprovou', publicar: { contas: [TT], quando: amanha() } });
  await app.orquestrador.esperarOcioso();
  await pfm.fechar();
  const r = await post(`/api/videos/${id}/cancelar`);
  assert.equal(r.status, 502); assert.match((await r.json()).erro, /Não consegui confirmar o cancelamento/);
  const v = (await (await fetch(base + '/api/estado')).json()).videos[0];
  assert.equal(v.etapa, 'agendado'); assert.equal(v.publicacao.contas.spc_tt.status, 'esperando'); assert.ok(v.publicacao.cancelando);
});

test('cancelar um post que já saiu em alguma rede é 409 e não apaga nada', { timeout: 30000 }, async t => {
  const pfm = await comPostForMe(t);
  const { post, app, id } = await ateAprovacaoDoPostComPfm(t);
  await post(`/api/videos/${id}/evento`, { tipo: 'aprovou', publicar: { contas: [TT, YT], quando: null } });
  await app.orquestrador.esperarOcioso();
  const store = app.orquestrador.store;
  const f = store.carregar(id); f.publicacao.contas.spc_tt.status = 'publicado'; store.salvar(f);
  const r = await post(`/api/videos/${id}/cancelar`);
  assert.equal(r.status, 409); assert.match((await r.json()).erro, /já saiu/);
  assert.equal(pfm.chamadas.filter(c => c.metodo === 'DELETE').length, 0);
});

test('cancelar sem a chave do Post for Me guardada é 400 com o aviso pra conectar', { timeout: 30000 }, async t => {
  await comPostForMe(t);
  const { post, app, id, base } = await ateAprovacaoDoPostComPfm(t);
  await post(`/api/videos/${id}/evento`, { tipo: 'aprovou', publicar: { contas: [TT], quando: amanha() } });
  await app.orquestrador.esperarOcioso();
  await fetch(base + '/api/conexoes/postForMe', { method: 'DELETE', headers: { 'x-oficina': '1' } });
  const r = await post(`/api/videos/${id}/cancelar`);
  assert.equal(r.status, 400); assert.equal((await r.json()).erro, 'Conecte o Post for Me primeiro.');
});

test('eventos de sistema (publicou, ler-numeros, cancelou-agendamento) não vêm da página: 400 Ação desconhecida', { timeout: 30000 }, async t => {
  const { post, id } = await ateAprovacaoDoPost(t);
  for (const tipo of ['publicou', 'ler-numeros', 'cancelou-agendamento', 'concluiu']) {
    const r = await post(`/api/videos/${id}/evento`, { tipo, resultados: [], marco: '48h' });
    assert.equal(r.status, 400, tipo); assert.equal((await r.json()).erro, 'Ação desconhecida.', tipo);
  }
});

test('Tentar de novo e Postar na mão numa rede que falhou passam pela página com a conta', { timeout: 40000 }, async t => {
  const pfm = await comPostForMe(t, { modo: 'falha-youtube' });
  const { post, app, id, base } = await ateAprovacaoDoPostComPfm(t);
  await post(`/api/videos/${id}/evento`, { tipo: 'aprovou', publicar: { contas: [TT, YT], quando: null } });
  await app.orquestrador.esperarOcioso();
  await app.relogio.volta(); // o relógio confere o resultado: tiktok saiu, youtube falhou
  const video = async () => (await (await fetch(base + '/api/estado')).json()).videos[0];
  let v = await video();
  assert.equal(v.etapa, 'aguardando-numeros'); assert.equal(v.publicacao.contas.spc_yt.status, 'falhou'); assert.equal(v.publicacao.contas.spc_tt.status, 'publicado');
  // sem conta ou com uma rede que não falhou: 409
  assert.equal((await post(`/api/videos/${id}/evento`, { tipo: 'republicar' })).status, 409);
  assert.equal((await post(`/api/videos/${id}/evento`, { tipo: 'republicar', conta: 'spc_tt' })).status, 409);
  assert.equal((await post(`/api/videos/${id}/evento`, { tipo: 'republicar', conta: 'spc_yt' })).status, 200);
  await app.orquestrador.esperarOcioso();
  v = await video();
  assert.equal(v.etapa, 'agendado'); assert.equal(v.publicacao.contas.spc_yt.status, 'esperando'); assert.equal(v.publicacao.contas.spc_tt.status, 'publicado');
  assert.equal(pfm.posts.length, 2); assert.deepEqual(pfm.posts[1].social_accounts, ['spc_yt']); assert.equal(pfm.posts[1].external_id, `${id}:2`);
  await app.relogio.volta(); // falha de novo (o falso sempre falha o youtube)
  assert.equal((await post(`/api/videos/${id}/evento`, { tipo: 'postar-na-mao', conta: 'spc_yt' })).status, 200);
  v = await video();
  assert.equal(v.publicacao.contas.spc_yt.status, 'manual'); assert.equal(v.etapa, 'aguardando-numeros');
});

test('Análise que adia por chave recusada liga o aviso "reconectar" na página, sem erro na ficha', { timeout: 20000 }, async t => {
  const { app, estado, ate } = await subir(t, { runners: { analise: async () => ({ adiar: true, motivo: 'CHAVE' }) } });
  assert.deepEqual((await estado()).avisos, { postForMe: null, zernio: null });
  const store = app.orquestrador.store; fs.mkdirSync(store.pasta('x'));
  store.salvar({ ...criarFicha({ id: 'x', porta: 'bruto', bruto: 'b.mp4', agora: 1 }), etapa: 'analise',
    publicacao: { publicadoEm: '2026-11-15T12:00:00.000Z', contas: {} }, analise: { proxima: '48h', leituras: [] } });
  app.orquestrador.acordar(); await app.orquestrador.esperarOcioso();
  const e = await ate(e => e.avisos.postForMe === 'reconectar');
  assert.equal(e.videos[0].etapa, 'aguardando-numeros'); assert.equal(e.videos[0].erro, null); assert.equal(e.videos[0].analise.leituras.length, 0);
});

test('GET /api/resumos/<semana>: 404 sem resumo; com resumo traz a semana e o texto; o estado e o contador da Análise acompanham', async t => {
  const { base, estado, dados } = await subir(t);
  const nada = await fetch(base + '/api/resumos/2026-11-16');
  assert.equal(nada.status, 404); assert.match((await nada.json()).erro, /resumo/i);
  const pasta = path.join(dados, 'cerebro', 'resumos'); fs.mkdirSync(pasta, { recursive: true });
  const texto = '# Resumo da semana de 16/11\n\nTexto do resumo.';
  fs.writeFileSync(path.join(pasta, '2026-11-16.md'), texto);
  fs.writeFileSync(path.join(pasta, 'ultimo.json'), JSON.stringify({ semana: '2026-11-16' }));
  const r = await fetch(base + '/api/resumos/2026-11-16');
  assert.equal(r.status, 200); assert.deepEqual(await r.json(), { semana: '2026-11-16', texto });
  const e = await estado();
  assert.equal(e.resumo, '2026-11-16'); assert.deepEqual(e.semanas, ['2026-11-16']);
  assert.equal(e.salas.find(s => s.chave === 'analise').contador, 1);
});

test('o relógio do servidor escreve o resumo da semana pelo Claude falso e a rota entrega', { timeout: 30000 }, async t => {
  await comPostForMe(t);
  const { post, app, base } = await subir(t, { relogio: { agora: () => new Date(2026, 10, 23, 8, 0) } });
  const store = app.orquestrador.store; fs.mkdirSync(store.pasta('r1'));
  store.salvar({ ...criarFicha({ id: 'r1', porta: 'bruto', bruto: 'b.mp4', agora: 1 }), etapa: 'concluido', tema: 'IA no varejo',
    analise: { proxima: null, leituras: [{ marco: '7d', em: new Date(2026, 10, 18, 12).toISOString(), numeros: { porRede: {}, total: { visualizacoes: 10 } }, links: {}, resumo: 'ok', funcionou: [], melhorar: [], nota: 4 }] } });
  assert.equal((await fetch(base + '/api/resumos/2026-11-16')).status, 404);
  await conectarPostForMe(post); // sem a chave guardada o relógio nem sai de casa
  await app.relogio.volta();
  const r = await (await fetch(base + '/api/resumos/2026-11-16')).json();
  assert.equal(r.semana, '2026-11-16'); assert.match(r.texto, /Post A/);
});

test('o relógio só anda depois de iniciar() e para em fechar(); criarServidor() sozinho não começa nada', async t => {
  let voltas = 0;
  const dados = fs.mkdtempSync(path.join(os.tmpdir(), 'esc-srv-'));
  t.after(() => fs.rmSync(dados, { recursive: true, force: true }));
  const config = loadConfig({ OFC_DATA: dados, PORT: '0', OFC_CLAUDE_COMMAND: process.execPath, OFC_CLAUDE_PREFIX_ARGS: JSON.stringify([FAKE]) });
  const checagem = () => ({ ok: true, mensagem: null, itens: [] });
  const app = criarServidor({ config, checagem, intervaloCaixa: 0, relogio: { cliente: () => { voltas++; return null; }, intervaloMs: 15 } });
  t.after(() => app.fechar());
  await new Promise(r => setTimeout(r, 80));
  assert.equal(voltas, 0);
  app.iniciar();
  await new Promise(r => setTimeout(r, 120));
  assert.ok(voltas >= 2, `voltas: ${voltas}`);
  await app.fechar();
  await new Promise(r => setTimeout(r, 40));
  const parou = voltas;
  await new Promise(r => setTimeout(r, 100));
  assert.equal(voltas, parou);
  // relogio: false nunca inicia
  const sem = criarServidor({ config, checagem, intervaloCaixa: 0, relogio: false });
  sem.iniciar(); await new Promise(r => setTimeout(r, 60)); await sem.fechar();
  assert.equal(voltas, parou);
});

// Apaga no falso (como se tivesse sido apagado no painel do Post for Me) o post `postId`.
const apagarNoFalso = postId => fetch(`${process.env.OFC_POSTFORME_URL}/v1/social-posts/${postId}`, { method: 'DELETE', headers: { authorization: `Bearer ${CHAVE_PFM}` } });

test('cancelar um post que o Post for Me já não tem (404) conta como cancelado: a ficha volta pra aprovação do post', { timeout: 30000 }, async t => {
  const pfm = await comPostForMe(t);
  const { post, app, id, base } = await ateAprovacaoDoPostComPfm(t);
  await post(`/api/videos/${id}/evento`, { tipo: 'aprovou', publicar: { contas: [TT], quando: amanha() } });
  await app.orquestrador.esperarOcioso();
  assert.equal((await apagarNoFalso('sp_1')).status, 200); // apagado direto no Post for Me
  const r = await post(`/api/videos/${id}/cancelar`);
  assert.equal(r.status, 200);
  assert.equal(pfm.chamadas.filter(c => c.metodo === 'DELETE').length, 2); // o do teste e o do cancelar (que levou 404)
  const v = (await (await fetch(base + '/api/estado')).json()).videos[0];
  assert.equal(v.etapa, 'aprovacao-pacote'); assert.equal(v.publicacao, null); assert.equal(v.erro, null);
});

test('cancelar com dois posts, o primeiro já apagado: apaga o segundo e a ficha volta pra aprovação do post', { timeout: 40000 }, async t => {
  const pfm = await comPostForMe(t, { modo: 'falha-youtube' });
  const { post, app, id, base } = await ateAprovacaoDoPostComPfm(t);
  await post(`/api/videos/${id}/evento`, { tipo: 'aprovou', publicar: { contas: [TT, YT], quando: amanha() } });
  await app.orquestrador.esperarOcioso();
  pfm.mudarPost('sp_1', { status: 'processed' }); await app.relogio.volta(); // tiktok saiu, youtube falhou
  await post(`/api/videos/${id}/evento`, { tipo: 'republicar', conta: 'spc_yt' }); // segundo post (sp_2), spc_yt esperando
  await app.orquestrador.esperarOcioso();
  // agora: spc_tt publicado (sp_1) e spc_yt esperando (sp_2); com um publicado o cancelamento é recusado, então desfaz o publicado
  const store = app.orquestrador.store;
  const f = store.carregar(id); f.publicacao.contas.spc_tt = { ...f.publicacao.contas.spc_tt, status: 'esperando', postId: 'sp_1' }; store.salvar(f);
  assert.equal((await apagarNoFalso('sp_1')).status, 200); // o primeiro já foi apagado lá
  const r = await post(`/api/videos/${id}/cancelar`);
  assert.equal(r.status, 200);
  assert.deepEqual(pfm.chamadas.filter(c => c.metodo === 'DELETE').map(c => c.caminho), ['/v1/social-posts/sp_1', '/v1/social-posts/sp_1', '/v1/social-posts/sp_2']);
  const v = (await (await fetch(base + '/api/estado')).json()).videos[0];
  assert.equal(v.etapa, 'aprovacao-pacote'); assert.equal(v.publicacao, null);
});

test('cancelar com outra recusa do Post for Me (não 404) continua sendo 502 com a ficha intacta', { timeout: 30000 }, async t => {
  await comPostForMe(t);
  const { post, app, id, base } = await ateAprovacaoDoPostComPfm(t);
  await post(`/api/videos/${id}/evento`, { tipo: 'aprovou', publicar: { contas: [TT], quando: amanha() } });
  await app.orquestrador.esperarOcioso();
  // chave trocada por uma recusada: o DELETE volta 401 (CHAVE), que não é "post já apagado"
  fs.writeFileSync(path.join(app.orquestrador.config.dados, 'config.json'), JSON.stringify({ postForMe: 'chave-que-o-falso-recusa-123', redes: ['spc_tt'] }));
  const r = await post(`/api/videos/${id}/cancelar`);
  assert.equal(r.status, 502); assert.match((await r.json()).erro, /chave do Post for Me não funcionou/);
  assert.equal((await (await fetch(base + '/api/estado')).json()).videos[0].etapa, 'agendado');
});

// ---------- Revisão final ----------
const NAO_CANCELA = 'Esse post já está sendo publicado e não dá mais pra cancelar por aqui.';

test('cancelar é recusado em "Publicar agora" e com o horário vencido ou a menos de 2 minutos; nada é apagado', { timeout: 30000 }, async t => {
  const pfm = await comPostForMe(t);
  const { post, app, id, base } = await ateAprovacaoDoPostComPfm(t);
  await post(`/api/videos/${id}/evento`, { tipo: 'aprovou', publicar: { contas: [TT], quando: null } });
  await app.orquestrador.esperarOcioso();
  let r = await post(`/api/videos/${id}/cancelar`);
  assert.equal(r.status, 409); assert.equal((await r.json()).erro, NAO_CANCELA);
  const store = app.orquestrador.store;
  for (const daquiMs of [-60_000, 90_000]) { // vencido; dentro da margem
    const f = store.carregar(id); f.publicacao.pedido.quando = new Date(Date.now() + daquiMs).toISOString(); store.salvar(f);
    r = await post(`/api/videos/${id}/cancelar`);
    assert.equal(r.status, 409, String(daquiMs)); assert.equal((await r.json()).erro, NAO_CANCELA);
  }
  assert.equal(pfm.chamadas.filter(c => c.metodo === 'DELETE').length, 0);
  assert.equal((await (await fetch(base + '/api/estado')).json()).videos[0].etapa, 'agendado');
  // com o horário longe, cancela
  const f = store.carregar(id); f.publicacao.pedido.quando = amanha(); store.salvar(f);
  assert.equal((await post(`/api/videos/${id}/cancelar`)).status, 200);
});

test('aprovar pra publicar com a legenda acima do limite de uma rede marcada é 409 antes de mudar a ficha', { timeout: 30000 }, async t => {
  const pfm = await comPostForMe(t);
  const { post, app, id, dados, estado } = await ateAprovacaoDoPostComPfm(t);
  const store = app.orquestrador.store;
  const f = store.carregar(id); f.postagem.legenda = 'a'.repeat(300); store.salvar(f);
  const X = { id: 'spc_x', plataforma: 'x', usuario: '@x' };
  const r = await post(`/api/videos/${id}/evento`, { tipo: 'aprovou', publicar: { contas: [TT, X], quando: null } });
  assert.equal(r.status, 409);
  assert.equal((await r.json()).erro, 'A legenda passa do limite do X (280 caracteres). Desmarque essa rede ou peça uma legenda mais curta.');
  const v = (await estado()).videos[0];
  assert.equal(v.etapa, 'aprovacao-pacote'); assert.equal(v.publicacao, null); assert.equal(v.erro, null);
  assert.equal('redes' in lerJson(path.join(dados, 'config.json')), false);
  assert.equal(pfm.chamadas.length, 1); // só o teste da chave ao conectar
  // sem o X, passa
  assert.equal((await post(`/api/videos/${id}/evento`, { tipo: 'aprovou', publicar: { contas: [TT], quando: null } })).status, 200);
});

test('aprovar pra publicar sem o edit/final.mp4 é 409 antes de mudar a ficha', { timeout: 30000 }, async t => {
  const pfm = await comPostForMe(t);
  const { post, app, id, estado } = await ateAprovacaoDoPostComPfm(t);
  fs.rmSync(path.join(app.orquestrador.store.pasta(id), 'edit', 'final.mp4'));
  const r = await post(`/api/videos/${id}/evento`, { tipo: 'aprovou', publicar: { contas: [TT], quando: null } });
  assert.equal(r.status, 409);
  assert.equal((await r.json()).erro, 'Não achei o vídeo exportado (edit/final.mp4). Exporte de novo na sala de Edição.');
  const v = (await estado()).videos[0];
  assert.equal(v.etapa, 'aprovacao-pacote'); assert.equal(v.publicacao, null);
  assert.equal(pfm.posts.length, 0);
  // "Postar na mão" (sem publicar) não depende disso
  assert.equal((await post(`/api/videos/${id}/evento`, { tipo: 'aprovou' })).status, 200);
});

test('envio que falhou: "Voltar pra aprovação" leva a ficha de volta com o erro e as tentativas', { timeout: 30000 }, async t => {
  await comPostForMe(t);
  const publicar = async () => { throw new Error('O Post for Me recusou o pedido.'); };
  const { post, app, id, estado } = await ateAprovacaoDoPostComPfm(t, { runners: { publicar } });
  assert.equal((await post(`/api/videos/${id}/evento`, { tipo: 'voltar-pra-aprovacao' })).status, 409); // ainda não enviou
  await post(`/api/videos/${id}/evento`, { tipo: 'aprovou', publicar: { contas: [TT], quando: null } });
  await app.orquestrador.esperarOcioso();
  let v = (await estado()).videos[0];
  assert.equal(v.etapa, 'publicando'); assert.equal(v.erro.mensagem, 'O Post for Me recusou o pedido.');
  const r = await post(`/api/videos/${id}/evento`, { tipo: 'voltar-pra-aprovacao' });
  assert.equal(r.status, 200);
  v = (await estado()).videos[0];
  assert.equal(v.etapa, 'aprovacao-pacote'); assert.equal(v.erro, null);
  assert.equal(v.publicacao.erro, 'O Post for Me recusou o pedido.'); assert.equal(v.publicacao.tentativas, 0);
});

// A escolha feita no painel de um vídeo vale pros outros que esperam: é o cartão "Último" da galeria.
const ESCOLHA_REELS = JSON.stringify({
  versao: 1, caminho: 'formato-pronto', video: 'bruto.mp4', audios: [],
  formato: { id: 'reels-de-negocio', nome: 'Reels de Negócio' }, estiloVisual: { id: 'original', nome: 'Original do formato' },
  respostas: { musica: 'A do estilo', efeitos: 'Os do estilo', corDestaque: 'A do estilo', corMarca: null, aplicarAjustesFixos: null, cortes: null, broll: null },
  resumo: [['Vídeo', 'bruto.mp4'], ['Formato', 'Reels de Negócio'], ['Estilo visual', 'Original do formato']],
  observacoes: 'corta a tosse', imagensEnviadas: [], brollEnviados: [],
  exportacao: { resolucao: '1080p', nome: 'Full HD', largura: 1080, altura: 1920, fps: 60 },
});
const ambiente = (t, nome, valor) => { const antes = process.env[nome]; process.env[nome] = valor; t.after(() => { if (antes === undefined) delete process.env[nome]; else process.env[nome] = antes; }); };
async function enviarVarios(s, n) {
  for (let i = 1; i <= n; i++) await s.post('/api/upload', new Uint8Array([i]), { 'x-nome-arquivo': `v${i}.mp4`, 'content-type': 'application/octet-stream' });
  const e = await s.ate(e => e.videos.filter(v => v.etapa === 'escolhas-edicao').length === n);
  return e.videos.map(v => v.id);
}

const usarCartao = async (s, corpo) => { const r = await s.post('/api/galeria/usar', corpo); return { status: r.status, corpo: await r.json() }; };
const escolhasDe = (s, id) => JSON.parse(fs.readFileSync(path.join(s.app.orquestrador.store.pasta(id), 'edit', 'escolhas.json'), 'utf8'));
const escolherNoPainel = async (s, id) => { await s.post(`/api/videos/${id}/painel`); return s.ate(e => e.videos.find(v => v.id === id).etapa !== 'escolhas-edicao'); };

test('último estilo: recusa fora das escolhas e com o painel daquele vídeo aberto', { timeout: 30000 }, async t => {
  ambiente(t, 'OFC_TEST_PAINEL_ESCOLHAS', ESCOLHA_REELS);
  const s = await subir(t), [id1, id2] = await enviarVarios(s, 2), um = async id => (await usarCartao(s, { cartao: 'ultima', videos: [id] })).corpo;
  await escolherNoPainel(s, id1);
  const fora = await um(id1); assert.deepEqual(fora.aplicados, []); assert.match(fora.pulados[0].motivo, /não está esperando a escolha do estilo/);
  ambiente(t, 'OFC_TEST_PAINEL_MS', '3000'); await s.post(`/api/videos/${id2}/painel`);
  const aberto = await um(id2); assert.deepEqual(aberto.aplicados, []); assert.match(aberto.pulados[0].motivo, /Termine ou feche ela primeiro/);
  assert.equal(fs.existsSync(path.join(s.app.orquestrador.store.pasta(id2), 'edit', 'escolhas.json')), false);
});

test('último estilo: no "todos", o vídeo de outra orientação fica esperando com o motivo', { timeout: 30000 }, async t => {
  ambiente(t, 'OFC_TEST_PAINEL_ESCOLHAS', ESCOLHA_REELS);
  const s = await subir(t), [id1, id2] = await enviarVarios(s, 2);
  const contexto = (id, o) => fs.writeFileSync(path.join(s.app.orquestrador.store.pasta(id), 'edit', 'painel-contexto.json'), JSON.stringify({ videos: [{ arquivo: 'bruto.mp4', orientacao: o }] }));
  contexto(id1, 'vertical'); await escolherNoPainel(s, id1); contexto(id2, 'horizontal');
  const { corpo } = await usarCartao(s, { cartao: 'ultima', videos: 'todos' });
  assert.deepEqual(corpo.aplicados, []); assert.equal(corpo.pulados.length, 1); assert.equal(corpo.pulados[0].id, id2);
  assert.equal(corpo.pulados[0].motivo, 'Esse vídeo é horizontal e o formato do último vídeo é vertical.');
  assert.equal((await s.estado()).videos.find(v => v.id === id2).etapa, 'escolhas-edicao');
});

test('último estilo: fechar o painel libera o vídeo', { timeout: 30000 }, async t => {
  ambiente(t, 'OFC_TEST_PAINEL_ESCOLHAS', ESCOLHA_REELS);
  const s = await subir(t), [id1, id2] = await enviarVarios(s, 2), usar = async () => (await usarCartao(s, { cartao: 'ultima', videos: [id2] })).corpo;
  await escolherNoPainel(s, id1);
  ambiente(t, 'OFC_TEST_PAINEL_MS', '60000'); await s.post(`/api/videos/${id2}/painel`);
  assert.deepEqual((await usar()).aplicados, []);
  const f = await s.post(`/api/videos/${id2}/fechar-painel`); assert.equal(f.status, 200); assert.deepEqual(await f.json(), { ok: true });
  assert.equal((await s.post(`/api/videos/${id2}/fechar-painel`)).status, 200);
  assert.deepEqual(await usar(), { aplicados: [id2], pulados: [] }); assert.notEqual((await s.estado()).videos.find(v => v.id === id2).etapa, 'escolhas-edicao');
});

test('abrir o painel pela Oficina avisa ele pra não oferecer "Repetir"', async t => {
  const s = await subir(t), [id] = await enviarVarios(s, 1), arq = path.join(s.app.orquestrador.store.pasta(id), 'edit', 'painel-contexto.json');
  assert.equal(JSON.parse(fs.readFileSync(arq, 'utf8')).semRepetir, undefined); await s.post(`/api/videos/${id}/painel`); assert.equal(JSON.parse(fs.readFileSync(arq, 'utf8')).semRepetir, true);
});

test('as rotas que a galeria substituiu saíram', async t => {
  const s = await subir(t), id = pronto(s.app, s.dados, { etapa: 'escolhas-edicao' }).id;
  for (const r of ['/api/edicao/mesmas-escolhas', `/api/videos/${id}/mesmas-escolhas`, `/api/videos/${id}/usar-estilo`]) assert.equal((await s.post(r, { estiloId: 'x' })).status, 404, r);
  assert.equal('ultimasEscolhas' in await s.estado(), false);
});

// ---------- 0.6.0: histórico, legendas e estilos ----------
const semFFmpeg = spawnSync('ffmpeg', ['-version']).status !== 0 && 'sem FFmpeg';
// A ficha já exportada, com as escolhas da edição e um MP4 no lugar.
function pronto(app, dados, { id = '2026-12-23-video', etapa = 'concluido', extra = {}, mp4 = null } = {}) {
  const store = new FichasStore(dados), pasta = store.pasta(id); fs.mkdirSync(path.join(pasta, 'edit'), { recursive: true });
  if (mp4) fs.copyFileSync(mp4, path.join(pasta, 'edit', 'final.mp4')); else fs.writeFileSync(path.join(pasta, 'edit', 'final.mp4'), '0123456789');
  fs.writeFileSync(path.join(pasta, 'edit', 'escolhas.json'), JSON.stringify({ versao: 1, caminho: 'formato-pronto', video: 'bruto.mp4', audios: [], formato: { id: 'reels-de-negocio', nome: 'Reels de Negócio' }, estiloVisual: { id: 'pixelado', nome: 'Pixelado' }, respostas: { musica: 'A do estilo' }, resumo: [['Formato', 'Reels de Negócio']], exportacao: { resolucao: '1080p', nome: 'Full HD', largura: 1080, altura: 1920, fps: 60 } }));
  fs.writeFileSync(path.join(pasta, 'edit', 'plano.md'), '- **[gosto]** Legenda maior');
  store.salvar({ ...criarFicha({ id, porta: 'bruto', tema: 'Vídeo', bruto: 'bruto.mp4' }), etapa, ...extra });
  return { id, pasta, store };
}

test('histórico: o vídeo concluído toca na página, em pedaços, e continua baixando como antes', async t => {
  const { base, dados, app, estado } = await subir(t); const { id } = pronto(app, dados);
  const e = await estado(); assert.ok(e.videos[0].exportadoEm > 0); assert.equal(e.videos[0].estiloSalvo, null);
  let r = await fetch(`${base}/api/videos/${id}/assistir.mp4`, { headers: { range: 'bytes=2-4' } });
  assert.equal(r.status, 206); assert.equal(await r.text(), '234'); assert.equal(r.headers.get('content-disposition'), null);
  r = await fetch(`${base}/api/videos/${id}/assistir.mp4`); assert.equal(r.status, 200); assert.equal(await r.text(), '0123456789');
  // The page is closed while the file is still being opened: the server goes on.
  app.server.prependListener('request', (req, res) => { if (req.headers['x-desistiu']) res.destroy(); });
  for (const n of ['assistir.mp4', 'final.mp4']) await assert.rejects(fetch(`${base}/api/videos/${id}/${n}`, { headers: { 'x-desistiu': '1' } }));
  await new Promise(r => setTimeout(r, 50));
  r = await fetch(`${base}/api/videos/${id}/final.mp4`); assert.equal(r.status, 200); await r.text();
  r = await fetch(`${base}/api/videos/${id}/final.mp4`); assert.match(r.headers.get('content-disposition'), /attachment/); await r.text();
  r = await fetch(`${base}/api/videos/${id}/miniatura.jpg`); assert.equal(r.status, 404); assert.match((await r.json()).erro, /imagem/);
  fs.rmSync(path.join(dados, 'videos', id, 'edit', 'final.mp4'));
  for (const n of ['assistir.mp4', 'miniatura.jpg']) assert.equal((await fetch(`${base}/api/videos/${id}/${n}`)).status, 404);
  assert.equal((await estado()).videos[0].exportadoEm, null);
});

test('histórico: a miniatura de um vídeo de verdade', { skip: semFFmpeg }, async t => {
  const { base, dados, app } = await subir(t), mp4 = path.join(dados, 'v.mp4');
  spawnSync('ffmpeg', ['-y', '-v', 'error', '-f', 'lavfi', '-i', 'testsrc=size=180x320:rate=10', '-t', '1', '-pix_fmt', 'yuv420p', mp4]);
  const { id } = pronto(app, dados, { mp4 }), r = await fetch(`${base}/api/videos/${id}/miniatura.jpg`);
  assert.equal(r.status, 200); assert.equal(r.headers.get('content-type'), 'image/jpeg'); assert.ok((await r.arrayBuffer()).byteLength > 500);
});

test('três legendas: recusar, escolher e aprovar pela página', async t => {
  const { post, dados, app, estado } = await subir(t); const { id } = pronto(app, dados, { etapa: 'postagem' }); fs.writeFileSync(path.join(dados, 'videos', id, 'edit', 'resumo.md'), 'Tema');
  app.orquestrador.acordar(); await app.orquestrador.esperarOcioso();
  let v = (await estado()).videos[0]; assert.equal(v.postagem.opcoes.length, 3);
  const evento = async ev => { const r = await post(`/api/videos/${id}/evento`, ev); return { status: r.status, corpo: await r.json() }; };
  assert.equal((await evento({ tipo: 'recusou-legenda', opcao: 0 })).corpo.postagem.legenda, 'Legenda que conta a história');
  assert.equal((await evento({ tipo: 'escolheu-legenda', opcao: 0 })).status, 409);
  await evento({ tipo: 'revisar', opcao: 2, texto: 'mais curta' }); await app.orquestrador.esperarOcioso();
  v = (await estado()).videos[0]; assert.equal(v.postagem.opcoes[2].legenda, 'Legenda refeita'); assert.equal(v.postagem.opcoes.length, 3);
  const r = await evento({ tipo: 'aprovou', opcao: 1 }); assert.equal(r.corpo.etapa, 'pronto-pra-postar'); assert.equal(r.corpo.postagem.escolhida, 1);
});

test('estilo: salva de um vídeo pronto e usa em outro, que segue pra edição sem abrir o painel', async t => {
  const { base, post, dados, app, estado } = await subir(t); const { id } = pronto(app, dados); const outro = pronto(app, dados, { id: '2026-12-23-outro', etapa: 'escolhas-edicao' });
  assert.equal((await post(`/api/videos/${outro.id}/salvar-estilo`, {})).status, 409, 'ainda não foi editado');
  const estilo = await (await post(`/api/videos/${id}/salvar-estilo`, { nome: 'Meu jeito' })).json(); assert.equal(estilo.nome, 'Meu jeito');
  const e = await estado(); assert.equal(e.estilos.total, 1); assert.equal(e.videos.find(v => v.id === id).estiloSalvo, estilo.id);
  const lista = await (await fetch(`${base}/api/estilos`)).json(); assert.equal(lista.estilos[0].regras, 'Legenda maior'); assert.equal((await fetch(`${base}/api/estilos/${estilo.id}/miniatura.jpg`)).status, 404);
  const cartao = `guardado:${estilo.id}`; assert.equal((await usarCartao({ post }, { cartao: 'guardado:nada', videos: [outro.id] })).status, 404); assert.match((await usarCartao({ post }, { cartao, videos: [id] })).corpo.pulados[0].motivo, /não está esperando/);
  assert.deepEqual((await usarCartao({ post }, { cartao, videos: [outro.id] })).corpo, { aplicados: [outro.id], pulados: [] }); const f = (await estado()).videos.find(v => v.id === outro.id); assert.notEqual(f.etapa, 'escolhas-edicao'); assert.deepEqual(f.estiloUsado, { id: estilo.id, nome: 'Meu jeito' });
  await app.orquestrador.esperarOcioso(); assert.equal((await estado()).videos.find(v => v.id === outro.id).etapa, 'aprovacao-video');
  assert.equal((await (await fetch(`${base}/api/estilos`)).json()).estilos[0].usos, 1);
  assert.equal((await fetch(`${base}/api/estilos/${estilo.id}`, { method: 'DELETE', headers: { 'x-oficina': '1' } })).status, 409, 'em uso');
  assert.equal((await post(`/api/estilos/${estilo.id}/modificar`, { nome: 'Outro', regras: 'a' })).status, 200); assert.equal((await fetch(`${base}/api/estilos/${estilo.id}`, { method: 'DELETE' })).status, 403);
});

// ---------- a galeria de estilos ----------
test('galeria: escolhe no painel de um vídeo e usa em todos antes de o primeiro ficar pronto', { timeout: 30000 }, async t => {
  ambiente(t, 'OFC_TEST_PAINEL_ESCOLHAS', ESCOLHA_REELS);
  const s = await subir(t), [id1, id2, id3] = await enviarVarios(s, 3), galeria = async q => (await fetch(`${s.base}/api/galeria${q}`)).json();
  assert.deepEqual((await galeria('')).cartoes, []); const antes = (await s.estado()).galeria.rev; assert.equal((await s.estado()).galeria.rev, antes);
  assert.equal((await usarCartao(s, { cartao: 'ultima', videos: 'todos' })).status, 404);
  await s.post(`/api/videos/${id1}/painel`); const e = await s.ate(e => e.videos.find(v => v.id === id1).etapa !== 'escolhas-edicao'); assert.notEqual(e.galeria.rev, antes);
  const { cartoes, rev } = await galeria(`?video=${id2}`); assert.deepEqual(cartoes.map(c => [c.id, c.ultimo, c.nome]), [['ultima', true, 'Reels de Negócio + Original do formato']]); assert.equal(rev, (await s.estado()).galeria.rev);
  const r = await usarCartao(s, { cartao: 'ultima', videos: 'todos' }); assert.equal(r.status, 200); assert.deepEqual([r.corpo.aplicados.sort(), r.corpo.pulados], [[id2, id3].sort(), []]);
  for (const id of [id2, id3]) { assert.equal(escolhasDe(s, id).formato.id, 'reels-de-negocio'); assert.equal(escolhasDe(s, id).observacoes, null); assert.equal((await s.estado()).videos.find(v => v.id === id).estiloUsado, undefined); }
  assert.deepEqual((await usarCartao(s, { cartao: 'ultima', videos: 'todos' })).corpo, { aplicados: [], pulados: [] });
});

test('galeria: "todos" pula, com motivo, o de outra orientação, o que está com o painel aberto e o ocupado', { timeout: 30000 }, async t => {
  const s = await subir(t), { id } = pronto(s.app, s.dados), ids = await (async () => { await enviarVarios({ ...s, ate: async () => s.ate(e => e.videos.filter(v => v.etapa === 'escolhas-edicao').length === 4) }, 4); return (await s.estado()).videos.filter(v => v.etapa === 'escolhas-edicao').map(v => v.id); })();
  const [livre, deitado, comPainel, ocupado] = ids, store = s.app.orquestrador.store;
  const contexto = (v, o) => fs.writeFileSync(path.join(store.pasta(v), 'edit', 'painel-contexto.json'), JSON.stringify({ videos: [{ arquivo: 'bruto.mp4', orientacao: o }] })); contexto(livre, 'vertical'); contexto(deitado, 'horizontal');
  ambiente(t, 'OFC_TEST_PAINEL_MS', '60000'); await s.post(`/api/videos/${comPainel}/painel`);
  const { ocupado: antes } = s.app.orquestrador; s.app.orquestrador.ocupado = x => x === ocupado || antes.call(s.app.orquestrador, x);
  const { status, corpo } = await usarCartao(s, { cartao: `video:${id}`, videos: 'todos' }); assert.equal(status, 200); assert.deepEqual(corpo.aplicados, [livre]);
  const motivo = v => corpo.pulados.find(p => p.id === v); assert.equal(corpo.pulados.length, 3);
  assert.equal(motivo(deitado).motivo, 'Esse vídeo é horizontal e o formato deste estilo é vertical.'); assert.match(motivo(comPainel).motivo, /do zero/); assert.match(motivo(ocupado).motivo, /ainda está trabalhando/); assert.ok(corpo.pulados.every(p => p.tema && !/painel/i.test(p.motivo)));
  for (const v of [deitado, comPainel, ocupado]) assert.equal(fs.existsSync(path.join(store.pasta(v), 'edit', 'escolhas.json')), false);
  const f = (await s.estado()).videos.find(v => v.id === livre); assert.deepEqual(f.estiloUsado, { id: `video:${id}`, nome: 'o de "Vídeo"' }); assert.match(escolhasDe(s, livre).observacoes, /Legenda maior/);
});

test('galeria: usar em vídeos escolhidos, um que falha não para os outros, e pedido malfeito é recusado', async t => {
  const s = await subir(t), { id } = pronto(s.app, s.dados), a = pronto(s.app, s.dados, { id: 'a', etapa: 'escolhas-edicao' }).id, b = pronto(s.app, s.dados, { id: 'b', etapa: 'escolhas-edicao' }).id;
  const cartao = `video:${id}`; for (const videos of [undefined, [], 'x', [7], {}]) assert.equal((await usarCartao(s, { cartao, videos })).status, 400, String(videos));
  assert.equal((await usarCartao(s, { cartao: 'video:nada', videos: [a] })).status, 404); assert.equal((await usarCartao(s, { videos: [a] })).status, 404);
  fs.rmSync(path.join(s.dados, 'videos', a, 'edit'), { recursive: true }); fs.writeFileSync(path.join(s.dados, 'videos', a, 'edit'), 'um arquivo no lugar da pasta');
  const { corpo } = await usarCartao(s, { cartao, videos: [a, b, b, id, 'sumiu', '../x'] }); assert.deepEqual(corpo.aplicados, [b]);
  assert.deepEqual(corpo.pulados.map(p => p.id), [a, id, 'sumiu', '../x']); assert.match(corpo.pulados[0].motivo, /Não consegui usar o estilo/); assert.match(corpo.pulados[1].motivo, /não está esperando/); assert.match(corpo.pulados[2].motivo, /não existe mais/);
  assert.equal((await fetch(`${s.base}/api/galeria?video=sumiu`)).status, 404); await s.app.orquestrador.esperarOcioso();
});

test('galeria: "Último" em todos leva a exportação e os ajustes fixos da última escolha', async t => {
  const s = await subir(t); pronto(s.app, s.dados); const de = (id, etapa) => pronto(s.app, s.dados, { id, etapa }).id, b = de('b', 'escolhas-edicao'), c = de('c', 'escolhas-edicao'), a = de('a', 'aprovacao-video'), exportacao = { resolucao: '2160p', nome: '4K', largura: 2160, altura: 3840, fps: 30 };
  const arq = path.join(s.dados, 'videos', a, 'edit', 'escolhas.json'), e = JSON.parse(fs.readFileSync(arq, 'utf8')); fs.writeFileSync(arq, JSON.stringify({ ...e, respostas: { ...e.respostas, aplicarAjustesFixos: true }, exportacao })); guardarUltimas(s.dados, path.join(s.dados, 'videos', a));
  const [cartao] = (await (await fetch(`${s.base}/api/galeria?video=${b}`)).json()).cartoes; assert.deepEqual([cartao.tipo, cartao.ultimo], ['video', true]);
  assert.deepEqual((await usarCartao(s, { cartao: cartao.id, videos: 'todos' })).corpo.aplicados.sort(), [b, c]); for (const v of [b, c]) { const x = escolhasDe(s, v); assert.deepEqual(x.exportacao, exportacao); assert.equal(x.respostas.aplicarAjustesFixos, true); assert.match(x.observacoes, /Legenda maior/); }
  await s.app.orquestrador.esperarOcioso();
});

test('galeria: evento que falha não conta o uso nem troca a última escolha', async t => {
  const s = await subir(t), { id } = pronto(s.app, s.dados), b = pronto(s.app, s.dados, { id: 'b', etapa: 'escolhas-edicao' }).id, estilo = await (await s.post(`/api/videos/${id}/salvar-estilo`, { nome: 'Meu jeito' })).json(), { evento } = s.app.orquestrador;
  s.app.orquestrador.evento = () => { throw new Error('ENOSPC'); }; const r = await usarCartao(s, { cartao: `guardado:${estilo.id}`, videos: [b] }); s.app.orquestrador.evento = evento;
  assert.deepEqual(r.corpo.aplicados, []); assert.match(r.corpo.pulados[0].motivo, /Não consegui usar o estilo/); assert.equal(fs.existsSync(path.join(s.dados, 'ultimas-escolhas.json')), false); assert.equal((await (await fetch(`${s.base}/api/estilos`)).json()).estilos[0].usos, 0);
});

test('galeria: guardado conta o uso; esconder muda o rev e some da lista', async t => {
  const s = await subir(t), { id } = pronto(s.app, s.dados), outro = pronto(s.app, s.dados, { id: 'outro', etapa: 'escolhas-edicao' }).id, lista = async () => (await (await fetch(`${s.base}/api/galeria`)).json()).cartoes;
  const antes = (await s.estado()).galeria.rev; assert.deepEqual((await lista()).map(c => c.id), [`video:${id}`]);
  assert.equal((await s.post('/api/galeria/esconder', { cartao: `video:${id}` })).status, 200); assert.deepEqual(await lista(), []); assert.notEqual((await s.estado()).galeria.rev, antes); assert.equal((await s.post('/api/galeria/esconder', { cartao: 'video:nada' })).status, 404);
  const estilo = await (await s.post(`/api/videos/${id}/salvar-estilo`, { nome: 'Meu jeito' })).json(), cartao = `guardado:${estilo.id}`; assert.deepEqual((await lista()).map(c => c.id), [cartao]);
  assert.deepEqual((await usarCartao(s, { cartao, videos: [outro] })).corpo, { aplicados: [outro], pulados: [] }); const e = await s.estado(); assert.deepEqual(e.videos.find(v => v.id === outro).estiloUsado, { id: estilo.id, nome: 'Meu jeito' });
  assert.equal((await (await fetch(`${s.base}/api/estilos`)).json()).estilos[0].usos, 1); await s.app.orquestrador.esperarOcioso();
});

test('galeria: a imagem do vídeo continua depois que o MP4 saiu da pasta', async t => {
  const s = await subir(t), { id, pasta } = pronto(s.app, s.dados); fs.writeFileSync(path.join(pasta, 'edit', 'miniatura.jpg'), 'jpg'); fs.rmSync(path.join(pasta, 'edit', 'final.mp4'));
  const [c] = (await (await fetch(`${s.base}/api/galeria`)).json()).cartoes, r = await fetch(s.base + c.imagem); assert.equal(r.status, 200); assert.equal(await r.text(), 'jpg');
});

test('estilo de referência: por link e por arquivo, com a sala de Edição mostrando o trabalho', { skip: semFFmpeg }, async t => {
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'ofc-ref-')), mp4 = path.join(pasta, 'v.mp4');
  spawnSync('ffmpeg', ['-y', '-v', 'error', '-f', 'lavfi', '-i', 'testsrc=size=180x320:rate=10', '-t', '1', '-pix_fmt', 'yuv420p', mp4]);
  process.env.OFC_TEST_MP4 = mp4; t.after(() => { delete process.env.OFC_TEST_MP4; });
  const { base, post, dados, app, ate } = await subir(t, { env: { OFC_YTDLP_COMMAND: process.execPath, OFC_YTDLP_PREFIX_ARGS: JSON.stringify([path.resolve('tests/fixtures/ytdlp-falso.mjs')]) } });
  const formato = path.join(dados, 'skills', 'reels-de-negocio'); fs.mkdirSync(formato, { recursive: true }); for (const n of ['SKILL.md', 'formato.md']) fs.writeFileSync(path.join(formato, n), 'x');
  assert.equal((await post('/api/estilos/link', { link: 'https://instagram.com/fulano' })).status, 400);
  assert.equal((await post('/api/estilos/link', { link: 'https://www.instagram.com/reel/ABC/' })).status, 200);
  assert.equal(naTela(await (await fetch(`${base}/api/estado`)).json(), 'edicao').texto, 'Estudando um estilo de edição');
  await ate(e => e.estilos.total === 1);
  assert.equal((await post('/api/estilos/arquivo', fs.readFileSync(mp4), { 'content-type': 'video/mp4', 'x-nome-arquivo': 'refer%C3%AAncia.mp4' })).status, 200);
  assert.equal((await post('/api/estilos/arquivo', new Uint8Array(3), { 'content-type': 'video/mp4', 'x-nome-arquivo': 'x.exe' })).status, 400);
  await ate(e => e.estilos.total === 2); await app.estilista.esperarOcioso();
  const { estilos, pedidos } = await (await fetch(`${base}/api/estilos`)).json(); assert.equal(pedidos.length, 0); assert.deepEqual(estilos.map(s => s.nome), ['Cortes secos 2', 'Cortes secos']); assert.equal(estilos[1].regras, 'Corte a cada 2 segundos\nLegenda com 2 palavras por vez');
  assert.equal((await fetch(`${base}/api/estilos/${estilos[0].id}/miniatura.jpg`)).headers.get('content-type'), 'image/jpeg');
  assert.deepEqual(fs.readdirSync(path.join(dados, 'maquina', 'estilos-visuais')).length, 2);
});

test('editar de novo pela página: ajuste continua do projeto, outro jeito volta pra escolha do formato', async t => {
  const { post, dados, app, estado } = await subir(t); const { id, pasta } = pronto(app, dados); fs.writeFileSync(path.join(pasta, 'bruto.mp4'), 'x'); fs.writeFileSync(path.join(pasta, 'edit', 'resumo.md'), 'Tema');
  assert.equal((await post(`/api/videos/${id}/editar-de-novo`, { modo: 'ajuste', texto: '' })).status, 409);
  let r = await post(`/api/videos/${id}/editar-de-novo`, { modo: 'ajuste', texto: 'legenda maior' }); assert.equal(r.status, 200); await app.orquestrador.esperarOcioso();
  let e = await estado(); assert.equal(e.videos.length, 2); assert.equal(e.videos.find(v => v.id === id).etapa, 'aprovacao-video'); const guardado = e.videos.find(v => v.id !== id); assert.ok(guardado.exportadoEm); assert.equal(guardado.tema, 'Vídeo');
  // Ainda não aprovado: tentar de outro jeito manda a tentativa atual pra Cancelados.
  r = await post(`/api/videos/${id}/editar-de-novo`, { modo: 'refazer' }); assert.equal(r.status, 200); const nova = await r.json(); await app.orquestrador.esperarOcioso();
  e = await estado(); assert.equal(e.videos.find(v => v.id === id).etapa, 'cancelado'); assert.equal(e.videos.find(v => v.id === nova.id).etapa, 'escolhas-edicao'); assert.equal(nova.tema, 'Vídeo (versão 3)');
});

test('/api/estado: tempo de cada vídeo e os números da Edição', { timeout: 20000 }, async t => {
  let soltar = null; const s = await subir(t, { runners: { edicao: async ({ comando }) => { if (comando === 'ESCOLHAS_PRONTAS') await new Promise(r => { soltar = r; }); return { estado: {}, sessao: 'S' }; }, previa: async ({ pastaVideo }) => fs.writeFileSync(path.join(pastaVideo, 'edit', 'previa.mp4'), 'v') } });
  assert.deepEqual((await s.estado()).edicao, { noMes: 0, porVideoMs: null, naFila: 0, medidas: 0 });
  const { store, cronometro } = s.app.orquestrador;
  for (const id of ['a', 'b']) {
    fs.mkdirSync(path.join(store.pasta(id), 'edit'), { recursive: true }); fs.writeFileSync(path.join(store.pasta(id), 'edit', 'painel-contexto.json'), JSON.stringify({ videos: [{ duracao: 60 }] }));
    store.salvar({ ...criarFicha({ id, porta: 'bruto', bruto: 'bruto.mp4' }), etapa: 'escolhas-edicao' });
  }
  cronometro.agora = () => 0; cronometro.comecar('velho', 'edicao'); cronometro.agora = () => 600e3; cronometro.terminar('velho', { gravacaoSeg: 60 });
  for (const id of ['a', 'b']) s.app.orquestrador.evento(id, { tipo: 'escolhas-prontas' });
  let e = await s.ate(() => soltar && true); const de = (e, id) => e.videos.find(v => v.id === id);
  e = await s.estado(); const [fazendo, espera] = de(e, 'a').naFila ? ['b', 'a'] : ['a', 'b'];
  assert.deepEqual(de(e, fazendo).tempo, { texto: 'Faltam uns 10 min' }); assert.equal(de(e, espera).tempo, null);
  assert.deepEqual(e.edicao, { noMes: 0, porVideoMs: 600e3, naFila: 1, medidas: 1 });
  const um = soltar; um(); await s.ate(() => soltar !== um); soltar(); e = await s.ate(e => e.videos.every(v => v.etapa === 'aprovacao-video' && !v.trabalhando));
  assert.deepEqual([e.edicao.naFila, e.edicao.medidas, ...e.videos.map(v => v.tempo)], [0, 3, null, null]);
});

test('/api/estado: diz quantos estilos, pedidos de ideias e ideias deram errado', async t => {
  const { estado, app } = await subir(t), ver = async () => { const e = await estado(); return [e.estilos.comErro, e.estilosDeCarrossel.comErro, e.ideias.erros, e.ideias.ideiasComErro]; }, nada = { pesquisa: 0, roteiro: 0 };
  assert.deepEqual(await ver(), [0, 0, nada, nada]);
  for (const erro of ['a', 'b']) { const p = app.estilista.banco.criarPedido({ link: `https://youtu.be/${erro}` }); app.estilista.banco.mudarPedido(p.id, { estado: 'erro', erro }); }
  app.desenhista.banco.novo({ nome: 'Quebrou', versao: null, rascunho: { versao: 1, estado: 'erro', erro: 'c' } }); app.desenhista.banco.novo({ nome: 'Pra ver', versao: null, rascunho: { versao: 1, estado: 'pra-ver', erro: null } });
  const { banco } = app.pesquisador; banco.salvarPastas([{ nome: 'Vendas' }]); for (const texto of ['ia', 'vendas']) banco.mudarPedido(banco.criarPedido({ tipo: 'ideias', texto }).id, { estado: 'erro', erro: 'Sem internet' });
  // One in a folder, one written from a model and one refused, all three with the script that failed.
  const p = banco.criarPedido({ tipo: 'ideias' }), erro = { trabalho: 'roteiro', mensagem: 'x' }; banco.entregar(p.id, [{ titulo: 'A', pastaId: 'pasta', vista: true, erro }, { titulo: 'B', pastaId: null, vista: true, erro }, { titulo: 'C', pastaId: 'pasta', vista: true, status: 'recusada', erro }]);
  assert.deepEqual(await ver(), [2, 1, { pesquisa: 2, roteiro: 0 }, { pesquisa: 1, roteiro: 1 }]);
  const e = await estado(); assert.deepEqual(contarPorSala(itensEsperando(e)), { pesquisa: 3, roteiro: 1, edicao: 4, postagem: 0, analise: 0 });
});

test('a página já sai do servidor no modo escolhido, pra não piscar', async t => {
  const { base, post, estado } = await subir(t), corpo = async (p = '/') => (await (await fetch(base + p)).text()).match(/<body[^>]*>/)[0];
  assert.equal(await corpo(), '<body class="carregando">'); assert.equal((await estado()).inicio.tema, 'escuro');
  assert.equal((await post('/api/tema', { tema: 'claro' })).status, 200);
  assert.equal(await corpo(), '<body class="claro carregando">'); assert.equal(await corpo('/oficina.html'), '<body class="claro carregando">'); assert.equal((await estado()).inicio.tema, 'claro');
  assert.equal((await post('/api/tema', { tema: 'azul' })).status, 400); assert.equal(await corpo(), '<body class="claro carregando">');
  const r = await fetch(base); assert.equal(r.headers.get('cache-control'), 'no-store', 'voltar pra página não traz o modo de antes'); assert.match(r.headers.get('content-type'), /text\/html/);
  const html = await r.text(); assert.equal(html, fs.readFileSync('dist/oficina.html', 'utf8').replace('<body class="', '<body class="claro '), 'e nada mais muda nela');
});

test('gravar também não chama o Claude e a Análise e a Edição leem o roteiro dele', { timeout: 30000 }, async t => {
  const rot = gancho => ({ titulo: gancho, gancho, desenvolvimento: ['a'], cta: '', duracaoSegundos: 30 }), lidos = [], roteiros = [{ angulo: 'historia', roteiro: rot('um') }, { angulo: 'erro', roteiro: rot('dois') }];
  const { post, app, dados } = await subir(t, { runners: { roteiro: async () => { lidos.push('roteiro'); return { roteiros, roteiro: null }; }, analise: async ({ ficha }) => { lidos.push(`análise ${ficha.roteiro.gancho}`); return { adiar: true, motivo: 'SEM_CHAVE' }; },
    edicao: async ({ pastaVideo }) => { lidos.push(`edição ${/## Gancho\n(.*)/.exec(fs.readFileSync(path.join(pastaVideo, 'roteiro.md'), 'utf8'))[1]}`); return { estado: { etapa: 'aguardando-escolhas' }, sessao: 'S' }; } } });
  const { store } = app.caixa, f = criarFicha({ id: 'v', porta: 'ideia', tema: 'Cobrar', pular: ['pesquisa'] }); fs.mkdirSync(store.pasta('v')); store.salvar({ ...f, etapa: 'concluido', roteiros, roteiro: rot('um'), angulo: 'historia' });
  const s = await (await post('/api/videos/v/gravar-tambem', { angulo: 'erro' })).json(); await app.orquestrador.esperarOcioso(); assert.deepEqual([s.etapa, s.tema, s.pular, lidos], ['aguardando-gravacao', 'Cobrar (erro comum)', [], []]);
  assert.equal((await enviarBruto(post, s.id, 'a.mp4')).status, 200); await app.orquestrador.esperarOcioso(); store.salvar({ ...store.carregar(s.id), etapa: 'analise', analise: { proxima: '48h', leituras: [] } }); app.orquestrador.acordar(); await app.orquestrador.esperarOcioso();
  assert.deepEqual(lidos, ['edição dois', 'análise dois']); assert.ok(!fs.existsSync(path.join(dados, 'videos', 'v', 'roteiro.md')));
  const r = await post('/api/videos/v/gravar-tambem', { angulo: 'historia' }); assert.equal(r.status, 409); assert.match((await r.json()).erro, /já é o roteiro/);
});

test('estratégia do mês: o convite no estado, o plano do chefe pela rota e a sala que passa a ler ele', { timeout: 30000 }, async t => {
  const log = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'esc-log-')), 'log'); process.env.OFC_TEST_LOG = log; t.after(() => { delete process.env.OFC_TEST_LOG; });
  const { base, post, estado, ate, dados, app } = await subir(t, { agora: () => new Date(2027, 0, 5, 12) }), ver = async () => (await fetch(base + '/api/estrategia')).json(); assert.equal((await estado()).estrategia.convite, null);
  fs.writeFileSync(path.join(dados, 'inicio.json'), JSON.stringify({ guiaVistoEm: '2026-11-20T10:00:00.000Z' })); let e = await estado(); assert.deepEqual({ ...e.estrategia, rev: 0 }, { rev: 0, mes: '2027-01', convite: '2027-01', pronta: false, erro: false, pensando: false }); assert.equal(itensEsperando(e).at(-1).falta, 'Escolher do que falar');
  assert.equal((await post('/api/estrategia/pedir', { texto: 'Quero falar de WhatsApp' })).status, 200); e = await ate(x => x.estrategia.pronta); assert.equal(e.estrategia.convite, null); const { pedido } = await ver(); assert.ok(pedido.plano.foco && pedido.plano.assuntos.length === 3);
  assert.equal((await post('/api/estrategia/aprovar', { id: pedido.id })).status, 200); assert.equal((await post('/api/estrategia/aprovar')).status, 409); assert.equal((await fetch(base + '/api/estrategia/2027-01')).status, 404); assert.equal((await fetch(base + '/api/estrategia/aprovar', { method: 'POST' })).status, 403);
  await post('/api/ideia', { tema: 'Cobrar', pularPesquisa: true }); await ate(x => x.videos[0]?.etapa === 'aprovacao-roteiro'); const pedidos = fs.readFileSync(log, 'utf8').trim().split('\n').map(l => JSON.parse(l).entrada); assert.equal(pedidos.length, 2); assert.ok(pedidos[1].includes(`Foco: ${pedido.plano.foco}`)); assert.doesNotMatch(pedidos[1], /Quero falar de WhatsApp/); assert.ok(app.estrategista);
});

test('fechar() com o chefe pensando não marca erro, e ele continua na próxima abertura', { timeout: 20000 }, async t => {
  const { post, app, dados } = await subir(t, { runners: { estrategia: ({ signal }) => new Promise((_, no) => signal.addEventListener('abort', () => no(signal.reason))) } }); await post('/api/estrategia/pedir', { texto: 'vendas' }); await app.fechar();
  const { pedido } = JSON.parse(fs.readFileSync(path.join(dados, 'cerebro', 'estrategia.json'), 'utf8')); assert.deepEqual([pedido.estado, pedido.erro], ['fila', null]);
  const outra = criarServidor({ config: loadConfig({ OFC_DATA: dados }), checagem: () => ({ ok: true, mensagem: null, itens: [] }), intervaloCaixa: 0, relogio: false, runners: { estrategia: async () => ({ foco: 'F', mais: [], menos: [], assuntos: ['a', 'b', 'c'] }) } }); t.after(() => outra.estrategista.pararTudo());
  assert.equal(outra.estrategista.resumo().pensando, true); outra.iniciar(); await outra.estrategista.esperarOcioso(); assert.equal(outra.estrategista.resumo().pronta, true);
});

// ---------- A data de cada conteúdo ----------
const emDias = (d, h = 18) => { const x = new Date(); return new Date(x.getFullYear(), x.getMonth(), x.getDate() + d, h).toISOString(); };
const lerCorpo = async r => ({ status: r.status, ...(await r.json()) });
// Um post já agendado no falso; `redes`: um post por item, cada um com as suas contas.
async function agendadoNoFalso(t, { redes = [[TT]], quando = emDias(2), opcoes } = {}) {
  const pfm = await comPostForMe(t), s = await subir(t, opcoes), store = s.app.orquestrador.store, id = 'agendado', contas = {}; await conectarPostForMe(s.post);
  for (const [i, lista] of redes.entries()) {
    await fetch(`${pfm.base}/v1/social-posts`, { method: 'POST', headers: { authorization: `Bearer ${CHAVE_PFM}` }, body: JSON.stringify({ caption: 'Oi', social_accounts: lista.map(c => c.id), media: [{ url: 'http://x/1' }], scheduled_at: quando, external_id: `${id}:${i + 1}`, platform_configurations: Object.fromEntries(lista.map(c => [c.plataforma, c === TT ? { is_draft: true } : { title: 'T' }])) }) });
    for (const c of lista) contas[c.id] = { plataforma: c.plataforma, usuario: c.usuario, status: 'esperando', postId: `sp_${i + 1}`, idNaRede: null, link: null, erro: null };
  }
  fs.mkdirSync(store.pasta(id)); store.salvar({ ...criarFicha({ id, porta: 'bruto', bruto: 'b.mp4', tema: 'T' }), etapa: 'agendado', postagem: { legenda: 'Oi', hashtags: [], horario: quando }, publicacao: { pedido: { contas: redes.flat(), quando }, tentativas: redes.length, postIds: redes.map((_, i) => `sp_${i + 1}`), contas, pendentes: [], publicadoEm: null, erro: null } });
  const semResultados = ({ caminho }) => (caminho.includes('results') ? { status: 200, corpo: { data: [] } } : undefined);
  const mudar = async em => lerCorpo(await s.post(`/api/videos/${id}/data`, { em })), ficha = () => store.carregar(id), datas = () => pfm.posts.map(p => p.scheduled_at);
  return { ...s, pfm, store, id, quando, semResultados, mudar, ficha, datas, puts: () => pfm.chamadas.filter(c => c.metodo === 'PUT').length };
}

test('POST data: marca, muda e tira o dia de quem não está agendado; data inválida é 400', async t => {
  const { post, app } = await subir(t), store = app.orquestrador.store, u = '/api/videos/v/data', em = emDias(3); fs.mkdirSync(store.pasta('v')); store.salvar({ ...criarFicha({ id: 'v', porta: 'ideia', tema: 'T' }), etapa: 'aguardando-gravacao' });
  const r = await lerCorpo(await post(u, { em })); assert.deepEqual([r.status, r.dataPlanejada, r.etapa], [200, em, 'aguardando-gravacao']);
  for (const ruim of ['amanhã', '2030-01-01', 5, undefined]) { const x = await lerCorpo(await post(u, { em: ruim })); assert.equal(x.status, 400, String(ruim)); assert.equal(x.erro, 'Escolha o dia e a hora.'); }
  const ontem = await lerCorpo(await post(u, { em: emDias(-1) })); assert.equal(ontem.status, 400); assert.match(ontem.erro, /de hoje em diante/); assert.equal(store.carregar('v').dataPlanejada, em);
  assert.equal((await lerCorpo(await post(u, { em: null }))).dataPlanejada, null); assert.equal((await post('/api/videos/nada/data', { em })).status, 404);
  store.salvar({ ...store.carregar('v'), etapa: 'concluido' }); const saiu = await lerCorpo(await post(u, { em })); assert.deepEqual([saiu.status, saiu.erro], [409, 'Esse post já saiu.']);
  assert.equal((await post('/api/videos/v/evento', { tipo: 'mudou-data', em })).status, 400, 'só por esta rota'); assert.equal((await post('/api/videos/v/evento', { tipo: 'remarcou', em })).status, 400);
});

test('mudar o dia com a sala trabalhando: vale na hora, e o trabalho que termina não apaga', { timeout: 20000 }, async t => {
  let soltar; const espera = new Promise(r => { soltar = r; }), roteiro = async () => { await espera; return { roteiros: [{ angulo: null, roteiro: { gancho: 'g', desenvolvimento: ['a'], cta: 'c' } }] }; };
  const { post, app, estado } = await subir(t, { runners: { roteiro } }), r = await lerCorpo(await post('/api/ideia', { tema: 'Cobrar', pularPesquisa: true, dataPlanejada: emDias(1) })); assert.equal(r.dataPlanejada, emDias(1));
  assert.equal((await estado()).videos[0].trabalhando, true); assert.equal((await lerCorpo(await post(`/api/videos/${r.id}/data`, { em: emDias(4) }))).dataPlanejada, emDias(4)); assert.equal((await estado()).videos[0].trabalhando, true);
  soltar(); await app.orquestrador.esperarOcioso(); const v = (await estado()).videos[0]; assert.deepEqual([v.etapa, v.dataPlanejada], ['aprovacao-roteiro', emDias(4)]);
});

test('criar já com data: ideia e gravação; inválida é 400 na ideia e não perde a gravação', { timeout: 20000 }, async t => {
  const { post, estado } = await subir(t); assert.equal((await post('/api/ideia', { tema: 'X', dataPlanejada: 'ontem' })).status, 400); assert.equal((await estado()).videos.length, 0);
  const mandar = (nome, data) => post('/api/upload', new Uint8Array([1]), { 'x-nome-arquivo': nome, 'content-type': 'application/octet-stream', ...(data && { 'x-data-planejada': data }) }); for (const [n, d] of [['a.mp4', emDias(2)], ['b.mp4', 'xx'], ['c.mp4', emDias(-3)], ['d.mp4', null]]) assert.equal((await mandar(n, d)).status, 200);
  const por = Object.fromEntries((await estado()).videos.map(v => [v.tema, v.dataPlanejada])); assert.deepEqual(por, { a: emDias(2), b: null, c: null, d: null });
});

test('agendado: a data muda no serviço primeiro, com tudo que o post tinha, e só depois na ficha', async t => {
  const s = await agendadoNoFalso(t), novo = emDias(6, 9), r = await s.mudar(novo); assert.equal(r.status, 200); assert.equal(r.publicacao.pedido.quando, novo); assert.equal(r.etapa, 'agendado');
  assert.deepEqual(s.datas(), [novo]); assert.deepEqual(s.pfm.posts[0].platform_configurations, { tiktok: { is_draft: true } }); assert.equal(s.pfm.posts[0].external_id, 'agendado:1'); assert.deepEqual(s.pfm.publicadosNaHora, []); assert.equal('conferirData' in s.ficha().publicacao, false);
  const tirar = await s.mudar(null); assert.deepEqual([tirar.status, tirar.erro], [409, 'Cancele o agendamento primeiro.']); assert.equal(s.puts(), 1);
  const c = await lerCorpo(await s.post(`/api/videos/${s.id}/cancelar`)); assert.deepEqual([c.etapa, c.dataPlanejada], ['aprovacao-pacote', novo]);
});

test('agendado: a menos de 2 minutos, numa ponta ou na outra, nada é mandado', async t => {
  const s = await agendadoNoFalso(t), perto = new Date(Date.now() + 90_000).toISOString(), r = await s.mudar(perto); assert.equal(r.status, 409); assert.match(r.erro, /daqui pra frente/);
  const f = s.ficha(); f.publicacao.pedido.quando = perto; s.store.salvar(f); const x = await s.mudar(emDias(5)); assert.deepEqual([x.status, x.erro], [409, 'Esse post já está sendo publicado.']);
  assert.equal(s.puts(), 0); assert.deepEqual(s.datas(), [s.quando]); assert.equal('conferirData' in s.ficha().publicacao, false);
});

test('agendado: o serviço recusa, ou está sem internet: a data continua a mesma nos dois', async t => {
  const s = await agendadoNoFalso(t); s.pfm.defeito = ({ metodo }) => (metodo === 'PUT' ? { status: 400, corpo: { error: ['nada feito'] } } : undefined);
  const r = await s.mudar(emDias(5)); assert.deepEqual([r.status, r.erro], [409, 'nada feito']); assert.equal(s.ficha().publicacao.pedido.quando, s.quando); assert.deepEqual(s.datas(), [s.quando]);
  s.pfm.defeito = () => 'cai'; const semRede = await s.mudar(emDias(5)); assert.deepEqual([semRede.status, semRede.erro], [502, 'Não consegui falar com o Post for Me.']); assert.equal(s.ficha().publicacao.pedido.quando, s.quando);
  s.pfm.defeito = null; assert.equal((await s.mudar(emDias(5))).status, 200); assert.deepEqual([s.ficha().publicacao.pedido.quando, s.datas()[0]], [emDias(5), emDias(5)]);
});

test('agendado: a internet caiu no meio e ninguém sabe: a volta seguinte do relógio acerta a ficha', async t => {
  let daqui = 0; const s = await agendadoNoFalso(t, { opcoes: { relogio: { agora: () => new Date(Date.now() + daqui), intervaloMs: 1e9 } } }), novo = emDias(5), so = s.app.orquestrador; let caiu = false; s.pfm.defeito = ({ metodo }) => { if (metodo === 'PUT') { caiu = true; return 'faz-e-cai'; } return caiu ? 'cai' : undefined; };
  const r = await s.mudar(novo); assert.equal(r.status, 502); assert.match(r.erro, /Não consegui confirmar/); assert.deepEqual([s.ficha().publicacao.pedido.quando, s.ficha().publicacao.conferirData], [s.quando, s.ficha().publicacao.conferirData]); assert.ok(s.ficha().publicacao.conferirData > Date.now() - 5000); assert.deepEqual(s.datas(), [novo]);
  await s.app.relogio.volta(); assert.equal(s.ficha().publicacao.pedido.quando, s.quando, 'ainda sem internet'); s.pfm.defeito = s.semResultados;
  await s.app.relogio.volta(); assert.equal(s.ficha().publicacao.pedido.quando, novo); assert.ok(s.ficha().publicacao.conferirData, 'cedo demais: o que foi mandado ainda pode chegar'); daqui = 3 * 60_000;
  await s.app.relogio.volta(); assert.equal('conferirData' in s.ficha().publicacao, false); assert.equal(so.ocupado(s.id), false); assert.equal(s.ficha().etapa, 'agendado');
});

test('agendado: a Oficina fechou no meio da troca: a próxima abertura acerta', async t => {
  const s = await agendadoNoFalso(t), novo = emDias(5); s.app.orquestrador.evento(s.id, { tipo: 'remarcou', em: s.quando, conferir: 1 }); s.pfm.mudarPost('sp_1', { scheduled_at: novo }); // sent, and never written down
  s.pfm.defeito = ({ caminho }) => (caminho.includes('results') ? { status: 200, corpo: { data: [] } } : undefined); await s.app.relogio.volta(); assert.equal(s.ficha().publicacao.pedido.quando, novo);
});

test('cancelar com a data por conferir pergunta ao serviço antes: o que está saindo agora não é cancelado', async t => {
  const s = await agendadoNoFalso(t); s.app.orquestrador.evento(s.id, { tipo: 'remarcou', em: s.quando, conferir: 1 }); s.pfm.mudarPost('sp_1', { scheduled_at: new Date(Date.now() + 60_000).toISOString() });
  const r = await lerCorpo(await s.post(`/api/videos/${s.id}/cancelar`)); assert.deepEqual([r.status, r.erro], [409, NAO_CANCELA]); assert.equal(s.pfm.chamadas.some(c => c.metodo === 'DELETE'), false);
});

test('vários posts: um falha, e os que mudaram voltam pra data antiga', async t => {
  const s = await agendadoNoFalso(t, { redes: [[TT], [YT]] }); s.pfm.defeito = ({ metodo, caminho }) => (metodo === 'PUT' && caminho.endsWith('sp_2') ? { status: 400, corpo: { error: ['YouTube não deixa'] } } : undefined);
  const r = await s.mudar(emDias(5)); assert.deepEqual([r.status, r.erro], [409, 'YouTube não deixa']); assert.deepEqual(s.datas(), [s.quando, s.quando]); assert.equal(s.puts(), 3); assert.equal(s.ficha().publicacao.pedido.quando, s.quando); assert.deepEqual(s.pfm.publicadosNaHora, []);
  s.pfm.defeito = null; assert.equal((await s.mudar(emDias(5))).status, 200); assert.deepEqual(s.datas(), [emDias(5), emDias(5)]);
});

test('vários posts: um falha e o outro não volta: a mensagem diz cada rede com a sua data, e a ficha fica com a mais cedo', async t => {
  const s = await agendadoNoFalso(t, { redes: [[TT], [YT]] }), novo = emDias(1); let n = 0; s.pfm.defeito = ({ metodo, caminho }) => (metodo === 'PUT' && (caminho.endsWith('sp_2') || ++n > 1) ? { status: 400, corpo: { error: ['não'] } } : undefined);
  const r = await s.mudar(novo), dia = iso => new Date(iso).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' }); assert.equal(r.status, 409);
  assert.match(r.erro, new RegExp(`TikTok · @teste: [^;]*${dia(novo)}.*YouTube · Teste: [^;]*${dia(s.quando)}`)); assert.deepEqual(s.datas(), [novo, s.quando]); assert.deepEqual([s.ficha().publicacao.pedido.quando, !!s.ficha().publicacao.conferirData], [novo, true]); assert.deepEqual(Object.values(s.ficha().publicacao.contas).map(c => c.quando), [novo, s.quando], 'e a ficha guarda a de cada rede');
  s.pfm.defeito = null; assert.equal((await s.mudar(emDias(4))).status, 200); assert.deepEqual(s.datas(), [emDias(4), emDias(4)]); assert.ok(Object.values(s.ficha().publicacao.contas).every(c => !('quando' in c)));
});

test('enquanto a data muda no serviço, nem outro arrastar, nem cancelar, nem o relógio mexem na ficha', { timeout: 20000 }, async t => {
  const s = await agendadoNoFalso(t); let soltar; const antes = globalThis.fetch, espera = new Promise(r => { soltar = r; }); let chegou; const noMeio = new Promise(r => { chegou = r; });
  globalThis.fetch = async (u, o) => { if (o?.method === 'PUT') { chegou(); await espera; } return antes(u, o); }; t.after(() => { globalThis.fetch = antes; });
  const primeira = s.mudar(emDias(5)); await noMeio; const outra = await s.mudar(emDias(6)); assert.equal(outra.status, 409); assert.match(outra.erro, /Espere terminar/);
  assert.equal((await s.post(`/api/videos/${s.id}/cancelar`)).status, 409); const lidas = s.pfm.chamadas.length; await s.app.relogio.volta(); assert.equal(s.pfm.chamadas.length, lidas); assert.equal(s.ficha().publicacao.pedido.quando, s.quando, 'só depois de o serviço confirmar');
  soltar(); assert.equal((await primeira).status, 200); assert.equal(s.ficha().publicacao.pedido.quando, emDias(5)); assert.deepEqual(s.datas(), [emDias(5)]);
});

test('fechar a Oficina com a troca no ar: ela espera, e a ficha guarda que a data precisa ser conferida', { timeout: 20000 }, async t => {
  const s = await agendadoNoFalso(t), antes = globalThis.fetch; let chegou; const noMeio = new Promise(r => { chegou = r; });
  globalThis.fetch = async (u, o) => { if (o?.method !== 'PUT') return antes(u, o); await antes(u, o); chegou(); return new Promise((_, no) => o.signal.addEventListener('abort', () => no(o.signal.reason))); }; t.after(() => { globalThis.fetch = antes; }); // it changed over there, and the answer never came
  const troca = s.mudar(emDias(5)).catch(() => {}); await noMeio; await s.app.fechar(); await troca; const f = s.ficha(); assert.deepEqual([f.etapa, f.erro, f.publicacao.pedido.quando, !!f.publicacao.conferirData], ['agendado', null, s.quando, true]); assert.deepEqual(s.datas(), [emDias(5)]);
});

test('vários posts: o que ninguém sabe também entra no "Ficou assim", e o relógio não esconde datas diferentes', async t => {
  let daqui = 0; const s = await agendadoNoFalso(t, { redes: [[TT], [YT]], opcoes: { relogio: { agora: () => new Date(Date.now() + daqui), intervaloMs: 1e9 } } }), novo = emDias(5); let caiu = false;
  s.pfm.defeito = ({ metodo, caminho }) => { if (!caminho.endsWith('sp_2')) return undefined; if (metodo === 'PUT') { caiu = true; return 'faz-e-cai'; } return caiu ? 'cai' : undefined; };
  const r = await s.mudar(novo); assert.match(r.erro, /Ficou assim: TikTok · @teste: [^;]+; YouTube · Teste: data por confirmar/); assert.deepEqual(s.datas(), [s.quando, novo]); assert.deepEqual(Object.values(s.ficha().publicacao.contas).map(c => c.quando), [s.quando, null]);
  s.pfm.defeito = s.semResultados; daqui = 3 * 60_000; await s.app.relogio.volta(); const p = s.ficha().publicacao; assert.equal(p.pedido.quando, s.quando); assert.ok(p.conferirData, 'enquanto as redes têm datas diferentes'); assert.deepEqual(Object.values(p.contas).map(c => c.quando), [s.quando, novo]);
  s.pfm.mudarPost('sp_1', { scheduled_at: null }); await s.app.relogio.volta(); assert.ok(s.ficha().publicacao.conferirData); assert.deepEqual(Object.values(s.ficha().publicacao.contas).map(c => c.quando), [null, novo], 'uma delas sem data também é diferente');
});

test('a troca que se perdeu pode chegar depois da seguinte: a data continua por conferir mesmo dando certo', async t => {
  let daqui = 0; const s = await agendadoNoFalso(t, { opcoes: { relogio: { agora: () => new Date(Date.now() + daqui), intervaloMs: 1e9 } } }); s.pfm.defeito = ({ metodo }) => (metodo === 'PUT' ? 'cai' : undefined); assert.equal((await s.mudar(emDias(5))).status, 502);
  s.pfm.defeito = s.semResultados; assert.equal((await s.mudar(emDias(6))).status, 200); assert.ok(s.ficha().publicacao.conferirData); s.pfm.mudarPost('sp_1', { scheduled_at: emDias(5) }); // the first one lands now
  daqui = 3 * 60_000; await s.app.relogio.volta(); assert.equal(s.ficha().publicacao.pedido.quando, emDias(5)); assert.equal('conferirData' in s.ficha().publicacao, false);
});

test('agendado sem nenhum post pra mudar: recusa e não escreve nada', async t => {
  const s = await agendadoNoFalso(t); for (const mexer of [c => { c.postId = null; }, c => { c.status = 'manual'; }]) { const f = s.ficha(); mexer(f.publicacao.contas.spc_tt); s.store.salvar(f); const r = await s.mudar(emDias(5)); assert.equal(r.status, 409); assert.match(r.erro, /Não achei esse post/); assert.deepEqual(s.ficha(), f); assert.equal(s.puts(), 0); }
});

test('a conferência da data recusada pelo serviço não segura o resultado do post', async t => {
  const s = await agendadoNoFalso(t); s.app.orquestrador.evento(s.id, { tipo: 'remarcou', em: s.quando, conferir: 1 }); s.pfm.mudarPost('sp_1', { status: 'processed' }); s.pfm.defeito = ({ caminho }) => (caminho.endsWith('/sp_1') ? { status: 500 } : undefined);
  await s.app.relogio.volta(); assert.equal(s.ficha().etapa, 'aguardando-numeros');
});

// ---------- O envio que foi feito e não foi anotado ----------
// Answer lost on the first send, back to the approval; then `mudar(ficha)` and the new approval. Never two posts alive. The search in the background
// (tests/envios.test.mjs) is off here: this is what the sending does by itself.
async function envioPerdido(t, { quando = emDias(2), contas = [TT] } = {}) {
  const pfm = await comPostForMe(t), s = await ateAprovacaoDoPostComPfm(t), { orquestrador } = s.app, ev = async (tipo, mais) => { const r = await lerCorpo(await s.post(`/api/videos/${s.id}/evento`, { tipo, ...mais })); assert.equal(r.status, 200, r.erro); await orquestrador.esperarOcioso(); return orquestrador.store.carregar(s.id); };
  pfm.defeito = ({ metodo, caminho }) => (metodo === 'POST' && caminho === '/v1/social-posts' ? 'faz-e-cai' : undefined); const f = await ev('aprovou', { publicar: { contas, quando } }); assert.ok(f.erro); pfm.defeito = null; assert.equal(pfm.vivos().length, 1); orquestrador.aoSobrarEnvio = null;
  return { ...s, pfm, ev, quando, voltar: () => ev('voltar-pra-aprovacao'), aprovar: (quando, contas = [TT]) => ev('aprovou', { publicar: { contas, quando } }), ficha: () => orquestrador.store.carregar(s.id), apagou: () => pfm.chamadas.filter(c => c.metodo === 'DELETE').length };
}
const deGrupo = p => [p.id, p.scheduled_at ?? null];

test('envio perdido e aprovado pra outro dia: o de antes é apagado e fica um só, no dia novo', { timeout: 30000 }, async t => {
  const s = await envioPerdido(t); await s.voltar(); const f = await s.aprovar(emDias(6)); assert.equal(f.etapa, 'agendado'); assert.deepEqual(s.pfm.vivos().map(deGrupo), [['sp_2', emDias(6)]]); assert.equal(f.publicacao.contas.spc_tt.postId, 'sp_2'); assert.equal(f.publicacao.pedido.quando, emDias(6)); assert.deepEqual(s.pfm.publicadosNaHora, []);
});
test('envio perdido e "Publicar agora", outra legenda ou outras redes: também fica um só, o de agora', { timeout: 60000 }, async t => {
  await t.test('publicar agora', async t => { const s = await envioPerdido(t); await s.voltar(); await s.aprovar(null); assert.deepEqual(s.pfm.vivos().map(deGrupo), [['sp_2', null]]); assert.deepEqual(s.pfm.publicadosNaHora, ['sp_2']); });
  await t.test('legenda', async t => { const s = await envioPerdido(t); await s.voltar(); const store = s.app.orquestrador.store, f = s.ficha(); f.postagem.legenda = 'Outra'; if (f.postagem.opcoes) f.postagem.opcoes[f.postagem.escolhida].legenda = 'Outra'; store.salvar(f); await s.aprovar(s.quando); assert.deepEqual(s.pfm.vivos().map(p => [p.id, p.caption.slice(0, 5)]), [['sp_2', 'Outra']]); });
  await t.test('redes', async t => { const s = await envioPerdido(t, { contas: [TT, YT] }); await s.voltar(); await s.aprovar(s.quando, [TT]); assert.deepEqual(s.pfm.vivos().map(p => [p.id, p.social_accounts]), [['sp_2', ['spc_tt']]]); });
});
test('envio perdido, de volta na aprovação e aprovado igual: é outra aprovação, e o de antes sai do caminho com o que tiver dentro', { timeout: 60000 }, async t => {
  await t.test('nada mudou', async t => { const s = await envioPerdido(t); await s.voltar(); const f = await s.aprovar(s.quando); assert.equal(f.etapa, 'agendado'); assert.deepEqual(s.pfm.vivos().map(deGrupo), [['sp_2', s.quando]]); assert.equal('envioAnterior' in f, false); assert.equal('semResposta' in f.publicacao, false); });
  await t.test('só o título', async t => { const s = await envioPerdido(t); await s.voltar(); const f = s.ficha(); f.postagem.titulo = 'Título novo'; s.app.orquestrador.store.salvar(f); await s.aprovar(s.quando); assert.deepEqual(s.pfm.vivos().map(p => [p.id, p.platform_configurations.tiktok.title]), [['sp_2', 'Título novo']]); });
  await t.test('perdeu de novo', async t => {
    const s = await envioPerdido(t); await s.voltar(); s.pfm.defeito = ({ metodo, caminho }) => (metodo === 'POST' && caminho === '/v1/social-posts' ? 'faz-e-cai' : undefined); assert.ok((await s.aprovar(emDias(6))).erro); assert.equal(s.pfm.vivos().length, 1);
    s.pfm.defeito = null; const f = await s.ev('tentar-de-novo'); assert.equal(f.etapa, 'agendado'); assert.deepEqual(s.pfm.vivos().map(p => p.scheduled_at), [emDias(6)]); assert.equal(s.pfm.vivos()[0].id, f.publicacao.contas.spc_tt.postId);
  });
  await t.test('aprovado na mão no meio', async t => { const s = await envioPerdido(t); await s.voltar(); let f = await s.ev('aprovou'); assert.equal(f.etapa, 'pronto-pra-postar'); assert.equal(f.envioAnterior.semResposta, true); s.app.orquestrador.store.salvar({ ...f, etapa: 'aprovacao-pacote' }); f = await s.aprovar(s.quando); assert.deepEqual(s.pfm.vivos().map(p => p.id), ['sp_2']); });
  await t.test('ficha que voltou antes desta versão, sem a marca', async t => { const s = await envioPerdido(t), f = await s.voltar(); delete f.envioAnterior; delete f.publicacao.semResposta; s.app.orquestrador.store.salvar(f); await s.aprovar(s.quando); assert.deepEqual(s.pfm.vivos().map(p => p.id), ['sp_2']); });
});
test('o que se sabe do envio que falhou: sem resposta, com o de antes ainda lá, ou recusado com clareza', { timeout: 60000 }, async t => {
  const pfm = await comPostForMe(t), s = await ateAprovacaoDoPostComPfm(t), { orquestrador } = s.app, ev = async (tipo, mais) => { await s.post(`/api/videos/${s.id}/evento`, { tipo, ...mais }); await orquestrador.esperarOcioso(); return orquestrador.store.carregar(s.id); };
  const falhar = async defeito => { pfm.defeito = defeito; const f = await ev('aprovou', { publicar: { contas: [TT], quando: emDias(2) } }); assert.ok(f.erro); return (await ev('voltar-pra-aprovacao')).envioAnterior.semResposta; }, criando = r => ({ metodo, caminho }) => (metodo === 'POST' && caminho === '/v1/social-posts' ? r : undefined);
  assert.equal(await falhar(criando({ status: 400, corpo: { error: ['não'] } })), false, 'recusado: não há nada lá'); assert.equal(await falhar(({ caminho }) => (caminho.includes('upload') ? 'cai' : undefined)), false, 'caiu antes de criar');
  assert.equal(await falhar(criando({ status: 504 })), true); assert.equal(await falhar(({ caminho }) => (caminho.includes('external_id') ? { status: 401 } : undefined)), true, 'a chave recusada não diz nada do que se perdeu antes');
  assert.equal(await falhar(criando({ status: 400 })), true, 'procurou e não achou, mas o que se perdeu ainda pode chegar'); { const f = orquestrador.store.carregar(s.id); f.envioAnterior.em -= 10 * 60_000; orquestrador.store.salvar(f); }
  assert.equal(await falhar(criando({ status: 400 })), false, 'procurou, não achou, e foi recusado: resolvido'); assert.equal(await falhar(criando('faz-e-cai')), true);
  assert.equal(await falhar(({ metodo }) => (metodo === 'DELETE' ? 'cai' : undefined)), true, 'não deu pra apagar: ele está lá'); assert.equal(pfm.vivos().length, 1);
  pfm.defeito = null; const f = await ev('aprovou', { publicar: { contas: [TT], quando: emDias(3) } }); assert.equal(f.etapa, 'agendado'); assert.equal('envioAnterior' in f, false); assert.equal(pfm.vivos().length, 1);
});
test('envio perdido e o mesmo pedido de novo: troca o que ficou lá, e continua um só', { timeout: 40000 }, async t => {
  const s = await envioPerdido(t); await s.ev('tentar-de-novo'); assert.equal(s.ficha().etapa, 'agendado'); assert.deepEqual(s.pfm.vivos().map(deGrupo), [['sp_2', s.quando]]); assert.equal(s.apagou(), 1); assert.deepEqual(s.pfm.dobras, []);
});
test('envio perdido que já está saindo ou saiu: aproveita, e os resultados dizem', { timeout: 40000 }, async t => {
  const s = await envioPerdido(t); s.pfm.mudarPost('sp_1', { status: 'processed' }); await s.voltar(); const f = await s.aprovar(emDias(6)); assert.equal(f.publicacao.contas.spc_tt.postId, 'sp_1'); assert.equal(s.pfm.vivos().length, 1); assert.equal(s.apagou(), 0);
});
test('envio perdido que já saiu com outras redes: cada uma fica com o que aconteceu com ela', { timeout: 60000 }, async t => {
  const JA_TINHA = 'O envio anterior já tinha saído sem esta rede.', status = f => Object.fromEntries(Object.entries(f.publicacao.contas).map(([id, c]) => [id, c.status]));
  await t.test('uma rede a mais agora: falhou, e dá pra tentar de novo só nela', async t => {
    const s = await envioPerdido(t, { quando: null }); await s.voltar(); let f = await s.aprovar(emDias(6), [TT, YT]); assert.deepEqual(status(f), { spc_tt: 'esperando', spc_yt: 'falhou' }); assert.equal(f.publicacao.contas.spc_yt.erro, JA_TINHA); assert.equal(f.publicacao.pedido.quando, null, 'saiu na hora, e não no dia pedido agora');
    await s.app.relogio.volta(); f = s.ficha(); assert.equal(f.etapa, 'aguardando-numeros'); assert.deepEqual(status(f), { spc_tt: 'publicado', spc_yt: 'falhou' }); assert.equal(s.pfm.vivos().length, 1);
    f = await s.ev('republicar', { conta: 'spc_yt' }); assert.deepEqual(status(f), { spc_tt: 'publicado', spc_yt: 'esperando' }); assert.deepEqual(s.pfm.vivos().map(p => p.social_accounts), [['spc_tt'], ['spc_yt']]);
  });
  await t.test('uma rede a menos agora: saiu mesmo assim, e fica registrada', async t => {
    const s = await envioPerdido(t, { contas: [TT, YT] }); s.pfm.mudarPost('sp_1', { status: 'processed' }); await s.voltar(); const f = await s.aprovar(emDias(6), [TT]), yt = f.publicacao.contas.spc_yt;
    assert.deepEqual(status(f), { spc_tt: 'esperando', spc_yt: 'esperando' }); assert.deepEqual([yt.plataforma, yt.usuario, yt.postId], ['youtube', 'Teste', 'sp_1']); assert.deepEqual(f.publicacao.pedido.contas.map(c => c.id), ['spc_tt', 'spc_yt']); assert.equal(f.publicacao.pedido.quando, s.quando, 'o dia que ele tinha lá');
  });
  await t.test('só redes diferentes', async t => {
    const s = await envioPerdido(t, { quando: null }); await s.voltar(); const f = await s.aprovar(null, [YT]); assert.deepEqual(status(f), { spc_yt: 'falhou', spc_tt: 'esperando' }); assert.equal(s.pfm.vivos().length, 1);
  });
  await t.test('as contas do post vêm só com o id: o nome vem da lista de contas', async t => {
    const s = await envioPerdido(t, { contas: [TT, YT], quando: null }); await s.voltar(); s.pfm.defeito = ({ metodo, caminho }) => (metodo === 'GET' && caminho.endsWith('/sp_1') ? { status: 200, corpo: { id: 'sp_1', status: 'processed', scheduled_at: null, social_accounts: ['spc_tt', 'spc_yt'] } } : undefined);
    const c = (await s.aprovar(null, [TT])).publicacao.contas.spc_yt; assert.deepEqual([c.status, c.plataforma, c.usuario], ['esperando', 'youtube', 'Teste']);
  });
});
// Another post with the same external_id, as two losses in a row could leave.
const outroIgual = (pfm, mais = {}) => fetch(`${pfm.base}/v1/social-posts`, { method: 'POST', headers: { authorization: `Bearer ${CHAVE_PFM}` }, body: JSON.stringify({ ...pfm.posts[0], ...mais }) });
test('dois envios perdidos com o mesmo nome: a regra vale pra todos, e só se cria quando não sobrou nenhum', { timeout: 60000 }, async t => {
  await t.test('os dois agendados saem do caminho', async t => { const s = await envioPerdido(t); await outroIgual(s.pfm); await s.voltar(); await s.aprovar(emDias(6)); assert.deepEqual(s.pfm.vivos().map(deGrupo), [['sp_3', emDias(6)]]); });
  await t.test('um já saiu: o agendado é apagado e nada novo é criado', async t => { const s = await envioPerdido(t); await outroIgual(s.pfm); s.pfm.mudarPost('sp_2', { status: 'processed' }); await s.voltar(); const f = await s.aprovar(emDias(6)); assert.deepEqual(s.pfm.vivos().map(p => p.id), ['sp_2']); assert.equal(f.publicacao.contas.spc_tt.postId, 'sp_2'); });
  await t.test('os dois saíram, cada um numa rede', async t => { const s = await envioPerdido(t); await outroIgual(s.pfm, { social_accounts: ['spc_yt'] }); for (const id of ['sp_1', 'sp_2']) s.pfm.mudarPost(id, { status: 'processed' }); await s.voltar(); const { contas, postIds } = (await s.aprovar(null, [TT, YT])).publicacao; assert.deepEqual([contas.spc_tt.postId, contas.spc_yt.postId, contas.spc_yt.status], ['sp_1', 'sp_2', 'esperando']); assert.deepEqual(postIds, ['sp_1', 'sp_2']); });
  await t.test('na mesma aprovação fica um só', async t => { const s = await envioPerdido(t); await outroIgual(s.pfm); await s.ev('tentar-de-novo'); assert.equal(s.pfm.vivos().length, 1); });
  await t.test('um deles saindo agora: nenhum é apagado', async t => { const s = await envioPerdido(t); await outroIgual(s.pfm, { scheduled_at: new Date(Date.now() + 60_000).toISOString() }); await s.voltar(); assert.match((await s.aprovar(emDias(6))).erro.mensagem, /está saindo agora/); assert.equal(s.apagou(), 0); });
  await t.test('o segundo não dá pra apagar: não cria', async t => { const s = await envioPerdido(t); await outroIgual(s.pfm); await s.voltar(); s.pfm.defeito = ({ metodo, caminho }) => (metodo === 'DELETE' && caminho.endsWith('sp_2') ? 'cai' : undefined); assert.match((await s.aprovar(emDias(6))).erro.mensagem, /Não consegui apagar/); assert.deepEqual(s.pfm.vivos().map(p => p.id), ['sp_2']); s.pfm.defeito = null; await s.ev('tentar-de-novo'); assert.equal(s.pfm.vivos().length, 1); assert.equal(s.pfm.vivos()[0].id, 'sp_3'); });
});
test('envio perdido e o DELETE não dá certo: erro claro e nada mais muda; depois, tenta de novo e fica um só', { timeout: 60000 }, async t => {
  for (const defeito of [{ status: 409, corpo: { message: 'cannot delete' } }, 'cai', 'faz-e-cai']) await t.test(JSON.stringify(defeito), async t => {
    const s = await envioPerdido(t); await s.voltar(); const mandados = s.pfm.posts.length; s.pfm.defeito = ({ metodo }) => (metodo === 'DELETE' ? defeito : undefined);
    const f = await s.aprovar(emDias(6)); assert.equal(f.etapa, 'publicando'); assert.match(f.erro.mensagem, /Não consegui apagar o envio anterior/); assert.equal(s.pfm.posts.length, mandados); assert.equal(s.pfm.chamadas.some(c => c.metodo === 'POST' && c.caminho.includes('upload') && s.pfm.chamadas.indexOf(c) > s.pfm.chamadas.findLastIndex(x => x.metodo === 'DELETE')), false);
    // Taken out with the answer lost: from here it is only one that is not there, and it may still be arriving. A while later it goes.
    s.pfm.defeito = null; if (defeito === 'faz-e-cai') { assert.match((await s.ev('tentar-de-novo')).erro.mensagem, /Espere uns 3 minutos/); const g = s.ficha(); g.envioAnterior.em -= 3 * MINUTO; s.app.orquestrador.store.salvar(g); }
    await s.ev('tentar-de-novo'); assert.deepEqual(s.pfm.vivos().map(deGrupo), [['sp_2', emDias(6)]]);
  });
});
test('envio perdido, apagado lá por fora: cria o novo', { timeout: 30000 }, async t => {
  const s = await envioPerdido(t); await s.voltar(); s.pfm.defeito = ({ metodo }) => (metodo === 'DELETE' ? { status: 404 } : undefined); await s.aprovar(emDias(6)); assert.equal(s.ficha().publicacao.contas.spc_tt.postId, 'sp_2');
});
test('envio perdido com a hora de antes chegando: não apaga nem manda outro por cima', { timeout: 30000 }, async t => {
  const s = await envioPerdido(t); await s.voltar(); s.pfm.mudarPost('sp_1', { scheduled_at: new Date(Date.now() + 60_000).toISOString() }); const f = await s.aprovar(emDias(6)); assert.match(f.erro.mensagem, /está saindo agora/); assert.equal(s.apagou(), 0); assert.equal(s.pfm.vivos().length, 1);
  s.pfm.mudarPost('sp_1', { status: 'processed' }); await s.ev('tentar-de-novo'); assert.equal(s.ficha().publicacao.contas.spc_tt.postId, 'sp_1'); assert.equal(s.pfm.vivos().length, 1);
});

// ---------- A hora marcada que passou antes do envio ----------
// An approved schedule stopped before anything was created (the upload fell), and then its hour is `atras` ms ago.
const MINUTO = 60_000, PASSOU = 'A hora marcada já passou. Volte pra aprovação e escolha outra.', subindo = ({ caminho }) => (caminho.includes('create-upload-url') ? 'cai' : undefined);
async function paradoNoEnvio(t) {
  const pfm = await comPostForMe(t), s = await ateAprovacaoDoPostComPfm(t), { orquestrador } = s.app, ficha = () => orquestrador.store.carregar(s.id), ev = async (tipo, mais) => { const r = await lerCorpo(await s.post(`/api/videos/${s.id}/evento`, { tipo, ...mais })); assert.equal(r.status, 200, r.erro); await orquestrador.esperarOcioso(); return ficha(); };
  pfm.defeito = subindo; assert.ok((await ev('aprovou', { publicar: { contas: [TT], quando: emDias(2) } })).erro); pfm.defeito = null;
  const passar = atras => { const f = ficha(); f.publicacao.pedido.quando = new Date(Date.now() - atras).toISOString(); orquestrador.store.salvar(f); return f.publicacao.pedido.quando; };
  return { ...s, pfm, ev, ficha, passar, subidas: () => pfm.chamadas.filter(c => c.caminho.includes('create-upload-url')).length };
}
test('a Oficina reaberta dias depois da hora marcada: não publica nem sobe nada, e volta pra aprovação pra escolher outra', { timeout: 40000 }, async t => {
  const s = await paradoNoEnvio(t), antes = s.subidas(), era = s.passar(2 * 86_400_000), { store } = s.app.orquestrador; await s.app.fechar(); store.salvar({ ...s.ficha(), erro: null });
  const de = await subir(t, { env: { OFC_DATA: s.dados } }); await de.app.orquestrador.esperarOcioso(); let f = s.ficha(); assert.deepEqual([f.etapa, f.erro?.mensagem], ['publicando', PASSOU]); assert.deepEqual([s.pfm.posts.length, s.subidas()], [0, antes]);
  const ev = async (tipo, mais) => { await de.post(`/api/videos/${s.id}/evento`, { tipo, ...mais }); await de.app.orquestrador.esperarOcioso(); return s.ficha(); };
  f = await ev('tentar-de-novo', { agora: true }); assert.equal(f.erro?.mensagem, PASSOU, 'no primeiro envio, só a aprovação escolhe outra hora'); assert.equal(s.pfm.posts.length, 0);
  f = await ev('voltar-pra-aprovacao'); assert.deepEqual([f.etapa, f.erro, f.dataPlanejada, f.publicacao.erro, f.envioAnterior.semResposta], ['aprovacao-pacote', null, era, 'A hora marcada já passou. Escolha outra.', false]);
  f = await ev('aprovou', { publicar: { contas: [TT], quando: emDias(3) } }); assert.equal(f.etapa, 'agendado'); assert.deepEqual(s.pfm.vivos().map(p => p.scheduled_at), [emDias(3)]); assert.deepEqual(s.pfm.publicadosNaHora, []);
});
test('até 10 minutos de atraso sai na hora; passou disso, não', { timeout: 60000 }, async t => {
  await t.test('9 minutos', async t => { const s = await paradoNoEnvio(t); s.passar(9 * MINUTO); assert.equal((await s.ev('tentar-de-novo')).etapa, 'agendado'); assert.deepEqual(s.pfm.publicadosNaHora, ['sp_1']); });
  await t.test('11 minutos', async t => { const s = await paradoNoEnvio(t), antes = s.subidas(); s.passar(11 * MINUTO); assert.equal((await s.ev('tentar-de-novo')).erro?.mensagem, PASSOU); assert.deepEqual([s.pfm.posts.length, s.subidas()], [0, antes]); });
});
test('o arquivo demora pra subir: a hora vale a de quando ele termina', { timeout: 60000 }, async t => {
  for (const [demora, sai] of [[12, true], [20, false]]) await t.test(`${demora} minutos, pra um post marcado pra daqui a 5`, async t => {
    const s = await paradoNoEnvio(t); s.passar(-5 * MINUTO); const de = Date.now(); t.mock.timers.enable({ apis: ['Date'], now: de });
    s.pfm.defeito = ({ metodo, caminho }) => { if (metodo === 'PUT' && caminho.startsWith('/upload/')) t.mock.timers.setTime(de + demora * MINUTO); };
    const f = await s.ev('tentar-de-novo'); assert.deepEqual([f.etapa, f.erro?.mensagem, s.pfm.publicadosNaHora.length, s.pfm.posts.length], sai ? ['agendado', undefined, 1, 1] : ['publicando', PASSOU, 0, 0]);
  });
});
test('a hora passou e havia um envio perdido: o que já existe é achado antes, e o que foi trocado sai do caminho', { timeout: 60000 }, async t => {
  const passar = s => { const f = s.ficha(); f.publicacao.pedido.quando = emDias(-1); s.app.orquestrador.store.salvar(f); };
  await t.test('na mesma aprovação, ele já tinha saído: é ele, sem outro e sem erro', async t => { const s = await envioPerdido(t); passar(s); s.pfm.mudarPost('sp_1', { status: 'processed' }); const f = await s.ev('tentar-de-novo'); assert.deepEqual([f.etapa, f.publicacao.contas.spc_tt.postId, s.pfm.posts.length], ['agendado', 'sp_1', 1]); });
  await t.test('depois de voltar: o de antes é apagado, e nada fica marcado sem ela saber', async t => {
    const s = await envioPerdido(t); await s.voltar(); s.pfm.defeito = ({ caminho }) => (caminho.includes('external_id') ? 'cai' : undefined); assert.ok((await s.aprovar(emDias(6))).erro); s.pfm.defeito = null; passar(s);
    assert.equal((await s.ev('tentar-de-novo')).erro?.mensagem, PASSOU); assert.deepEqual(s.pfm.vivos(), []); assert.equal((await s.voltar()).envioAnterior.semResposta, false); await s.aprovar(emDias(4)); assert.deepEqual(s.pfm.vivos().map(deGrupo), [['sp_2', emDias(4)]]);
  });
});
test('Tentar de novo numa rede, com a hora já passada: só sai com a confirmação, e na hora', { timeout: 60000 }, async t => {
  const umaFalhou = async t => {
    const pfm = await comPostForMe(t, { modo: 'falha-youtube' }), s = await ateAprovacaoDoPostComPfm(t), { orquestrador } = s.app, ficha = () => orquestrador.store.carregar(s.id), ev = async (tipo, mais) => { const r = await lerCorpo(await s.post(`/api/videos/${s.id}/evento`, { tipo, ...mais })); assert.equal(r.status, 200, r.erro); await orquestrador.esperarOcioso(); return ficha(); };
    await ev('aprovou', { publicar: { contas: [TT, YT], quando: emDias(2) } }); pfm.mudarPost('sp_1', { status: 'processed' }); await s.app.relogio.volta(); const f = ficha(), era = emDias(-1); f.publicacao.pedido.quando = era; orquestrador.store.salvar(f); assert.equal(f.publicacao.contas.spc_yt.status, 'falhou'); return { ...s, pfm, ev, era };
  };
  await t.test('confirmou', async t => { const s = await umaFalhou(t), f = await s.ev('republicar', { conta: 'spc_yt', agora: true }); assert.deepEqual([f.etapa, f.publicacao.contas.spc_yt.status, f.publicacao.pedido.quando, 'publicarAgora' in f.publicacao], ['agendado', 'esperando', s.era, false]); assert.deepEqual([s.pfm.publicadosNaHora, s.pfm.posts[1].social_accounts], [['sp_2'], ['spc_yt']]); });
  await t.test('não confirmou: nada sai, e o Tentar de novo do erro confirma', async t => {
    const s = await umaFalhou(t); for (const [tipo, mais] of [['republicar', { conta: 'spc_yt' }], ['tentar-de-novo']]) { const f = await s.ev(tipo, mais); assert.deepEqual([f.etapa, f.erro?.mensagem, s.pfm.posts.length], ['publicando', 'A hora marcada já passou. Se tentar de novo, vai publicar agora.', 1]); }
    assert.equal((await s.ev('tentar-de-novo', { agora: true })).etapa, 'agendado'); assert.deepEqual(s.pfm.publicadosNaHora, ['sp_2']);
  });
});
test('"Publicar agora" interrompido: retomado mais de 10 minutos depois não sai sozinho; o clique dela é outra permissão', { timeout: 60000 }, async t => {
  const INTERROMPIDO = 'Este envio foi interrompido. Volte pra aprovação e aprove de novo.';
  // The Oficina closed during the upload, `atras` ms after the approval, and opened again now.
  const reaberta = async (t, atras, mexer = () => {}) => {
    const s = await paradoNoEnvio(t), { store } = s.app.orquestrador; await s.app.fechar(); const f = s.ficha(); f.erro = null; f.publicacao.pedido.quando = null; f.historico = f.historico.map(h => ({ ...h, em: Date.now() - atras })); store.salvar(f); await mexer(s, f);
    const antes = s.subidas(), de = await subir(t, { env: { OFC_DATA: s.dados } }), ev = async (tipo, mais) => { await de.post(`/api/videos/${s.id}/evento`, { tipo, ...mais }); await de.app.orquestrador.esperarOcioso(); return s.ficha(); }; await de.app.orquestrador.esperarOcioso(); return { ...s, ev, subiu: () => s.subidas() - antes };
  };
  await t.test('dias depois: nada sai nem sobe, e volta pra aprovação', async t => {
    const s = await reaberta(t, 2 * 86_400_000); assert.deepEqual([s.ficha().etapa, s.ficha().erro?.mensagem, s.pfm.posts.length, s.subiu()], ['publicando', INTERROMPIDO, 0, 0]);
    const f = await s.ev('voltar-pra-aprovacao'); assert.deepEqual([f.publicacao.erro, f.envioAnterior.semResposta], ['Este envio foi interrompido. Aprove de novo.', false]); assert.equal((await s.ev('aprovou', { publicar: { contas: [TT], quando: null } })).etapa, 'agendado'); assert.deepEqual(s.pfm.publicadosNaHora, ['sp_1']);
  });
  await t.test('dias depois, e ela clica em Tentar de novo: sai', async t => { const s = await reaberta(t, 2 * 86_400_000); assert.equal(s.pfm.posts.length, 0); assert.equal((await s.ev('tentar-de-novo')).etapa, 'agendado'); assert.deepEqual(s.pfm.publicadosNaHora, ['sp_1']); });
  await t.test('9 minutos depois: continua', async t => { const s = await reaberta(t, 9 * MINUTO); assert.equal(s.ficha().etapa, 'agendado'); assert.deepEqual(s.pfm.publicadosNaHora, ['sp_1']); });
  await t.test('o post já tinha sido criado: é ele, sem outro e sem erro', async t => {
    const s = await reaberta(t, 2 * 86_400_000, s => fetch(`${s.pfm.base}/v1/social-posts`, { method: 'POST', headers: { authorization: `Bearer ${CHAVE_PFM}` }, body: JSON.stringify({ caption: 'Oi', social_accounts: ['spc_tt'], external_id: `${s.id}:1` }) })); assert.deepEqual([s.ficha().etapa, s.ficha().publicacao.contas.spc_tt.postId, s.pfm.posts.length], ['agendado', 'sp_1', 1]);
  });
  await t.test('começou a tempo e o arquivo demorou: não é cortado no meio', async t => {
    const s = await paradoNoEnvio(t), f = s.ficha(); f.publicacao.pedido.quando = null; s.app.orquestrador.store.salvar(f); const de = Date.now(); t.mock.timers.enable({ apis: ['Date'], now: de });
    s.pfm.defeito = ({ metodo, caminho }) => { if (metodo === 'PUT' && caminho.startsWith('/upload/')) t.mock.timers.setTime(de + 40 * MINUTO); }; assert.equal((await s.ev('tentar-de-novo')).etapa, 'agendado'); assert.deepEqual(s.pfm.publicadosNaHora, ['sp_1']);
  });
});
test('uma rede confirmada pra agora e interrompida: também não sai sozinha dias depois', { timeout: 30000 }, async t => {
  const s = await paradoNoEnvio(t), { store } = s.app.orquestrador, f = s.ficha(); await s.app.fechar(); Object.assign(f.publicacao, { postIds: ['sp_0'], publicarAgora: true }); f.publicacao.pedido.quando = emDias(-3); f.publicacao.contas.spc_yt = { plataforma: 'youtube', status: 'publicado', postId: 'sp_0' }; f.historico.push({ em: Date.now() - 2 * 86_400_000, etapa: 'publicando', nota: 'tentar de novo numa rede' }); store.salvar({ ...f, erro: null });
  const de = await subir(t, { env: { OFC_DATA: s.dados } }); await de.app.orquestrador.esperarOcioso(); assert.equal(s.ficha().erro?.mensagem, 'Este envio foi interrompido. Se tentar de novo, vai publicar agora.'); assert.equal(s.pfm.posts.length, 0);
  await de.post(`/api/videos/${s.id}/evento`, { tipo: 'tentar-de-novo', agora: true }); await de.app.orquestrador.esperarOcioso(); assert.equal(s.ficha().etapa, 'agendado'); assert.deepEqual(s.pfm.publicadosNaHora, ['sp_1']);
});

test('agendado sem o Post for Me conectado: pede pra conectar e nada muda', async t => {
  const s = await agendadoNoFalso(t); await fetch(`${s.base}/api/conexoes/postForMe`, { method: 'DELETE', headers: { 'x-oficina': '1' } }); const r = await s.mudar(emDias(5)); assert.deepEqual([r.status, r.erro], [400, 'Conecte o Post for Me primeiro.']); assert.equal(s.ficha().publicacao.pedido.quando, s.quando);
});

test('Editar de novo, da gravação: quem ainda não foi aprovado passa a data pra versão nova e perde a dele', { timeout: 20000 }, async t => {
  const { post, app } = await subir(t), store = app.orquestrador.store, novo = async (id, etapa) => { fs.mkdirSync(store.pasta(id)); fs.writeFileSync(path.join(store.pasta(id), 'bruto.mp4'), 'x'); store.salvar({ ...criarFicha({ id, porta: 'bruto', bruto: 'bruto.mp4', tema: id, dataPlanejada: emDias(2) }), etapa }); return lerCorpo(await post(`/api/videos/${id}/editar-de-novo`, { modo: 'refazer' })); };
  assert.equal((await novo('a', 'aprovacao-video')).dataPlanejada, emDias(2)); assert.deepEqual([store.carregar('a').etapa, store.carregar('a').dataPlanejada], ['cancelado', null]);
  assert.equal((await novo('b', 'pronto-pra-postar')).dataPlanejada, null); assert.equal(store.carregar('b').dataPlanejada, emDias(2));
});
