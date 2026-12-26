import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { baseZernio, criarZernio, montarCorpoZernio } from '../lib/zernio.mjs';
import { criarPostForMe, ErroPostForMe } from '../lib/postforme.mjs';
import { cancelarAgendamento, conferirSeSaiu, voltarSemConfirmacao } from '../lib/envios.mjs';
import { criarFicha } from '../lib/ficha.mjs';
import { FichasStore } from '../lib/fichas-store.mjs';
import { Orquestrador } from '../lib/orquestrador.mjs';
import { ErroDoServico } from '../lib/erro-do-servico.mjs';
import { mensagemAmigavel } from '../lib/mensagens-erro.mjs';
import { normalizarMetricas } from '../lib/runner-analise.mjs';
import { criarZernioFalso, CONTA_ZERNIO, TOKEN_ZERNIO } from './fixtures/zernio-falso.mjs';

const MIN = 60_000, DIA = 24 * 60;
async function cenario(t) {
  const z = await criarZernioFalso(); t.after(() => z.fechar());
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'ofc-zernio-')); t.after(() => fs.rmSync(pasta, { recursive: true, force: true }));
  const cliente = (extra = {}) => criarZernio({ acesso: async () => TOKEN_ZERNIO, conta: CONTA_ZERNIO, base: z.base, agora: z.agora, ...extra });
  return { z, pasta, cliente, c: cliente(), daqui: min => new Date(z.agora() + min * MIN).toISOString() };
}
const VIDEO = { id: 'f1', tipo: 'video', postagem: { titulo: 'Meu título', legenda: 'Minha legenda', hashtags: ['#ia', '#n8n'] } };
const CARROSSEL = { ...VIDEO, tipo: 'carrossel' }, LEGENDA = 'Minha legenda\n\n#ia #n8n';
const conta = (id, plataforma) => ({ id, plataforma, usuario: '@teste' });
const TT = conta('acc_tt', 'tiktok'), YT = conta('acc_yt', 'youtube'), IG = conta('acc_ig', 'instagram');
const corpo = (mais = {}) => montarCorpoZernio({ ficha: VIDEO, contas: [TT, IG], mediaUrls: ['https://m/1.mp4'], quando: null, externalId: 'f1:1', ...mais });
const json = (status, obj) => new Response(typeof obj === 'string' ? obj : JSON.stringify(obj), { status });
const comResposta = (status, obj) => criarZernio({ acesso: async () => 't', conta: 'u:w', base: 'http://x', fetch: async () => json(status, obj) });
const erroDe = (code, mais = {}) => ({ error: { code, message: code, ...mais } });
const mudou = z => z.pedidos.filter(p => p.metodo !== 'GET');

// ---------- the body ----------
test('corpo de cada rede, inteiro', () => {
  const quando = '2027-01-05T12:00:00.000Z', de = (ficha, c, mais = {}) => montarCorpoZernio({ ficha, contas: [c], mediaUrls: ['u1'], quando, externalId: 'f1:1', ...mais });
  const base = platforms => ({ content: LEGENDA, mediaItems: [{ type: 'video', url: 'u1' }], platforms, externalId: 'f1:1', scheduledFor: quando });
  const RASCUNHO = { draft: true, contentPreviewConfirmed: true, expressConsentGiven: true };
  assert.deepEqual(de(VIDEO, TT), base([{ platform: 'tiktok', accountId: 'acc_tt', platformOptions: RASCUNHO }]));
  assert.deepEqual(de(VIDEO, YT), base([{ platform: 'youtube', accountId: 'acc_yt', platformOptions: { title: 'Meu título', visibility: 'public', madeForKids: false } }]));
  assert.deepEqual(de(VIDEO, IG), base([{ platform: 'instagram', accountId: 'acc_ig' }]));
  assert.deepEqual(de(VIDEO, conta('a', 'x')), base([{ platform: 'twitter', accountId: 'a' }]));
  for (const p of ['threads', 'linkedin', 'bluesky']) assert.deepEqual(de(VIDEO, conta('a', p)), base([{ platform: p, accountId: 'a' }]));
  assert.deepEqual(de(VIDEO, conta('fb', 'facebook'), { segundos: 90 }), base([{ platform: 'facebook', accountId: 'fb', platformOptions: { contentType: 'reel' } }]));
  for (const segundos of [90.5, 0, undefined]) assert.deepEqual(de(VIDEO, conta('fb', 'facebook'), { segundos }), base([{ platform: 'facebook', accountId: 'fb' }]), `${segundos} s`);
  const fotos = platforms => ({ ...base(platforms), mediaItems: [{ type: 'image', url: 'a' }, { type: 'image', url: 'b' }] }), slides = { mediaUrls: ['a', 'b'] };
  assert.deepEqual(de(CARROSSEL, TT, slides), fotos([{ platform: 'tiktok', accountId: 'acc_tt', customContent: 'Meu título', platformOptions: { ...RASCUNHO, description: LEGENDA } }]));
  assert.deepEqual(de(CARROSSEL, IG, slides), fotos([{ platform: 'instagram', accountId: 'acc_ig' }]));
  assert.deepEqual(de(CARROSSEL, conta('fb', 'facebook'), { ...slides, segundos: 10 }), fotos([{ platform: 'facebook', accountId: 'fb' }]));
});

test('o corpo leva sempre scheduledFor ou publishNow, nunca os dois, e nada do formato do Post for Me', () => {
  const agora = corpo(), depois = corpo({ quando: '2027-01-05T12:00:00.000Z' });
  assert.equal(agora.publishNow, true); assert.ok(!('scheduledFor' in agora));
  assert.equal(depois.scheduledFor, '2027-01-05T12:00:00.000Z'); assert.ok(!('publishNow' in depois));
  for (const quando of [undefined, null, '']) assert.equal(corpo({ quando }).publishNow, true);
  const texto = JSON.stringify(corpo({ contas: [TT, YT, IG, conta('fb', 'facebook')], segundos: 10 }));
  for (const campo of ['caption', 'social_accounts', '"media"', 'scheduled_at', 'external_id', 'platform_configurations', 'is_draft', 'auto_add_music', 'privacy_status', 'placement', 'made_for_kids', 'isDraft']) assert.ok(!texto.includes(campo), campo);
});

test('criarPost não manda corpo sem data nem publishNow, ou com os dois', async t => {
  const { z, c } = await cenario(t), { publishNow, ...nenhum } = corpo();
  for (const errado of [nenhum, { ...corpo(), scheduledFor: '2027-01-05T12:00:00.000Z' }, { ...nenhum, publishNow: false }]) await assert.rejects(c.criarPost(errado), e => e.code === 'RECUSADO' && e.status === 400);
  assert.equal(z.pedidos.length, 0);
});

