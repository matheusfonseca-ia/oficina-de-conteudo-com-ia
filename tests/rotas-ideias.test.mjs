// The new flow end to end on the real server, with the fake Claude (and the fake Apify).
import { paginasFalsas } from './fixtures/paginas.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { criarServidor } from '../serve.mjs';
import { loadConfig } from '../config.mjs';
import { PERFIL } from './fixtures/perfil.mjs';
import { iniciarApifyFalso, TOKEN_APIFY, reel } from './fixtures/apify-falso.mjs';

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
  assert.deepEqual((await estado()).inicio, { onboarding: false, guia: false, novidade: false, convite: true, tema: 'escuro' });
  assert.equal((await post('/api/pastas/sugerir')).status, 409); // before the questions
  await post('/api/cerebro', PERFIL);
  assert.equal((await estado()).inicio.onboarding, false); // the folders are still missing
  const s = await post('/api/pastas/sugerir'); assert.equal(s.corpo.pastas.length, 3); assert.equal(s.corpo.aviso, null);
  assert.equal((await post('/api/pastas', { pastas: [] })).status, 409);
  assert.equal((await post('/api/pastas', { pastas: s.corpo.pastas })).status, 200);
  assert.deepEqual((await estado()).inicio, { onboarding: true, guia: false, novidade: false, convite: true, tema: 'escuro' });
  await post('/api/guia');
  const outra = await subir(t, dados); assert.deepEqual((await outra.estado()).inicio, { onboarding: true, guia: true, novidade: false, convite: true, tema: 'escuro' });
  fs.writeFileSync(path.join(dados, 'inicio.json'), JSON.stringify({ guiaVistoEm: '2026-11-20T10:00:00.000Z' })); assert.equal((await estado()).inicio.novidade, true);
  await post('/api/novidade'); assert.equal((await estado()).inicio.novidade, false);
});

test('search → see a script → approve one → the others stay; the video starts on the script approval', { timeout: 30000 }, async t => {
  const { post, estado, ideias, ate } = await subir(t);
  await post('/api/pastas', { pastas: [{ nome: 'Vendas' }] });
  const rev = (await estado()).ideias.rev;
  assert.equal((await post('/api/pesquisas', { texto: 'ia' })).status, 200);
  let b = await ate(ideias, b => b.ideias.length === 3);
  const e = await estado(); assert.notEqual(e.ideias.rev, rev); assert.equal(e.ideias.novas.pesquisa, 3); assert.deepEqual(e.salas[0].fazendo, { estado: 'ocioso', texto: 'Nada na sala agora' });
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
  const w = await post(`/api/ideias/${c.id}/aprovar`); await ate(estado, e => e.videos.find(f => f.id === w.corpo.id).etapa === 'aprovacao-roteiro');
});

test('approve as a style → three more like it → approve one → waits for the recording', { timeout: 30000 }, async t => {
  const { post, estado, ideias, ate, chamar } = await subir(t);
  const { corpo: f } = await post('/api/ideia', { tema: 'Meu tema', pularPesquisa: true });
  assert.equal((await post(`/api/videos/${f.id}/evento`, { tipo: 'aprovou', comoEstilo: true })).status, 409); // still being written
  assert.equal((await ideias()).modelos.length, 0);
  await ate(estado, e => e.videos[0].etapa === 'aprovacao-roteiro');
  assert.equal((await post(`/api/videos/${f.id}/evento`, { tipo: 'aprovou', comoEstilo: true })).corpo.etapa, 'aguardando-gravacao');
  const [m] = (await ideias()).modelos; assert.equal(m.roteiro.titulo, 'Roteiro de teste');
  await post(`/api/modelos/${m.id}/gerar`, { texto: 'preço' });
  const b = await ate(ideias, b => b.ideias.length === 3); assert.ok(b.ideias.every(i => i.roteiro && i.pastaId === null));
  assert.equal((await post(`/api/ideias/${b.ideias[0].id}/aprovar`)).corpo.etapa, 'aguardando-gravacao');
  assert.equal((await chamar('DELETE', `/api/modelos/${m.id}`)).status, 200); assert.equal((await ideias()).modelos.length, 0);
  assert.equal((await ideias()).ideias.length, 3); // what was written stays
});

test('Apify connected: the numbers show up; the token never does', { timeout: 30000 }, async t => {
  const f = await iniciarApifyFalso({ reels: [reel('REEL_A', 'um', 170_000), reel('REEL_B', 'dois', 40_000), reel('REEL_C', 'tres', 30_000)] }); t.after(() => f.fechar());
  const antes = process.env.OFC_APIFY_URL; process.env.OFC_APIFY_URL = f.base; t.after(() => { if (antes === undefined) delete process.env.OFC_APIFY_URL; else process.env.OFC_APIFY_URL = antes; });
  const { post, ideias, ate, base } = await subir(t);
  assert.equal((await post('/api/conexoes', { servico: 'apify', chave: 'apify_api_' + 'x'.repeat(30) })).status, 400);
  assert.equal((await post('/api/conexoes', { servico: 'apify', chave: TOKEN_APIFY })).corpo.conexoes.apify, true);
  await post('/api/pesquisas', { texto: 'ia' }); // no folder yet: the default ones are created
  const b = await ate(ideias, b => b.ideias.length); assert.equal(b.pastas.length, 3);
  assert.deepEqual([b.ideias[0].referencia.views, b.ideias[0].referencia.vezesAMedia], [170_000, 8.5]);
  for (const p of ['/api/estado', '/api/ideias']) assert.ok(!(await (await fetch(base + p)).text()).includes(TOKEN_APIFY));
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
