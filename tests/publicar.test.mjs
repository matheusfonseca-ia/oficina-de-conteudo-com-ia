import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { criarFicha, aplicar } from '../lib/ficha.mjs';
import { LIMITES_LEGENDA, NOMES_REDE, legendaDoPost, tituloDoPost, conferirLimites, rodarPublicacao } from '../lib/publicar.mjs';
import { montarCorpoZernio } from '../lib/zernio.mjs';
import { clienteDe, config as daConta, criarLa, iniciar } from './fixtures/zernio-de-envios.mjs';

const AGORA = Date.parse('2026-11-20T12:00:00Z');
const FUTURO = '2026-11-21T18:00:00Z';
const TT = { id: 'spc_tt', plataforma: 'tiktok', usuario: '@teste' };
const YT = { id: 'spc_yt', plataforma: 'youtube', usuario: 'Teste' };
const IG = { id: 'spc_ig', plataforma: 'instagram', usuario: '@teste' };
const POST = { legenda: 'Como a IA muda o varejo\nSegunda linha da legenda.', hashtags: ['#ia', '#varejo'], horario: '2026-11-21T18:00:00-03:00' };
const TITULO = 'IA no varejo agora';

// Ficha em `publicando`, montada só com `aplicar` (como o orquestrador faz).
function fichaPublicando({ contas = [TT, YT], quando = null, postagem = { ...POST, titulo: TITULO } } = {}) {
  let f = criarFicha({ id: 'v1', porta: 'bruto', bruto: 'bruto.mp4', agora: AGORA });
  f = aplicar(f, { tipo: 'concluiu' }, AGORA);                    // escolhas-edicao
  f = aplicar(f, { tipo: 'escolhas-prontas' }, AGORA);            // editando
  f = aplicar(f, { tipo: 'concluiu' }, AGORA);                    // aprovacao-video
  f = aplicar(f, { tipo: 'aprovou' }, AGORA);                     // exportando
  f = aplicar(f, { tipo: 'concluiu' }, AGORA);                    // postagem
  f = aplicar(f, { tipo: 'concluiu', dados: { postagem } }, AGORA);       // aprovacao-pacote
  f = aplicar(f, { tipo: 'aprovou', publicar: { contas, quando } }, AGORA);
  assert.equal(f.etapa, 'publicando');
  return f;
}

async function cenario(t, { modo, videoNoDisco = true } = {}) {
  const zernio = await iniciar({ modo });
  t.after(() => zernio.fechar());
  const pastaVideo = fs.mkdtempSync(path.join(os.tmpdir(), 'ofc-publicar-'));
  t.after(() => fs.rmSync(pastaVideo, { recursive: true, force: true }));
  if (videoNoDisco) { fs.mkdirSync(path.join(pastaVideo, 'edit')); fs.writeFileSync(path.join(pastaVideo, 'edit', 'final.mp4'), 'video-de-mentira'); }
  const cliente = clienteDe(zernio);
  const config = { dados: fs.mkdtempSync(path.join(os.tmpdir(), 'ofc-publicar-dados-')) };
  t.after(() => fs.rmSync(config.dados, { recursive: true, force: true }));
  return { zernio, pastaVideo, cliente, config, rodar: (ficha, extra = {}) => rodarPublicacao({ pastaVideo, ficha, config, deps: { cliente }, agora: AGORA, ...extra }) };
}
const uploads = zernio => zernio.chamadas.filter(c => c.metodo === 'PUT');
const criacoes = zernio => zernio.chamadas.filter(c => c.metodo === 'POST' && c.caminho === '/v2/posts');
const corpos = zernio => criacoes(zernio).map(c => JSON.parse(c.corpo)), contasDe = corpo => corpo.platforms.map(p => p.accountId);

test('limites e nomes das redes', () => {
  assert.deepEqual(LIMITES_LEGENDA, { instagram: 2200, facebook: 63206, threads: 500, x: 280, linkedin: 3000, tiktok: 4000, tiktok_business: 4000, youtube: 5000, pinterest: 800, bluesky: 300 });
  assert.deepEqual(NOMES_REDE, { instagram: 'Instagram', facebook: 'Facebook', threads: 'Threads', x: 'X', linkedin: 'LinkedIn', tiktok: 'TikTok', tiktok_business: 'TikTok', youtube: 'YouTube', pinterest: 'Pinterest', bluesky: 'Bluesky' });
});