test('o falso é rigoroso como o de verdade: campo desconhecido, falta de chave e corpo sem data', async t => {
  const { z } = await cenario(t), mandar = (b, chave) => fetch(`${z.base}/posts`, { method: 'POST', headers: { authorization: `Bearer ${TOKEN_ZERNIO}`, ...(chave && { 'idempotency-key': chave }) }, body: JSON.stringify(b) });
  assert.equal((await mandar(corpo())).status, 400);
  assert.equal((await (await mandar({ ...corpo(), caption: 'x' }, 'k1')).json()).error.code, 'unknown_field');
  const comTitulo = corpo(); comTitulo.platforms[0].platformOptions.title = 'T'; assert.equal((await (await mandar(comTitulo, 'k2')).json()).error.code, 'unknown_field');
  const { publishNow, ...nenhum } = corpo(); assert.equal((await (await mandar(nenhum, 'k3')).json()).status, 'draft');
  assert.equal((await mandar({ ...nenhum, content: 'outro' }, 'k3')).status, 422);
});

// ---------- who it is ----------
test('baseZernio lê a variável na hora; os dois serviços dizem quem são', () => {
  const antes = process.env.OFC_ZERNIO_URL;
  try { delete process.env.OFC_ZERNIO_URL; assert.equal(baseZernio(), 'https://api.zernio.com/v2'); process.env.OFC_ZERNIO_URL = 'http://127.0.0.1:9/v2'; assert.equal(baseZernio(), 'http://127.0.0.1:9/v2'); }
  finally { if (antes === undefined) delete process.env.OFC_ZERNIO_URL; else process.env.OFC_ZERNIO_URL = antes; }
  const z = criarZernio({ acesso: async () => 't', conta: 'u:w' }), p = criarPostForMe({ chave: 'k' });
  assert.equal(z.servico, 'zernio'); assert.equal(p.servico, 'postForMe'); assert.deepEqual(Object.keys(z).sort(), Object.keys(p).sort());
});

test('impressao vem da conta, e não do token, que muda a cada hora', () => {
  const de = (token, conta) => criarZernio({ acesso: async () => token, conta }).impressao;
  assert.equal(de('t1', 'u:w'), de('t2', 'u:w')); assert.notEqual(de('t1', 'u:w'), de('t1', 'u:outro')); assert.match(de('t1', 'u:w'), /^[0-9a-f]{16}$/);
});

test('contas: todas as páginas, mesmo com uma vazia no meio; pula a desligada e o que a Oficina não publica, marca a que precisa religar e chama twitter de x', async t => {
  const { z, c } = await cenario(t); z.paginasDe(2); z.paginaVaziaAntes = true;
  z.contas.push({ ...z.contas[0], id: 'acc_ads', isEnabled: false }, { ...z.contas[0], id: 'acc_x', platform: 'twitter', username: 'eu', needsReconnection: true }, { ...z.contas[0], id: 'acc_off', status: 'disconnected' }, ...['whatsapp', 'reddit'].map(platform => ({ ...z.contas[0], id: `acc_${platform}`, platform })));
  assert.deepEqual(await c.contas(), [{ id: 'acc_tt', plataforma: 'tiktok', usuario: '@teste' }, { id: 'acc_yt', plataforma: 'youtube', usuario: 'Teste' }, { id: 'acc_ig', plataforma: 'instagram', usuario: '@teste' }, { id: 'acc_x', plataforma: 'x', usuario: 'eu', precisaReligar: true }]);
  assert.equal(z.feitos('GET /accounts').length, 5);
  for (const p of z.pedidos) assert.equal(p.cabecalhos.authorization, `Bearer ${TOKEN_ZERNIO}`);
});

// ---------- the errors ----------
test('cada resposta de erro vira o código certo', async () => {
  const casos = [
    [401, 'invalid_credentials', 'CHAVE'], [401, 'missing_credentials', 'CHAVE'], [403, 'insufficient_permissions', 'CHAVE'], [403, 'workspace_forbidden', 'CHAVE'],
    [401, 'reconnect_required', 'REDE'], [403, 'reconnect_required', 'REDE'], [409, 'account_reconnect_required', 'REDE'], [401, 'account_disconnected', 'REDE'], [401, 'platform_api_error', 'REDE'],
    [403, 'missing_scope', 'REDE'], [403, 'linkedin_reconnect_required', 'REDE'], [403, 'account_read_only', 'REDE'], [412, 'account_scope_missing', 'REDE'],
    [402, 'payment_required', 'COBRANCA'], [402, 'insufficient_balance', 'COBRANCA'], [403, 'payment_required', 'COBRANCA'], [403, 'usage_limit_reached', 'COBRANCA'], [402, 'invalid_resource_state', 'COBRANCA'],
    [403, 'platform_api_error', 'RECUSADO'], [403, 'account_not_enabled_for_posting', 'RECUSADO'], [403, 'profile_over_limit', 'RECUSADO'], [403, 'invalid_resource_state', 'RECUSADO'], [403, 'account_suspended', 'RECUSADO'], [403, 'um_novo', 'RECUSADO'], [403, undefined, 'RECUSADO'], [400, 'unknown_field', 'RECUSADO'], [422, 'account_restricted', 'RECUSADO'], [429, 'rate_limited', 'RECUSADO'], [500, 'internal_error', 'RECUSADO'], [503, 'temporarily_unavailable', 'RECUSADO'],
  ];
  for (const [status, code, esperado] of casos) await assert.rejects(comResposta(status, erroDe(code)).contas(), e => { assert.ok(e instanceof ErroDoServico && e instanceof ErroPostForMe); assert.equal(e.code, esperado, `${status} ${code}`); assert.equal(e.status, status); return true; });
  await assert.rejects(comResposta(401, 'pane').contas(), { code: 'CHAVE' });
  await assert.rejects(comResposta(502, '<html>').contas(), { code: 'RECUSADO', status: 502, message: 'O Zernio está instável agora. Tente de novo daqui a pouco.' });
  await assert.rejects(comResposta(429, erroDe('rate_limited')).contas(), { message: 'O Zernio pediu pra esperar um pouco. Tente de novo daqui a pouco.' });
  await assert.rejects(comResposta(400, erroDe('x', { message: 'The media is invalid' })).contas(), { message: 'A rede recusou: The media is invalid' });
});

test('rede desligada diz qual é, e não fala do login; login recusado não fala de rede', async () => {
  await assert.rejects(comResposta(401, erroDe('reconnect_required', { details: { platform: 'twitter' } })).contas(), e => e.rede === 'x' && e.message === 'O X precisa ser ligado de novo no Zernio.');
  await assert.rejects(comResposta(401, erroDe('reconnect_required')).contas(), e => e.rede === undefined && e.message === 'Uma das suas redes precisa ser ligada de novo no Zernio.');
  await assert.rejects(comResposta(401, erroDe('invalid_credentials')).contas(), { message: 'O Zernio não aceitou o seu login. Entre de novo.' });
});

test('403 que não é do login: a frase é em português e não manda entrar de novo; o motivo da rede continua', async () => {
  const frase = async (code, message = 'The profile is not allowed') => { try { await comResposta(403, erroDe(code, { message })).contas(); } catch (e) { return e.message; } };
  for (const code of ['profile_over_limit', 'invalid_resource_state', 'account_suspended', 'account_not_enabled_for_posting', 'um_novo']) { const f = await frase(code); assert.doesNotMatch(f, /The profile|login|Entre de novo|A rede recusou/, code); assert.match(f, /Zernio/); }
  assert.match(await frase('profile_over_limit'), /limite de perfis/); assert.equal(await frase('platform_api_error', 'The page is blocked'), 'A rede recusou: The page is blocked');
  await assert.rejects(comResposta(403, erroDe('missing_scope')).contas(), { rede: 'linkedin', message: 'O LinkedIn precisa ser ligado de novo no Zernio.' });
});

