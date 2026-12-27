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
import { paginaDoJornal, paginasFalsas } from './fixtures/paginas.mjs';
import { fazerPNG } from './fixtures/png.mjs';
import { baixarImagem as baixarDeVerdade } from '../lib/baixar-imagem.mjs';
import { renderFalso } from './fixtures/carrossel.mjs';
import { FALTOU_PAGINA } from '../lib/conferir-nas-paginas.mjs';
import { CAPA_SEM_IMAGEM } from '../lib/arte-do-tweet.mjs';
import { criarFicha } from '../lib/ficha.mjs';
import { itensEsperando, salasComoEstao } from '../lib/esperando.mjs';
import { config as daConta } from './fixtures/zernio-de-envios.mjs';

const FAKE = path.join(import.meta.dirname, 'fixtures', 'claude-falso.mjs');
const postagem = async () => ({ opcoes: [1, 2, 3].map(n => ({ angulo: `A${n}`, titulo: `T${n}`, legenda: `Legenda ${n}`, hashtags: ['#ia'] })), horario: '2099-01-01T21:00:00.000Z', motivoHorario: '' });
const TEMA = { de: 'tema', texto: 'Organizar a semana', objetivo: 'ensinar', chamada: { para: 'comentar', palavra: 'GUIA' } };
async function subir(t, { runners = {}, estilo = true, render = renderFalso(), dados = fs.mkdtempSync(path.join(os.tmpdir(), 'ofc-rotas-')) } = {}) {
  const skills = path.join(dados, 'skills'); fs.mkdirSync(path.join(skills, MOTOR, 'referencias'), { recursive: true }); fs.copyFileSync(path.join(import.meta.dirname, '..', 'motor', MOTOR, 'referencias', 'estilo-de-carrossel.md'), path.join(skills, MOTOR, 'referencias', 'estilo-de-carrossel.md'));
  const config = loadConfig({ OFC_DATA: dados, PORT: '0', OFC_CLAUDE_COMMAND: process.execPath, OFC_CLAUDE_PREFIX_ARGS: JSON.stringify([FAKE]), OFC_SKILLS: skills, OFC_MAQUINA: path.join(dados, 'maquina') });
  salvarPerfil(path.join(dados, 'cerebro'), PERFIL);
  const app = criarServidor({ config, checagem: () => ({ ok: true, mensagem: null, itens: [] }), intervaloCaixa: 0, relogio: false, runners: { postagem, renderizar: render, baixarPagina: paginasFalsas(), ...runners } });
  await new Promise(r => app.server.listen(0, '127.0.0.1', r)); app.iniciar(); t.after(() => app.fechar());
  const base = `http://127.0.0.1:${app.server.address().port}`, chamar = (method, p, body, headers = {}) => fetch(base + p, { method, headers: { 'x-oficina': '1', ...headers }, body: body instanceof Uint8Array ? body : body && JSON.stringify(body) });
  const post = async (p, b, h) => { const r = await chamar('POST', p, b, h); return { status: r.status, corpo: await r.json() }; }, get = p => fetch(base + p), ler = async p => (await get(p)).json(), estado = () => ler('/api/estado');
  const ate = async cond => { for (let i = 0; i < 200; i++) { const e = await estado(); if (cond(e)) return e; await new Promise(r => setTimeout(r, 25)); } throw new Error('demorou demais'); };
  const novoEstilo = async () => { const { corpo } = await post('/api/estilos-de-carrossel', {}); await app.desenhista.esperarOcioso(); return corpo.id; };
  if (estilo) await post(`/api/estilos-de-carrossel/${await novoEstilo()}/aprovar`);
  const pronto = async () => { const { corpo } = await post('/api/carrosseis', TEMA); await ate(e => e.videos.find(v => v.id === corpo.id)?.etapa === 'aprovacao-pacote'); return corpo.id; };
  return { app, base, dados, chamar, post, get, ler, estado, ate, novoEstilo, pronto, render };
}

const ligar = dados => fs.writeFileSync(path.join(dados, 'config.json'), JSON.stringify(daConta())); // signed in to Zernio: approving never talks to it by itself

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
  const recebidos = []; const { post, ler, ate, get, pronto, app, dados } = await subir(t, { runners: { publicar: async ({ ficha, carrosseis }) => { recebidos.push(...carrosseis.arquivos(ficha.id).map(a => path.basename(a, '.png'))); throw new Error('parei aqui'); } } }), id = await pronto(), u = `/api/carrosseis/${id}`;
  await post(`${u}/mudar`, { tipo: 'mover', slide: 's3', para: 1 }); await post(`${u}/mudar`, { tipo: 'tirar', slide: 's4' }); await ate(e => !e.videos[0].imagens.pendente);
  const c = await ler(u); assert.deepEqual(c.slides.map(s => s.id), ['s1', 's3', 's2', 's5', 's6']);
  const zip = Buffer.from(await (await get(`${u}/baixar.zip`)).arrayBuffer()); assert.ok(zip.includes('slide-05.png')); assert.ok(!zip.includes('slide-06.png'));
  ligar(dados); const contas = [{ id: 'spc_ig', plataforma: 'instagram', usuario: '@t' }]; assert.equal((await post(`/api/videos/${id}/evento`, { tipo: 'aprovou', opcao: 0, publicar: { contas, quando: null } })).status, 200);
  await app.orquestrador.esperarOcioso(); assert.deepEqual(recebidos, c.slides.map(s => s.digital));
});
test('YouTube marcado num carrossel é recusado na hora, com o motivo', async t => {
  const { post, pronto, dados } = await subir(t), id = await pronto(); ligar(dados); const r = await post(`/api/videos/${id}/evento`, { tipo: 'aprovou', opcao: 0, publicar: { contas: [{ id: 'spc_yt', plataforma: 'youtube', usuario: 'T' }], quando: null } });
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
  assert.deepEqual([visto.visual, visto.material, visto.palavra], ['tweet', TEMA.texto, 'GUIA']);
});
test('Tweet: as legendas são conferidas por uma segunda chamada; se ela falha, o recado aparece na tela e some quando outra dá certo', async t => {
  const antes = process.env.OFC_TEST_CARROSSEL, por = x => { process.env.OFC_TEST_CARROSSEL = JSON.stringify(x); }; t.after(() => { if (antes === undefined) delete process.env.OFC_TEST_CARROSSEL; else process.env.OFC_TEST_CARROSSEL = antes; }); t.mock.method(console, 'error', () => {});
  por({ LEGENDAS: { nada: 1 } }); const { post, ate, ler } = await subir(t, { estilo: false, runners: { postagem: undefined } }), { corpo: { id } } = await post('/api/carrosseis', { ...TEMA, visual: 'tweet', chamada: { para: 'seguir' } }), pronto = () => ate(e => e.videos[0]?.etapa === 'aprovacao-pacote' && !e.videos[0].trabalhando), u = `/api/carrosseis/${id}`;
  let e = await pronto(); assert.equal(e.videos[0].postagem.opcoes.length, 3); assert.equal(e.videos[0].postagem.recado, undefined); assert.match((await ler(u)).recado, /não consegui conferir as legendas/); assert.equal((await ler(u)).legendasVelhas, false);
  por({ LEGENDAS: { legendas: [{ numero: 1, legenda: 'Corrigida' }] } }); await post(`${u}/legendas`); e = await pronto(); assert.equal(e.videos[0].postagem.opcoes.length, 6); assert.equal(e.videos[0].postagem.opcoes[3].legenda, 'Corrigida'); assert.doesNotMatch((await ler(u)).recado, /legendas/);
});
test('Tweet: a tela recebe o aviso do que as páginas não dizem, e nunca as palavras copiadas da página nem o andamento da conferência', async t => {
  const antes = process.env.OFC_TEST_CARROSSEL; t.after(() => { if (antes === undefined) delete process.env.OFC_TEST_CARROSSEL; else process.env.OFC_TEST_CARROSSEL = antes; });
  const fatos = [1, 2, 3, 4].map(n => ({ fato: `Fato ${n}.`, trecho: 'palavras da pagina', link: `https://jornal.example.com/${n}`, pagina: 'J' })); process.env.OFC_TEST_CARROSSEL = JSON.stringify({ APURAR: { achou: true, historia: 'Uma história.', quem: 'x', queria: 'x', obstaculo: 'x', fez: 'x', porque: 'x', fim: 'deu certo', provas: { queria: [1], obstaculo: [2], fez: [3], fim: [4] }, fatos }, CONFERIR: { problemas: [{ slide: 's2', frase: 'no balcão', oQueAPaginaDiz: '', gravidade: 'não achei' }], naoAbriu: [] }, CORRIGIR: { slides: [] } });
  const m = await subir(t, { estilo: false }), { corpo: { id } } = await m.post('/api/carrosseis', { ...TEMA, visual: 'tweet', chamada: { para: 'seguir' } }); await m.ate(e => e.videos[0]?.etapa === 'aprovacao-pacote'); const c = await m.ler(`/api/carrosseis/${id}`);
  assert.deepEqual(c.slides[1].avisos.filter(a => a.codigo !== 'sem-fonte'), [{ codigo: 'nao-achei', campo: null, motivo: 'Não achei isto na fonte: “no balcão”. Confira antes de aprovar.' }]); assert.equal(c.fatos.length, 4); assert.ok(c.slides.every(s => s.fotoSua === null)); m.app.carrosseis.guardar(id, x => { x.slides[2].fotoSua = 'o kit'; }); assert.equal((await m.ler(`/api/carrosseis/${id}`)).slides[2].fotoSua, 'o kit'); assert.doesNotMatch(JSON.stringify(c), /palavras da pagina|conferencia|naoAchei/);
});

// ---- the images from the internet on the final screen
const WA = 'web-aaaaaaaaaaaa', WB = 'web-bbbbbbbbbbbb', WC = 'web-cccccccccccc', de = (letra, n = 1) => `https://${letra}.example/${n}`;
function responde(t, respostas) { const antes = process.env.OFC_TEST_CARROSSEL; process.env.OFC_TEST_CARROSSEL = JSON.stringify(respostas); t.after(() => { if (antes === undefined) delete process.env.OFC_TEST_CARROSSEL; else process.env.OFC_TEST_CARROSSEL = antes; }); }
const busca = (slide, ...enderecos) => ({ slides: [{ id: slide, mostra: 'x', enderecos }] }), semImagem = { BUSCAR: { slides: [] }, ARTE: { slides: [] } };
const fichaDe = (m, id) => m.app.orquestrador.store.carregar(id), naPasta = (m, id) => { try { return fs.readdirSync(m.app.carrosseis.pasta(id, 'imagens')).filter(n => n.startsWith('web-')).map(n => n[4]).join(''); } catch { return ''; } };
const parado = (m, id) => m.ate(e => { const v = e.videos.find(x => x.id === id); return v.etapa === 'aprovacao-pacote' && !v.trabalhando && !v.imagens.pendente; });
async function tweetPronto(m) { const { corpo: { id } } = await m.post('/api/carrosseis', { ...TEMA, visual: 'tweet' }); await parado(m, id); return id; }
// A download that waits until the test lets it go on.
function segurar(baixar = baixarFalso()) { const f = async a => { f.pedidos.push(a); f.chegou(); await Promise.race([f.solta, new Promise((_, falha) => a.signal.addEventListener('abort', () => falha(a.signal.reason), { once: true }))]); return baixar(a); }; f.pedidos = []; f.comecou = new Promise(r => { f.chegou = r; }); f.solta = new Promise(r => { f.soltar = r; }); return f; }

