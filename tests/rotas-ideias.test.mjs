// The new flow end to end on the real server, with the fake Claude.
import { paginasFalsas } from './fixtures/paginas.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { criarServidor } from '../serve.mjs';
import { loadConfig } from '../config.mjs';
import { PERFIL } from './fixtures/perfil.mjs';

const FAKE = path.resolve('tests/fixtures/claude-falso.mjs');
async function subir(t, dados = fs.mkdtempSync(path.join(os.tmpdir(), 'ofc-rot-'))) {
  const config = loadConfig({ OFC_DATA: dados, PORT: '0', OFC_CLAUDE_COMMAND: process.execPath, OFC_CLAUDE_PREFIX_ARGS: JSON.stringify([FAKE]) });
  const app = criarServidor({ config, checagem: () => ({ ok: true, mensagem: null, itens: [] }), intervaloCaixa: 0, relogio: false, runners: { baixarPagina: paginasFalsas() } });
  await new Promise(r => app.server.listen(0, '127.0.0.1', r)); app.iniciar(); t.after(() => app.fechar());
  const base = `http://127.0.0.1:${app.server.address().port}`;
  const chamar = async (metodo, p, corpo) => { const r = await fetch(base + p, { method: metodo, headers: { 'x-oficina': '1' }, body: metodo === 'POST' ? JSON.stringify(corpo ?? {}) : undefined }); return { status: r.status, corpo: await r.json() }; };
  const post = (p, c) => chamar('POST', p, c), estado = async () => (await chamar('GET', '/api/estado')).corpo, ideias = async () => (await chamar('GET', '/api/ideias')).corpo;
  const ate = async (ler, cond) => { for (let i = 0; i < 200; i++) { const e = await ler(); if (cond(e)) return e; await new Promise(r => setTimeout(r, 30)); } throw new Error('timeout'); };
  return { base, chamar, post, estado, ideias, ate, dados, app };
}

test('first visit: questions, folders suggested by the boss, guide; each step is remembered', { timeout: 20000 }, async t => {
  const { post, estado, dados } = await subir(t);
  assert.deepEqual((await estado()).inicio, { onboarding: false, guia: false, novidade: false, convite: true, abertura: false, tema: 'escuro', som: false });
  assert.equal((await post('/api/pastas/sugerir')).status, 409); // before the questions
  await post('/api/cerebro', PERFIL);
  assert.equal((await estado()).inicio.onboarding, false); // the folders are still missing
  const s = await post('/api/pastas/sugerir'); assert.equal(s.corpo.pastas.length, 3); assert.equal(s.corpo.aviso, null);
  assert.equal((await post('/api/pastas', { pastas: [] })).status, 409);
  assert.equal((await post('/api/pastas', { pastas: s.corpo.pastas })).status, 200);
  assert.deepEqual((await estado()).inicio, { onboarding: true, guia: false, novidade: false, convite: true, abertura: false, tema: 'escuro', som: false });
  await post('/api/guia');
  const outra = await subir(t, dados); assert.deepEqual((await outra.estado()).inicio, { onboarding: true, guia: true, novidade: false, convite: true, abertura: false, tema: 'escuro', som: false });
  fs.writeFileSync(path.join(dados, 'inicio.json'), JSON.stringify({ guiaVistoEm: '2026-11-20T10:00:00.000Z' })); assert.equal((await estado()).inicio.novidade, true);
  await post('/api/novidade'); assert.equal((await estado()).inicio.novidade, false);
});