test('mensagemAmigavel mostra o erro do serviço como ele é, sem achar que é da IA', () => {
  assert.equal(mensagemAmigavel(new ErroDoServico('RECUSADO', 'A rede recusou: rate limit', 429)), 'A rede recusou: rate limit');
});

test('porta fechada, tempo esgotado e resposta que não dá pra ler são SEM_CONEXAO; parar não é', async () => {
  const s = http.createServer(); await new Promise(r => s.listen(0, '127.0.0.1', r)); const { port } = s.address(); await new Promise(r => s.close(r));
  await assert.rejects(criarZernio({ acesso: async () => 't', conta: 'u:w', base: `http://127.0.0.1:${port}` }).testar(), { code: 'SEM_CONEXAO', message: 'Não consegui falar com o Zernio. Confira a internet.' });
  const lento = async (url, init) => new Promise((_, no) => init.signal.aborted ? no(init.signal.reason) : init.signal.addEventListener('abort', () => no(init.signal.reason))), c = criarZernio({ acesso: async () => 't', conta: 'u:w', base: 'http://x', fetch: lento, tempoTesteMs: 20, tempoChamadaMs: 20 });
  await assert.rejects(c.testar(), { code: 'SEM_CONEXAO' }); await assert.rejects(c.lerPost('p'), { code: 'SEM_CONEXAO' });
  const ac = new AbortController(), p = c.criarPost(corpo(), ac.signal); ac.abort(new Error('Parado.')); await assert.rejects(p, e => !(e instanceof ErroDoServico) && e.message === 'Parado.');
  for (const estranho of ['<html>', '{}']) await assert.rejects(comResposta(200, estranho).postsPorExterno('f1:1'), { code: 'SEM_CONEXAO' }, 'não é "não existe nada"');
});

// ---------- the access ----------
test('acesso vencido: renova uma vez só, mesmo com duas chamadas juntas, e repete as duas', async t => {
  const { z, cliente } = await cenario(t); let token = 'velho', renovacoes = 0;
  const c = cliente({ acesso: async ({ renovar }) => { if (renovar) { renovacoes++; await new Promise(r => setTimeout(r, 20)); token = TOKEN_ZERNIO; } return token; } });
  const [a, b] = await Promise.all([c.contas(), c.postsPorExterno('f1:1')]); assert.equal(a.length, 3); assert.deepEqual(b, []); assert.equal(renovacoes, 1); assert.equal(z.pedidos.length, 4);
});

test('a resposta que chega depois da renovação usa o acesso novo, sem renovar de novo', async () => {
  let token = 'velho', renovacoes = 0;
  const c = criarZernio({ conta: 'u:w', base: 'http://x', acesso: async ({ renovar }) => { if (renovar) { renovacoes++; token = 'novo'; } return token; },
    fetch: async (url, { headers }) => { if (url.includes('externalId')) await new Promise(r => setTimeout(r, 30)); return headers.authorization === 'Bearer novo' ? json(200, { data: [], pagination: { hasMore: false, nextCursor: null } }) : json(401, erroDe('invalid_credentials')); } });
  await Promise.all([c.contas(), c.postsPorExterno('f1:1')]); assert.equal(renovacoes, 1);
});

test('renovou e continuou recusado: CHAVE, sem insistir; rede desligada nem renova', async t => {
  const { z, cliente } = await cenario(t); let renovacoes = 0; const c = cliente({ acesso: async ({ renovar }) => { if (renovar) renovacoes++; return 'token_secreto_errado'; } });
  await assert.rejects(c.contas(), e => e.code === 'CHAVE' && !JSON.stringify([e.message, e]).includes('token_secreto')); assert.equal(renovacoes, 1); assert.equal(z.pedidos.length, 2);
  z.falhar('GET /accounts', { status: 401, code: 'reconnect_required' }); await assert.rejects(c.contas(), { code: 'REDE' }); assert.equal(renovacoes, 1);
});

test('o acesso vence bem no criar: o post sai uma vez, com a mesma chave de envio', async t => {
  const { z, cliente } = await cenario(t); let token = 'velho'; const c = cliente({ acesso: async ({ renovar }) => { if (renovar) token = TOKEN_ZERNIO; return token; } });
  assert.equal((await c.criarPost(corpo())).id, 'post_1'); assert.equal(z.posts.length, 1);
  const [a, b] = z.feitos('POST /posts'); assert.ok(a.cabecalhos['idempotency-key']); assert.equal(a.cabecalhos['idempotency-key'], b.cabecalhos['idempotency-key']);
});

// ---------- sending ----------
test('subir: três passos, sem a credencial no arquivo, e devolve o endereço confirmado', async t => {
  const { z, pasta, c } = await cenario(t), mp4 = path.join(pasta, 'final.mp4'); fs.writeFileSync(mp4, 'video-de-mentira');
  assert.equal(await c.subir(mp4), 'https://media.exemplo.com/up_1');
  assert.deepEqual(z.pedidos.map(p => `${p.metodo} ${p.caminho.split('?')[0]}`), ['POST /v2/media/uploads', 'PUT /arquivo/up_1', 'POST /v2/media/uploads/up_1/complete']);
  const [criar, put] = z.pedidos; assert.deepEqual(JSON.parse(criar.corpo), { filename: 'final.mp4', contentType: 'video/mp4', size: 16 }); assert.ok(criar.cabecalhos['idempotency-key']);
  assert.equal(put.cabecalhos.authorization, undefined); assert.equal(put.cabecalhos['content-type'], 'video/mp4'); assert.equal(put.corpo, 'video-de-mentira');
  await c.subir(mp4); assert.notEqual(z.feitos('POST /media/uploads')[1].cabecalhos['idempotency-key'], criar.cabecalhos['idempotency-key'], 'cada envio de arquivo é outro');
  fs.writeFileSync(path.join(pasta, 'a.txt'), 'x'); await assert.rejects(c.subir(path.join(pasta, 'a.txt')), /tipo de arquivo/);
  z.falhar('PUT /arquivo/:id', { status: 403 }); await assert.rejects(c.subir(mp4), { code: 'RECUSADO', status: 403, message: 'Não consegui mandar o arquivo pro Zernio.' });
});

test('criarPost e postsPorExterno: agendado, na hora e a busca pelo nome', async t => {
  const { z, c, daqui } = await cenario(t);
  assert.deepEqual(await c.criarPost(corpo({ quando: daqui(DIA) })), { id: 'post_1', status: 'scheduled' });
  await c.criarPost(corpo({ ficha: { ...VIDEO, id: 'f2' }, mediaUrls: ['https://m/2.mp4'], externalId: 'f2:1' }));
  assert.deepEqual(await c.postsPorExterno('f1:1'), [{ id: 'post_1', status: 'scheduled', external_id: 'f1:1' }]); assert.deepEqual(await c.postsPorExterno('f1:2'), []);
  z.paginaVaziaAntes = true; assert.equal((await c.postsPorExterno('f1:1')).length, 1, 'página vazia não é o fim');
  assert.ok(z.pedidos.at(-1).caminho.includes('externalId=f1%3A1'));
  const surdo = comResposta(200, { data: [{ id: 'p9', status: 'scheduled', externalId: 'outra:1' }], pagination: { hasMore: false, nextCursor: null } }); assert.deepEqual(await surdo.postsPorExterno('f1:1'), [], 'se o filtro for ignorado, o de outro não passa');
});