test('ver o carrossel: visual, limite de cada slide, segunda imagem e origem das imagens, sem nenhum caminho de arquivo', async t => {
  responde(t, { ...semImagem, BUSCAR: busca('s1', de('a')), ARTE: { slides: [{ id: 's1', opcoes: [WA] }] } }); const m = await subir(t, { runners: { baixarImagem: baixarFalso() } }), id = await m.pronto(), c = await m.ler(`/api/carrosseis/${id}`);
  assert.equal(c.visual, 'estilo'); assert.deepEqual(c.daWeb, { [WA]: { pagina: de('a'), titulo: `Título de ${de('a')}` } }); assert.deepEqual(c.slides[0].limites, c.limites.capa); assert.equal(c.slides[0].segunda, null); assert.deepEqual(c.slides[0].opcoes, [WA]);
  const tw = await tweetPronto(m), u = `/api/carrosseis/${tw}`; m.app.carrosseis.guardar(tw, x => { const imagem = ref => ({ arquivo: `${ref}.png`, fotoId: ref, largura: 1600, altura: 2000 }); fs.writeFileSync(m.app.carrosseis.pasta(tw, 'imagens', `${WB}.png`), 'x'); x.daWeb[WB] = { arquivo: `${WB}.png`, largura: 1600, altura: 2000, pagina: de('b'), titulo: '' }; Object.assign(x.slides[1], { imagem: imagem(WB), segunda: imagem(WC) }); x.slides[1].ajustes.enquadramentoDaSegunda = { x: 10, y: 20, zoom: 1 }; });
  const d = await m.ler(u); assert.equal(d.visual, 'tweet'); assert.deepEqual(d.slides[1].limites, { texto: 240 }); assert.deepEqual(d.slides[2].limites, { texto: 400 }); assert.deepEqual(d.slides[1].segunda, { foto: WC, enquadramento: { x: 10, y: 20, zoom: 1 } }); assert.deepEqual(d.slides[1].enquadramento, { x: 50, y: 50, zoom: 1 });
  for (const x of [c, d]) assert.doesNotMatch(JSON.stringify(x), /imagens\/|\.png|<svg|<div|ofc-rotas/);
});
test('a imagem da internet abre pela referência; o que não é deste carrossel, ou não está no disco, é 404', async t => {
  responde(t, { ...semImagem, BUSCAR: busca('s1', de('a')), ARTE: { slides: [{ id: 's1', opcoes: [WA] }] } }); const m = await subir(t, { runners: { baixarImagem: baixarFalso() } }), id = await m.pronto(), u = `/api/carrosseis/${id}/imagens`;
  const r = await m.get(`${u}/${WA}`); assert.equal(r.status, 200); assert.equal(r.headers.get('content-type'), 'image/png'); assert.equal(r.headers.get('x-content-type-options'), 'nosniff'); assert.deepEqual(Buffer.from(await r.arrayBuffer()), fs.readFileSync(m.app.carrosseis.pasta(id, 'imagens', `${WA}.png`))); assert.match((await m.get(`${u}/${WA}?v=1`)).headers.get('cache-control'), /max-age/);
  responde(t, semImagem); const outro = await m.pronto(); fs.mkdirSync(m.app.carrosseis.pasta(outro, 'imagens'), { recursive: true }); fs.writeFileSync(m.app.carrosseis.pasta(outro, 'imagens', `${WB}.png`), 'solta'); // on the disk, but nobody wrote it down
  for (const x of [`${u}/${WB}`, `${u}/${WA}.png`, `${u}/..%2F..%2Fcarrossel.json`, `${u}/web-AAAAAAAAAAAA`, `${u}/constructor`, u, `${u}/${WA}/x`, `/api/carrosseis/${outro}/imagens/${WA}`, `/api/carrosseis/${outro}/imagens/${WB}`]) assert.equal((await m.get(x)).status, 404, x);
  fs.rmSync(m.app.carrosseis.pasta(id, 'imagens', `${WA}.png`)); assert.equal((await m.get(`${u}/${WA}`)).status, 404); assert.deepEqual((await m.ler(`/api/carrosseis/${id}`)).daWeb, {});
});
test('colar um link: baixa, entra no slide, vira opção e não mexe em mais nada; a recusa diz o motivo e deixa tudo como estava', async t => {
  responde(t, semImagem); const baixarImagem = baixarFalso({ [de('b')]: 'sem-imagem', [de('c')]: 'pequena', [de('d')]: 'recusado' }), m = await subir(t, { runners: { baixarImagem } }), id = await m.pronto(), u = `/api/carrosseis/${id}`, antes = await m.ler(u), { postagem: legendas } = fichaDe(m, id);
  const r = await m.post(`${u}/link`, { slide: 's2', lugar: 0, endereco: '  a.example/1 ' }); assert.equal(r.status, 200); assert.deepEqual(baixarImagem.pedidos, [{ endereco: de('a'), larguraMinima: 800 }], 'completa o https://'); assert.equal(r.corpo.id, id); assert.equal(r.corpo.slides[1].foto, WA); assert.deepEqual(r.corpo.slides[1].opcoes, [WA]); assert.equal(r.corpo.daWeb[WA].pagina, de('a'));
  await parado(m, id); const c = await m.ler(u); assert.deepEqual(c.slides.map(s => s.digital).toSpliced(1, 1), antes.slides.map(s => s.digital).toSpliced(1, 1)); assert.deepEqual(fichaDe(m, id).postagem, legendas); assert.equal(c.desfazer, false); assert.equal(c.legendasVelhas, false); assert.equal(naPasta(m, id), 'a');
  for (const [endereco, frase] of [[de('b'), 'Não achei imagem nesse link.'], [de('c'), 'Essa imagem é pequena demais pro slide.'], [de('d'), 'O site não deixou baixar essa imagem.'], ['', 'Esse endereço não abre uma página da internet.'], [7, 'Esse endereço não abre uma página da internet.']]) { const x = await m.post(`${u}/link`, { slide: 's2', lugar: 0, endereco }); assert.equal(x.status, 400, String(endereco)); assert.equal(x.corpo.erro, frase); }
  assert.deepEqual(await m.ler(u), c); assert.equal(baixarImagem.pedidos.length, 4, 'sem endereço, nem tenta');
  await m.post(`${u}/mudar`, { tipo: 'imagem', slide: 's2', foto: null }); assert.equal((await m.post(`${u}/mudar`, { tipo: 'imagem', slide: 's2', foto: WA })).corpo.slides[1].foto, WA, 'dá pra voltar pra ela'); await parado(m, id);
});
test('colar um link: endereço de rede local, ou que não é da internet, a Oficina recusa sem conectar', async t => {
  responde(t, semImagem); const m = await subir(t, { runners: { baixarImagem: baixarDeVerdade } }), id = await m.pronto(), u = `/api/carrosseis/${id}`, antes = await m.ler(u);
  for (const endereco of [m.base, '127.0.0.1/x.png', 'http://192.168.0.1/', 'file:///etc/passwd', 'javascript:alert(1)', 'http://u:s@1.1.1.1/x', 'data:image/png;base64,AAAA']) { const r = await m.post(`${u}/link`, { slide: 's1', endereco }); assert.equal(r.status, 400, endereco); assert.equal(r.corpo.erro, 'Esse endereço não abre uma página da internet.'); }
  assert.deepEqual(await m.ler(u), antes);
});
test('colar um link: a segunda imagem só num Tweet que já tem a primeira, e no par basta 500 px', async t => {
  responde(t, semImagem); const medidas = { [de('b')]: { largura: 600 }, [de('c')]: { largura: 600 } }, baixarImagem = baixarFalso(medidas), m = await subir(t, { runners: { baixarImagem } }), id = await tweetPronto(m), u = `/api/carrosseis/${id}`, link = (slide, lugar, endereco) => m.post(`${u}/link`, { slide, lugar, endereco });
  for (const [slide, lugar, status] of [['s2', 1, 409], ['s2', 2, 400], ['s2', '1', 400], ['s77', 0, 404], [undefined, 0, 404]]) assert.equal((await link(slide, lugar, de('a'))).status, status, `${slide} ${lugar}`); assert.equal(baixarImagem.pedidos.length, 0, 'nem baixa');
  await link('s2', 0, de('a')); let r = await link('s2', 1, de('b')); assert.equal(r.status, 200); assert.equal(baixarImagem.pedidos.at(-1).larguraMinima, 500); assert.deepEqual([r.corpo.slides[1].foto, r.corpo.slides[1].segunda.foto], [WA, WB]); assert.deepEqual([...r.corpo.slides[1].opcoes].sort(), [WA, WB]);
  r = await link('s2', 1, de('a')); assert.equal(r.status, 409); assert.match(r.corpo.erro, /já está neste slide/);
  r = await link('s2', 0, de('c')); assert.equal(r.status, 200, 'trocar uma do par também aceita 500'); assert.deepEqual([r.corpo.slides[1].foto, r.corpo.slides[1].segunda.foto], [WC, WB]); assert.deepEqual([...r.corpo.slides[1].opcoes].sort(), [WA, WB, WC]);
  r = await link(r.corpo.slides.at(-1).id, 0, de('a')); assert.equal(r.status, 200, 'na chamada também pode'); await parado(m, id);
  const umSo = async (largura, altura) => { medidas[de('d')] = { largura, altura }; return (await link('s3', 0, de('d'))); }; assert.equal((await umSo(650, 455)).corpo.erro, 'Essa imagem é pequena demais pro slide.', 'sozinha, cresceria demais'); assert.equal(naPasta(m, id).includes('d'), false); assert.equal((await umSo(634, 663)).status, 200); await parado(m, id);
  const e = await m.pronto(); assert.equal((await m.post(`/api/carrosseis/${e}/link`, { slide: 's1', lugar: 1, endereco: de('a') })).status, 409);
});
test('colar um link: dois cliques no mesmo são um download só; outro endereço no mesmo lugar espera', async t => {
  responde(t, semImagem); const baixarImagem = segurar(), m = await subir(t, { runners: { baixarImagem } }), id = await m.pronto(), u = `/api/carrosseis/${id}/link`, pedir = endereco => m.post(u, { slide: 's2', lugar: 0, endereco });
  const um = pedir(de('a')), dois = (await baixarImagem.comecou, pedir(de('a'))), outro = await pedir(de('b')); assert.equal(outro.status, 409); assert.match(outro.corpo.erro, /Espere/); baixarImagem.soltar();
  const [a, b] = await Promise.all([um, dois]); assert.deepEqual([a.status, b.status], [200, 200]); assert.equal(baixarImagem.pedidos.length, 1); assert.equal(b.corpo.slides[1].foto, WA); assert.equal((await pedir(de('b'))).status, 200); await parado(m, id);
});
test('colar um link: o carrossel saiu da aprovação, voltou diferente ou perdeu o slide durante o download: nada é gravado', async t => {
  responde(t, semImagem);
  for (const [sair, status] of [[(m, id) => m.post(`/api/videos/${id}/evento`, { tipo: 'aprovou', opcao: 0 }), 409], [(m, id) => m.post(`/api/carrosseis/${id}/mudar`, { tipo: 'tirar', slide: 's2' }), 404], [async (m, id) => { await m.post(`/api/carrosseis/${id}/pedir`, { texto: 'x', slides: ['s3'] }); await parado(m, id); }, 409], [async (m, id) => { await m.post(`/api/videos/${id}/evento`, { tipo: 'recusou-carrossel' }); }, 409]]) {
    const baixarImagem = segurar(), m = await subir(t, { runners: { baixarImagem } }), id = await m.pronto(), p = m.post(`/api/carrosseis/${id}/link`, { slide: 's2', lugar: 0, endereco: de('a') }); await baixarImagem.comecou;
    assert.notEqual((await sair(m, id))?.status, 409); const f = fichaDe(m, id), c = m.app.carrosseis.ler(id); baixarImagem.soltar(); const r = await p; assert.equal(r.status, status); assert.ok(r.corpo.erro); assert.equal(fichaDe(m, id).etapa, f.etapa); assert.deepEqual(m.app.carrosseis.ler(id), c); assert.equal(naPasta(m, id), '', 'o arquivo não fica pra trás');
  }
});
test('colar um link: fechar a Oficina para o download, sem gravar nada', async t => {
  responde(t, semImagem); const baixarImagem = segurar(), m = await subir(t, { runners: { baixarImagem } }), id = await m.pronto(), c = m.app.carrosseis.ler(id), p = m.post(`/api/carrosseis/${id}/link`, { slide: 's2', endereco: de('a') }).catch(() => null); await baixarImagem.comecou;
  await m.app.fechar(); await p; assert.equal(baixarImagem.pedidos[0].signal.aborted, true); assert.deepEqual(m.app.carrosseis.ler(id), c); assert.throws(() => m.app.orquestrador.usarLink(id, { slide: 's2', endereco: de('a') }), /fechada/);
});
test('buscar outra: só aquele slide ganha imagem nova, as legendas ficam e o Desfazer volta', async t => {
  responde(t, semImagem); const baixarImagem = baixarFalso(), m = await subir(t, { runners: { baixarImagem } }), id = await m.pronto(), u = `/api/carrosseis/${id}`, antes = await m.ler(u), { postagem: legendas } = fichaDe(m, id);
  assert.equal((await m.post(`${u}/buscar`, { slide: 's3', texto: ' ' })).status, 409); assert.equal((await m.post(`${u}/buscar`, { slide: 's77', texto: 'x' })).status, 404); assert.deepEqual(await m.ler(u), antes, 'nem o Desfazer aparece');
  responde(t, { BUSCAR: busca('s3', de('a'), de('b')), ARTE: { slides: [{ id: 's3', opcoes: [WB, WA] }, { id: 's1', opcoes: [WA] }] } }); const r = await m.post(`${u}/buscar`, { slide: 's3', texto: 'a fachada da padaria' }); assert.equal(r.status, 200); assert.deepEqual(fichaDe(m, id).buscaDeImagem, { slide: 's3', texto: 'a fachada da padaria' }); assert.equal(fichaDe(m, id).etapa, 'montando-carrossel');
  assert.equal((await m.post(`${u}/buscar`, { slide: 's3', texto: 'x' })).status, 409, 'com a sala trabalhando'); await parado(m, id); const c = await m.ler(u), f = fichaDe(m, id); assert.equal(f.buscaDeImagem, null); assert.deepEqual(f.postagem, legendas); assert.equal(c.slides[2].foto, WB); assert.deepEqual(c.slides[2].opcoes, [WB, WA]); assert.equal(c.recado, null);
  assert.deepEqual(c.slides.map(s => s.digital).toSpliced(2, 1), antes.slides.map(s => s.digital).toSpliced(2, 1)); assert.deepEqual(c.slides.map(s => s.campos), antes.slides.map(s => s.campos)); assert.equal(c.desfazer, true); assert.deepEqual(f.historico.slice(-2).map(h => h.etapa), ['montando-carrossel', 'aprovacao-pacote']);
  assert.equal((await m.post(`${u}/desfazer`)).status, 200); await parado(m, id); const d = await m.ler(u); assert.equal(d.slides[2].temFoto, false); assert.equal(naPasta(m, id), ''); assert.doesNotMatch(lerAprendizados(path.join(m.dados, 'cerebro'), 'carrossel') || '', /padaria/, 'o que ver numa imagem não é gosto');
});
test('buscar outra: busca vazia volta com a frase, sem mudar o slide', async t => {
  responde(t, semImagem); const m = await subir(t, { runners: { baixarImagem: baixarFalso({ [de('b')]: 'recusado' }) } }), id = await m.pronto(), u = `/api/carrosseis/${id}`; await m.post(`${u}/link`, { slide: 's3', endereco: de('a') }); await parado(m, id); const antes = await m.ler(u);
  for (const BUSCAR of [{ slides: [] }, busca('s3', de('b'))]) { responde(t, { ...semImagem, BUSCAR }); await m.post(`${u}/buscar`, { slide: 's3', texto: 'x' }); await parado(m, id); const c = await m.ler(u); assert.equal(c.recado, 'Não achei uma imagem boa pra isso. Tente descrever de outro jeito ou cole um link.'); assert.deepEqual(c.slides, antes.slides); }
});
test('buscar outra: a Oficina fechou no meio e continua ao abrir, sem repetir a busca', async t => {
  responde(t, semImagem); const baixarImagem = segurar(), m = await subir(t, { runners: { baixarImagem } }), id = await m.pronto(), u = `/api/carrosseis/${id}`; responde(t, { BUSCAR: busca('s3', de('a')), ARTE: { slides: [{ id: 's3', opcoes: [WA] }] } });
  await m.post(`${u}/buscar`, { slide: 's3', texto: 'x' }); await baixarImagem.comecou; await m.app.fechar(); assert.equal(fichaDe(m, id).etapa, 'montando-carrossel'); assert.equal(fichaDe(m, id).erro, null);
  responde(t, { BUSCAR: { slides: [] }, ARTE: { slides: [{ id: 's3', opcoes: [WA] }] } }); const n = await subir(t, { dados: m.dados, estilo: false, runners: { baixarImagem: baixarFalso() } }); await parado(n, id); const c = await n.ler(u); assert.equal(c.slides[2].foto, WA, 'a busca de antes valeu'); assert.equal(c.recado, null);
});
test('buscar outra num Tweet: o último slide também ganha a imagem que o aluno pediu', async t => {
  responde(t, semImagem); const m = await subir(t, { runners: { baixarImagem: baixarFalso() } }), id = await tweetPronto(m), u = `/api/carrosseis/${id}`, antes = await m.ler(u), ultimo = antes.slides.at(-1).id;
  responde(t, { BUSCAR: busca(ultimo, de('a')), ARTE: { slides: [{ id: ultimo, imagens: [WA] }] } }); await m.post(`${u}/buscar`, { slide: ultimo, texto: 'a loja' }); await parado(m, id); const c = await m.ler(u); assert.equal(c.slides.at(-1).foto, WA); assert.deepEqual(c.slides.slice(0, -1).map(s => s.digital), antes.slides.slice(0, -1).map(s => s.digital)); assert.deepEqual(c.slides.map(s => s.campos), antes.slides.map(s => s.campos));
});
test('carrossel feito na 0.8.0 abre, ganha imagem por link e por busca, e troca de objetivo', async t => {
  responde(t, semImagem); const m = await subir(t, { runners: { baixarImagem: baixarFalso() } }), id = await m.pronto(), u = `/api/carrosseis/${id}`, { visual, daWeb, candidatas, ...velho } = m.app.carrosseis.ler(id), { buscaDeImagem, ...ficha } = fichaDe(m, id); assert.ok(visual && daWeb && candidatas); assert.equal(buscaDeImagem, null);
  m.app.carrosseis.gravar(id, velho); m.app.orquestrador.store.salvar(ficha); const c = await m.ler(u); assert.equal(c.visual, 'estilo'); assert.deepEqual(c.daWeb, {}); assert.equal(c.pendente, false);
  assert.equal((await m.post(`${u}/link`, { slide: 's2', endereco: de('a') })).corpo.slides[1].foto, WA); await parado(m, id); responde(t, { BUSCAR: busca('s2', de('b')), ARTE: { slides: [{ id: 's2', opcoes: [WB] }] } }); await m.post(`${u}/buscar`, { slide: 's2', texto: 'x' }); await parado(m, id); const d = await m.ler(u); assert.equal(d.slides[1].foto, WB); assert.deepEqual(d.slides[1].opcoes, [WB, WA]);
  responde(t, semImagem); await m.post(`${u}/objetivo`, { objetivo: 'vender', chamada: { para: 'bio' } }); await parado(m, id); assert.equal((await m.ler(u)).visual, 'estilo');
});
test('colar um link nunca tira das opções uma imagem que está em uso, em nenhum dos dois lugares', async t => {
  responde(t, semImagem); const m = await subir(t, { runners: { baixarImagem: baixarFalso() } }), id = await tweetPronto(m), u = `/api/carrosseis/${id}`, link = (lugar, letra) => m.post(`${u}/link`, { slide: 's2', lugar, endereco: de(letra) }), WD = 'web-dddddddddddd', WE = 'web-eeeeeeeeeeee';
  for (const l of ['b', 'a', 'c']) { await link(0, l); await parado(m, id); } m.app.carrosseis.guardar(id, c => { c.slides[1].opcoes = [WA, WB, WC]; });
  let s = (await link(1, 'd')).corpo.slides[1]; assert.deepEqual([s.foto, s.segunda.foto], [WC, WD]); assert.deepEqual(s.opcoes, [WD, WC, WA]); await parado(m, id);
  await m.post(`${u}/mudar`, { tipo: 'imagem', slide: 's2', foto: WA }); await parado(m, id); assert.match(naPasta(m, id), /c/, 'trocou a primeira, e a de antes continua no disco'); m.app.carrosseis.guardar(id, c => { c.slides[1].opcoes = [WC, WB, WA].filter(x => m.app.carrosseis.daWeb(id, x, c)); });
  s = (await link(0, 'e')).corpo.slides[1]; assert.deepEqual([s.foto, s.segunda.foto], [WE, WD]); assert.deepEqual(s.opcoes, [WE, WD, WA]); await parado(m, id);
});
test('colar um link: se o aluno trocou aquela imagem durante o download, vale a escolha dele; a baixada vira opção se couber', async t => {
  responde(t, semImagem); const png = { 'x-nome-arquivo': 'a.png' };
  for (const [cheio, foto] of [[false, 'f1'], [true, 'f1'], [false, null]]) {
    const baixarImagem = segurar(), m = await subir(t, { runners: { baixarImagem } }), id = await m.pronto(), u = `/api/carrosseis/${id}`; await m.post('/api/fotos', new Uint8Array(fazerPNG(30, 40, () => [1, 2, 3])), png); await m.app.carrosseis.mudar(id, { tipo: 'imagem', slide: 's2', foto: 'f1' });
    if (foto) await m.app.carrosseis.mudar(id, { tipo: 'imagem', slide: 's2', foto: null }); if (cheio) m.app.carrosseis.guardar(id, c => { c.slides[1].opcoes = ['f7', 'f8', 'f9']; });
    const p = m.post(`${u}/link`, { slide: 's2', endereco: de('a') }); await baixarImagem.comecou; assert.equal((await m.post(`${u}/mudar`, { tipo: 'imagem', slide: 's2', foto })).status, 200); baixarImagem.soltar(); const r = await p, s = r.corpo.slides[1];
    assert.equal(r.status, 200); assert.equal(s.foto, foto); assert.deepEqual(s.opcoes, cheio ? ['f7', 'f8', 'f9'] : [WA]); await parado(m, id); assert.equal(naPasta(m, id), cheio ? '' : 'a');
  }
});
test('colar um link: tirar o desenho durante o download também é escolha; mexer noutro lugar do slide não é', async t => {
  responde(t, semImagem); let baixarImagem = segurar(), m = await subir(t, { runners: { baixarImagem } }), id = await m.pronto(), u = `/api/carrosseis/${id}`; m.app.carrosseis.guardar(id, c => { c.slides[1].desenho = '<svg viewBox="0 0 9 9"><rect width="9" height="9"/></svg>'; }); await m.app.carrosseis.atualizar(id);
  let p = m.post(`${u}/link`, { slide: 's2', endereco: de('a') }); await baixarImagem.comecou; await m.post(`${u}/mudar`, { tipo: 'imagem', slide: 's2', foto: null }); baixarImagem.soltar(); let s = (await p).corpo.slides[1]; assert.equal(s.temFoto, false); assert.deepEqual(s.opcoes, [WA]); await parado(m, id);
  baixarImagem = segurar(); m = await subir(t, { runners: { baixarImagem } }); id = await m.pronto(); u = `/api/carrosseis/${id}`; p = m.post(`${u}/link`, { slide: 's2', endereco: de('a') }); await baixarImagem.comecou; await m.post(`${u}/mudar`, { tipo: 'texto', slide: 's2', campos: { titulo: 'Outro' } }); baixarImagem.soltar(); s = (await p).corpo.slides[1]; assert.equal(s.foto, WA); assert.equal(s.campos.titulo, 'Outro'); await parado(m, id);
});

