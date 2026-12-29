// `publicarSemPerguntar`, in config.json: the click on Publicar publishes. Off, as it comes, every question stays. On or off, what warns that a
// post may go out twice goes on asking. The clicks are the real ones (`agir`, in src/acoes.js), on a page that has only what they touch.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { loadConfig } from '../config.mjs';
import { criarServidor } from '../serve.mjs';

const pasta = config => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'ofc-direto-')); if (config) fs.writeFileSync(path.join(d, 'config.json'), JSON.stringify(config)); return d; };
const ler = (dados, mais = {}) => loadConfig({ OFC_DATA: dados, PORT: '0', OFC_SKILLS: path.join(dados, 'skills'), OFC_MAQUINA: path.join(dados, 'maquina'), ...mais });

test('publicarSemPerguntar vem desligada, e só o true do config.json liga', () => {
  assert.equal(ler(pasta()).publicarSemPerguntar, false);
  for (const v of [false, 'true', 1, {}, null]) assert.equal(ler(pasta({ publicarSemPerguntar: v })).publicarSemPerguntar, false, JSON.stringify(v));
  assert.equal(ler(pasta(), { OFC_PUBLICAR_SEM_PERGUNTAR: 'true', publicarSemPerguntar: 'true' }).publicarSemPerguntar, false, 'não há variável de ambiente');
  assert.equal(ler(pasta({ publicarSemPerguntar: true })).publicarSemPerguntar, true);
});

test('o estado só leva publicarSemPerguntar quando ela está ligada', async t => {
  const estado = async config => {
    const app = criarServidor({ config: ler(pasta(config)), checagem: () => ({ ok: true, mensagem: null, itens: [] }), intervaloCaixa: 0 });
    await new Promise(r => app.server.listen(0, '127.0.0.1', r)); t.after(() => app.fechar());
    return (await fetch(`http://127.0.0.1:${app.server.address().port}/api/estado`)).json();
  };
  for (const config of [null, { publicarSemPerguntar: 'true' }]) assert.equal('publicarSemPerguntar' in await estado(config), false);
  assert.equal((await estado({ publicarSemPerguntar: true })).publicarSemPerguntar, true);
});