test('resposta perdida depois de gravar: o erro não diz que nada aconteceu, e a busca acha o post', async t => {
  for (const falha of [{}, { status: 500 }, { status: 504 }, { status: 201, texto: '{"id":"po' }]) {
    const { z, c, daqui } = await cenario(t); z.falhar('POST /posts', { ...falha, depoisDeGravar: true });
    await assert.rejects(c.criarPost(corpo({ quando: daqui(DIA) })), e => e.code !== 'CHAVE' && !(e.status < 500), JSON.stringify(falha)); // how lib/publicar.mjs tells a clear refusal
    assert.deepEqual((await c.postsPorExterno('f1:1')).map(p => p.id), ['post_1']); assert.equal((await c.criarPost(corpo({ quando: z.posts[0].scheduledFor }))).id, 'post_1'); assert.equal(z.posts.length, 1);
  }
});

test('duplicado: se é o nosso, é ele; se é de outro, recusa', async t => {
  const { z, c, daqui } = await cenario(t), quando = daqui(DIA); await c.criarPost(corpo({ quando }));
  z.falhar('POST /posts', { status: 409, code: 'duplicate_content', details: { existingPostId: 'post_1' } });
  assert.deepEqual(await c.criarPost(corpo({ quando })), { id: 'post_1', status: 'scheduled' });
  await assert.rejects(c.criarPost(corpo({ quando, externalId: 'f9:1' })), { code: 'RECUSADO', status: 409, message: 'O Zernio já recebeu um post igual a este nas últimas 24 horas.' });
  assert.equal(z.posts.length, 1);
});

test('duplicado nosso, mas com outra data ou outras redes: ninguém diz que foi o pedido de agora', async t => {
  const incerto = e => e.code === 'INCERTO' && e.status === undefined;
  const { z, c, daqui } = await cenario(t), quando = daqui(DIA); await c.criarPost(corpo({ quando }));
  await assert.rejects(c.criarPost(corpo({ quando: daqui(2 * DIA) })), incerto); await assert.rejects(c.criarPost(corpo()), incerto, 'agora, e o que existe é de amanhã'); await assert.rejects(c.criarPost(corpo({ quando, contas: [TT] })), incerto);
  z.falhar('GET /posts/:id'); await assert.rejects(c.criarPost(corpo({ quando: daqui(3 * DIA) })), incerto, 'sem conseguir ler o que existe');
  z.falhar('POST /posts', { status: 409, code: 'duplicate_content', details: { existingPostId: 'de_ninguem' } }); await assert.rejects(c.criarPost(corpo({ quando })), { code: 'RECUSADO', status: 409 });
});

test('o primeiro pedido ainda está rodando lá: não é recusa', async t => {
  const { z, c } = await cenario(t); z.falhar('POST /posts', { status: 409, code: 'idempotency_conflict' });
  await assert.rejects(c.criarPost(corpo()), e => e.code === 'INCERTO' && e.status === undefined);
});

// ---------- reading ----------
test('lerPost: cada status, no formato que o resto da Oficina lê', async t => {
  const { z, c, daqui } = await cenario(t), quando = daqui(DIA); await c.criarPost(corpo({ quando }));
  assert.deepEqual(await c.lerPost('post_1'), { id: 'post_1', status: 'scheduled', scheduled_at: quando, created_at: z.posts[0].createdAt, external_id: 'f1:1', caption: LEGENDA, social_accounts: [{ id: 'acc_tt', platform: 'tiktok', username: '@teste' }, { id: 'acc_ig', platform: 'instagram', username: '@teste' }], parada: [] });
  const le = async (status, mais = {}) => { z.mudarPost('post_1', { status, scheduledFor: quando, ...mais }); const p = await c.lerPost('post_1'); return [p.status, p.scheduled_at]; };
  assert.deepEqual(await le('publishing'), ['processing', quando]);
  for (const s of ['published', 'partial', 'failed', 'cancelled']) assert.deepEqual(await le(s), ['processed', quando], s);
  for (const s of ['draft', 'pending_approval']) assert.deepEqual(await le(s), ['scheduled', null], s);
  assert.deepEqual(await le('um_novo'), ['processing', quando], 'o que não se conhece não é apagado');
  assert.deepEqual(await comResposta(200, { id: 'p', status: 'scheduled', scheduledFor: null, platforms: [] }).lerPost('p').then(p => p.status), 'processing', 'agendado sem data está saindo');
});

test('lerPost: null só quando o Zernio diz que o post não existe', async t => {
  const { z, c } = await cenario(t); assert.equal(await c.lerPost('post_9'), null); assert.equal(await c.dataDoPost('post_9'), null); assert.deepEqual(await c.resultados('post_9'), []);
  z.falhar('GET /posts/:id', { status: 404, code: 'platform_api_error' }); await assert.rejects(c.lerPost('post_9'), e => e.status !== 404 && !(e.status < 500));
  z.falhar('GET /posts/:id', { status: 404, texto: '<html>' }); await assert.rejects(c.cancelar('post_9'), e => e.status !== 404 && !(e.status < 500));
  z.falhar('GET /posts/:id', { status: 429, code: 'rate_limited' }); await assert.rejects(c.lerPost('post_9'), { status: 429 });
});

test('resultados: só as redes que terminaram, com o motivo de quem falhou', async t => {
  const { z, c } = await cenario(t); z.falharEm('acc_ig', { message: 'Video too short', category: 'user_content', source: 'user' }); await c.criarPost(corpo());
  // The TikTok draft has the id of the delivery and no address: it is what a real account answered.
  const tt = { postId: 'post_1', conta: 'acc_tt', ok: true, idNaRede: 'v_inbox_url~v2.7390000000000000000', link: null, erro: null }, ig = { postId: 'post_1', conta: 'acc_ig', ok: false, idNaRede: null, link: null, erro: 'Video too short' };
  assert.deepEqual(await c.resultados('post_1'), [tt, ig]);
  for (const status of ['pending', 'processing', 'uploading']) { z.posts[0].platforms[0].status = status; assert.deepEqual(await c.resultados('post_1'), [ig], status); }
  Object.assign(z.posts[0].platforms[0], { status: 'cancelled', platformPostId: null, platformPostUrl: null }); assert.deepEqual((await c.resultados('post_1'))[0], { ...tt, ok: false, idNaRede: null, link: null, erro: 'O envio pra esta rede foi cancelado no Zernio.' });
});