test('legendaDoPost junta a legenda e as hashtags, e sem hashtags fica só a legenda', () => {
  assert.equal(legendaDoPost({ legenda: 'Oi', hashtags: ['#a', '#b'] }), 'Oi\n\n#a #b');
  assert.equal(legendaDoPost({ legenda: 'Oi', hashtags: [] }), 'Oi');
  assert.equal(legendaDoPost({ legenda: 'Oi' }), 'Oi');
});

test('tituloDoPost usa o título escrito com a legenda; sem ele, a primeira linha dela; corta em 100', () => {
  assert.equal(tituloDoPost({ postagem: { ...POST, titulo: '  Outro\n título ' } }), 'Outro título');
  assert.equal(tituloDoPost({ postagem: POST }), 'Como a IA muda o varejo');
  assert.equal(tituloDoPost({ postagem: { ...POST, titulo: '  ' } }), 'Como a IA muda o varejo');
  assert.equal(tituloDoPost({ postagem: { legenda: '\n\n  Primeira linha de verdade  \nresto', hashtags: [] } }), 'Primeira linha de verdade');
  const longo = 'a'.repeat(150);
  assert.equal(tituloDoPost({ postagem: { legenda: longo, hashtags: [] } }).length, 100);
  assert.equal(tituloDoPost({ postagem: { ...POST, titulo: longo } }).length, 100);
});

test('conferirLimites recusa a rede que estoura e deixa passar sem ela', () => {
  const legenda = 'a'.repeat(300);
  assert.throws(() => conferirLimites(legenda, [TT, { id: 'spc_x', plataforma: 'x', usuario: '@x' }]),
    /A legenda passa do limite do X \(280 caracteres\)\. Desmarque essa rede ou peça uma legenda mais curta\./);
  assert.doesNotThrow(() => conferirLimites(legenda, [TT, YT, IG]));
  assert.doesNotThrow(() => conferirLimites('a'.repeat(280), [{ id: 'spc_x', plataforma: 'x' }]));
  // a primeira rede estourada é a que aparece na mensagem
  assert.throws(() => conferirLimites('a'.repeat(3000), [IG, { id: 'spc_b', plataforma: 'bluesky' }]), /limite do Instagram \(2200 caracteres\)/);
  // rede que eu não conheço não trava
  assert.doesNotThrow(() => conferirLimites(legenda, [{ id: 'spc_n', plataforma: 'rede-nova' }]));
});

test('rodarPublicacao sobe só o vídeo, cria 1 post com external_id e devolve as contas esperando', async t => {
  const { zernio, rodar } = await cenario(t);
  const ficha = fichaPublicando();
  const pub = await rodar(ficha);
  assert.deepEqual(uploads(zernio).map(c => c.cabecalhos['content-type']), ['video/mp4']);
  assert.equal(zernio.posts.length, 1);
  const [corpo] = corpos(zernio);
  assert.equal(corpo.externalId, 'v1:1');
  assert.deepEqual(contasDe(corpo), ['spc_tt', 'spc_yt']);
  assert.deepEqual(uploads(zernio).map(c => c.corpo), ['video-de-mentira']);
  assert.match(corpo.mediaItems[0].url, /\/up_1$/); assert.equal('thumbnail' in corpo.mediaItems[0], false);
  assert.deepEqual([corpo.publishNow, 'scheduledFor' in corpo], [true, false]);
  assert.equal(corpo.platforms[0].platformOptions.draft, true);
  assert.equal(pub.tentativas, 1); assert.deepEqual(pub.postIds, ['sp_1']);
  assert.deepEqual(pub.pendentes, []); assert.equal(pub.erro, null);
  for (const id of ['spc_tt', 'spc_yt']) {
    assert.equal(pub.contas[id].status, 'esperando'); assert.equal(pub.contas[id].postId, 'sp_1'); assert.equal(pub.contas[id].erro, null);
  }
  assert.deepEqual(pub.pedido, ficha.publicacao.pedido);
  assert.equal(ficha.publicacao.tentativas, 0); // a ficha de entrada não é alterada
  assert.deepEqual(ficha.publicacao.pendentes, ['spc_tt', 'spc_yt']);
  // e a ficha aceita o registro: vai pra agendado
  assert.equal(aplicar(ficha, { tipo: 'concluiu', dados: { publicacao: pub } }, AGORA).etapa, 'agendado');
});