test('search → see a script → approve one → the others stay; the video starts on the script approval', { timeout: 30000 }, async t => {
  const { post, estado, ideias, ate } = await subir(t);
  await post('/api/pastas', { pastas: [{ nome: 'Vendas' }] });
  const rev = (await estado()).ideias.rev;
  assert.equal((await post('/api/pesquisas', { texto: 'ia' })).status, 200);
  let b = await ate(ideias, b => b.ideias.length === 3);
  const e = await estado(); assert.notEqual(e.ideias.rev, rev); assert.equal(e.ideias.novas.pesquisa, 3); assert.deepEqual(e.salas[0].fazendo, { estado: 'ocioso', texto: '3 ideias guardadas' });
  await post(`/api/pastas/${b.pastas[0].id}/vistas`); assert.equal((await estado()).ideias.novas.pesquisa, 0);
  const [a, x, c] = b.ideias;
  await post(`/api/ideias/${a.id}/roteiro`); b = await ate(ideias, b => b.ideias[0].roteiro);
  const v = await post(`/api/ideias/${a.id}/aprovar`); assert.equal(v.corpo.etapa, 'aprovacao-roteiro');
  assert.equal((await post(`/api/ideias/${a.id}/aprovar`)).corpo.id, v.corpo.id);
  assert.equal((await estado()).videos.length, 1);
  await post(`/api/ideias/${x.id}/modificar`, { texto: 'mais curta' }); await post(`/api/ideias/${c.id}/recusar`);
  b = await ate(ideias, b => b.ideias[1].titulo === 'Ideia refeita');
  assert.deepEqual(b.ideias.map(i => i.status), ['aprovada', 'nova', 'recusada']);
  assert.equal((await post(`/api/ideias/${c.id}/recuperar`)).corpo.status, 'nova');
  // Approved without a script: the Roteiro writes it as part of the video.
  const w = await post(`/api/ideias/${c.id}/aprovar`); assert.equal(w.corpo.etapa, 'roteiro');
  assert.equal((await ate(estado, e => e.videos.find(f => f.id === w.corpo.id).etapa === 'aprovacao-roteiro')).videos.find(f => f.id === w.corpo.id).roteiros.length, 3);
});

test('approve as a style → three more like it → approve one → waits for the recording', { timeout: 30000 }, async t => {
  const { post, estado, ideias, ate, chamar } = await subir(t);
  const { corpo: f } = await post('/api/ideia', { tema: 'Meu tema', pularPesquisa: true });
  assert.equal((await post(`/api/videos/${f.id}/evento`, { tipo: 'aprovou', comoEstilo: true })).status, 409); // still being written
  assert.equal((await ideias()).modelos.length, 0);
  await ate(estado, e => e.videos[0].etapa === 'aprovacao-roteiro');
  // Three scripts: the model is the one clicked, and without saying which one nothing is kept.
  const r = await post(`/api/videos/${f.id}/evento`, { tipo: 'aprovou', comoEstilo: true }); assert.equal(r.status, 409); assert.match(r.corpo.erro, /Escolha qual roteiro/); assert.equal((await ideias()).modelos.length, 0);
  const { corpo: certo } = await post(`/api/videos/${f.id}/evento`, { tipo: 'aprovou', comoEstilo: true, angulo: 'passos' }); assert.deepEqual([certo.etapa, certo.angulo], ['aguardando-gravacao', 'passos']);
  const [m] = (await ideias()).modelos; assert.equal(m.roteiro.titulo, 'Roteiro de teste 2'); assert.deepEqual(m.roteiro, certo.roteiro);
  await post(`/api/modelos/${m.id}/gerar`, { texto: 'preço' });
  const b = await ate(ideias, b => b.ideias.length === 3); assert.ok(b.ideias.every(i => i.roteiro && i.pastaId === null));
  assert.equal((await post(`/api/ideias/${b.ideias[0].id}/aprovar`)).corpo.etapa, 'aguardando-gravacao');
  assert.equal((await chamar('DELETE', `/api/modelos/${m.id}`)).status, 200); assert.equal((await ideias()).modelos.length, 0);
  assert.equal((await ideias()).ideias.length, 3); // what was written stays
});

test('a search with no folder yet creates the default ones, and the signal the search saw reaches the bank', { timeout: 30000 }, async t => {
  const { post, ideias, ate } = await subir(t);
  await post('/api/pesquisas', { texto: 'ia' });
  const b = await ate(ideias, b => b.ideias.length); assert.equal(b.pastas.length, 3);
  assert.deepEqual(b.ideias.map(i => i.sinal), ['Aparece copiado em outros perfis', '', '']); // the second came with a number, the third with nothing
  assert.ok(b.ideias.every(i => i.referencia.views === null && i.referencia.vezesAMedia === null)); assert.equal(b.pedidos.length, 0); // and no notice left behind
});

test('an idea from before keeps the numbers it was measured with', async t => {
  const dados = fs.mkdtempSync(path.join(os.tmpdir(), 'ofc-rot-'));
  const antiga = { id: 'ideia-1', numero: 1, pastaId: 'p1', titulo: 'Antiga', abertura: 'a', referencia: { titulo: 'r', url: 'https://x.com/1', views: 170000, vezesAMedia: 8.5 }, porQueDeuCerto: 'b', porQueServe: 'c', status: 'nova', vista: true, destinos: { video: null, carrossel: null }, objetivo: null, criadaEm: 1 };
  fs.mkdirSync(path.join(dados, 'pesquisa')); fs.writeFileSync(path.join(dados, 'pesquisa', 'banco.json'), JSON.stringify({ versao: 1, rev: 1, feitas: 1, pastas: [{ id: 'p1', nome: 'Vendas', sobre: '' }], pedidos: [], ideias: [antiga], modelos: [] }));
  const { ideias } = await subir(t, dados); assert.deepEqual((await ideias()).ideias, [{ ...antiga, roteiros: [] }]);
});