// ---- the page ----
let pagina = null, perguntas = [], responder = () => false, pedidos = [], respostas = {}, seguinte = 0;
function elemento(mais = {}) {
  const classes = new Set();
  return { dataset: {}, textContent: '', innerHTML: '', value: '', hidden: false, disabled: false, content: 'x', classList: { add: c => classes.add(c), remove: c => classes.delete(c), contains: c => classes.has(c), toggle() {} },
    toggleAttribute() {}, setAttribute() {}, focus() {}, addEventListener() {}, querySelector: () => null, querySelectorAll: () => [], contains: () => false, closest: () => null, matches: () => false, getAttribute: () => null, ...mais };
}
async function abrirPagina() {
  if (pagina) return pagina;
  const partes = new Map(), achar = s => { if (!partes.has(s)) partes.set(s, elemento()); return partes.get(s); };
  Object.assign(globalThis, { window: globalThis, addEventListener() {}, ResizeObserver: class { observe() {} disconnect() {} }, document: { querySelector: achar, querySelectorAll: () => [], addEventListener() {}, body: elemento(), activeElement: null } });
  // The window of the questions: what it asked is written down, and `responder` says which of its two buttons is clicked.
  const conferir = achar('#conferir'), abrir = conferir.classList.add, depois = 1e12;
  conferir.classList.add = c => {
    abrir(c); if (c !== 'aberta') return; const titulo = achar('#conferir-titulo').textContent; perguntas.push(titulo);
    setImmediate(() => (responder(titulo) ? conferir.onsubmit({ preventDefault() {}, timeStamp: depois }) : conferir.onclick({ timeStamp: depois, target: { closest: s => (s === '[data-cancelar]' ? {} : null) } })));
  };
  globalThis.confirm = texto => { perguntas.push(texto); return responder(texto); };
  const [{ agir }, publicar, carrossel] = await Promise.all([import('../src/acoes.js'), import('../src/publicar.js'), import('../src/carrossel.js')]);
  carrossel.iniciarCarrossel({ el: elemento(), desenhar() {} }); // as the room of Postagem does
  return (pagina = { agir, publicar, carrossel });
}
// The server of the page: what was sent is written down, and each address answers what the test says (`[status, corpo]`, or a list of them, in turn).
function servidorDeMentira(t) {
  const original = globalThis.fetch; t.after(() => { globalThis.fetch = original; }); pedidos = []; respostas = {}; perguntas = []; responder = () => false;
  globalThis.fetch = async (url, o = {}) => {
    if ((o.method ?? 'GET') !== 'GET') pedidos.push([url, JSON.parse(o.body || '{}')]);
    const r = respostas[url], [status, corpo] = (Array.isArray(r?.[0]) ? r.shift() : r) ?? [200, {}];
    return { ok: status < 300, status, json: async () => corpo };
  };
}
const CONTA = { id: 'c1', plataforma: 'instagram', usuario: '@ana' };
const ficha = (mais = {}) => ({ id: `v${++seguinte}`, etapa: 'aprovacao-pacote', tema: 'Bolo', historico: [], ...mais });
// The state as the page reads it, with the networks of the post already loaded and, of a carousel, a slide with a warning.
async function naTela(v, ligada) {
  const { publicar, carrossel } = await abrirPagina();
  const estado = { videos: [v], conexoes: { zernio: true }, contaDoZernio: `conta ${v.id}`, ...(ligada && { publicarSemPerguntar: true }) };
  globalThis.ESC = { ultimoEstado: estado, lerEstado: async () => {} };
  respostas['/api/redes'] = [200, { deQuem: 'eu', contas: [CONTA], redes: ['c1'] }]; publicar.cuidarDasContas(estado); await new Promise(r => setImmediate(r));
  if (v.tipo === 'carrossel') { respostas[`/api/carrosseis/${v.id}`] = [200, { id: v.id, revisao: 1, visual: 'tweet', recado: '', slides: [{ id: 's1', avisos: ['numero'], campos: {} }] }]; await carrossel.atualizarCarrossel(estado, v.id); }
}
async function clicar(v, acao, { quando = null, texto = 'Publicar', dados = {} } = {}) {
  const { agir } = await abrirPagina();
  const dono = elemento({ dataset: { id: v.id }, querySelectorAll: () => [{ dataset: { conta: 'c1' } }], querySelector: s => (s.includes('data-quando') ? { checked: !!quando } : { value: quando }) });
  const botao = elemento({ dataset: { acao, ...dados }, textContent: texto, parentElement: { closest: s => (s.includes('data-id') ? dono : null) } });
  await agir(botao);
}
const eventos = () => pedidos.filter(([url]) => url.endsWith('/evento')).map(([, c]) => c);
const AMANHA = () => new Date(Date.now() + 86_400_000).toISOString();

test('desligada, as três perguntas continuam, e o "não" não manda nada', async t => {
  servidorDeMentira(t);
  const video = ficha(); await naTela(video, false); await clicar(video, 'publicar');
  assert.deepEqual([perguntas, eventos()], [['Publicar agora?'], []]);

  for (const [acao, texto, titulo] of [['publicar', 'Publicar', 'Antes de publicar'], ['aprovar', 'Postar na mão', 'Antes de postar na mão']]) {
    const c = ficha({ tipo: 'carrossel' }); await naTela(c, false); perguntas = []; await clicar(c, acao, { texto });
    assert.deepEqual([perguntas, eventos()], [[titulo], []]);
  }

  const contas = { c1: { status: 'falhou' } };
  for (const [acao, publicacao, etapa] of [['tentar-rede', { pedido: {}, contas }, 'aguardando-numeros'], ['tentar', { pedido: {}, contas, postIds: ['p'] }, 'publicando']]) {
    const f = ficha({ etapa, publicacao }); await naTela(f, false); perguntas = []; await clicar(f, acao, { dados: { conta: 'c1' } });
    assert.deepEqual([perguntas, eventos()], [['Tentar de novo nesta rede?\n\nVai publicar agora.'], []]);
  }
});