test('rodarPublicacao agendado leva a hora do pedido', async t => {
  const { zernio, rodar } = await cenario(t);
  await rodar(fichaPublicando({ quando: FUTURO }), { agora: AGORA });
  assert.equal(corpos(zernio)[0].scheduledFor, new Date(FUTURO).toISOString());
});

test('rodarPublicacao com o horário vencido há até 10 minutos (ou a menos de 1 minuto) publica agora, sem hora', async t => {
  const { zernio, rodar } = await cenario(t);
  const ficha = fichaPublicando({ quando: FUTURO });
  await rodar(ficha, { agora: Date.parse(FUTURO) + 10 * 60_000 }); // upload demorado: 10 minutos depois
  assert.equal(corpos(zernio)[0].publishNow, true);
  ficha.id = 'v2';
  await rodar(ficha, { agora: Date.parse(FUTURO) - 30_000 }); // upload demorado: faltam 30 s
  assert.equal(zernio.posts[1].external_id, 'v2:1'); assert.equal(corpos(zernio)[1].publishNow, true);
  ficha.id = 'v3';
  await rodar(ficha, { agora: Date.parse(FUTURO) - 5 * 60_000 }); // faltam 5 minutos: ainda agenda
  assert.equal(corpos(zernio)[2].scheduledFor, new Date(FUTURO).toISOString());
});

test('I1: se a busca pelo nome devolve um post de outro envio, ele não é reaproveitado', async t => {
  const { zernio, cliente, rodar } = await cenario(t); await criarLa(zernio, [TT], 'outra-ficha:1');
  const pub = await rodar(fichaPublicando(), { deps: { cliente: { ...cliente, postsPorExterno: async () => [{ id: 'sp_1', status: 'processed', external_id: 'outra-ficha:1' }] } } });
  assert.equal(zernio.posts.length, 2); assert.equal(zernio.posts[1].external_id, 'v1:1');
  assert.deepEqual(pub.postIds, ['sp_2']); assert.equal(pub.contas.spc_tt.postId, 'sp_2');
});

test('rodarPublicacao: sem edit/final.mp4 avisa antes de subir qualquer coisa', async t => {
  const { zernio, rodar } = await cenario(t, { videoNoDisco: false });
  await assert.rejects(rodar(fichaPublicando()), { message: 'Não achei o vídeo exportado (edit/final.mp4). Exporte de novo na sala de Edição.' });
  assert.equal(uploads(zernio).length, 0);
  assert.equal(zernio.chamadas.some(c => c.caminho === '/v2/media/uploads'), false);
  assert.equal(criacoes(zernio).length, 0);
});

test('Review Focus 1: post já criado com o mesmo external_id é reaproveitado, sem upload nem novo POST', async t => {
  const { zernio, rodar } = await cenario(t);
  await criarLa(zernio, [TT, YT], 'v1:1'); // já criado antes de a Oficina fechar
  const antes = zernio.chamadas.length;
  const pub = await rodar(fichaPublicando());
  const novas = zernio.chamadas.slice(antes);
  assert.equal(novas.some(c => c.metodo === 'PUT'), false);
  assert.equal(novas.some(c => c.caminho === '/v2/media/uploads'), false);
  assert.equal(novas.some(c => c.metodo === 'POST'), false);
  assert.equal(zernio.posts.length, 1);
  assert.deepEqual(pub.postIds, ['sp_1']); assert.equal(pub.tentativas, 1);
  assert.equal(pub.contas.spc_tt.postId, 'sp_1'); assert.equal(pub.contas.spc_yt.status, 'esperando');
  assert.deepEqual(pub.pendentes, []);
});

