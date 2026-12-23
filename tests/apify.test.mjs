import test from 'node:test';
import assert from 'node:assert/strict';
import { criarApify, lerReel, lerPostDoPerfil } from '../lib/apify.mjs';
import { acharVirais, mediana, mediaDoPerfil, semFixados, usuarioDoInstagram } from '../lib/virais.mjs';
import { iniciarApifyFalso, TOKEN_APIFY, reel, postDoPerfil } from './fixtures/apify-falso.mjs';

const subir = async (t, opcoes) => { const f = await iniciarApifyFalso(opcoes); t.after(() => f.fechar()); return { f, apify: criarApify({ chave: TOKEN_APIFY, base: f.base }) }; };
const HORA = 3600e3, AGORA = Date.parse('2026-12-23T12:00:00Z');
const post = (views, horas) => ({ codigo: 'x' + horas, em: AGORA - horas * HORA, views, legenda: '' });

test('the token goes in the header, never in the URL; every run has a spending cap', async t => {
  const { f, apify } = await subir(t);
  await apify.testar(); await apify.buscarReels('ia pra lojas'); await apify.videosDoPerfil('criador.um');
  assert.equal(f.chamadas.length, 3);
  assert.ok(f.chamadas.every(c => !c.caminho.includes(TOKEN_APIFY) && c.cabecalhos.authorization.endsWith(TOKEN_APIFY)));
  assert.ok(f.chamadas.slice(1).every(c => /maxTotalChargeUsd=0\.\d+/.test(c.caminho)));
  assert.deepEqual(f.chamadas[1].entrada, { query: 'ia pra lojas', maxResults: 12 });
  assert.deepEqual(f.chamadas[2].entrada, { instagramUsernames: ['criador.um'], postsPerProfile: 12, onlyVideo: true });
});

test('bad token, no credit and no internet are three different errors', async t => {
  const { f, apify } = await subir(t, { modo: 'sem-credito' });
  await assert.rejects(criarApify({ chave: 'errada', base: f.base }).testar(), e => e.code === 'CHAVE');
  await assert.rejects(apify.buscarReels('x'), e => e.code === 'CREDITO' && /créditos/.test(e.message));
  await assert.rejects(criarApify({ chave: TOKEN_APIFY, base: 'http://127.0.0.1:9' }).testar(), e => e.code === 'SEM_CONEXAO');
});

test('items without a code, an author or a date are dropped; hidden counters give no views', () => {
  assert.equal(lerReel({ noResults: true }), null);
  assert.equal(lerReel(reel('../../x', 'eu', 10)), null);
  assert.equal(lerReel(reel('ABCDE', 'eu', 10, { like_and_view_counts_disabled: true })).views, null);
  assert.equal(lerPostDoPerfil(postDoPerfil('ABCDE', 'eu', 10, 5, { is_video: false })), null);
  assert.equal(lerPostDoPerfil(postDoPerfil('ABCDE', 'eu', 10, 5, { is_ad: true })), null);
});

test('the average is the median of at least 5 videos older than 24 hours', () => {
  assert.equal(mediana([1, 100, 3]), 3); assert.equal(mediana([1, 3]), 2); assert.equal(mediana([]), null);
  assert.equal(mediaDoPerfil([post(9e6, 2), post(10, 30), post(20, 40), post(30, 50), post(40, 60), post(50, 70)], AGORA), 30); // the fresh one does not count
  assert.equal(mediaDoPerfil([post(9, 2), post(10, 30), post(20, 40), post(30, 50), post(40, 60)], AGORA), null); // only 4 are old enough
  assert.equal(mediaDoPerfil([0, 0, 0, 0, 0].map((v, i) => post(v, 30 + i)), AGORA), null); // never divides by zero
});

test('pinned posts on top do not count; an unordered list is left alone', () => {
  const velho = post(9e6, 9000), novos = [post(1, 30), post(2, 40), post(3, 50)];
  assert.deepEqual(semFixados([velho, ...novos]), novos);
  const bagunca = [post(1, 90), post(1, 10), post(1, 80), post(1, 20), post(1, 70), post(1, 30)];
  assert.equal(semFixados(bagunca).length, 6);
});

test('only Instagram profiles are looked up', () => {
  assert.equal(usuarioDoInstagram('@Eu.Aqui'), 'eu.aqui'); assert.equal(usuarioDoInstagram('https://www.instagram.com/eu/?hl=pt'), 'eu');
  for (const v of ['https://tiktok.com/@eu', 'https://instagram.com/reel/ABC/', 'https://instagram.com/p', 'nome solto', null]) assert.equal(usuarioDoInstagram(v), null, String(v));
});

test('acharVirais: views and "Nx a média" of each reel, best first, plus the hits of the admired people', async t => {
  const comHit = [postDoPerfil('HITZAO', 'admirada', 100_000, 40), ...[60, 90, 120, 150, 180].map((h, i) => postDoPerfil('COMUM' + i, 'admirada', 10_000, h))];
  const { f, apify } = await subir(t, { perfis: { admirada: comHit } });
  const c = await acharVirais({ apify, frases: ['ia pra lojas', 'vender com ia'], pessoas: ['@admirada', 'https://tiktok.com/@fora'] });
  assert.deepEqual(c.map(x => [x.criador, x.views, x.vezesAMedia]), [['@admirada', 100_000, 10], ['@criador.um', 170_000, 8.5], ['@criador.dois', 40_000, 2]]);
  assert.equal(c[1].url, 'https://www.instagram.com/reel/REEL_A/'); assert.equal(c[1].titulo, 'Post REEL_A'); assert.equal(c[1].perfil, 'https://www.instagram.com/criador.um/');
  assert.equal(f.chamadas.filter(x => x.caminho.includes('profile-posts')).length, 3); // one run per profile, the repeated reel does not repeat it
});

test('acharVirais: no profile data = views without the average; every search refused = the error', async t => {
  const quebrado = { buscarReels: async () => [{ codigo: 'ABCDE', usuario: 'eu', em: 1, views: 50, legenda: '' }], videosDoPerfil: async () => { throw new Error('x'); } };
  assert.deepEqual((await acharVirais({ apify: quebrado, frases: ['a'] })).map(c => [c.titulo, c.views, c.vezesAMedia]), [['Reel de @eu', 50, null]]);
  const { apify } = await subir(t, { modo: 'sem-credito' });
  await assert.rejects(acharVirais({ apify, frases: ['a', 'b'] }), e => e.code === 'CREDITO');
});

test('a long caption becomes a title cut between words', async () => {
  const legenda = 'Quem vê as marmitas prontas nem imagina o quanto elas facilitam a semana! Já perdi 10 kg me alimentando assim. Salva esse vídeo';
  const apify = { buscarReels: async () => [{ codigo: 'ABCDE', usuario: 'eu', em: 1, views: 50, legenda }], videosDoPerfil: async () => [] };
  assert.ok((await acharVirais({ apify, frases: ['a'] }))[0].titulo.endsWith('assim. Salva…'));
});

test('acharVirais stops when the Oficina closes', async () => {
  const c = new AbortController();
  const lento = { buscarReels: (_, s) => new Promise((_, no) => s.addEventListener('abort', () => no(s.reason))), videosDoPerfil: async () => [] };
  const p = acharVirais({ apify: lento, frases: ['a'], signal: c.signal });
  c.abort(new Error('fechou')); await assert.rejects(p, /fechou/);
});