// ---- the look chosen in the request
const visualMarcado = async m => (await m.ler('/api/marca')).ultimoVisual;
test('Tweet pedido por tema ou texto colado, sem nenhum estilo aprovado, chega na aprovação sem esperar por um', async t => {
  responde(t, semImagem); const m = await subir(t, { estilo: false });
  for (const pedido of [TEMA, { ...TEMA, de: 'texto', texto: 'A história da minha padaria.' }]) {
    const r = await m.post('/api/carrosseis', { ...pedido, visual: 'tweet' }); assert.equal(r.status, 200); await parado(m, r.corpo.id); assert.deepEqual(fichaDe(m, r.corpo.id).historico.map(h => h.etapa), ['roteiro', 'montando-carrossel', 'postagem', 'aprovacao-pacote']); assert.equal((await m.ler(`/api/carrosseis/${r.corpo.id}`)).visual, 'tweet');
  }
});
test('sem dizer o visual vale "Meu estilo"; visual que não existe é recusado e não cria nada', async t => {
  responde(t, semImagem); const m = await subir(t, { estilo: false }), { corpo: { id } } = await m.post('/api/carrosseis', TEMA); assert.equal(m.app.carrosseis.ler(id).visual, 'estilo');
  for (const visual of ['foto', '', 'constructor', 3, ['tweet']]) { const r = await m.post('/api/carrosseis', { ...TEMA, visual }); assert.equal(r.status, 400, String(visual)); assert.match(r.corpo.erro, /visual/); } assert.equal((await m.estado()).videos.length, 1);
});
test('qual visual vem marcado: na primeira vez depende de ter estilo aprovado; depois, o último que deu certo', async t => {
  responde(t, semImagem); const m = await subir(t, { estilo: false }); assert.equal(await visualMarcado(m), 'tweet'); const e = await m.novoEstilo(); assert.equal(await visualMarcado(m), 'tweet', 'desenhado, mas ainda sem aprovar'); await m.post(`/api/estilos-de-carrossel/${e}/aprovar`); assert.equal(await visualMarcado(m), 'estilo');
  assert.equal((await m.post('/api/marca', { cores: ['#112233'], ultimoVisual: 'tweet' })).corpo.ultimoVisual, 'estilo', 'a página não escolhe por aqui'); assert.equal((await m.ler('/api/estilos-de-carrossel')).marca.ultimoVisual, 'estilo');
  await m.post('/api/carrosseis', { ...TEMA, visual: 'tweet', texto: ' ' }); await m.post('/api/carrosseis', { ...TEMA, visual: 'xx' }); assert.equal(await visualMarcado(m), 'estilo', 'pedido recusado não conta');
  await m.post('/api/carrosseis', { ...TEMA, visual: 'tweet' }); assert.equal(await visualMarcado(m), 'tweet'); await m.post('/api/carrosseis', { ...TEMA, visual: 'estilo' }); assert.equal(await visualMarcado(m), 'estilo'); const marca = await m.ler('/api/marca'); assert.equal(marca.foto, null); assert.equal(marca.nomeNoTweet, '');
});
test('carrossel esperando estilo vira Tweet: o texto é escrito de novo, com o material, o objetivo e a chamada de antes', async t => {
  responde(t, semImagem); const m = await subir(t, { estilo: false }), { corpo: { id } } = await m.post('/api/carrosseis', TEMA), u = `/api/carrosseis/${id}`; assert.equal((await m.post(`${u}/visual`, { visual: 'tweet' })).status, 409, 'com o Roteiro escrevendo');
  await m.ate(e => e.videos[0].etapa === 'esperando-estilo' && !e.videos[0].trabalhando); const antes = await m.ler(u); assert.equal(antes.slides[0].tipo, 'capa');
  for (const [corpo, status] of [[{ visual: 'xx' }, 400], [{ visual: 'estilo' }, 409], [{}, 400]]) assert.equal((await m.post(`${u}/visual`, corpo)).status, status, JSON.stringify(corpo)); assert.deepEqual(await m.ler(u), antes);
  const r = await m.post(`${u}/visual`, { visual: 'tweet' }); assert.equal(r.status, 200); assert.equal(r.corpo.visual, 'tweet'); assert.deepEqual(r.corpo.slides, []); await parado(m, id); const c = await m.ler(u);
  assert.ok(c.slides.every(s => s.tipo === 'tweet' && s.pronta)); assert.ok(!c.slides.some(s => antes.slides.some(x => x.id === s.id)), 'nome de slide não se repete'); assert.deepEqual([c.objetivo, c.chamada], [antes.objetivo, antes.chamada]); assert.equal(m.app.carrosseis.origem(id), TEMA.texto); assert.equal(m.app.carrosseis.fatos(id).achou, true, 'apurou a história');
  assert.deepEqual(fichaDe(m, id).historico.map(h => h.etapa), ['roteiro', 'esperando-estilo', 'roteiro', 'montando-carrossel', 'postagem', 'aprovacao-pacote']); assert.equal(await visualMarcado(m), 'tweet'); assert.equal((await m.post(`${u}/visual`, { visual: 'tweet' })).status, 409, 'já é Tweet');
});
test('aprovar um estilo leva quem espera por ele e não mexe em Tweet nenhum', async t => {
  responde(t, semImagem); const render = renderFalso(), m = await subir(t, { estilo: false, render }), novo = async visual => (await m.post('/api/carrosseis', { ...TEMA, visual })).corpo.id, pronto = await tweetPronto(m), esperando = await novo('estilo'), feito = m.app.carrosseis.ler(pronto);
  await m.ate(e => { const v = e.videos.find(y => y.id === esperando); return v.etapa === 'esperando-estilo' && !v.trabalhando; });
  const e = await m.novoEstilo(); render.esperar = 60; const andando = await novo('tweet'); assert.equal((await m.post(`/api/estilos-de-carrossel/${e}/aprovar`)).status, 200); await parado(m, esperando); await parado(m, andando);
  assert.equal(m.app.carrosseis.ler(esperando).estilo.id, e); assert.equal(m.app.carrosseis.ler(andando).estilo, null); assert.deepEqual(fichaDe(m, andando).historico.map(h => h.etapa), ['roteiro', 'montando-carrossel', 'postagem', 'aprovacao-pacote']); assert.deepEqual(m.app.carrosseis.ler(pronto), feito);
});
test('a troca pra Tweet que parou no meio termina sozinha quando a Oficina abre, com ou sem estilo aprovado', async t => {
  responde(t, semImagem); const m = await subir(t, { estilo: false }), { corpo: { id } } = await m.post('/api/carrosseis', TEMA); await m.ate(e => e.videos[0].etapa === 'esperando-estilo' && !e.videos[0].trabalhando); await m.app.fechar(); m.app.carrosseis.virarTweet(id); // the ficha was not saved
  const n = await subir(t, { dados: m.dados, estilo: false }); await parado(n, id); assert.deepEqual(fichaDe(n, id).historico.map(h => h.etapa), ['roteiro', 'esperando-estilo', 'roteiro', 'montando-carrossel', 'postagem', 'aprovacao-pacote']); assert.ok(n.app.carrosseis.ler(id).slides.every(s => s.tipo === 'tweet'));
});

