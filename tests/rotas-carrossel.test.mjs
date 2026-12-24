import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { criarServidor } from '../serve.mjs';
import { loadConfig, MOTOR } from '../config.mjs';
import { lerAprendizados } from '../lib/aprendizados.mjs';
import { salvarPerfil } from '../lib/cerebro.mjs';
import { PERFIL } from './fixtures/perfil.mjs';
import { baixarFalso } from './fixtures/baixar-falso.mjs';
import { fazerPNG } from './fixtures/png.mjs';
import { renderFalso } from './fixtures/carrossel.mjs';

const FAKE = path.join(import.meta.dirname, 'fixtures', 'claude-falso.mjs');
const postagem = async () => ({ opcoes: [1, 2, 3].map(n => ({ angulo: `A${n}`, titulo: `T${n}`, legenda: `Legenda ${n}`, hashtags: ['#ia'] })), horario: '2099-01-01T21:00:00.000Z', motivoHorario: '' });
const TEMA = { de: 'tema', texto: 'Organizar a semana', objetivo: 'ensinar', chamada: { para: 'comentar', palavra: 'GUIA' } };
async function subir(t, { runners = {}, estilo = true, render = renderFalso() } = {}) {
  const dados = fs.mkdtempSync(path.join(os.tmpdir(), 'ofc-rotas-')), skills = path.join(dados, 'skills'); fs.mkdirSync(path.join(skills, MOTOR, 'referencias'), { recursive: true }); fs.writeFileSync(path.join(skills, MOTOR, 'referencias', 'estilo-de-carrossel.md'), '#');
  const config = loadConfig({ OFC_DATA: dados, PORT: '0', OFC_CLAUDE_COMMAND: process.execPath, OFC_CLAUDE_PREFIX_ARGS: JSON.stringify([FAKE]), OFC_SKILLS: skills, OFC_MAQUINA: path.join(dados, 'maquina') });
  salvarPerfil(path.join(dados, 'cerebro'), PERFIL);
  const app = criarServidor({ config, checagem: () => ({ ok: true, mensagem: null, itens: [] }), intervaloCaixa: 0, relogio: false, runners: { postagem, renderizar: render, ...runners } });
  await new Promise(r => app.server.listen(0, '127.0.0.1', r)); app.iniciar(); t.after(() => app.fechar());
  const base = `http://127.0.0.1:${app.server.address().port}`, chamar = (method, p, body, headers = {}) => fetch(base + p, { method, headers: { 'x-oficina': '1', ...headers }, body: body instanceof Uint8Array ? body : body && JSON.stringify(body) });
  const post = async (p, b, h) => { const r = await chamar('POST', p, b, h); return { status: r.status, corpo: await r.json() }; }, get = p => fetch(base + p), ler = async p => (await get(p)).json(), estado = () => ler('/api/estado');
  const ate = async cond => { for (let i = 0; i < 200; i++) { const e = await estado(); if (cond(e)) return e; await new Promise(r => setTimeout(r, 25)); } throw new Error('demorou demais'); };
  const novoEstilo = async () => { const { corpo } = await post('/api/estilos-de-carrossel', {}); await app.desenhista.esperarOcioso(); return corpo.id; };
  if (estilo) await post(`/api/estilos-de-carrossel/${await novoEstilo()}/aprovar`);
  const pronto = async () => { const { corpo } = await post('/api/carrosseis', TEMA); await ate(e => e.videos.find(v => v.id === corpo.id)?.etapa === 'aprovacao-pacote'); return corpo.id; };
  return { app, base, dados, chamar, post, get, ler, estado, ate, novoEstilo, pronto, render };
}