test('ligada, o clique em Publicar já publica, e o carrossel com aviso já vai', async t => {
  servidorDeMentira(t);
  for (const tipo of ['video', 'carrossel']) {
    const f = ficha({ tipo }); await naTela(f, true); pedidos = []; await clicar(f, 'publicar');
    assert.deepEqual([perguntas, eventos().map(e => [e.tipo, e.publicar.quando, e.publicar.contas.map(c => c.id)])], [[], [['aprovou', null, ['c1']]]], tipo);
  }
  const agendado = ficha({ tipo: 'carrossel' }), quando = AMANHA(); await naTela(agendado, true); pedidos = []; await clicar(agendado, 'publicar', { quando, texto: 'Agendar' });
  assert.deepEqual([perguntas, eventos()[0].publicar.quando], [[], quando]);
  const naMao = ficha({ tipo: 'carrossel' }); await naTela(naMao, true); pedidos = []; await clicar(naMao, 'aprovar', { texto: 'Postar na mão' });
  assert.deepEqual([perguntas, eventos().map(e => e.tipo)], [[], ['aprovou']]);
});

test('ligada, tentar de novo numa rede não pergunta, e ainda diz ao servidor que é pra agora', async t => {
  servidorDeMentira(t);
  const contas = { c1: { status: 'falhou' } };
  for (const [acao, publicacao, etapa, tipo] of [['tentar-rede', { pedido: {}, contas }, 'aguardando-numeros', 'republicar'], ['tentar', { pedido: {}, contas, postIds: ['p'] }, 'publicando', 'tentar-de-novo']]) {
    const f = ficha({ etapa, publicacao }); await naTela(f, true); pedidos = []; await clicar(f, acao, { dados: { conta: 'c1' } });
    assert.deepEqual([perguntas, eventos().map(e => [e.tipo, e.agora])], [[], [[tipo, true]]]);
  }
});

test('ligada, o que avisa que pode sair duas vezes continua perguntando', async t => {
  servidorDeMentira(t);
  const outro = ficha(); await naTela(outro, true); respostas[`/api/videos/${outro.id}/evento`] = [409, { codigo: 'pode-haver-outro', envio: 'e1', erro: 'O envio antigo pode sair.' }];
  await clicar(outro, 'publicar'); assert.deepEqual([perguntas, eventos().length], [['Pode sair duas vezes'], 1], 'o "não" não manda o sim');

  const noAr = ficha({ envioAnterior: { saiu: { em: Date.now(), redes: [{ plataforma: 'instagram' }] } } }); await naTela(noAr, true); perguntas = []; pedidos = []; await clicar(noAr, 'publicar-mesmo-assim');
  assert.deepEqual([perguntas, eventos()], [['Publicar mesmo assim?'], []]);

  const semNoticia = ficha({ etapa: 'publicando', publicacao: { contas: { c1: { status: 'esperando' } } } }); await naTela(semNoticia, true); perguntas = []; pedidos = [];
  respostas[`/api/videos/${semNoticia.id}/nao-saiu`] = [409, { codigo: 'ainda-guarda', erro: 'O Zernio ainda guarda esse post.' }];
  await clicar(semNoticia, 'nao-saiu'); assert.deepEqual([perguntas, pedidos.map(([, c]) => c)], [['Voltar pra aprovação?'], [{}]]);
});

test('ligada, cancelar o agendamento e descartar continuam perguntando', async t => {
  servidorDeMentira(t);
  const marcado = ficha({ etapa: 'agendado', publicacao: { pedido: { quando: AMANHA() }, contas: {} } }); await naTela(marcado, true); await clicar(marcado, 'cancelar-agendamento');
  const c = ficha({ tipo: 'carrossel' }); await naTela(c, true); await clicar(c, 'descartar-carrossel');
  assert.deepEqual([perguntas.length, perguntas[0], pedidos], [2, 'Cancelar este agendamento?', []]); assert.match(perguntas[1], /^Descartar este carrossel\?/);
});