test('cancelar apaga; o que já não existe é 404, e o que já saiu é uma recusa clara', async t => {
  const { z, c, daqui } = await cenario(t); await c.criarPost(corpo({ quando: daqui(DIA) })); await c.cancelar('post_1'); assert.deepEqual(await c.postsPorExterno('f1:1'), []);
  await assert.rejects(c.cancelar('post_1'), { code: 'RECUSADO', status: 404 });
  await c.criarPost(corpo({ externalId: 'f1:2' })); await assert.rejects(c.cancelar('post_2'), { code: 'RECUSADO', status: 409, message: 'Esse post já saiu, então não dá mais pra cancelar por aqui.' });
  await c.criarPost(corpo({ mediaUrls: ['b'], quando: daqui(DIA), externalId: 'f1:3' })); z.falhar('DELETE /posts/:id', { depoisDeGravar: true }); await assert.rejects(c.cancelar('post_3'), { code: 'SEM_CONEXAO' }); assert.equal(await c.lerPost('post_3'), null);
});

test('cancelar recusa, sem apagar nada, o que já começou a sair em qualquer rede', async t => {
  const { z, c, daqui } = await cenario(t); await c.criarPost(corpo({ quando: daqui(DIA) })); const p = z.posts[0], [tt] = p.platforms, tentar = async (status, dela) => { p.status = status; tt.status = dela; await assert.rejects(c.cancelar('post_1'), e => e.code === 'RECUSADO' && e.status === 409, `${status} ${dela}`); assert.notEqual((await c.lerPost('post_1')).status, 'scheduled'); };
  for (const dela of ['processing', 'uploading', 'published']) for (const status of ['scheduled', 'publishing']) await tentar(status, dela);
  for (const status of ['publishing', 'partial', 'published']) await tentar(status, 'pending');
  assert.equal(z.feitos('DELETE /posts/:id').length, 0); assert.equal(z.vivos().length, 1);
  for (const status of ['draft', 'failed', 'cancelled', 'scheduled']) { Object.assign(p, { status, apagado: false }); tt.status = status === 'failed' ? 'failed' : 'pending'; await c.cancelar('post_1'); assert.equal(p.apagado, true, status); }
});

test('o que já está saindo: Cancelar deixa agendado, e Voltar mesmo assim diz que ficou guardado', async t => {
  const { z, c, daqui } = await cenario(t); await c.criarPost(corpo({ contas: [TT], quando: daqui(DIA) })); Object.assign(z.posts[0], { status: 'publishing' }); z.posts[0].platforms[0].status = 'uploading';
  const ficha = quando => ({ id: 'f1', etapa: 'agendado', historico: [], publicacao: { chave: c.impressao, pedido: { quando }, contas: { acc_tt: { plataforma: 'tiktok', status: 'esperando', postId: 'post_1' } } } }), eventos = [];
  const comFicha = f => ({ store: { carregar: () => f }, orquestrador: { evento: (id, ev) => { eventos.push(ev); if (ev.tipo === 'cancelando') f.publicacao.cancelando = ev.em; return f; } }, cliente: c, id: 'f1' });
  await assert.rejects(cancelarAgendamento(comFicha(ficha(daqui(DIA)))), /já está sendo publicado/); assert.deepEqual(eventos.map(e => [e.tipo, !!e.em]), [['cancelando', true], ['cancelando', false]]);
  const velha = comFicha(ficha(daqui(-25 * 60))); await assert.rejects(conferirSeSaiu(velha), { code: 'ainda-guarda' });
  assert.deepEqual(await conferirSeSaiu({ ...velha, mesmoAssim: true }), { resultados: [], sumiram: ['post_1'], outraConta: [], guardados: ['post_1'] }); assert.equal(z.vivos().length, 1);
});

// Instagram went out, Facebook did not, and the ficha still waits for both. Through the real orquestrador, as the route does it.
async function metadeFora(t, fb, horas = 2) {
  const s = await cenario(t), { z, c, daqui, pasta } = s, FB = conta('acc_fb', 'facebook'); z.contas.push({ ...z.contas[2], id: 'acc_fb', platform: 'facebook' });
  await c.criarPost(corpo({ contas: [IG, FB], quando: daqui(DIA) })); const [ig, face] = z.posts[0].platforms; z.posts[0].status = 'partial';
  Object.assign(ig, { status: 'published', platformPostId: 'n1', platformPostUrl: 'https://x/1' }); Object.assign(face, fb);
  const store = new FichasStore(pasta); store.garantirPastas(); fs.mkdirSync(store.pasta('f1')); const orquestrador = new Orquestrador({ store, config: {}, cerebroDir: store.cerebroDir }), esperando = plataforma => ({ plataforma, usuario: '@teste', status: 'esperando', postId: 'post_1', idNaRede: null, link: null, erro: null });
  store.salvar({ ...criarFicha({ id: 'f1', porta: 'bruto', bruto: 'b.mp4' }), etapa: 'agendado', historico: [], publicacao: { chave: c.impressao, pedido: { quando: daqui(-60 * horas), contas: [IG, FB] }, tentativas: 1, postIds: ['post_1'], contas: { acc_ig: esperando('instagram'), acc_fb: esperando('facebook') }, pendentes: [] } });
  const ficha = () => store.carregar('f1'), status = () => Object.values(ficha().publicacao.contas).map(x => x.status);
  const facebooks = () => z.vivos().flatMap(p => p.platforms).filter(l => l.platform === 'facebook' && !['failed', 'cancelled'].includes(l.status)).length;
  // She sends Facebook again, if the ficha lets her, and then connects it again.
  const mandarDeNovo = async () => { if (ficha().publicacao.contas.acc_fb.status === 'falhou') await c.criarPost(corpo({ contas: [FB], mediaUrls: ['https://m/de-novo.mp4'], externalId: 'f1:2' })); };
  return { ...s, face, ficha, status, facebooks, mandarDeNovo, sair: (mesmoAssim = false, cliente = c) => voltarSemConfirmacao({ store, orquestrador, cliente, id: 'f1', mesmoAssim }), apagados: () => z.feitos('DELETE /posts/:id').length };
}
const PARADA = { status: 'pending', hold: { reason: 'account_inactive' } }, DELETE = 'DELETE /posts/:id';

test('Não saiu, com uma rede no ar e a outra parada: a parada sai do caminho, e o que já saiu fica anotado', async t => {
  for (const [horas, mesmoAssim] of [[2, false], [25, true]]) {
    const { z, sair, status, ficha, facebooks, mandarDeNovo } = await metadeFora(t, PARADA, horas); await sair(mesmoAssim); assert.deepEqual(status(), ['publicado', 'falhou']); assert.match(ficha().publicacao.contas.acc_fb.erro, /não existe mais/); assert.equal(ficha().publicacao.contas.acc_ig.link, 'https://x/1');
    assert.equal(z.vivos().length, 0, 'ligar a rede de novo não põe nada no ar'); await mandarDeNovo(); assert.equal(facebooks(), 1);
  }
});

test('Não saiu, com a outra rede saindo: nada é apagado, e a pessoa fica sabendo', async t => {
  for (const mudar of [s => { s.face.status = 'processing'; }, s => { s.face.status = 'uploading'; }, s => { Object.assign(s.face, PARADA); s.z.posts[0].platforms[0].status = 'uploading'; }]) {
    const cedo = await metadeFora(t, {}); mudar(cedo); await assert.rejects(cedo.sair(), e => /ainda está saindo/.test(e.message) && !e.code); await assert.rejects(cedo.sair(true), /ainda está saindo/);
    const s = await metadeFora(t, {}, 25); mudar(s); await assert.rejects(s.sair(), { code: 'ainda-guarda' }); await s.sair(true); assert.match(s.ficha().publicacao.contas.acc_fb.erro, /ainda guarda esse post/); assert.equal(cedo.apagados() + s.apagados(), 0);
  }
});