test('the old Apify key leaves the computer when the Oficina opens, and the connection does not exist any more', async t => {
  const dados = fs.mkdtempSync(path.join(os.tmpdir(), 'ofc-rot-')), arq = path.join(dados, 'config.json');
  fs.writeFileSync(arq, JSON.stringify({ apify: 'apify_api_' + 'x'.repeat(30), modelo: 'm' }));
  const { post, chamar, estado } = await subir(t, dados);
  assert.deepEqual(JSON.parse(fs.readFileSync(arq, 'utf8')), { modelo: 'm' });
  assert.deepEqual((await estado()).conexoes, { zernio: false });
  for (const r of [await post('/api/conexoes', { servico: 'apify', chave: 'apify_api_' + 'x'.repeat(30) }), await chamar('DELETE', '/api/conexoes/apify')]) assert.equal(r.status, 404);
  assert.deepEqual(JSON.parse(fs.readFileSync(arq, 'utf8')), { modelo: 'm' });
});

test('a config.json that cannot be read, or written, does not stop the Oficina from opening', async t => {
  const dados = fs.mkdtempSync(path.join(os.tmpdir(), 'ofc-rot-')), arq = path.join(dados, 'config.json');
  fs.writeFileSync(arq, '{ "apify": '); assert.equal((await (await subir(t, dados)).chamar('GET', '/api/estado')).status, 200); assert.equal(fs.readFileSync(arq, 'utf8'), '{ "apify": ');
  const outra = fs.mkdtempSync(path.join(os.tmpdir(), 'ofc-rot-')); fs.writeFileSync(path.join(outra, 'config.json'), '{"apify":"x"}');
  fs.mkdirSync(path.join(outra, `config.json.tmp-${process.pid}`)); // the write fails: a folder is in its place
  t.mock.method(console, 'error', () => {}); assert.equal((await (await subir(t, outra)).chamar('GET', '/api/estado')).status, 200); assert.ok(console.error.mock.calls.some(c => /Apify/.test(c.arguments[0])));
});

test('ideia vira Tweet, sem nenhum estilo; visual que não existe é recusado e a ideia continua aberta', { timeout: 30000 }, async t => {
  const { post, estado, ideias, ate, app } = await subir(t); await post('/api/cerebro', PERFIL); await post('/api/pastas', { pastas: [{ nome: 'Vendas' }] }); await post('/api/pesquisas', { texto: 'ia' }); const { ideias: [a, b] } = await ate(ideias, x => x.ideias.length === 3), pedido = { tipo: 'carrossel', objetivo: 'ensinar', chamada: { para: 'seguir' } };
  const ruim = await post(`/api/ideias/${a.id}/aprovar`, { ...pedido, visual: 'xx' }); assert.equal(ruim.status, 400); assert.match(ruim.corpo.erro, /visual/); assert.equal((await ideias()).ideias[0].status, 'nova'); assert.equal((await estado()).videos.length, 0);
  const r = await post(`/api/ideias/${a.id}/aprovar`, { ...pedido, visual: 'tweet' }); assert.equal(r.status, 200); assert.equal(app.carrosseis.ler(r.corpo.id).visual, 'tweet'); assert.equal((await post(`/api/ideias/${a.id}/aprovar`, { ...pedido, visual: 'tweet' })).corpo.id, r.corpo.id); assert.equal(app.marca.ler().ultimoVisual, 'tweet');
  const s = await post(`/api/ideias/${b.id}/aprovar`, pedido); assert.equal(app.carrosseis.ler(s.corpo.id).visual, 'estilo'); await ate(estado, e => e.videos.find(v => v.id === r.corpo.id).etapa !== 'roteiro' && e.videos.find(v => v.id === s.corpo.id).etapa === 'esperando-estilo'); assert.ok(app.carrosseis.ler(r.corpo.id).slides.every(x => x.tipo === 'tweet'));
});
test('unknown routes, ideas and folders are refused; POST needs the header', async t => {
  const { post, base, chamar } = await subir(t);
  for (const p of ['/api/ideias/x/aprovar', '/api/pesquisas/x/tentar', '/api/modelos/x/gerar', '/api/ideias/x/constructor', '/api/ideias/%E0/aprovar']) assert.equal((await post(p, { texto: 'a' })).status, 404, p);
  assert.equal((await chamar('GET', '/api/ideias/x')).status, 404);
  assert.equal((await fetch(base + '/api/pesquisas', { method: 'POST', body: '{"texto":"x"}' })).status, 403);
  assert.equal((await fetch(base + '/api/pastas', { method: 'POST', headers: { 'x-oficina': '1' }, body: '[' })).status, 400);
});