test('o Zernio disse que sim sem dizer qual post: é um envio sem resposta, e nenhuma rede fica com erro inventado', async t => {
  const { cliente, rodar } = await cenario(t), ficha = fichaPublicando({ contas: [TT] }); await assert.rejects(rodar(ficha, { deps: { cliente: { ...cliente, criarPost: async () => ({}) } } }), e => e.semResposta === true && /Faltou a resposta.*Espere uns 3 minutos/.test(e.message));
});

test('reaproveitar o post existente vale mesmo sem o vídeo no disco', async t => {
  const { zernio, rodar } = await cenario(t, { videoNoDisco: false });
  await criarLa(zernio, [TT, YT], 'v1:1');
  const pub = await rodar(fichaPublicando());
  assert.equal(zernio.posts.length, 1); assert.deepEqual(pub.postIds, ['sp_1']);
});

test('um "Tentar de novo" depois de falhar na criação repete o mesmo external_id', async t => {
  const { zernio, cliente, rodar } = await cenario(t);
  const ficha = fichaPublicando();
  let falhou = false;
  const quebrado = { ...cliente, criarPost: async (...a) => { if (!falhou) { falhou = true; throw Object.assign(new Error('O Zernio recusou o pedido.'), { status: 400 }); } return cliente.criarPost(...a); } };
  await assert.rejects(rodar(ficha, { deps: { cliente: quebrado } }), /recusou o pedido/);
  assert.equal(zernio.posts.length, 0);
  const pub = await rodar(ficha); // a ficha segue como estava: n continua 1
  assert.equal(zernio.posts[0].external_id, 'v1:1'); assert.equal(pub.tentativas, 1);
});

test('republicar: external_id novo (:2), só a conta pendente, e a outra fica intacta', async t => {
  const { zernio, rodar } = await cenario(t, { modo: 'falha-youtube' });
  let f = fichaPublicando();
  f = aplicar(f, { tipo: 'concluiu', dados: { publicacao: await rodar(f) } }, AGORA); // agendado
  const resultados = await clienteDe(zernio).resultados('sp_1');
  f = aplicar(f, { tipo: 'publicou', resultados }, AGORA);                           // tt publicado, yt falhou
  assert.equal(f.etapa, 'aguardando-numeros');
  f = aplicar(f, { tipo: 'republicar', conta: 'spc_yt' }, AGORA);
  assert.equal(f.etapa, 'publicando'); assert.deepEqual(f.publicacao.pendentes, ['spc_yt']); assert.equal(f.publicacao.tentativas, 1);
  const ttAntes = structuredClone(f.publicacao.contas.spc_tt);
  const pub = await rodar(f);
  assert.equal(zernio.posts.length, 2);
  assert.equal(zernio.posts[1].external_id, 'v1:2'); assert.deepEqual(zernio.posts[1].social_accounts, ['spc_yt']);
  assert.equal(pub.tentativas, 2); assert.deepEqual(pub.postIds, ['sp_1', 'sp_2']);
  assert.deepEqual(pub.contas.spc_tt, ttAntes);
  assert.equal(pub.contas.spc_tt.status, 'publicado');
  assert.equal(pub.contas.spc_yt.status, 'esperando'); assert.equal(pub.contas.spc_yt.postId, 'sp_2'); assert.equal(pub.contas.spc_yt.erro, null);
  assert.deepEqual(pub.pendentes, []);
});

test('limite de legenda: recusa antes de subir qualquer arquivo', async t => {
  const { zernio, rodar } = await cenario(t);
  const X = { id: 'spc_x', plataforma: 'x', usuario: '@x' };
  const ficha = fichaPublicando({ contas: [TT, X], postagem: { legenda: 'a'.repeat(300), hashtags: [], horario: POST.horario } });
  await assert.rejects(rodar(ficha), /limite do X \(280 caracteres\)/);
  assert.equal(zernio.chamadas.length, 0);
});