test('do tema aos slides prontos, com o Claude falso e sem parar no meio', async t => {
  const { post, ate, ler, get, estado, app } = await subir(t), r = await post('/api/carrosseis', TEMA); assert.equal(r.status, 200); assert.equal(r.corpo.tipo, 'carrossel');
  const e = await ate(x => x.videos[0]?.etapa === 'aprovacao-pacote'), v = e.videos[0]; assert.equal(v.tema, 'Organizar a semana'); assert.equal(v.carrossel.slides, 6); assert.ok(v.capaEm); assert.deepEqual(v.imagens, { pendente: false, erro: null });
  const c = await ler(`/api/carrosseis/${v.id}`); assert.equal(c.slides.length, 6); assert.equal(c.slides[0].campos.titulo, 'Título revisado'); assert.equal(c.limites.capa.titulo, 60, 'o limite é o do estilo'); assert.equal(c.chamada.palavra, 'GUIA'); assert.equal(c.estilo.nome, 'Caderno de campo'); assert.ok(c.slides.every(s => s.pronta && s.digital));
  assert.doesNotMatch(JSON.stringify(c), /<svg|<div/); assert.equal((await ler('/api/marca')).palavra, 'GUIA');
  const img = await get(`/api/carrosseis/${v.id}/slides/s1.png?v=${c.slides[0].digital}`); assert.equal(img.status, 200); assert.equal(img.headers.get('content-type'), 'image/png'); assert.match(img.headers.get('cache-control'), /max-age/); assert.equal((await get(`/api/carrosseis/${v.id}/slides/s1.png?v=velha`)).status, 404);
  const zip = await get(`/api/carrosseis/${v.id}/baixar.zip`), b = Buffer.from(await zip.arrayBuffer()); assert.match(zip.headers.get('content-disposition'), /\.zip"/); assert.ok(b.includes('slide-06.png') && b.includes('Legenda 1') && b.includes('#ia'));
  assert.equal((await estado()).estilosDeCarrossel.aprovados, 1); assert.ok((await estado()).fotos.rev); assert.equal(app.orquestrador.limites.carrossel.max, 1);
});
test('texto colado: o título do cartão é a primeira linha; pedido errado é recusado com o motivo', async t => {
  const { post } = await subir(t), r = await post('/api/carrosseis', { ...TEMA, de: 'texto', texto: `Como cobrar sem vergonha\n\n${'texto '.repeat(50)}` }); assert.equal(r.corpo.tema, 'Como cobrar sem vergonha');
  for (const [troca, motivo] of [[{ texto: ' ' }, /tema/], [{ objetivo: 'xx' }, /objetivo/], [{ chamada: { para: 'comentar' } }, /palavra/]]) { const x = await post('/api/carrosseis', { ...TEMA, ...troca }); assert.equal(x.status, 400); assert.match(x.corpo.erro, motivo); }
});
test('mudar à mão: responde na hora, a imagem vem depois e aprovar antes disso é recusado', async t => {
  const { post, ler, get, ate, pronto, render } = await subir(t), id = await pronto(), u = `/api/carrosseis/${id}`; render.esperar = 300;
  const r = await post(`${u}/mudar`, { tipo: 'texto', slide: 's2', campos: { titulo: 'Outro' } }); assert.equal(r.status, 200); assert.equal(r.corpo.pendente, true); assert.equal(r.corpo.slides[1].campos.titulo, 'Outro'); assert.equal(r.corpo.slides[1].pronta, false);
  const a = await post(`/api/videos/${id}/evento`, { tipo: 'aprovou' }); assert.equal(a.status, 409); assert.match(a.corpo.erro, /Espere a imagem/); assert.equal((await get(`${u}/baixar.zip`)).status, 409);
  await ate(e => !e.videos[0].imagens.pendente); assert.equal((await ler(u)).legendasVelhas, true); assert.equal((await post(`/api/videos/${id}/evento`, { tipo: 'aprovou', opcao: 0 })).status, 200);
  assert.equal((await post(`${u}/mudar`, { tipo: 'texto', slide: 's2', campos: { titulo: 'x' } })).status, 409, 'aprovado não muda mais');
});
test('mudança impossível diz por quê e não muda nada', async t => {
  const { post, ler, pronto } = await subir(t), id = await pronto(), u = `/api/carrosseis/${id}`, antes = await ler(u);
  for (const [m, motivo, status] of [[{ tipo: 'mover', slide: 's1', para: 2 }, /capa/, 409], [{ tipo: 'tirar', slide: 's77' }, /não existe/, 409], [{ tipo: 'estilo', estilo: 'e99' }, /estilo/, 409], [{}, /mudança/, 400]]) { const r = await post(`${u}/mudar`, m); assert.equal(r.status, status, JSON.stringify(m)); assert.match(r.corpo.erro, motivo); }
  assert.deepEqual(await ler(u), antes);
});
test('pedir por escrito muda só o slide citado, mantém as legendas e vira aprendizado de carrossel', async t => {
  const { post, ler, ate, pronto, dados } = await subir(t), id = await pronto(), u = `/api/carrosseis/${id}`; assert.equal((await post(`${u}/pedir`, { texto: ' ' })).status, 409);
  const r = await post(`${u}/pedir`, { texto: 'menos texto', slides: ['s2'] }); assert.equal(r.status, 200); assert.equal((await post(`${u}/mudar`, { tipo: 'tirar', slide: 's3' })).status, 409, 'com a sala trabalhando nele');
  const e = await ate(x => x.videos[0].etapa === 'aprovacao-pacote'); assert.equal(e.videos[0].postagem.legenda, 'Legenda 1'); const c = await ler(u); assert.equal(c.slides[1].campos.titulo, 'Texto mudado'); assert.equal(c.desfazer, true); assert.equal(c.legendasVelhas, true);
  assert.match(lerAprendizados(path.join(dados, 'cerebro'), 'carrossel'), /menos texto/); assert.doesNotMatch(lerAprendizados(path.join(dados, 'cerebro'), 'roteiro'), /menos texto/);
  assert.equal((await post(`${u}/desfazer`)).status, 200); const d = await ler(u); assert.notEqual(d.slides[1].campos.titulo, 'Texto mudado'); assert.equal(d.desfazer, false); assert.equal((await post(`${u}/desfazer`)).status, 409);
});
test('trocar o objetivo refaz tudo e o desfazer traz o objetivo de antes', async t => {
  const { post, ler, ate, pronto } = await subir(t), id = await pronto(), u = `/api/carrosseis/${id}`, antes = await ler(u); assert.equal((await post(`${u}/objetivo`, { objetivo: 'vender', chamada: { para: 'xx' } })).status, 400);
  await post(`${u}/objetivo`, { objetivo: 'vender', chamada: { para: 'bio' } }); await ate(x => x.videos[0].etapa === 'aprovacao-pacote'); const c = await ler(u); assert.equal(c.objetivo, 'vender'); assert.notEqual(c.slides[0].id, antes.slides[0].id);
  await post(`${u}/desfazer`); const d = await ler(u); assert.equal(d.objetivo, 'ensinar'); assert.deepEqual(d.slides.map(s => s.id), antes.slides.map(s => s.id));
});
test('trocar o estilo guarda o de antes; refazer legendas traz outras', async t => {
  const { post, ler, ate, pronto, novoEstilo } = await subir(t), outro = await novoEstilo(); await post(`/api/estilos-de-carrossel/${outro}/aprovar`); const id = await pronto(), u = `/api/carrosseis/${id}`;
  await post(`${u}/mudar`, { tipo: 'estilo', estilo: outro }); assert.equal((await ler(u)).estilo.id, outro); assert.equal((await ler(u)).desfazer, true); await post(`${u}/desfazer`); assert.notEqual((await ler(u)).estilo.id, outro);
  assert.equal((await post(`${u}/legendas`)).status, 200); const e = await ate(x => x.videos[0].etapa === 'aprovacao-pacote'); assert.equal(e.videos[0].postagem.opcoes.length, 6);
});
test('recusar manda pra Cancelados e voltar traz pra mesma tela', async t => {
  const { post, ate, pronto } = await subir(t), id = await pronto(); assert.equal((await post(`/api/videos/${id}/evento`, { tipo: 'recusou-carrossel' })).corpo.etapa, 'cancelado'); await post(`/api/videos/${id}/evento`, { tipo: 'voltar-pra-edicao' }); await ate(e => e.videos[0].etapa === 'aprovacao-pacote');
});
test('a primeira imagem não saiu: erro na tela e tentar de novo', async t => {
  const { post, ler, ate, pronto, render } = await subir(t), id = await pronto(), u = `/api/carrosseis/${id}`; render.erro = 'quebrou'; await post(`${u}/mudar`, { tipo: 'texto', slide: 's2', campos: { titulo: 'Outro' } });
  await ate(e => e.videos[0].imagens.erro); render.erro = null; assert.equal((await post(`${u}/imagens`)).status, 200); await ate(e => !e.videos[0].imagens.pendente && !e.videos[0].imagens.erro); assert.equal((await ler(u)).slides[1].pronta, true);
});
test('marca e fotos pela rede: envio, HEIC recusado com frase clara, sem sobra no disco', async t => {
  const { post, chamar, get, dados, ler } = await subir(t, { estilo: false }), nome = { 'x-nome-arquivo': encodeURIComponent('Eu na praia.jpg') };
  const f = await post('/api/fotos', new Uint8Array(fazerPNG(30, 40, () => [1, 2, 3])), nome); assert.equal(f.status, 200); assert.equal(f.corpo.altura, 40); assert.equal(f.corpo.nome, 'Eu na praia.jpg'); assert.equal((await get('/api/fotos/f1')).headers.get('content-type'), 'image/png');
  const h = await post('/api/fotos', new Uint8Array(Buffer.concat([Buffer.alloc(4), Buffer.from('ftypheic'), Buffer.alloc(30)])), nome); assert.equal(h.status, 400); assert.match(h.corpo.erro, /iPhone/); assert.deepEqual(fs.readdirSync(path.join(dados, 'fotos')).filter(n => n.startsWith('.')), []);
  assert.equal((await chamar('POST', '/api/marca/logo', new Uint8Array(fazerPNG(9, 9, () => [1, 1, 1])), nome)).status, 200); assert.equal((await ler('/api/marca')).logo, true);
});
test('rotas novas exigem o cabeçalho da Oficina e o endereço local', async t => {
  const { base, get } = await subir(t, { estilo: false }); for (const u of ['/api/carrosseis', '/api/marca', '/api/fotos', '/api/estilos-de-carrossel']) assert.equal((await fetch(base + u, { method: 'POST', body: '{}' })).status, 403, u);
  assert.equal(await new Promise(r => http.get(base + '/api/fotos', { headers: { host: 'evil.com' } }, x => { x.resume(); r(x.statusCode); })), 403);
  for (const u of ['/api/carrosseis/..%2F..%2Fx', '/api/carrosseis/nada', '/api/carrosseis/c/slides/nada.png', '/api/carrosseis/%zz']) assert.equal((await get(u)).status, 404, u);
});
test('um vídeo não aceita as rotas de carrossel, nem o contrário', async t => {
  const { post, pronto, estado, get } = await subir(t), id = await pronto(); await post('/api/ideia', { tema: 'Um vídeo' }); const v = (await estado()).videos.find(x => !x.tipo).id;
  assert.equal((await get(`/api/carrosseis/${v}`)).status, 404); assert.equal((await post(`/api/videos/${id}/salvar-estilo`, {})).status, 409); assert.equal((await post(`/api/videos/${id}/editar-de-novo`, {})).status, 409); assert.equal((await post(`/api/videos/${id}/evento`, { tipo: 'pular', sala: 'postagem' })).status, 409);
});
test('publicar depois de reordenar e tirar: as redes e o arquivo recebem a ordem da tela', async t => {
  const recebidos = []; const { post, ler, ate, get, pronto, app } = await subir(t, { runners: { publicar: async ({ ficha, carrosseis }) => { recebidos.push(...carrosseis.arquivos(ficha.id).map(a => path.basename(a, '.png'))); throw new Error('parei aqui'); } } }), id = await pronto(), u = `/api/carrosseis/${id}`;
  await post(`${u}/mudar`, { tipo: 'mover', slide: 's3', para: 1 }); await post(`${u}/mudar`, { tipo: 'tirar', slide: 's4' }); await ate(e => !e.videos[0].imagens.pendente);
  const c = await ler(u); assert.deepEqual(c.slides.map(s => s.id), ['s1', 's3', 's2', 's5', 's6']);
  const zip = Buffer.from(await (await get(`${u}/baixar.zip`)).arrayBuffer()); assert.ok(zip.includes('slide-05.png')); assert.ok(!zip.includes('slide-06.png'));
  const contas = [{ id: 'spc_ig', plataforma: 'instagram', usuario: '@t' }]; assert.equal((await post(`/api/videos/${id}/evento`, { tipo: 'aprovou', opcao: 0, publicar: { contas, quando: null } })).status, 200);
  await app.orquestrador.esperarOcioso(); assert.deepEqual(recebidos, c.slides.map(s => s.digital));
});
test('YouTube marcado num carrossel é recusado na hora, com o motivo', async t => {
  const { post, pronto } = await subir(t), id = await pronto(), r = await post(`/api/videos/${id}/evento`, { tipo: 'aprovou', opcao: 0, publicar: { contas: [{ id: 'spc_yt', plataforma: 'youtube', usuario: 'T' }], quando: null } });
  assert.equal(r.status, 409); assert.match(r.corpo.erro, /YouTube não recebe carrossel/);
});
test('imagem da internet: a busca passa pela função de baixar que o servidor recebeu, e a tela recebe só a referência', async t => {
  const WEB = 'web-aaaaaaaaaaaa', antes = process.env.OFC_TEST_CARROSSEL; process.env.OFC_TEST_CARROSSEL = JSON.stringify({ BUSCAR: { slides: [{ id: 's1', mostra: 'x', enderecos: ['https://a.example/1'] }] } }); t.after(() => { if (antes === undefined) delete process.env.OFC_TEST_CARROSSEL; else process.env.OFC_TEST_CARROSSEL = antes; });
  const baixarImagem = baixarFalso(), { post, ler, ate, pronto } = await subir(t, { runners: { baixarImagem } }), id = await pronto(), u = `/api/carrosseis/${id}`, c = await ler(u); assert.equal(baixarImagem.pedidos.length, 1);
  assert.equal(c.slides[0].foto, WEB); assert.equal(c.slides[0].temFoto, true); assert.deepEqual(c.slides[0].opcoes, [WEB]); assert.doesNotMatch(JSON.stringify(c), /imagens\//);
  assert.equal((await post(`${u}/mudar`, { tipo: 'imagem', slide: 's1', foto: null })).corpo.slides[0].temFoto, false); assert.equal((await post(`${u}/mudar`, { tipo: 'imagem', slide: 's1', foto: WEB })).corpo.slides[0].foto, WEB); await ate(e => !e.videos[0].imagens.pendente);
  const r = await post(`${u}/mudar`, { tipo: 'imagem', slide: 's1', foto: 'web-ffffffffffff' }); assert.equal(r.status, 404); assert.match(r.corpo.erro, /imagem não existe mais/);
});
test('Tweet: do tema à aprovação sem nenhum estilo, com o Claude falso; a Postagem recebe o texto sem ** e os fatos', async t => {
  let visto; const { app, ate, ler } = await subir(t, { estilo: false, runners: { postagem: async a => { visto = a.carrossel; return postagem(); } } }), etapas = [];
  const { id } = app.carrosseis.novo({ ...TEMA, tema: TEMA.texto, visual: 'tweet' }); app.orquestrador.acordar(); assert.equal(app.orquestrador.store.carregar(id).etapa, 'roteiro');
  await ate(e => { const v = e.videos.find(x => x.id === id); etapas.push(v.etapa); return v.etapa === 'aprovacao-pacote'; }); assert.ok(!etapas.includes('esperando-estilo'));
  const f = app.orquestrador.store.carregar(id); assert.deepEqual(f.historico.map(h => h.etapa), ['roteiro', 'montando-carrossel', 'postagem', 'aprovacao-pacote']);
  const c = await ler(`/api/carrosseis/${id}`); assert.equal(c.slides.length, 6); assert.ok(c.slides.every(s => s.tipo === 'tweet' && s.pronta)); assert.match(c.slides.at(-1).campos.texto, /comentar a palavra GUIA/); assert.match(c.recado, /primeiro slide ficou sem imagem/); assert.equal(app.carrosseis.arquivos(id).length, 6);
  assert.match(visto.texto, /300 bolos/); assert.doesNotMatch(visto.texto, /\*\*/); assert.match(visto.fatos, /vendeu 300 bolos por encomenda/); assert.doesNotMatch(visto.fatos, /https/); assert.equal(app.carrosseis.fatos(id).fatos.length, 4);
});