test('outros ângulos de uma ideia, até o vídeo, a troca e "Gravar também"', { timeout: 30000 }, async t => {
  const { post, estado, ideias, ate, dados } = await subir(t); await post('/api/pastas', { pastas: [{ nome: 'Vendas' }] }); await post('/api/pesquisas', { texto: 'ia' });
  const [{ id }] = (await ate(ideias, b => b.ideias.length === 3)).ideias; let r = await post(`/api/ideias/${id}/angulos`); assert.equal(r.status, 409); assert.match(r.corpo.erro, /Peça o roteiro/);
  await post(`/api/ideias/${id}/roteiro`); await ate(ideias, b => b.ideias[0].roteiro); r = await post(`/api/ideias/${id}/angulos`); assert.deepEqual([r.status, r.corpo.trabalho], [200, 'angulos']);
  const i = (await ate(ideias, b => b.ideias[0].roteiros.length === 3)).ideias[0]; assert.deepEqual([i.roteiro, i.roteiros.map(x => x.angulo)], [i.roteiros[0].roteiro, [null, 'historia', 'passos']]);
  const v = (await post(`/api/ideias/${id}/aprovar`)).corpo, u = `/api/videos/${v.id}`, md = x => fs.readFileSync(path.join(dados, 'videos', x, 'roteiro.md'), 'utf8'); assert.deepEqual([v.etapa, v.roteiros.length], ['aprovacao-roteiro', 3]);
  assert.equal((await post(`${u}/gravar-tambem`, { angulo: 'passos' })).status, 409); // nothing chosen yet
  assert.equal((await post(`${u}/evento`, { tipo: 'aprovou', angulo: null })).corpo.etapa, 'aguardando-gravacao'); assert.match(md(v.id), /Gancho de teste\n/); // null is a name: the script from before
  assert.equal((await post(`${u}/evento`, { tipo: 'trocou-angulo', angulo: 'historia' })).corpo.angulo, 'historia'); assert.match(md(v.id), /Gancho de teste 2\n/);
  const dois = await Promise.all([1, 2].map(() => post(`${u}/gravar-tambem`, { angulo: 'passos' }))); assert.equal(dois[0].corpo.id, dois[1].corpo.id); assert.equal((await estado()).videos.length, 2); assert.match(md(dois[0].corpo.id), /Gancho de teste 3\n/);
});

test('dois cliques em "Usar como estilo", em ângulos diferentes: o modelo é o do roteiro que foi aprovado', { timeout: 30000 }, async t => {
  const { post, estado, ideias, ate, base } = await subir(t), { corpo: f } = await post('/api/ideia', { tema: 'Meu tema', pularPesquisa: true }); await ate(estado, e => e.videos[0].etapa === 'aprovacao-roteiro');
  // The first click is still arriving when the second one, on another script, is answered.
  const corpo = JSON.stringify({ tipo: 'aprovou', comoEstilo: true, angulo: 'passos' }); let soltar;
  const lento = new Promise((ok, falha) => { const r = http.request(`${base}/api/videos/${f.id}/evento`, { method: 'POST', headers: { 'x-oficina': '1', 'content-length': corpo.length } }, res => { res.resume(); ok(res.statusCode); }); r.on('error', falha); r.write(corpo.slice(0, 9)); soltar = () => r.end(corpo.slice(9)); });
  await new Promise(r => setTimeout(r, 150)); assert.equal((await post(`/api/videos/${f.id}/evento`, { tipo: 'aprovou', comoEstilo: true, angulo: 'historia' })).status, 200); soltar(); assert.equal(await lento, 409);
  const [m] = (await ideias()).modelos, v = (await estado()).videos[0]; assert.equal(v.angulo, 'historia'); assert.deepEqual(m.roteiro, v.roteiro);
});