test('apagar a parada deu 503 e ela continua lá: pergunta, com o Instagram já anotado, e não deixa mandar outro Facebook', async t => {
  const s = await metadeFora(t, PARADA, 25); s.z.falhar(DELETE, { status: 503 }); await assert.rejects(s.sair(), { code: 'ainda-guarda' }); assert.deepEqual(s.status(), ['publicado', 'esperando']); await s.mandarDeNovo(); assert.equal(s.facebooks(), 1);
  await s.sair(); assert.deepEqual(s.status(), ['publicado', 'falhou']); assert.equal(s.facebooks(), 0); await s.mandarDeNovo(); assert.equal(s.facebooks(), 1);
  const m = await metadeFora(t, PARADA, 25); m.z.falhar(DELETE, { status: 503 }); await m.sair(true); assert.match(m.ficha().publicacao.contas.acc_fb.erro, /ainda guarda esse post/); assert.deepEqual(m.status(), ['publicado', 'falhou'], 'ela disse que é assim mesmo');
  const cedo = await metadeFora(t, PARADA); cedo.z.falhar(DELETE, { status: 503 }); await assert.rejects(cedo.sair(), e => /ainda está saindo/.test(e.message) && !e.code); assert.deepEqual(cedo.status(), ['publicado', 'esperando']);
});

test('apagada com a resposta perdida: relendo, está resolvido; sem conseguir reler, o segundo clique resolve, e o Instagram não se perde', async t => {
  const a = await metadeFora(t, PARADA); a.z.falhar(DELETE, { depoisDeGravar: true }); await a.sair(); assert.deepEqual(a.status(), ['publicado', 'falhou']); assert.equal(a.facebooks(), 0);
  const b = await metadeFora(t, PARADA, 25), cego = { ...b.c, cancelar: async (...x) => { await b.c.cancelar(...x); b.z.falhar('GET /posts/:id', { status: 503 }); throw new ErroDoServico('SEM_CONEXAO', 'caiu'); } };
  await assert.rejects(b.sair(false, cego), { code: 'ainda-guarda' }); assert.deepEqual(b.status(), ['publicado', 'esperando']); await b.mandarDeNovo(); assert.equal(b.facebooks(), 0);
  await b.sair(); assert.deepEqual(b.status(), ['publicado', 'falhou'], 'o post não existe mais lá, e o que ele tinha dito ficou'); await b.mandarDeNovo(); assert.equal(b.facebooks(), 1);
});

test('apagar a parada teve uma recusa clara: ainda está lá; login recusado diz que é o login', async t => {
  const d = await metadeFora(t, PARADA); d.z.falhar(DELETE, { status: 429, code: 'rate_limited' }); await assert.rejects(d.sair(), /ainda está saindo/); assert.equal(d.facebooks(), 1); assert.deepEqual(d.status(), ['publicado', 'esperando']);
  const e = await metadeFora(t, PARADA), semLogin = { ...e.c, cancelar: async () => { throw new ErroDoServico('CHAVE', 'x', 401); } }; await assert.rejects(e.sair(false, semLogin), { code: 'CHAVE' }); assert.equal(e.facebooks(), 1);
});

test('duas paradas, e a segunda não sai: a primeira não volta, e nada do que se soube se perde', async t => {
  const s = await metadeFora(t, PARADA, 25), f = s.ficha(); s.z.posts.push({ ...structuredClone(s.z.posts[0]), id: 'post_2' }); s.z.posts[1].platforms.shift(); s.z.posts[1].platforms[0].accountId = 'acc_f2'; s.z.posts[1].status = 'publishing'; f.publicacao.contas.acc_f2 = { ...f.publicacao.contas.acc_fb, postId: 'post_2' }; new FichasStore(s.pasta).salvar(f);
  const cliente = { ...s.c, cancelar: async (id, ...x) => { if (id === 'post_2') s.z.falhar(DELETE, { status: 503 }); return s.c.cancelar(id, ...x); } }; await assert.rejects(s.sair(false, cliente), { code: 'ainda-guarda' }); assert.deepEqual(s.status(), ['publicado', 'esperando', 'esperando']);
  await s.sair(); assert.deepEqual(s.status(), ['publicado', 'falhou', 'falhou']); assert.equal(s.z.vivos().length, 0);
});

test('cancelar: só com oQueFalta apaga o que já saiu em parte, e só se o resto está parado', async t => {
  const recusa = e => e.code === 'RECUSADO' && e.status === 409, tudo = { oQueFalta: true };
  const { z, c, face, apagados } = await metadeFora(t, PARADA); await assert.rejects(c.cancelar('post_1'), recusa); await assert.rejects(c.cancelar('post_1', undefined, {}), recusa);
  for (const outro of [{ status: 'processing', hold: undefined }, { status: 'uploading' }, { status: 'pending' }]) { Object.assign(face, outro); await assert.rejects(c.cancelar('post_1', undefined, tudo), recusa, JSON.stringify(outro)); }
  Object.assign(face, PARADA); const yt = { platform: 'youtube', accountId: 'acc_yt', status: 'published', scheduledFor: new Date(z.agora() + 10 * MIN).toISOString() }; z.posts[0].platforms.push(yt); await assert.rejects(c.cancelar('post_1', undefined, tudo), /YouTube/);
  assert.equal(apagados(), 0); z.posts[0].platforms.pop(); await c.cancelar('post_1', undefined, tudo); assert.equal(z.vivos().length, 0);
});

test('sem rede parada, conferirSeSaiu chama o cancelar como sempre chamou (Post for Me)', async () => {
  const pedidos = [], post = status => ({ id: 'p', status, social_accounts: [] }); let agora = 'scheduled';
  const cliente = { impressao: 'k', resultados: async () => [], lerPost: async () => post(agora), cancelar: async (...x) => { pedidos.push(x); } }, ficha = { id: 'f1', etapa: 'agendado', historico: [], publicacao: { chave: 'k', pedido: { quando: new Date(Date.now() - 25 * 60 * MIN).toISOString() }, contas: { a: { status: 'esperando', postId: 'p' } } } };
  const sair = mesmoAssim => conferirSeSaiu({ store: { carregar: () => ficha }, cliente, id: 'f1', mesmoAssim }); await assert.rejects(sair(false), { code: 'ainda-guarda' }); agora = 'processing'; await assert.rejects(sair(false), { code: 'ainda-guarda' }); assert.deepEqual(pedidos, [['p', undefined]]);
  await sair(true); assert.deepEqual(pedidos, [['p', undefined], ['p', undefined]]);
});