test('só as redes pendentes entram na checagem de limite', async t => {
  const { zernio, rodar } = await cenario(t);
  const X = { id: 'spc_x', plataforma: 'x', usuario: '@x' };
  const ficha = fichaPublicando({ contas: [TT, X], postagem: { legenda: 'a'.repeat(300), hashtags: [], horario: POST.horario } });
  ficha.publicacao.pendentes = ['spc_tt']; // o X já saiu em outra tentativa
  const pub = await rodar(ficha);
  assert.deepEqual(zernio.posts[0].social_accounts, ['spc_tt']);
  assert.equal(pub.contas.spc_tt.status, 'esperando'); assert.equal(pub.contas.spc_x.status, 'enviando');
});

test('sem login no Zernio, diz onde entrar, sem chamar a rede; e o login guardado vira o cliente padrão', async t => {
  const { zernio, pastaVideo, config } = await cenario(t), ficha = fichaPublicando(), guardar = quem => fs.writeFileSync(path.join(config.dados, 'config.json'), JSON.stringify(daConta(quem))), rodar = () => rodarPublicacao({ pastaVideo, ficha, config, agora: AGORA });
  const antes = { OFC_ZERNIO_URL: process.env.OFC_ZERNIO_URL, OFC_ZERNIO_LOGIN_URL: process.env.OFC_ZERNIO_LOGIN_URL }; Object.assign(process.env, { OFC_ZERNIO_URL: zernio.base, OFC_ZERNIO_LOGIN_URL: zernio.z.login }); t.after(() => { for (const [k, v] of Object.entries(antes)) if (v === undefined) delete process.env[k]; else process.env[k] = v; });
  await assert.rejects(rodar(), { message: 'Entre no Zernio pra publicar daqui (chefe → Conexões).' }); assert.equal(zernio.chamadas.length, 0);
  guardar('recusada'); await assert.rejects(rodar(), { code: 'CHAVE' }); assert.equal(zernio.posts.length, 0);
  guardar('a'); const pub = await rodar(); assert.equal(pub.contas.spc_tt.postId, 'sp_1'); assert.equal(zernio.posts.length, 1);
});
test('um envio que não é do Zernio não sai por ele: nem procura, nem sobe nada', async t => {
  const { zernio, rodar } = await cenario(t); for (const mexer of [f => { delete f.publicacao.servico; }, f => { f.publicacao.por = { nome: 'Outro', site: 'x' }; delete f.publicacao.servico; }]) { const f = fichaPublicando(); mexer(f); await assert.rejects(rodar(f), /não é do Zernio. Volte pra aprovação/); } assert.equal(zernio.chamadas.length, 0);
});