// ---- the final screen of the Tweet: the other look, another story, and by hand
const pedidosEm = (t, marca) => { const log = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'ofc-log-')), 'log'), antes = process.env.OFC_TEST_LOG; process.env.OFC_TEST_LOG = log; t.after(() => { if (antes === undefined) delete process.env.OFC_TEST_LOG; else process.env.OFC_TEST_LOG = antes; }); return (m = marca) => { try { return fs.readFileSync(log, 'utf8').trim().split('\n').map(l => JSON.parse(l).entrada).filter(p => p.startsWith(`CARROSSEL: ${m}`)); } catch { return []; } }; };
const legendasNovas = () => { let n = 0; return async () => { n++; return { ...await postagem(), opcoes: [{ angulo: 'A', titulo: 'T', legenda: `Rodada ${n}`, hashtags: [] }] }; }; };
// Everything the student sees, without what changes by itself; and every image it names is on the disk.
async function retrato(m, id) {
  const { revisao, desfazer, ...c } = await m.ler(`/api/carrosseis/${id}`), g = m.app.carrosseis.ler(id); for (const s of g.slides) for (const i of [s.imagem, s.segunda]) if (i) assert.ok(fs.existsSync(m.app.carrosseis.pasta(id, 'imagens', i.arquivo)), i.arquivo);
  assert.equal(m.app.carrosseis.arquivos(id).every(a => fs.existsSync(a)), true); return { ...c, fixos: g.fixos, legendas: fichaDe(m, id).postagem };
}
test('trocar o visual e contar outra história, com Desfazer depois de cada uma: slides, imagens, fatos e legendas voltam juntos', async t => {
  responde(t, { BUSCAR: busca('s1', de('a')), ARTE: { slides: [{ id: 's1', imagens: [WA] }] } }); const m = await subir(t, { runners: { baixarImagem: baixarFalso(), postagem: legendasNovas() } }), id = await tweetPronto(m), u = `/api/carrosseis/${id}`, tweet = await retrato(m, id); assert.equal(tweet.slides[0].foto, WA); assert.equal(tweet.fatos.length, 4);
  const pedir = async (rota, corpo) => { const r = await m.post(`${u}/${rota}`, corpo); assert.equal(r.status, 200, JSON.stringify(r.corpo)); await parado(m, id); return retrato(m, id); };
  responde(t, { BUSCAR: { slides: [] }, ARTE: { slides: ['s7', 's13'].map(s => ({ id: s, opcoes: [WA] })) } }); let e = await pedir('visual', { visual: 'estilo' });
  assert.equal(e.visual, 'estilo'); assert.equal(e.estilo.nome, 'Caderno de campo'); assert.deepEqual(e.slides.map(s => s.tipo), ['capa', 'frase', 'frase', 'frase', 'frase', 'chamada']); assert.deepEqual(e.fatos, tweet.fatos, 'os fatos vão junto'); assert.equal(e.slides[0].foto, WA, 'a imagem em uso foi aproveitada'); assert.equal(e.podeContarOutra, false); assert.notDeepEqual(e.legendas, tweet.legendas); assert.equal(e.fixos.nome, undefined);
  assert.deepEqual(await pedir('desfazer'), tweet); e = await pedir('visual', { visual: 'estilo' });
  responde(t, { BUSCAR: { slides: [] }, ARTE: { slides: [{ id: 's19', imagens: [WA] }] } }); const volta = await pedir('visual', { visual: 'tweet' }); assert.equal(volta.visual, 'tweet'); assert.equal(volta.estilo, null); assert.equal(volta.slides[0].foto, WA); assert.equal(volta.fixos.nome, PERFIL.nome); assert.equal(volta.podeContarOutra, true); assert.deepEqual(volta.fatos, tweet.fatos);
  assert.deepEqual(await pedir('desfazer'), e); responde(t, semImagem); const denovo = await pedir('visual', { visual: 'tweet' });
  const outra = await pedir('historia', { dica: 'a do sapateiro' }); assert.equal(outra.fatos.length, 6); assert.match(outra.historia, /sapateiro/); assert.match(outra.slides[0].campos.texto, /sapateiro/); assert.notDeepEqual(outra.legendas, denovo.legendas); assert.deepEqual(await pedir('desfazer'), denovo);
  assert.equal(new Set([tweet, e, volta, denovo, outra].flatMap(x => x.slides.map(s => s.id))).size, 30, 'nome de slide não se repete');
});
test('trocar o visual parte do que está na tela, com o que o aluno corrigiu à mão', async t => {
  responde(t, semImagem); const pedidos = pedidosEm(t), m = await subir(t), id = await tweetPronto(m), u = `/api/carrosseis/${id}`; await m.post(`${u}/mudar`, { tipo: 'texto', slide: 's3', campos: { texto: 'Foram **37 bolos** só na Páscoa' } }); await parado(m, id);
  const antes = await m.ler(u), r = await m.post(`${u}/visual`, { visual: 'estilo' }); assert.equal(r.status, 200); assert.equal(fichaDe(m, id).etapa, 'roteiro'); assert.equal(fichaDe(m, id).trocaDeVisual, 'estilo'); assert.deepEqual(r.corpo.slides.map(s => s.campos), antes.slides.map(s => s.campos), 'o de agora continua na tela enquanto o outro é escrito');
  assert.equal((await m.post(`${u}/visual`, { visual: 'estilo' })).status, 409, 'dois cliques'); await parado(m, id); const c = await m.ler(u); assert.equal(c.slides[2].campos.frase, 'Foram 37 bolos só na Páscoa'); assert.equal(c.desfazer, true); assert.equal(fichaDe(m, id).trocaDeVisual, null);
  assert.equal(pedidos('CONVERTER').length, 1); assert.match(pedidos('CONVERTER')[0], /37 bolos.*Páscoa/); assert.match(pedidos('CONVERTER')[0], /vendeu 300 bolos/); assert.match(pedidos('CONVERTER')[0], /Organizar a semana/); assert.doesNotMatch(pedidos('REVISAR').at(-1), /Números que não achei/); assert.equal(await visualMarcado(m), 'estilo');
  assert.deepEqual(fichaDe(m, id).historico.slice(-4).map(h => h.etapa), ['roteiro', 'montando-carrossel', 'postagem', 'aprovacao-pacote']); assert.equal(pedidos('APURAR').length, 1);
});
test('trocar pra Meu estilo sem estilo aprovado, ou pro visual que já é: recusa com o motivo e nada muda', async t => {
  responde(t, semImagem); const m = await subir(t, { estilo: false }), id = await tweetPronto(m), u = `/api/carrosseis/${id}`, antes = await m.ler(u), ficha = fichaDe(m, id); await m.novoEstilo(); // drawn, not approved
  const r = await m.post(`${u}/visual`, { visual: 'estilo' }); assert.equal(r.status, 409); assert.equal(r.corpo.erro, 'Crie o seu estilo primeiro.'); const j = await m.post(`${u}/visual`, { visual: 'tweet' }); assert.equal(j.status, 409); assert.match(j.corpo.erro, /já está no visual Tweet/); for (const corpo of [{}, { visual: 'xx' }]) assert.equal((await m.post(`${u}/visual`, corpo)).status, 400);
  assert.deepEqual(await m.ler(u), antes); assert.deepEqual(fichaDe(m, id), ficha);
});
test('trocar o visual falhou: Tentar de novo termina e Desfazer volta pro de antes', async t => {
  t.mock.method(console, 'error', () => {}); responde(t, semImagem); const m = await subir(t), id = await tweetPronto(m), u = `/api/carrosseis/${id}`, antes = await retrato(m, id), falhou = () => m.ate(e => e.videos[0].erro && !e.videos[0].trabalhando);
  responde(t, { ...semImagem, CONVERTER: { nada: 1 } }); await m.post(`${u}/visual`, { visual: 'estilo' }); await falhou(); assert.equal((await m.ler(u)).visual, 'tweet'); assert.equal((await m.post(`${u}/desfazer`)).status, 200); await parado(m, id); assert.deepEqual(await retrato(m, id), antes); assert.equal(fichaDe(m, id).trocaDeVisual, null);
  await m.post(`${u}/visual`, { visual: 'estilo' }); await falhou(); responde(t, semImagem); await m.post(`/api/videos/${id}/evento`, { tipo: 'tentar-de-novo' }); await parado(m, id); assert.equal((await m.ler(u)).visual, 'estilo');
});
test('a Oficina fechou depois de o texto novo ficar pronto: ao abrir, não converte de novo', async t => {
  responde(t, semImagem); const pedidos = pedidosEm(t, 'CONVERTER'), render = renderFalso(), m = await subir(t, { render }), id = await tweetPronto(m); render.esperar = 5000; await m.post(`/api/carrosseis/${id}/visual`, { visual: 'estilo' }); await m.ate(e => e.videos[0].etapa === 'montando-carrossel'); await m.app.fechar();
  const f = fichaDe(m, id); m.app.orquestrador.store.salvar({ ...f, etapa: 'roteiro', trocaDeVisual: 'estilo' }); // as if the ficha had not been saved either
  const n = await subir(t, { dados: m.dados, estilo: false }); await parado(n, id); assert.equal(pedidos().length, 1); assert.equal((await n.ler(`/api/carrosseis/${id}`)).visual, 'estilo');
});
test('trocar o visual de um carrossel da 0.8.0, sem fatos: vira Tweet sem apurar, e trocar o objetivo depois também não apura', async t => {
  responde(t, semImagem); const pedidos = pedidosEm(t, 'APURAR'), m = await subir(t), id = await m.pronto(), u = `/api/carrosseis/${id}`, { visual, daWeb, candidatas, convertido, semFonte, mudados, ...velho } = m.app.carrosseis.ler(id), { buscaDeImagem, trocaDeVisual, outraHistoria, ...ficha } = fichaDe(m, id); m.app.carrosseis.gravar(id, velho); m.app.orquestrador.store.salvar(ficha);
  let c = await m.ler(u); assert.deepEqual([c.fatos, c.historia, c.podeContarOutra], [[], '', false]); assert.equal((await m.post(`${u}/visual`, { visual: 'tweet' })).status, 200); await parado(m, id); c = await m.ler(u); assert.equal(c.visual, 'tweet'); assert.equal(c.podeContarOutra, true); assert.doesNotMatch(c.recado || '', /caso real/);
  await m.post(`${u}/objetivo`, { objetivo: 'vender', chamada: { para: 'bio' } }); await parado(m, id); c = await m.ler(u); assert.equal(pedidos().length, 0); assert.doesNotMatch(c.recado || '', /caso real/); await m.post(`${u}/historia`, {}); await parado(m, id); assert.equal((await m.ler(u)).fatos.length, 4);
});
test('antes.json da 0.8.0 ainda desfaz, e a história que só veio depois não volta como nova', async t => {
  responde(t, semImagem); const pedidos = pedidosEm(t, 'APURAR'), m = await subir(t), id = await m.pronto(), u = `/api/carrosseis/${id}`, arq = m.app.carrosseis.pasta(id, 'antes.json'); await m.post(`${u}/visual`, { visual: 'tweet' }); await parado(m, id); await m.post(`${u}/historia`, {}); await parado(m, id);
  const { apuracao, carrossel, ...antes } = JSON.parse(fs.readFileSync(arq, 'utf8')); assert.equal(apuracao, null); fs.writeFileSync(arq, JSON.stringify({ ...antes, carrossel })); assert.equal((await m.post(`${u}/desfazer`)).status, 200); await parado(m, id); assert.deepEqual((await m.ler(u)).fatos, []); assert.equal(m.app.carrosseis.fatos(id), null);
  await m.post(`${u}/historia`, {}); await parado(m, id); assert.match(pedidos().at(-1), /## Histórias que ele já contou[^#]*confeiteira/); assert.match((await m.ler(u)).historia, /sapateiro/);
});
test('a entrega da chamada: aceita ao criar e ao trocar o objetivo, volta na tela, e sem ela o formato é o de antes', async t => {
  responde(t, semImagem); const vistos = [], m = await subir(t, { runners: { baixarImagem: baixarFalso(), postagem: async a => { vistos.push(a.carrossel); return legendasNovas()(a); } } }), longa = `uma folha\ncom 21 linhas ${'x'.repeat(5000)}`;
  const r = await m.post('/api/carrosseis', { de: 'tema', texto: 'Bolo', objetivo: 'contato', chamada: { para: 'comentar', palavra: 'GUIA', entrega: `  ${longa} ` }, visual: 'tweet' }); assert.equal(r.status, 200); const { id } = r.corpo, u = `/api/carrosseis/${id}`; await parado(m, id); assert.deepEqual((await m.ler(u)).chamada, { para: 'comentar', palavra: 'GUIA', entrega: longa }); assert.match(vistos[0].material, /recebe quando atende o convite: uma folha/);
  await m.post(`${u}/objetivo`, { objetivo: 'ensinar', chamada: { para: 'salvar', entrega: 'outra' } }); await parado(m, id); assert.deepEqual((await m.ler(u)).chamada, { para: 'salvar', palavra: '', entrega: 'outra' }); for (const entrega of [undefined, '  ', 7, null]) { await m.post(`${u}/objetivo`, { objetivo: 'ensinar', chamada: { para: 'salvar', entrega } }); await parado(m, id); assert.deepEqual((await m.ler(u)).chamada, { para: 'salvar', palavra: '' }); }
});
test('sem história, a Postagem sabe que os fatos são só de apoio', async t => {
  const vistos = [], fatosDeApoio = [{ fato: 'Um caderno guarda o pedido.', link: 'https://jornal.example.com/a1', pagina: 'J' }], runners = { baixarImagem: baixarFalso(), postagem: async a => { vistos.push(a.carrossel); return legendasNovas()(a); } };
  responde(t, { ...semImagem, APURAR: { achou: false, fatosDeApoio, fatos: fatosDeApoio } }); const m = await subir(t, { runners }), id = await tweetPronto(m); assert.equal(m.app.carrosseis.fatos(id).fatos.length, 1); assert.equal(vistos[0].temHistoria, false); assert.match(vistos[0].fatos, /caderno/);
});
test('o texto das páginas vai do Roteiro à Postagem e nunca pra tela', async t => {
  const vistos = [], runners = { baixarImagem: baixarFalso(), baixarPagina: paginaDoJornal, postagem: async a => { vistos.push(a.carrossel); return legendasNovas()(a); } }, SO_NA_PAGINA = /quem ficou aprendeu a ir atrás do cliente/;
  responde(t, semImagem); const pedidos = pedidosEm(t, 'ESCREVER'), m = await subir(t, { runners }), id = await tweetPronto(m); assert.match(pedidos()[0], SO_NA_PAGINA); assert.match(pedidos('CONFERIR')[0], SO_NA_PAGINA); assert.match(vistos[0].paginas, SO_NA_PAGINA); assert.ok(vistos[0].textos.some(x => SO_NA_PAGINA.test(x)));
  for (const u of [`/api/carrosseis/${id}`, '/api/estado']) assert.doesNotMatch(JSON.stringify(await m.ler(u)), SO_NA_PAGINA, u); assert.equal(fs.existsSync(m.app.carrosseis.pasta(id, 'paginas.json')), true); assert.equal(fs.existsSync(m.app.carrosseis.pasta(id, 'por-provar.json')), false);
});
test('a tela recebe qual é a tarefa, e ela acompanha a mudança à mão sem mentir', async t => {
  responde(t, semImagem); const m = await subir(t, { runners: { baixarImagem: baixarFalso() } }), id = await tweetPronto(m), u = `/api/carrosseis/${id}`, v = await m.ler(u), { tarefa } = v, FRASE = 'Na sua semana, qual pedido ficou só na cabeça?', mudar = texto => m.post(`${u}/mudar`, { tipo: 'texto', slide: v.slides[4].id, campos: { texto } }).then(() => m.ler(u)).then(x => x.tarefa); assert.deepEqual(tarefa, { slide: v.slides[4].id, frase: FRASE });
  assert.deepEqual(await mudar('Na sua semana, qual pedido **ficou** só na cabeça? Fim.'), tarefa); assert.equal((await mudar('Na sua semana passada, qual pedido ficou na cabeça?')).frase, 'Na sua semana passada, qual pedido ficou na cabeça?'); assert.equal(await mudar('Bolo de cenoura é o melhor.'), null); assert.deepEqual(await mudar(FRASE), tarefa); await m.post(`${u}/mudar`, { tipo: 'tirar', slide: v.slides[4].id }); assert.equal((await m.ler(u)).tarefa, null);
});
test('frase de slide com aviso amarelo não serve de prova pra legenda', async t => {
  responde(t, semImagem); const m = await subir(t, { runners: { baixarImagem: baixarFalso() } }), id = await tweetPronto(m), cs = m.app.carrosseis, por = (texto, resto) => cs.guardar(id, c => { c.slides[1].campos.texto = texto; Object.assign(c, { naoAchei: {}, semFonte: {} }, resto(c.slides[1].id)); });
  const T = 'Ela vendia **no balcão**. Ele não sabia de nada.\n\nForam 77 tortas.'; por(T, () => ({})); assert.match(cs.textoProvado(id), /Ela vendia no balcão\.\nEle não sabia de nada\.\nForam 77 tortas\./);
  por(T, s => ({ naoAchei: { [s]: { texto: T, frases: ['não sabia de **nada**'] } }, semFonte: { [s]: { texto: T, quais: ['77 tortas'] } } })); const l = cs.textoProvado(id); assert.match(l, /Ela vendia no balcão\./); assert.doesNotMatch(l, /não sabia|77 tortas/);
  por(T, s => ({ naoAchei: { [s]: { texto: 'outro', frases: ['não sabia'] } } })); assert.match(cs.textoProvado(id), /não sabia/, 'o aviso era de outro texto'); por(T, s => ({ naoAchei: { [s]: { texto: T, frases: ['uma coisa que ninguém acha ali'] } } })); assert.doesNotMatch(cs.textoProvado(id), /balcão\./, 'aviso sem lugar é do slide todo');
});
test('contar outra história: não repete a de antes nem a que foi desfeita, e a dica vai inteira', async t => {
  responde(t, semImagem); const pedidos = pedidosEm(t, 'APURAR'), m = await subir(t), id = await tweetPronto(m), u = `/api/carrosseis/${id}`, dica = `a do sapateiro ${'x'.repeat(5000)} fim`; assert.equal((await m.ler(u)).podeContarOutra, true); assert.deepEqual((await m.ler(u)).fatos[0], { fato: 'Uma confeiteira vendia bolo no balcão em 2019.', link: 'https://jornal.example.com/confeiteira-1', pagina: 'Jornal de teste' });
  const r = await m.post(`${u}/historia`, { dica }); assert.equal(r.status, 200); assert.equal(fichaDe(m, id).outraHistoria.dica, dica); assert.equal((await m.post(`${u}/historia`, {})).status, 409, 'dois cliques'); await parado(m, id); assert.ok(pedidos()[1].includes(dica)); assert.match(pedidos()[1], /já contou[^#]*- Uma confeiteira trocou o balcão/); assert.equal(fichaDe(m, id).outraHistoria, null);
  await m.post(`${u}/desfazer`); await parado(m, id); const antes = await retrato(m, id); await m.post(`${u}/historia`, {}); await parado(m, id); assert.match(pedidos()[2], /já contou[^#]*confeiteira[^#]*sapateiro|já contou[^#]*sapateiro[^#]*confeiteira/);
  const c = await retrato(m, id), { recado } = c; assert.match(recado, /Não achei outra história/); assert.deepEqual({ ...c, recado: antes.recado, ditos: antes.ditos }, antes, 'o carrossel, os fatos e as legendas ficam'); assert.equal((await m.ler(u)).desfazer, false, 'não há o que desfazer');
});
test('contar outra história sem busca, ou com a mesma de antes, deixa o carrossel como estava; sem login é erro, com Desfazer', async t => {
  t.mock.method(console, 'error', () => {}); responde(t, semImagem); const m = await subir(t), id = await tweetPronto(m), u = `/api/carrosseis/${id}`, antes = await retrato(m, id), mesma = { achou: true, historia: antes.historia.toUpperCase(), quem: 'x', queria: 'x', obstaculo: 'x', fez: 'x', porque: 'x', fim: 'deu certo', provas: { queria: [1], obstaculo: [2], fez: [3], fim: [4] }, fatos: antes.fatos };
  for (const [APURAR, frase] of [[{ achou: false, semBusca: true }, /não deu certo/], [{ nada: 1 }, /não deu certo/], [mesma, /Não achei outra história/]]) { responde(t, { ...semImagem, APURAR }); await m.post(`${u}/historia`, {}); await parado(m, id); const c = await retrato(m, id); assert.match(c.recado, frase); assert.deepEqual({ ...c, recado: antes.recado, ditos: antes.ditos }, antes); }
  process.env.OFC_TEST_MODO = 'limite'; t.after(() => { delete process.env.OFC_TEST_MODO; }); await m.post(`${u}/historia`, {}); const e = await m.ate(x => x.videos[0].erro && !x.videos[0].trabalhando); assert.match(e.videos[0].erro.mensagem, /limite de uso/); delete process.env.OFC_TEST_MODO; assert.equal((await m.post(`${u}/desfazer`)).status, 200); await parado(m, id); assert.deepEqual((await retrato(m, id)).slides, antes.slides); assert.equal(fichaDe(m, id).outraHistoria, null);
});
test('contar outra história: o texto falhou depois da apuração, e tentar de novo não apura outra vez', async t => {
  t.mock.method(console, 'error', () => {}); responde(t, { ...semImagem }); const pedidos = pedidosEm(t, 'APURAR'), m = await subir(t), id = await tweetPronto(m), u = `/api/carrosseis/${id}`, antes = await retrato(m, id), falhou = () => m.ate(e => e.videos[0].erro && !e.videos[0].trabalhando); responde(t, { ...semImagem, ESCREVER: { nada: 1 } });
  await m.post(`${u}/historia`, {}); await falhou(); assert.equal(pedidos().length, 2); responde(t, semImagem); await m.post(`/api/videos/${id}/evento`, { tipo: 'tentar-de-novo' }); await parado(m, id); assert.equal(pedidos().length, 2); assert.match((await m.ler(u)).historia, /sapateiro/); await m.post(`${u}/desfazer`); await parado(m, id); assert.deepEqual(await retrato(m, id), antes);
});
test('contar outra história só num Tweet feito de tema ou ideia', async t => {
  responde(t, semImagem); const m = await subir(t), a = await m.pronto(), b = (await m.post('/api/carrosseis', { ...TEMA, de: 'texto', texto: 'A minha padaria.', visual: 'tweet' })).corpo.id; await parado(m, b);
  for (const id of [a, b]) { const antes = await m.ler(`/api/carrosseis/${id}`), r = await m.post(`/api/carrosseis/${id}/historia`, {}); assert.equal(r.status, 409); assert.match(r.corpo.erro, /Tweet feito de um tema ou de uma ideia/); assert.equal(antes.podeContarOutra, false); assert.deepEqual(await m.ler(`/api/carrosseis/${id}`), antes); }
});
test('trocar o objetivo de um Tweet usa os mesmos fatos, sem apurar', async t => {
  responde(t, semImagem); const pedidos = pedidosEm(t, 'APURAR'), m = await subir(t), id = await tweetPronto(m), u = `/api/carrosseis/${id}`, { fatos } = await m.ler(u); await m.post(`${u}/objetivo`, { objetivo: 'contato', chamada: { para: 'direct' } }); await parado(m, id); const c = await m.ler(u); assert.equal(pedidos().length, 1); assert.deepEqual(c.fatos, fatos); assert.equal(c.objetivo, 'contato');
});
test('"De onde veio": só link http(s), e o texto como veio, sem virar outra coisa', async t => {
  responde(t, semImagem); const m = await subir(t), id = await tweetPronto(m); m.app.carrosseis.gravarFatos(id, { achou: true, historia: '<b>oi</b>', anteriores: ['x'], fatos: [{ fato: '<img src=x>', link: 'https://a.example/1', pagina: 'A', outro: 1 }, { fato: 'b', link: 'javascript:alert(1)', pagina: 'B' }, { fato: 'c', link: 7 }, null] });
  const c = await m.ler(`/api/carrosseis/${id}`); assert.deepEqual(c.fatos, [{ fato: '<img src=x>', link: 'https://a.example/1', pagina: 'A' }]); assert.equal(c.historia, '<b>oi</b>'); assert.equal('anteriores' in c, false);
});
test('à mão num Tweet: a segunda imagem, o ponto que não pode ser cortado e o que não dá', async t => {
  responde(t, semImagem); const m = await subir(t), id = await tweetPronto(m), u = `/api/carrosseis/${id}`, mudar = corpo => m.post(`${u}/mudar`, { slide: 's2', ...corpo }), png = { 'x-nome-arquivo': 'a.png' }; for (const cor of [1, 2, 3]) await m.post('/api/fotos', new Uint8Array(fazerPNG(1200, 1300, () => [cor, 2, 3])), png);
  for (const [corpo, status, frase] of [[{ tipo: 'imagem', lugar: 1, foto: 'f1' }, 409, /depois da primeira/], [{ tipo: 'imagem', lugar: 2, foto: 'f1' }, 400, /lugar/], [{ tipo: 'imagem', lugar: '1', foto: 'f1' }, 400, /lugar/], [{ tipo: 'enquadrar', x: 1, y: 1 }, 409, /não tem imagem/], [{ tipo: 'estilo', estilo: 'e1' }, 409, /visual fixo.*Trocar o visual/]]) { const r = await mudar(corpo); assert.equal(r.status, status, JSON.stringify(corpo)); assert.match(r.corpo.erro, frase); }
  assert.equal((await m.ler(u)).desfazer, false, 'a recusa não mexe no Desfazer'); let s = (await mudar({ tipo: 'imagem', foto: 'f1' })).corpo.slides[1]; assert.equal(s.foto, 'f1'); assert.equal((await mudar({ tipo: 'enquadrar', lugar: 1, x: 1, y: 1 })).status, 409);
  s = (await mudar({ tipo: 'imagem', lugar: 1, foto: 'f2' })).corpo.slides[1]; assert.deepEqual([s.foto, s.segunda.foto], ['f1', 'f2']); assert.equal((await mudar({ tipo: 'imagem', lugar: 1, foto: 'f1' })).status, 409, 'a mesma nos dois lugares'); assert.equal((await mudar({ tipo: 'imagem', foto: 'f2' })).status, 409);
  for (const ruim of [{ x: 101, y: 0 }, { x: -1, y: 0 }, { x: '10', y: 10 }, { x: 10 }, { x: null, y: 3 }]) { const r = await mudar({ tipo: 'enquadrar', lugar: 1, ...ruim }); assert.equal(r.status, 400, JSON.stringify(ruim)); assert.match(r.corpo.erro, /0 a 100/); }
  await mudar({ tipo: 'enquadrar', lugar: 0, x: 0, y: 100 }); s = (await mudar({ tipo: 'enquadrar', lugar: 1, x: 80, y: 20.5 })).corpo.slides[1]; assert.deepEqual([s.enquadramento, s.segunda.enquadramento], [{ x: 0, y: 100, zoom: 1 }, { x: 80, y: 20.5, zoom: 1 }]);
  s = (await mudar({ tipo: 'imagem', lugar: 0, foto: null })).corpo.slides[1]; assert.deepEqual([s.foto, s.enquadramento, s.segunda], ['f2', { x: 80, y: 20.5, zoom: 1 }, null], 'a segunda sobe com o recorte dela'); await mudar({ tipo: 'imagem', lugar: 1, foto: 'f3' }); s = (await mudar({ tipo: 'imagem', lugar: 1, foto: null })).corpo.slides[1]; assert.deepEqual([s.foto, s.segunda], ['f2', null]);
  const c = (await m.post(`${u}/mudar`, { tipo: 'novo' })).corpo; assert.deepEqual([c.slides.length, c.slides.at(-2).tipo, c.slides.at(-2).campos.texto], [7, 'tweet', '']); await parado(m, id);
});
test('em "Meu estilo" o segundo lugar não existe, e enquadrar vale pra imagem do slide', async t => {
  responde(t, semImagem); const m = await subir(t), id = await m.pronto(), mudar = corpo => m.post(`/api/carrosseis/${id}/mudar`, { slide: 's2', ...corpo }); await m.post('/api/fotos', new Uint8Array(fazerPNG(30, 40, () => [1, 2, 3])), { 'x-nome-arquivo': 'a.png' }); await mudar({ tipo: 'imagem', foto: 'f1' });
  assert.equal((await mudar({ tipo: 'imagem', lugar: 1, foto: 'f1' })).status, 409); assert.deepEqual((await mudar({ tipo: 'enquadrar', x: 10, y: 90 })).corpo.slides[1].enquadramento, { x: 10, y: 90, zoom: 1 }); await parado(m, id);
});
test('pedido por escrito que fala de cor, ou de outra história, volta com a frase que aponta o botão', async t => {
  responde(t, semImagem); const m = await subir(t), id = await tweetPronto(m), u = `/api/carrosseis/${id}`; for (const [resposta, frase] of [[{ visualFixo: true }, 'O Tweet tem visual fixo. Pra mudar cor ou fonte, use Trocar o visual.'], [{ outraHistoria: true }, 'Pra trocar a história, use Contar outra história.']]) { responde(t, { ...semImagem, MUDAR: { slides: [], ...resposta } }); await m.post(`${u}/pedir`, { texto: 'fundo preto' }); await parado(m, id); assert.equal((await m.ler(u)).recado, `${frase}\n${FALTOU_PAGINA}\n${CAPA_SEM_IMAGEM}`); }
});
test('número sem fonte continua sem fonte depois de ir e voltar de visual; o que o aluno digitou é dele', async t => {
  const de6 = i => ({ campos: { texto: `Trecho ${'abcdef'[i]}` } }), slides = [de6(0), { campos: { texto: 'Foram 480 bolos' } }, de6(2), de6(3), de6(4), { campos: { texto: 'Comenta GUIA' } }]; responde(t, { ...semImagem, ESCREVER: { slides } });
  const m = await subir(t), id = await tweetPronto(m), u = `/api/carrosseis/${id}`, semFonte = async () => (await m.ler(u)).slides.map(s => s.avisos.filter(a => a.codigo === 'sem-fonte').map(a => a.motivo).join()), ir = async visual => { await m.post(`${u}/visual`, { visual }); await parado(m, id); };
  assert.match((await semFonte())[1], /480 bolos/); await m.post(`${u}/mudar`, { tipo: 'texto', slide: 's3', campos: { texto: 'Foram 370 tortas' } }); await parado(m, id); await ir('estilo'); await ir('tweet'); let l = await semFonte(); assert.match(l[1], /480 bolos/); assert.equal(l[2], ''); assert.match((await m.ler(u)).slides[2].campos.texto, /370/);
  const frase = x => ({ tipo: 'frase', campos: { frase: x } }); responde(t, { ...semImagem, ESCREVER: { slides: [{ tipo: 'capa', campos: { titulo: 'Capa' } }, frase('Atendo 512 clientes'), frase('b'), frase('c'), frase('d'), { tipo: 'chamada', campos: { titulo: 'Fim', acao: 'Comente GUIA' } }] }, MUDAR: { slides: [{ id: 's4', campos: { frase: 'São 730 horas' } }] } });
  const e = await m.pronto(), v = `/api/carrosseis/${e}`; await m.post(`${v}/mudar`, { tipo: 'texto', slide: 's3', campos: { frase: 'Foram 91 tortas' } }); await parado(m, e); await m.post(`${v}/pedir`, { texto: 'põe que são 730 horas', slides: ['s4'] }); await parado(m, e); await m.post(`${v}/visual`, { visual: 'tweet' }); await parado(m, e);
  l = (await m.ler(v)).slides.map(s => s.avisos.filter(a => a.codigo === 'sem-fonte').map(a => a.motivo).join()); assert.match(l[1], /512 clientes/, 'a IA escreveu em Meu estilo'); assert.deepEqual([l[2], l[3]], ['', '']);
});
test('outra história que não foi achada devolve o Desfazer que já existia, mesmo fechando no meio', async t => {
  responde(t, semImagem); const m = await subir(t), id = await tweetPronto(m), u = `/api/carrosseis/${id}`, tweet = await retrato(m, id); await m.post(`${u}/objetivo`, { objetivo: 'vender', chamada: { para: 'bio' } }); await parado(m, id); const { store } = m.app.orquestrador;
  responde(t, { ...semImagem, APURAR: { achou: false } }); await m.post(`${u}/historia`, {}); await parado(m, id); assert.equal((await m.ler(u)).desfazer, true); assert.equal(store.carregar(id).carrossel.desfazer, true);
  process.env.OFC_TEST_MODO = 'lento'; t.after(() => { delete process.env.OFC_TEST_MODO; }); await m.post(`${u}/historia`, {}); await m.ate(e => e.videos[0].trabalhando); await m.app.fechar(); delete process.env.OFC_TEST_MODO;
  const n = await subir(t, { dados: m.dados, estilo: false }); await parado(n, id); const c = await n.ler(u); assert.match(c.recado, /Não achei outra história/); assert.equal(c.desfazer, true); await n.post(`${u}/desfazer`); await parado(n, id); assert.deepEqual(await retrato(n, id), tweet);
});
test('foto do aluno sobrevive à troca de visual: vai pra arte, fica como opção e abre mesmo depois de excluída', async t => {
  responde(t, semImagem); const pedidos = pedidosEm(t, 'ARTE'), m = await subir(t), id = await tweetPronto(m), u = `/api/carrosseis/${id}`, png = fazerPNG(1200, 1300, () => [9, 2, 3]); await m.post('/api/fotos', new Uint8Array(png), { 'x-nome-arquivo': 'a.png' }); await m.post(`${u}/mudar`, { tipo: 'imagem', slide: 's3', foto: 'f1' }); await parado(m, id);
  await m.post(`${u}/visual`, { visual: 'estilo' }); await parado(m, id); assert.match(pedidos().at(-1), /^- s9: f1, .*já estava no slide deste assunto/m); assert.deepEqual((await m.ler(u)).slides[2].opcoes, ['f1']); m.app.fotos.excluir('f1');
  const r = await m.get(`${u}/imagens/f1`); assert.equal(r.status, 200); assert.deepEqual(Buffer.from(await r.arrayBuffer()), png); assert.equal((await m.post(`${u}/mudar`, { tipo: 'imagem', slide: 's9', foto: 'f1' })).corpo.slides[2].foto, 'f1'); await parado(m, id); for (const x of ['f2', 'constructor', '__proto__']) assert.equal((await m.get(`${u}/imagens/${x}`)).status, 404, x);
});
test('número que o aluno digitou e tirou não prova o que a IA escreve depois; o do pedido por escrito continua provando', async t => {
  responde(t, semImagem); const m = await subir(t), id = await tweetPronto(m), u = `/api/carrosseis/${id}`, digitar = async textos => { for (const texto of textos) await m.post(`${u}/mudar`, { tipo: 'texto', slide: 's3', campos: { texto } }); await parado(m, id); }, semFonte = async () => (await m.ler(u)).slides.map(s => s.avisos.filter(a => a.codigo === 'sem-fonte').map(a => a.motivo).join());
  const pedir = async (texto, resposta) => { responde(t, { ...semImagem, MUDAR: { slides: [{ id: 's4', campos: { texto: resposta } }] } }); await m.post(`${u}/pedir`, { texto }); await parado(m, id); }; await digitar(['Foram 1', 'Foram 15', 'Foram 150', 'Foram 1500 pessoas', 'Foi gente demais']);
  await pedir('mais forte', 'Foram 1500 pessoas'); assert.match((await semFonte())[3], /1500 pessoas/); await pedir('põe que são 2600 pessoas', 'São 2600 pessoas'); assert.equal((await semFonte())[3], ''); await m.post(`${u}/mudar`, { tipo: 'texto', slide: 's4', campos: { texto: 'Nada' } }); await parado(m, id); await pedir('volta', 'Eram 2600 pessoas'); assert.equal((await semFonte())[3], '');
  const g = () => { const c = m.app.carrosseis.ler(id); return [c.digitados, c.numerosDoPedido]; }; await digitar(['Com 61 bolos']); const antes = g(); assert.deepEqual(antes, [['61 bolos'], ['2600 pessoas']]); for (const [rota, corpo] of [['objetivo', { objetivo: 'vender', chamada: { para: 'bio' } }], ['historia', {}]]) { responde(t, semImagem); await m.post(`${u}/${rota}`, corpo); await parado(m, id); assert.deepEqual(g(), [[], []], rota); await m.post(`${u}/desfazer`); await parado(m, id); assert.deepEqual(g(), antes, rota); }
});

// ---- from a finished video
const FALA = `Eu vendia bolo no balcão.\n\nAí anotei cada encomenda e vendi 300 bolos.${' Conto como foi.'.repeat(30)}`, DO_VIDEO = { de: 'video', objetivo: 'ensinar', chamada: { para: 'seguir' }, visual: 'tweet' };
function porVideo({ app }, id, { arquivos = { 'edit/transcricao.md': FALA }, mp4 = true, ...resto } = {}) {
  const { store } = app.orquestrador, pasta = store.pasta(id); fs.mkdirSync(path.join(pasta, 'edit', 'work'), { recursive: true });
  for (const [n, x] of Object.entries({ ...arquivos, ...(mp4 && { 'edit/final.mp4': 'mp4' }) })) fs.writeFileSync(path.join(pasta, n), x);
  return store.salvar({ ...criarFicha({ id, porta: 'bruto', tema: 'Bolo por encomenda', bruto: 'bruto.mp4' }), etapa: 'concluido', ...resto });
}
const doEstado = async (m, id) => (await m.estado()).videos.find(v => v.id === id);
test('do vídeo pronto ao Tweet: a fala é copiada, sem apurar, e mexer no vídeo depois não muda o carrossel', async t => {
  responde(t, semImagem); const escreveu = pedidosEm(t, 'ESCREVER'), m = await subir(t, { estilo: false }), v = porVideo(m, 'v1'), antes = JSON.stringify(v); assert.equal((await doEstado(m, 'v1')).podeVirarCarrossel, true);
  const r = await m.post('/api/carrosseis', { ...DO_VIDEO, videoId: 'v1' }); assert.equal(r.status, 200); assert.equal(r.corpo.tema, 'Bolo por encomenda'); assert.equal(r.corpo.videoId, 'v1'); await parado(m, r.corpo.id);
  const { id } = r.corpo, cs = m.app.carrosseis; assert.equal(cs.origem(id), FALA); assert.equal(cs.ler(id).minimo, 6); assert.equal(escreveu('APURAR').length, 0); assert.match(escreveu()[0], /vendi 300 bolos/); assert.match(escreveu()[0], /ideia mais forte/); assert.equal((await m.ler(`/api/carrosseis/${id}`)).podeContarOutra, false);
  assert.equal((await doEstado(m, id)).podeVirarCarrossel, false, 'carrossel não vira carrossel'); assert.equal(JSON.stringify(m.app.orquestrador.store.carregar('v1')), antes, 'o vídeo não muda');
  fs.rmSync(m.app.orquestrador.store.pasta('v1'), { recursive: true }); assert.equal(cs.origem(id), FALA); await m.post(`/api/carrosseis/${id}/objetivo`, { objetivo: 'vender', chamada: { para: 'bio' } }); await parado(m, id); assert.match(escreveu().at(-1), /vendi 300 bolos/); assert.equal((await doEstado(m, id)).erro, null);
});
test('do vídeo pronto no "Meu estilo": o assunto vira o título do cartão e vai no pedido', async t => {
  const escreveu = pedidosEm(t, 'ESCREVER'), m = await subir(t); porVideo(m, 'v1'); const { corpo } = await m.post('/api/carrosseis', { ...DO_VIDEO, visual: 'estilo', videoId: 'v1', assunto: 'O caderno\ne o que anotei nele' }); assert.equal(corpo.tema, 'O caderno'); await parado(m, corpo.id);
  assert.match(escreveu()[0], /O caderno\ne o que anotei nele/); assert.match(escreveu()[0], /vendi 300 bolos/); const c = await m.ler(`/api/carrosseis/${corpo.id}`); assert.equal(c.visual, 'estilo'); assert.equal(c.slides.length, 6);
});
test('o mesmo vídeo vira vários: o próximo recebe o texto dos outros, menos o do recusado, mesmo depois de editado de novo', async t => {
  responde(t, semImagem); const escreveu = pedidosEm(t, 'ESCREVER'), m = await subir(t, { estilo: false }); porVideo(m, 'v1'); porVideo(m, 'v2'); const fazer = async (videoId, assunto) => { const { corpo } = await m.post('/api/carrosseis', { ...DO_VIDEO, videoId, assunto }); await parado(m, corpo.id); return corpo.id; };
  const marcar = async (id, texto) => { await m.post(`/api/carrosseis/${id}/mudar`, { tipo: 'texto', slide: 's2', campos: { texto } }); await parado(m, id); }, a = await fazer('v1'), b = await fazer('v1', 'outro'); assert.notEqual(a, b); assert.doesNotMatch(escreveu()[0], /já saíram/); assert.match(escreveu()[1], /já saíram deste vídeo[^]*Uma confeiteira perdeu/);
  await marcar(a, 'Texto do primeiro'); await marcar(b, 'Texto do segundo'); await m.post(`/api/videos/${b}/evento`, { tipo: 'recusou-carrossel' }); await fazer('v1'); assert.match(escreveu()[2], /Texto do primeiro/); assert.doesNotMatch(escreveu()[2], /Texto do segundo/);
  await fazer('v2'); assert.doesNotMatch(escreveu()[3], /já saíram/, 'de outro vídeo, não');
  m.app.orquestrador.store.salvar({ ...m.app.orquestrador.store.carregar('v2'), versaoDe: 'v1' }); fs.writeFileSync(m.app.carrosseis.pasta(b, 'carrossel.json'), '{'); await fazer('v2'); assert.match(escreveu()[4], /Texto do primeiro/, 'outra versão é o mesmo vídeo');
});
test('só com o resumo saem de 4 a 6 slides; da gravação, o Roteiro sabe que há repetição', async t => {
  responde(t, semImagem); const escreveu = pedidosEm(t, 'ESCREVER'), m = await subir(t, { estilo: false }); porVideo(m, 'v1', { arquivos: { 'edit/resumo.md': 'Tema: bolo' } }); porVideo(m, 'v2', { arquivos: { 'edit/work/transcript.json': JSON.stringify('Eu vendia. '.repeat(50).trim().split(' ').map((text, i) => ({ id: `w${i}`, text, start: i, end: i + 1 }))) } });
  for (const videoId of ['v1', 'v2']) { const { corpo } = await m.post('/api/carrosseis', { ...DO_VIDEO, videoId }); await parado(m, corpo.id); } assert.match(escreveu()[0], /De 4 a 6 slides/); assert.match(escreveu()[0], /só um resumo/); assert.match(escreveu()[1], /De 6 a 10 slides/); assert.match(escreveu()[1], /<<<\nEu vendia\. [^<]* vendia\.\n>>>/); assert.match(escreveu()[1], /antes dos cortes/);
});
test('vídeo que não serve é recusado com o motivo, e nada é criado', async t => {
  const m = await subir(t, { estilo: false }); porVideo(m, 'mudo', { arquivos: { 'edit/work/transcript.json': '{' } }); porVideo(m, 'cedo', { etapa: 'aprovacao-video', mp4: false }); porVideo(m, 'saindo', { etapa: 'exportando', erro: { sala: 'edicao', mensagem: 'x', em: 1 } }); porVideo(m, 'apagado', { mp4: false }); porVideo(m, 'c1', { tipo: 'carrossel' });
  for (const [videoId, status, motivo] of [['nao-existe', 404, /não existe mais/], ['../mudo', 404, /não existe mais/], ['c1', 409, /carrossel/i], ['cedo', 409, /exportado/], ['saindo', 409, /^Espere a exportação deste vídeo terminar\.$/], ['mudo', 409, /^Não achei a fala deste vídeo\.$/], [undefined, 400, /Escolha o vídeo/]]) { const r = await m.post('/api/carrosseis', { ...DO_VIDEO, videoId }); assert.equal(r.status, status, videoId); assert.match(r.corpo.erro, motivo); }
  assert.deepEqual((await m.estado()).videos.map(v => [v.id, v.podeVirarCarrossel]).sort(), [['apagado', true], ['c1', false], ['cedo', false], ['mudo', false], ['saindo', false]]); assert.equal(fs.readdirSync(path.join(m.dados, 'videos')).length, 5);
});
test('da exportação ao carrossel: a Edição grava a fala final e ela é a fonte', async t => {
  responde(t, semImagem); const m = await subir(t, { estilo: false }); porVideo(m, 'v1', { etapa: 'exportando', mp4: false, arquivos: { 'edit/transcricao.md': 'a fala da versão anterior' } }); m.app.orquestrador.acordar(); const e = await m.ate(x => x.videos[0].etapa === 'aprovacao-pacote'); assert.equal(e.videos[0].podeVirarCarrossel, true);
  const { corpo } = await m.post('/api/carrosseis', { ...DO_VIDEO, videoId: 'v1' }); assert.match(m.app.carrosseis.origem(corpo.id), /caderno/); await parado(m, corpo.id);
});
test('o título do cartão é cortado sem partir um emoji', async t => {
  const m = await subir(t, { estilo: false }), familia = '👨‍👩‍👧', linha = `${'a'.repeat(119)}${familia}${familia}`; porVideo(m, 'v1'); const certo = `${'a'.repeat(119)}${familia}`;
  assert.equal((await m.post('/api/carrosseis', { ...DO_VIDEO, videoId: 'v1', assunto: linha })).corpo.tema, certo); assert.equal((await m.post('/api/carrosseis', { ...TEMA, de: 'texto', texto: `${linha}\n\nO resto` })).corpo.tema, certo);
});

// ---- estilo a partir de prints
const PRINT = i => new Uint8Array(fazerPNG(20 + i, 25, () => [i * 9, 60, 90])), QUANTOS = 'Mande de 3 a 10 prints.', CEGO = 'O agente que você usa não enxerga imagens.';
const sobras = dados => fs.readdirSync(path.join(dados, 'estilos-carrossel'), { recursive: true }).filter(n => /parcial/.test(n));
test('estilo por referência: juntar os prints, ver, tirar um e mandar desenhar uma vez só', async t => {
  const pedidos = [], s = await subir(t, { estilo: false }), { app, post, chamar, get, ler, estado, ate, dados } = s, rodar = app.desenhista.runners.edicao;
  app.desenhista.runners.edicao = async a => { pedidos.push(JSON.parse(fs.readFileSync(path.join(a.pastaVideo, 'edit', 'pedido.json'), 'utf8'))); return rodar(a); };
  const { corpo: c } = await post('/api/carrosseis', TEMA); await ate(e => e.videos.find(v => v.id === c.id)?.etapa === 'esperando-estilo');
  const novo = await post('/api/estilos-de-carrossel', { de: 'referencia' }); assert.equal(novo.status, 200); assert.equal(novo.corpo.rascunho.estado, 'juntando'); const u = `/api/estilos-de-carrossel/${novo.corpo.id}`;
  const dele = async () => (await ler('/api/estilos-de-carrossel')).estilos.find(e => e.id === novo.corpo.id); assert.deepEqual((await dele()).prints, []);
  const antes = (await estado()).estilosDeCarrossel.rev, um = await post(`${u}/prints`, PRINT(1)); assert.equal(um.status, 200); assert.deepEqual(um.corpo.prints.map(p => p.n), [1]); await post(`${u}/prints`, PRINT(2)); assert.notEqual((await estado()).estilosDeCarrossel.rev, antes);
  const cedo = await post(`${u}/desenhar`); assert.equal(cedo.status, 400); assert.equal(cedo.corpo.erro, QUANTOS);
  for (const [nome, corpo, frase] of [['HEIC', Buffer.concat([Buffer.alloc(4), Buffer.from('ftypheic'), Buffer.alloc(30)]), /^Esse print está no formato do iPhone \(HEIC\)/], ['PDF', Buffer.from('%PDF-1.7 ....................................'), /^Mande o print em JPG, PNG ou WEBP\.$/], ['16 MB', Buffer.concat([PRINT(9), Buffer.alloc(16 * 1024 * 1024)]), /^Esse print passa de 15 MB/]]) {
    const r = await post(`${u}/prints`, new Uint8Array(corpo)); assert.equal(r.status, 400, nome); assert.match(r.corpo.erro, frase, nome);
  }
  assert.equal((await dele()).prints.length, 2); assert.deepEqual(sobras(dados), []);
  // Nothing about it counts, and the carousel still asks for a style to be created.
  const e = await estado(), { rev, ...contas } = e.estilosDeCarrossel; assert.deepEqual(contas, { total: 0, aprovados: 0, desenhando: 0, praVer: 0, comErro: 0 }); assert.equal(salasComoEstao(e, itensEsperando(e)).find(x => x.chave === 'edicao').estado, 'esperando'); assert.deepEqual(itensEsperando(e).map(i => i.falta), ['Criar estilo']);
  assert.equal((await ler('/api/marca')).ultimoVisual, 'estilo');
  await post(`${u}/prints`, PRINT(3)); await post(`${u}/prints`, PRINT(4)); const tirou = await chamar('DELETE', `${u}/prints/2`); assert.equal(tirou.status, 200); assert.deepEqual((await tirou.json()).prints.map(p => p.n), [1, 3, 4]); assert.equal((await chamar('DELETE', `${u}/prints/2`)).status, 404);
  const { prints } = await dele(), img = await get(`${u}/prints/3?v=${prints[1].em}`); assert.equal(img.status, 200); assert.equal(img.headers.get('content-type'), 'image/png'); assert.match(img.headers.get('cache-control'), /max-age/); assert.deepEqual(new Uint8Array(await img.arrayBuffer()), PRINT(3));
  const cliques = await Promise.all([post(`${u}/desenhar`), post(`${u}/desenhar`)]); assert.deepEqual(cliques.map(r => r.status).sort(), [200, 409]); await app.desenhista.esperarOcioso(); assert.equal(pedidos.length, 1);
  assert.deepEqual(pedidos[0].referencia, ['edit/referencia/01.png', 'edit/referencia/03.png', 'edit/referencia/04.png']); assert.equal(pedidos[0].partida, null); assert.equal((await dele()).rascunho.estado, 'pra-ver');
  assert.equal((await post(`${u}/prints`, PRINT(5))).status, 409); assert.equal((await chamar('DELETE', `${u}/prints/1`)).status, 409); assert.equal((await dele()).prints.length, 3); assert.deepEqual(await ler('/api/fotos'), []);
  assert.equal((await post(`${u}/aprovar`)).status, 200); await ate(x => x.videos.find(v => v.id === c.id)?.etapa === 'aprovacao-pacote'); assert.equal((await chamar('DELETE', u)).status, 200); assert.equal((await get(`${u}/prints/1`)).status, 404); assert.ok(!fs.existsSync(path.join(dados, 'estilos-carrossel', novo.corpo.id)));
});
test('doze prints de uma vez: ficam dez, e os outros são recusados com o motivo', async t => {
  const { post, ler, dados } = await subir(t, { estilo: false }), { corpo: { id } } = await post('/api/estilos-de-carrossel', { de: 'referencia' }), u = `/api/estilos-de-carrossel/${id}`;
  const r = await Promise.all(Array.from({ length: 12 }, (_, i) => post(`${u}/prints`, PRINT(i)))), fora = r.filter(x => x.status !== 200); assert.equal(fora.length, 2); for (const x of fora) { assert.equal(x.status, 400); assert.equal(x.corpo.erro, QUANTOS); }
  const { prints } = (await ler('/api/estilos-de-carrossel')).estilos[0]; assert.deepEqual(prints.map(p => p.n), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]); assert.deepEqual(sobras(dados), []);
});
test('prints: endereço estranho não entrega nada, e estilo que não existe não ganha pasta', async t => {
  const { post, chamar, get, dados } = await subir(t, { estilo: false }), { corpo: { id } } = await post('/api/estilos-de-carrossel', { de: 'referencia' }), u = `/api/estilos-de-carrossel/${id}`; await post(`${u}/prints`, PRINT(1));
  fs.writeFileSync(path.join(dados, 'segredo.png'), 'x'); if (process.platform !== 'win32') fs.symlinkSync(path.join(dados, 'segredo.png'), path.join(dados, 'estilos-carrossel', id, 'referencia', '02.png'));
  for (const x of ['0', '2', '9', '01', '1.png', '-1', '1e0', '..%2F..%2Fsegredo.png', '%2e%2e', '1/1', '']) assert.equal((await get(`${u}/prints/${x}`)).status, 404, x);
  for (const x of ['e99', '..%2F..', 'x']) { assert.equal((await get(`/api/estilos-de-carrossel/${x}/prints/1`)).status, 404, x); assert.equal((await post(`/api/estilos-de-carrossel/${x}/prints`, PRINT(1))).status, 404, x); assert.equal((await chamar('DELETE', `/api/estilos-de-carrossel/${x}/prints/1`)).status, 404, x); }
  assert.deepEqual(fs.readdirSync(path.join(dados, 'estilos-carrossel')).sort(), [id, 'estilos.json']);
});
test('prints: agente que não enxerga recebe 409 ao criar e ao desenhar', async t => {
  const { app, post } = await subir(t, { estilo: false }), { corpo: { id } } = await post('/api/estilos-de-carrossel', { de: 'referencia' }), u = `/api/estilos-de-carrossel/${id}`; for (let i = 0; i < 3; i++) await post(`${u}/prints`, PRINT(i));
  app.desenhista.config.motor = 'codex'; for (const r of [await post('/api/estilos-de-carrossel', { de: 'referencia' }), await post(`${u}/desenhar`)]) { assert.equal(r.status, 409); assert.equal(r.corpo.erro, CEGO); }
  app.desenhista.config.motor = 'claude'; assert.equal((await post(`${u}/recusar`)).status, 200); assert.deepEqual(app.desenhista.estado().estilos, []);
});
test('estilo juntando prints continua lá ao reabrir a Oficina', async t => {
  const a = await subir(t, { estilo: false }), { corpo: { id } } = await a.post('/api/estilos-de-carrossel', { de: 'referencia' }); for (let i = 0; i < 3; i++) await a.post(`/api/estilos-de-carrossel/${id}/prints`, PRINT(i)); await a.app.fechar();
  const b = await subir(t, { estilo: false, dados: a.dados }), [e] = (await b.ler('/api/estilos-de-carrossel')).estilos; assert.equal(e.id, id); assert.equal(e.rascunho.estado, 'juntando'); assert.deepEqual(e.prints.map(p => p.n), [1, 2, 3]);
  assert.equal((await b.post(`/api/estilos-de-carrossel/${id}/desenhar`)).status, 200); await b.app.desenhista.esperarOcioso(); assert.equal(b.app.desenhista.estado().estilos[0].rascunho.estado, 'pra-ver');
});
test('print ainda chegando quando o estilo vai pra Edição ou é excluído: é recusado e não deixa nada', async t => {
  const { app, base, post, chamar, dados } = await subir(t, { estilo: false }), pasta = path.join(dados, 'estilos-carrossel');
  // Half of the file goes first; the rest only when the test says so.
  const enviarAosPoucos = async u => {
    const bytes = PRINT(7), meio = bytes.length >> 1; let responder; const resposta = new Promise((ok, falha) => { responder = http.request(base + u, { method: 'POST', headers: { 'x-oficina': '1', 'content-length': bytes.length } }, r => { let b = ''; r.on('data', d => { b += d; }).on('end', () => ok({ status: r.statusCode, corpo: JSON.parse(b) })); }).on('error', falha); });
    responder.write(bytes.subarray(0, meio)); for (let i = 0; !sobras(dados).length; i++) { assert.ok(i < 400, 'o envio não começou'); await new Promise(r => setTimeout(r, 5)); }
    return () => { responder.end(bytes.subarray(meio)); return resposta; };
  };
  const { corpo: { id } } = await post('/api/estilos-de-carrossel', { de: 'referencia' }), u = `/api/estilos-de-carrossel/${id}`; for (let i = 0; i < 3; i++) await post(`${u}/prints`, PRINT(i));
  let terminar = await enviarAosPoucos(`${u}/prints`); assert.equal((await post(`${u}/desenhar`)).status, 200); let r = await terminar(); assert.equal(r.status, 409); assert.match(r.corpo.erro, /já foi pra Edição/);
  await app.desenhista.esperarOcioso(); assert.equal(app.desenhista.estado().estilos[0].rascunho.estado, 'pra-ver'); assert.equal(app.desenhista.prints(id).length, 3); assert.deepEqual(sobras(dados), []); await chamar('DELETE', u);
  const { corpo: outro } = await post('/api/estilos-de-carrossel', { de: 'referencia' }), v = `/api/estilos-de-carrossel/${outro.id}`; terminar = await enviarAosPoucos(`${v}/prints`); assert.equal((await chamar('DELETE', v)).status, 200); r = await terminar(); assert.equal(r.status, 404); assert.deepEqual(fs.readdirSync(pasta), ['estilos.json']);
});
test('a tela recebe a gente da história, com o ano, e null quando não há história', async t => {
  responde(t, semImagem); const m = await subir(t, { runners: { baixarImagem: baixarFalso(), baixarPagina: paginaDoJornal } }), id = await tweetPronto(m), u = `/api/carrosseis/${id}`, { gente } = await m.ler(u); assert.deepEqual(Object.keys(gente), ['nome', 'ano']); assert.equal(typeof gente.nome, 'string'); assert.equal(gente.ano, null);
  const f = m.app.carrosseis.fatos(id); m.app.carrosseis.gravarFatos(id, { ...f, quem: 'Fernanda Souza, atriz', ano: 2015 }); assert.deepEqual((await m.ler(u)).gente, { nome: null, ano: 2015 }, 'nenhuma página aberta traz o nome'); m.app.carrosseis.gravarFatos(id, { ...f, achou: false }); assert.equal((await m.ler(u)).gente, null);
});
// ---- what the Oficina says stays while it holds ----
const VENDE = 'Uma das páginas em De onde veio vende um programa ou produto (Método do Caderno). Antes de aprovar, veja se você recomendaria isso a um cliente.', PARECIDA = 'A história é parecida com o tema, mas não é igual. Se não servir, use Contar outra história.', SEM_RESPOSTA = n => `O texto não responde direto à pergunta do tema. Se você tem essa resposta, ponha no slide ${n}.`;
const linhas = c => (c.recado || '').split('\n');
test('contar outra história que não acha nada: os avisos da história que ficou continuam, e o novo vem primeiro', async t => {
  t.mock.method(console, 'error', () => {}); responde(t, semImagem); const m = await subir(t), id = await tweetPronto(m), u = `/api/carrosseis/${id}`, SEM = 'Desta vez não consegui conferir a história nas páginas. Abra os links em De onde veio antes de aprovar.', era = [PARECIDA, VENDE, SEM, CAPA_SEM_IMAGEM];
  for (const [APURAR, frase] of [[{ achou: false }, /^Não achei outra história/], [{ achou: false, semBusca: true }, /^Desta vez a pesquisa de outra história/]]) { m.app.carrosseis.guardar(id, c => { c.recado = era.join('\n'); }); responde(t, { ...semImagem, APURAR }); await m.post(`${u}/historia`, {}); await parado(m, id); const l = linhas(await m.ler(u)); assert.match(l[0], frase); assert.deepEqual(l.slice(1), era); }
  responde(t, { ...semImagem, APURAR: { achou: false } }); await m.post(`${u}/historia`, {}); await parado(m, id); assert.equal(linhas(await m.ler(u)).length, 5, 'pedida de novo, o de antes sai e o de agora entra');
});
test('buscar outra e pedido por escrito não apagam recado que ainda vale; capa que ganhou imagem perde o dela', async t => {
  responde(t, semImagem); const baixarImagem = baixarFalso(), m = await subir(t, { runners: { baixarImagem } }), id = await tweetPronto(m), u = `/api/carrosseis/${id}`, era = [PARECIDA, VENDE, SEM_RESPOSTA(4), CAPA_SEM_IMAGEM], por = () => m.app.carrosseis.guardar(id, c => { c.recado = ['O Roteiro não achou o que mudar com esse pedido. Diga qual slide e o que você quer diferente.', ...era].join('\n'); });
  por(); await m.post(`${u}/buscar`, { slide: 's3', texto: 'x' }); await parado(m, id); let l = linhas(await m.ler(u)); assert.deepEqual(l.slice(0, 4), era); assert.match(l[4], /^Não achei uma imagem boa/); assert.equal(l.length, 5);
  por(); responde(t, { ...semImagem, MUDAR: { slides: [{ id: 's2', campos: { texto: 'Outro texto no dois.' } }] } }); await m.post(`${u}/pedir`, { texto: 'mexe no dois' }); await parado(m, id); l = linhas(await m.ler(u)); for (const r of era) assert.ok(l.includes(r), r);
  por(); responde(t, { ...semImagem, MUDAR: { slides: [{ id: 's4', campos: { texto: 'Leva doze dias.' } }] } }); await m.post(`${u}/pedir`, { texto: 'no quatro, diz que leva doze dias' }); await parado(m, id); l = linhas(await m.ler(u)); assert.ok(l.includes(SEM_RESPOSTA(4)), 'um pedido como "mais curto" também troca palavras: quem diz que a resposta entrou é ela'); assert.ok(l.includes(PARECIDA));
  por(); await m.post(`${u}/mudar`, { tipo: 'texto', slide: 's4', campos: { texto: 'Leva doze dias, contados no relógio.' } }); await parado(m, id); l = linhas(await m.ler(u)); assert.equal(l.includes(SEM_RESPOSTA(4)), false, 'escrita à mão, a resposta entrou');
  por(); await m.post(`${u}/link`, { slide: 's1', lugar: 0, endereco: de('a') }); await parado(m, id); l = linhas(await m.ler(u)); assert.equal(l.includes(CAPA_SEM_IMAGEM), false); assert.ok(l.includes(PARECIDA) && l.includes(VENDE));
});

test('carrossel criado pra um dia: a data vai na ficha e fica até o fim; inválida é recusada antes de criar', async t => {
  const { post, ate, estado } = await subir(t), x = new Date(), em = new Date(x.getFullYear(), x.getMonth(), x.getDate() + 3, 18).toISOString();
  const ruim = await post('/api/carrosseis', { ...TEMA, dataPlanejada: '2030-01-01' }); assert.equal(ruim.status, 400); assert.match(ruim.corpo.erro, /dia e a hora/); assert.equal((await estado()).videos.length, 0);
  const r = await post('/api/carrosseis', { ...TEMA, dataPlanejada: em }); assert.equal(r.corpo.dataPlanejada, em); assert.equal((await ate(e => e.videos[0]?.etapa === 'aprovacao-pacote')).videos[0].dataPlanejada, em);
  assert.equal((await post('/api/carrosseis', TEMA)).corpo.dataPlanejada, null);
});