test('recusa por cobrança ou por acesso não diz que o post saiu', async t => {
  const { z, c, daqui } = await cenario(t); await c.criarPost(corpo({ quando: daqui(DIA) }));
  for (const [status, code] of [[402, 'COBRANCA'], [403, 'RECUSADO'], [409, 'RECUSADO']]) for (const [rota, fazer] of [['DELETE', () => c.cancelar('post_1')], ['PATCH', () => c.remarcar('post_1', daqui(5 * DIA))]]) {
    z.falhar(`${rota} /posts/:id`, { status, code: 'invalid_resource_state' }); await assert.rejects(fazer(), e => e.code === code && e.status === status && !/já saiu|publicado/.test(e.message), `${rota} ${status}`);
  }
  z.falhar('DELETE /posts/:id', { status: 400, code: 'invalid_resource_state' }); await assert.rejects(c.cancelar('post_1'), /já saiu/); z.falhar('PATCH /posts/:id', { status: 400, code: 'invalid_resource_state' }); await assert.rejects(c.remarcar('post_1', daqui(5 * DIA)), /já está sendo publicado/);
});

// ---------- held, and removed ----------
const comPernas = (platforms, mais = {}) => comResposta(200, { id: 'p', status: 'scheduled', scheduledFor: new Date(Date.now() + DIA * MIN).toISOString(), platforms: platforms.map(l => ({ accountId: l.platform, username: '@eu', status: 'pending', scheduledFor: null, ...l })), ...mais });
test('rede parada porque foi desligada: aparece com o motivo, e não como falha', async () => {
  const parada = { platform: 'twitter', hold: { reason: 'account_inactive' } }, fora = { platform: 'instagram', status: 'published', platformPostId: 'n1' };
  const c = comPernas([parada, fora], { status: 'partial' }); assert.deepEqual((await c.lerPost('p')).parada, [{ id: 'twitter', platform: 'x', username: '@eu', motivo: 'account_inactive' }]); assert.deepEqual((await c.resultados('p')).map(r => r.conta), ['instagram']);
  const so = await comPernas([parada], { scheduledFor: new Date(Date.now() - DIA * MIN).toISOString() }).lerPost('p'); assert.equal(so.status, 'scheduled'); assert.equal(so.parada.length, 1);
  assert.deepEqual((await comPernas([{ platform: 'instagram' }, { ...parada, status: 'failed' }]).lerPost('p')).parada, []);
  const yt = { scheduledFor: new Date(Date.now() + 10 * MIN).toISOString() }; assert.equal((await comPernas([{ platform: 'youtube', hold: { reason: 'account_parked' } }], yt).lerPost('p')).status, 'scheduled', 'parada, não sobe pro YouTube'); assert.equal((await comPernas([{ platform: 'youtube' }], yt).lerPost('p')).status, 'processing');
});

test('post tirado da rede não conta como no ar', async () => {
  const removido = { status: 'published', platformPostId: 'n1', platformPostUrl: 'https://x/1', removedFromPlatformAt: '2026-12-25T10:00:00.000Z' }, esperado = conta => ({ postId: 'p', conta, ok: false, idNaRede: null, link: null, erro: 'Este post saiu e depois foi tirado da rede. Confira lá antes de mandar de novo.' });
  assert.deepEqual(await comPernas([{ platform: 'instagram', ...removido }], { status: 'published' }).resultados('p'), [esperado('instagram')]);
  // Taken out of YouTube before its hour: it will not go out, so it holds nothing.
  const yt = comPernas([{ platform: 'youtube', ...removido }, { platform: 'instagram' }]); assert.deepEqual(await yt.resultados('p'), [esperado('youtube')]); assert.equal((await yt.lerPost('p')).status, 'scheduled'); await yt.cancelar('p');
});

// ---------- another date ----------
test('remarcar manda só a data nova, e confere', async t => {
  const { z, c, daqui } = await cenario(t), quando = daqui(DIA), novo = daqui(5 * DIA); await c.criarPost(corpo({ quando })); z.pedidos.length = 0;
  assert.deepEqual(await c.remarcar('post_1', novo), { de: quando }); assert.deepEqual(z.pedidos.map(p => p.metodo), ['GET', 'PATCH', 'GET']); assert.deepEqual(JSON.parse(z.pedidos[1].corpo), { scheduledFor: novo });
  assert.equal(await c.dataDoPost('post_1'), novo); await c.remarcar('post_1', novo); assert.equal(z.feitos('PATCH /posts/:id').length, 1, 'já está nessa data');
});

test('remarcar com hora passada, ou de um post que não está mais agendado, não manda nada', async t => {
  const { z, c, daqui } = await cenario(t), novo = daqui(5 * DIA); await c.criarPost(corpo({ quando: daqui(DIA) }));
  for (const em of [daqui(-1), daqui(1.9), 'amanhã', null]) await assert.rejects(c.remarcar('post_1', em), { code: 'RECUSADO', message: 'Escolha um horário daqui pra frente.' });
  z.mudarPost('post_1', { status: 'published' }); await assert.rejects(c.remarcar('post_1', novo), { message: 'Esse post já saiu.' });
  for (const status of ['draft', 'failed', 'cancelled', 'pending_approval']) { z.mudarPost('post_1', { status }); await assert.rejects(c.remarcar('post_1', novo), /não está mais agendado/, status); }
  z.mudarPost('post_1', { status: 'publishing' }); await assert.rejects(c.remarcar('post_1', novo), /já está sendo publicado/);
  z.mudarPost('post_1', { status: 'scheduled', scheduledFor: daqui(1.5) }); await assert.rejects(c.remarcar('post_1', novo), /já está sendo publicado/);
  await assert.rejects(c.remarcar('post_9', novo), e => e.status === 404 && /não existe mais/.test(e.message)); assert.equal(z.feitos('PATCH /posts/:id').length, 0);
});

test('a folga é conferida de novo depois da leitura, que pode demorar', async () => {
  let agora = Date.parse('2027-01-01T12:00:00Z'); const metodos = [];
  const c = criarZernio({ acesso: async () => 't', conta: 'u:w', base: 'http://x', agora: () => agora, fetch: async (url, { method }) => { metodos.push(method); agora += 90_000; return json(200, { id: 'p', status: 'scheduled', scheduledFor: '2027-01-05T12:00:00Z', platforms: [] }); } });
  await assert.rejects(c.remarcar('p', '2027-01-01T12:03:00.000Z'), /daqui pra frente/); assert.deepEqual(metodos, ['GET']);
});

test('remarcar com a resposta perdida: a releitura diz o que valeu, e sem ela ninguém sabe', async t => {
  const { z, c, daqui } = await cenario(t), quando = daqui(DIA), novo = daqui(5 * DIA), PATCH = 'PATCH /posts/:id'; await c.criarPost(corpo({ quando }));
  z.falhar(PATCH, { depoisDeGravar: true }); await c.remarcar('post_1', novo); assert.equal(z.posts[0].scheduledFor, novo);
  z.falhar(PATCH, { status: 504 }); await assert.rejects(c.remarcar('post_1', quando), e => e.incerto === true && e.code === 'INCERTO' && /não respondeu e a data ainda é a de antes/.test(e.message));
  const metade = criarZernio({ acesso: async () => TOKEN_ZERNIO, conta: CONTA_ZERNIO, base: z.base, fetch: async (url, o) => { if (o.method === 'PATCH') { await fetch(url, o); z.falhar('GET /posts/:id', { status: 503 }); throw new TypeError('caiu'); } return fetch(url, o); } });
  await assert.rejects(metade.remarcar('post_1', quando), e => e.incerto === true && /Não consegui confirmar/.test(e.message)); assert.equal(z.posts[0].scheduledFor, quando);
});