// ---- carousels ----
import { conferirMidia } from '../lib/publicar.mjs';
import { criarCarrossel } from '../lib/ficha.mjs';
const FB = { id: 'spc_fb', plataforma: 'facebook', usuario: 'Teste' };
function carrosselPublicando(contas = [IG, TT]) {
  let f = criarCarrossel({ id: 'c1', tema: 'Organizar a semana', agora: AGORA });
  f = { ...f, etapa: 'aprovacao-pacote', carrossel: { slides: 3, revisao: 1, avisos: 0 }, postagem: { ...POST, titulo: TITULO } };
  return aplicar(f, { tipo: 'aprovou', publicar: { contas, quando: null } }, AGORA);
}
function slidesNoDisco(t, nomes = ['c', 'a', 'b']) { // out of alphabetical order on purpose: what counts is the order of the list
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ofc-slides-')); t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return nomes.map(n => { const a = path.join(dir, `${n}.png`); fs.writeFileSync(a, `slide-${n}`); return a; });
}
test('o corpo do carrossel: os slides na ordem, como imagens, e no TikTok o título de foto com até 90 letras', () => {
  const ficha = { ...carrosselPublicando(), postagem: { legenda: 'x'.repeat(200), hashtags: [] } }, c = montarCorpoZernio({ ficha, contas: [IG, FB, TT], mediaUrls: ['a', 'b', 'c'], quando: null, externalId: 'x:1' });
  assert.deepEqual(c.mediaItems, ['a', 'b', 'c'].map(url => ({ type: 'image', url }))); assert.equal('platformOptions' in c.platforms[0], false); assert.equal('platformOptions' in c.platforms[1], false); assert.equal(c.platforms[2].customContent.length, 90); assert.equal(c.platforms[2].platformOptions.draft, true);
});
test('carrossel sobe todos os slides, um PNG por vez, e cria um post só', async t => {
  const { zernio, rodar } = await cenario(t, { videoNoDisco: false }), arquivos = slidesNoDisco(t);
  const r = await rodar(carrosselPublicando(), { carrosseis: { arquivos: () => arquivos } });
  assert.deepEqual(uploads(zernio).map(u => [u.corpo, u.cabecalhos['content-type'], 'authorization' in u.cabecalhos]), [['slide-c', 'image/png', false], ['slide-a', 'image/png', false], ['slide-b', 'image/png', false]]);
  assert.equal(criacoes(zernio).length, 1); assert.equal(zernio.posts[0].external_id, 'c1:1'); assert.deepEqual(corpos(zernio)[0].mediaItems.map(m => m.url.split('/').pop()), ['up_1', 'up_2', 'up_3']); assert.deepEqual(r.postIds, ['sp_1']);
});
test('caiu depois de criar o post: reaproveita e não sobe os slides de novo', async t => {
  const { zernio, rodar } = await cenario(t, { videoNoDisco: false }); await criarLa(zernio, [IG], 'c1:1');
  const r = await rodar(carrosselPublicando(), { carrosseis: { arquivos: () => { throw new Error('não era pra olhar os slides'); } } });
  assert.equal(uploads(zernio).length, 0); assert.equal(criacoes(zernio).length, 1); assert.deepEqual(r.postIds, ['sp_1']);
});
test('conferirMidia: no vídeo é o MP4, no carrossel são os slides prontos', async t => {
  const { pastaVideo } = await cenario(t), arquivos = slidesNoDisco(t); assert.deepEqual(conferirMidia({ ficha: fichaPublicando(), pastaVideo }), [path.join(pastaVideo, 'edit', 'final.mp4')]);
  assert.deepEqual(conferirMidia({ ficha: carrosselPublicando(), pastaVideo, carrosseis: { arquivos: () => arquivos } }), arquivos);
  assert.throws(() => conferirMidia({ ficha: carrosselPublicando(), pastaVideo, carrosseis: { arquivos: () => { throw new Error('Espere a imagem nova'); } } }), /Espere a imagem/);
});

// ---------- Zernio ----------
test('limite de legenda no TikTok: vídeo leva 2.200, e carrossel, 4.000', () => {
  const longa = 'a'.repeat(2201); assert.throws(() => conferirLimites(longa, [TT]), /TikTok \(2200 caracteres\)/); conferirLimites(longa, [TT], { carrossel: true }); conferirLimites('a'.repeat(2200), [TT]);
  assert.throws(() => conferirLimites('a'.repeat(4001), [TT], { carrossel: true }), /4000/);
});
test('a conta fica no registro, e o Facebook só recebe Reels quando se sabe que o vídeo é curto', async t => {
  const FB = { id: 'spc_fb', plataforma: 'facebook', usuario: 'Teste' }, dormir = async () => { throw new Error('sem ffprobe'); };
  for (const [nome, contas, medir, tipo] of [['curto', [FB, TT], async () => ({ duracao: 42 }), 'reel'], ['longo', [FB], async () => ({ duracao: 91 }), undefined], ['não dá pra medir', [FB], dormir, undefined], ['sem Facebook, nem mede', [TT], async () => { throw assert.fail('mediu'); }, undefined]]) await t.test(nome, async t => {
    const { zernio, cliente, pastaVideo, config } = await cenario(t), ficha = fichaPublicando({ contas }); ficha.publicacao.pedido.quando = new Date(Date.now() + 864e5).toISOString();
    const r = await rodarPublicacao({ pastaVideo, ficha, config, deps: { cliente, medir } }), [corpo] = corpos(zernio); assert.deepEqual([r.servico, r.chave], ['zernio', cliente.impressao]); assert.equal(corpo.scheduledFor, ficha.publicacao.pedido.quando); assert.equal(corpo.platforms.find(p => p.platform === 'facebook')?.platformOptions?.contentType, tipo);
  });
});