test('remarcar: recusa clara não mudou nada; o sim do serviço vale se a releitura cair; o sim que não mudou, não vale', async t => {
  const { z, c, daqui } = await cenario(t), quando = daqui(DIA), novo = daqui(5 * DIA), PATCH = 'PATCH /posts/:id'; await c.criarPost(corpo({ quando })); z.pedidos.length = 0;
  z.falhar(PATCH, { status: 429, code: 'rate_limited' }); await assert.rejects(c.remarcar('post_1', novo), e => e.status === 429 && !e.incerto); assert.equal(z.pedidos.length, 2);
  z.falhar(PATCH, { status: 401, code: 'reconnect_required' }); await assert.rejects(c.remarcar('post_1', novo), { code: 'REDE' }); assert.equal(z.posts[0].scheduledFor, quando);
  const cai = criarZernio({ acesso: async () => TOKEN_ZERNIO, conta: CONTA_ZERNIO, base: z.base, fetch: async (url, o) => { const r = await fetch(url, o); if (o.method === 'PATCH') z.falhar('GET /posts/:id'); return r; } }); assert.deepEqual(await cai.remarcar('post_1', novo), { de: quando });
  await assert.rejects(comResposta(200, { id: 'p', status: 'scheduled', scheduledFor: quando, platforms: [] }).remarcar('p', novo), e => e.incerto === true);
});

test('uma rede que ficou na data de antes não conta como remarcada', async () => {
  const antes = new Date(Date.now() + DIA * MIN).toISOString(), novo = new Date(Date.now() + 5 * DIA * MIN).toISOString(); let raiz = antes;
  const c = criarZernio({ acesso: async () => 't', conta: 'u:w', base: 'http://x', fetch: async (url, { method, body }) => { if (method === 'PATCH') raiz = JSON.parse(body).scheduledFor; return json(200, { id: 'p', status: 'scheduled', scheduledFor: raiz, platforms: [{ platform: 'instagram', accountId: 'a', status: 'pending', scheduledFor: antes }] }); } });
  await assert.rejects(c.remarcar('p', novo), e => e.incerto === true); assert.equal(await c.dataDoPost('p'), antes, 'vale a hora em que a rede sai');
});

// ---------- YouTube, which goes up 15 minutes before its hour ----------
test('YouTube já enviado e ainda fora do ar: está saindo, sem resultado, e não dá pra cancelar nem remarcar', async t => {
  for (const contas of [[YT], [YT, IG]]) {
    const { z, c, daqui } = await cenario(t), quando = daqui(60); await c.criarPost(corpo({ contas, quando }));
    assert.equal((await c.lerPost('post_1')).status, 'scheduled'); z.adiantar(50 * MIN); const { status, scheduled_at } = await c.lerPost('post_1');
    assert.equal(z.posts[0].platforms[0].status, 'published', 'lá, já diz publicado'); assert.deepEqual([status, scheduled_at], ['processing', quando]); assert.deepEqual(await c.resultados('post_1'), []); assert.deepEqual((await c.postsPorExterno('f1:1')).map(p => p.status), ['processing']);
    const antes = mudou(z).length, preso = e => e.code === 'RECUSADO' && e.status === 409 && /YouTube/.test(e.message);
    await assert.rejects(c.cancelar('post_1'), preso); await assert.rejects(c.remarcar('post_1', daqui(DIA)), preso); assert.equal(mudou(z).length, antes, 'nada foi mandado');
    z.adiantar(11 * MIN); assert.equal((await c.lerPost('post_1')).status, 'processed'); assert.deepEqual((await c.resultados('post_1')).map(r => [r.conta, r.ok]), contas.map(x => [x.id, true]));
  }
});

test('YouTube perto da hora, mesmo sem ter subido: já conta como saindo a 20 minutos; as outras redes seguem com 2', async t => {
  const { z, c, daqui } = await cenario(t); await c.criarPost(corpo({ contas: [YT], quando: daqui(18) })); assert.equal(z.posts[0].platforms[0].status, 'pending');
  assert.equal((await c.lerPost('post_1')).status, 'processing'); await assert.rejects(c.cancelar('post_1'), /YouTube/); assert.equal(z.vivos().length, 1);
  await c.criarPost(corpo({ quando: daqui(18), externalId: 'f2:1' })); assert.equal((await c.lerPost('post_2')).status, 'scheduled'); await c.remarcar('post_2', daqui(DIA)); await c.cancelar('post_2'); assert.equal(z.vivos().length, 1);
});

test('YouTube que falhou antes da hora aparece logo, e não segura mais nada', async t => {
  const { z, c, daqui } = await cenario(t); z.falharEm('acc_yt', { message: 'Upload limit' }); await c.criarPost(corpo({ contas: [YT, IG], quando: daqui(10) }));
  assert.deepEqual((await c.resultados('post_1')).map(r => [r.conta, r.erro]), [['acc_yt', 'Upload limit']]); assert.equal((await c.lerPost('post_1')).status, 'scheduled'); await c.cancelar('post_1'); assert.equal(z.vivos().length, 0);
});

// ---------- the numbers ----------
test('metricas e feed: o post certo, com os salvamentos no nome que a Análise lê', async t => {
  const { z, c } = await cenario(t); await c.criarPost(corpo()); await c.criarPost(corpo({ mediaUrls: ['b'], externalId: 'f2:1' }));
  const m = await c.metricas('acc_ig', 'rede_acc_ig_post_1'); assert.deepEqual({ ...m, postadoEm: null }, { idNaRede: 'rede_acc_ig_post_1', link: 'https://exemplo.com/acc_ig/post_1', legenda: LEGENDA, postadoEm: null, metricas: { views: 800, likes: 60, comments: 4, shares: 2, saved: 9 } }); assert.ok(Date.parse(m.postadoEm));
  assert.deepEqual(normalizarMetricas(m.metricas), { visualizacoes: 800, curtidas: 60, comentarios: 4, compartilhamentos: 2, salvamentos: 9 });
  assert.equal(await c.metricas('acc_ig', 'nao_existe'), null); assert.equal(await c.metricas('acc_tt', 'rede_acc_ig_post_1'), null, 'de outra conta');
  assert.deepEqual((await c.feed('acc_ig', 5)).map(i => i.idNaRede), ['rede_acc_ig_post_2', 'rede_acc_ig_post_1']); assert.equal((await c.feed('acc_ig', 1)).length, 1);
  const q = new URL(z.pedidos.at(-1).caminho, 'http://x').searchParams; assert.deepEqual(Object.fromEntries(q), { accountId: 'acc_ig', include: 'post', limit: '1' });
});

test('números que ainda não chegaram: o post existe, e os números são null, nunca zero', async t => {
  const { z, c } = await cenario(t); await c.criarPost(corpo()); z.mudarPost('post_1', { syncStatus: 'pending' });
  const m = await c.metricas('acc_ig', 'rede_acc_ig_post_1'); assert.equal(m.metricas, null); assert.equal(m.legenda, LEGENDA); assert.deepEqual(new Set(Object.values(normalizarMetricas(m.metricas))), new Set([null]));
  assert.equal((await c.feed('acc_ig'))[0].metricas, null);
});
