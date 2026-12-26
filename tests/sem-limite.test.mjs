// No field the student types in has a limit of letters: nothing stops the typing, refuses by size or cuts in silence.
// What the AI writes keeps its limits.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { criarServidor } from '../serve.mjs';
import { loadConfig, MOTOR } from '../config.mjs';
import { lerAprendizados, lerOQueFuncionou, registrarAprendizado } from '../lib/aprendizados.mjs';
import { lerLink } from '../lib/baixar-referencia.mjs';
import { BancoDeEstilos } from '../lib/banco-de-estilos.mjs';
import { lerPedidoDeCarrossel, limitesDoEstilo, limparSlide, naoCabe, TIPOS } from '../lib/carrossel.mjs';
import { lerCerebro, salvarPerfil } from '../lib/cerebro.mjs';
import { estiloDoVideo, gostosDoPlano, limparRegras } from '../lib/estilos-de-edicao.mjs';
import { aplicar, criarFicha, nomeDaVersao } from '../lib/ficha.mjs';
import { itensEsperando, salasComoEstao } from '../lib/esperando.mjs';
import { Fotos } from '../lib/fotos.mjs';
import { rodarAgente } from '../lib/agente-runner.mjs';
import { runClaude } from '../lib/claude-runner.mjs';
import { Marca } from '../lib/marca.mjs';
import { registrarOQueFuncionou } from '../lib/runner-analise.mjs';
import { comeco } from '../src/util.js';
import { fazerPNG } from './fixtures/png.mjs';
import { PERFIL } from './fixtures/perfil.mjs';
import { renderFalso } from './fixtures/carrossel.mjs';

const RAIZ = path.join(import.meta.dirname, '..'), FAKE = path.join(import.meta.dirname, 'fixtures', 'claude-falso.mjs');
const LONGO = 'palavra '.repeat(7500).trim(); // 60 thousand letters
const ACENTOS = 'não é só ação: '.repeat(4000).trim(); // letters of two bytes, so that a piece of the body may end in the middle of one
const tmp = t => { const p = fs.mkdtempSync(path.join(os.tmpdir(), 'ofc-longo-')); t.after(() => fs.rmSync(p, { recursive: true, force: true })); return p; };
const arquivosDe = pasta => fs.readdirSync(path.join(RAIZ, pasta), { recursive: true }).filter(f => /\.(m?js|html)$/.test(f)).map(f => `${pasta}/${f}`).sort();

test('nenhum campo da tela trava a digitação', () => {
  const achados = arquivosDe('src').flatMap(f => [...fs.readFileSync(path.join(RAIZ, f), 'utf8').matchAll(/maxlength="?([^"\s>]+)/gi)].map(m => `${f}: ${m[1]}`));
  assert.deepEqual(achados, ['src/estilos-de-carrossel.js: 7']); // the colour code
  const { 1: campo } = /(<textarea id="observacoes"[^>]*>)/.exec(fs.readFileSync(path.join(RAIZ, 'motor', MOTOR, 'painel', 'app.js'), 'utf8')); assert.doesNotMatch(campo, /maxlength/, 'nem o do painel de formatos, que abre dentro da Oficina');
});
test('comeco: a primeira linha, com "…" só quando ficou coisa de fora', () => {
  assert.equal(comeco('Organizar a semana'), 'Organizar a semana'); assert.equal(comeco('  Um\n\ndois '), 'Um…'); assert.equal(comeco(null), ''); assert.equal(comeco('\n\n Só isto\n'), 'Só isto');
  const c = comeco(LONGO); assert.ok(c.length <= 91 && c.endsWith('palavra…'), c); assert.equal(comeco('a'.repeat(90)), 'a'.repeat(90)); assert.equal(comeco('a'.repeat(91)), `${'a'.repeat(90)}…`);
  assert.equal(comeco('👩‍👩‍👧'.repeat(3), 2), '👩‍👩‍👧👩‍👩‍👧…', 'um emoji nunca sai pela metade');
});

test('comeco: o que diferencia dois nomes compridos fica no fim, à vista', t => {
  const titulo = 'Como uma dona de salão de bairro parou de perder cliente só porque passou a confirmar o horário na véspera'; assert.ok(titulo.length > 90);
  const [v2, v3] = [nomeDaVersao(titulo, [titulo]), nomeDaVersao(titulo, [titulo, `${titulo} (versão 2)`])].map(n => comeco(n)); assert.match(v2, /^Como uma dona de salão.*[^\s]… \(versão 2\)$/); assert.match(v3, /… \(versão 3\)$/); assert.ok(v2.length <= 91, v2);
  const banco = new BancoDeEstilos(tmp(t)); banco.guardar({ id: 'a', nome: titulo, regras: '' }); assert.match(comeco(banco.nomeLivre(titulo)), /… 2$/); assert.notEqual(comeco(banco.nomeLivre(titulo)), comeco(titulo));
  assert.equal(comeco('Meu vídeo (versão 2)'), 'Meu vídeo (versão 2)'); assert.match(comeco(`${titulo} em 2026`), /[^\d]…$/, 'um ano no fim da frase não é versão'); assert.match(comeco(`${titulo}\n\nitem 2`), /…$/, 'nem o fim de outro parágrafo');
  assert.match(comeco(`${'a'.repeat(200)} (versão 2)`), /^a+… \(versão 2\)$/);
});

test('perfil: toda resposta é guardada inteira e chega no que a IA lê', t => {
  const cerebro = path.join(tmp(t), 'cerebro'), r = n => `${n} ${LONGO}`;
  const dados = { ...PERFIL, nome: r('nome'), quem: r('quem'), empresa: r('empresa'), publico: r('publico'), porque: r('porque'), fortes: [r('f1'), r('f2'), r('f3')], fracos: [r('g1'), r('g2'), r('g3')],
    referencias: { formatos: [r('formato')] }, negocio: { tem: true, esteira: r('esteira'), ticket: r('ticket'), produtos: r('produtos') } };
  salvarPerfil(cerebro, dados); const { perfil, texto } = lerCerebro(cerebro);
  for (const k of ['nome', 'quem', 'empresa', 'publico', 'porque', 'fortes', 'fracos', 'negocio']) assert.deepEqual(perfil[k], dados[k], k);
  assert.deepEqual(perfil.referencias.formatos, dados.referencias.formatos); for (const n of ['quem', 'empresa', 'publico', 'porque', 'f3', 'g3', 'esteira', 'ticket', 'produtos', 'formato']) assert.ok(texto.includes(r(n)), n);
});
test('carrossel: tema, texto colado, assunto do vídeo, palavra e entrega', () => {
  const chamada = { para: 'comentar', palavra: LONGO, entrega: `${LONGO}\n\nfim` }, base = { objetivo: 'ensinar', chamada };
  assert.equal(lerPedidoDeCarrossel({ ...base, de: 'tema', texto: LONGO }).texto, LONGO);
  const p = lerPedidoDeCarrossel({ ...base, de: 'texto', texto: `${LONGO}\n\nfim` }); assert.equal(p.texto, `${LONGO}\n\nfim`); assert.deepEqual(p.chamada, chamada);
  assert.equal(lerPedidoDeCarrossel({ ...base, de: 'video', videoId: 'v', assunto: LONGO }).assunto, LONGO);
});
test('campo de slide guarda tudo e o que não cabe é avisado, nunca cortado', () => {
  const limites = limitesDoEstilo();
  for (const tipo of [...Object.keys(TIPOS), 'tweet']) {
    const campos = tipo === 'tweet' ? { texto: LONGO } : Object.fromEntries(Object.entries(TIPOS[tipo].campos).map(([k, c]) => [k, c.lista ? Array(30).fill(LONGO) : LONGO])), s = limparSlide({ tipo, campos }, 's1');
    assert.deepEqual(s.campos, campos, tipo); assert.deepEqual([...new Set(naoCabe(s, limites).map(x => x.campo))], Object.keys(campos), tipo);
  }
});
test('estilo de edição: nome e trinta regras, e as da IA continuam com limite', t => {
  const banco = new BancoDeEstilos(tmp(t)), regras = Array.from({ length: 30 }, (_, i) => `${i} ${LONGO}`).join('\n'); banco.guardar({ id: 'a', nome: 'A', regras: '' });
  const e = banco.modificar('a', { nome: LONGO, regras }); assert.equal(e.nome, LONGO); assert.equal(e.regras, regras); assert.equal(banco.estilo('a').regras, regras);
  assert.equal(banco.nomeLivre(LONGO), `${LONGO} 2`, 'dois com o mesmo nome comprido não se confundem'); assert.equal(banco.criarPedido({ link: 'x', nome: LONGO }).nome, LONGO); assert.match(banco.novoId(LONGO), /^.{10,50}$/);
  assert.equal(limparRegras('- a\n\n  * b'), 'a\nb'); assert.equal(gostosDoPlano(Array.from({ length: 30 }, (_, i) => `- [gosto] ${i}`).join('\n')).length, 12);
});
test('estilo tirado de um vídeo leva todas as regras que ele já tinha, sem repetir', t => {
  const pasta = tmp(t), edit = path.join(pasta, 'edit'), regras = Array.from({ length: 30 }, (_, i) => `regra ${i}`); fs.mkdirSync(edit);
  fs.writeFileSync(path.join(edit, 'escolhas.json'), JSON.stringify({ versao: 1, caminho: 'formato-pronto', formato: { id: 'reels-com-broll', nome: 'Reels com B-roll' }, respostas: {}, resumo: [], estiloSalvo: { id: 'x', regras: regras.join('\n') } }));
  fs.writeFileSync(path.join(edit, 'plano.md'), '- [gosto] regra 3\n- [gosto] legenda maior'); assert.deepEqual(estiloDoVideo(pasta).regras.split('\n'), [...regras, 'legenda maior']);
});
test('foto e marca: descrição, palavra e nome no Tweet', t => {
  const dados = tmp(t), fotos = new Fotos({ dados, config: { motor: 'codex' } }), parcial = path.join(dados, '.parcial'); fs.writeFileSync(parcial, fazerPNG(20, 20, () => [90, 90, 90]));
  const { id } = fotos.guardar(parcial, 'a.png'); fotos.descrever(id, LONGO); assert.equal(fotos.foto(id).descricao, LONGO);
  const marca = new Marca(dados); assert.equal(marca.guardarPalavra(LONGO).palavra, LONGO); assert.equal(marca.salvar({ nomeNoTweet: LONGO }).nomeNoTweet, LONGO);
});
test('aprendizados: o editado à mão e o que veio de um ajuste', t => {
  const f = { ...criarFicha({ id: 'v', porta: 'ideia', tema: 'x' }), etapa: 'concluido', analise: { proxima: null, leituras: [{ marco: '7d', aprendizado: 'a', decisao: null }] } };
  assert.equal(aplicar(f, { tipo: 'decidiu-aprendizado', marco: '7d', decisao: 'aprovar', texto: LONGO }).analise.leituras[0].aprendizado, LONGO);
  const cerebro = tmp(t); registrarAprendizado(cerebro, 'roteiro', LONGO); assert.ok(lerAprendizados(cerebro, 'roteiro').endsWith(`: ${LONGO}`));
  // Read again in every request from then on: many long ones together would leave the room unable to work, with nothing the student could do about it.
  for (let i = 0; i < 8; i++) registrarAprendizado(cerebro, 'roteiro', `${i} ${LONGO}`); const lido = lerAprendizados(cerebro, 'roteiro');
  assert.ok(lido.length < 250_000); assert.ok(lido.endsWith(`: 7 ${LONGO}`)); assert.ok(lido.split('\n').every(l => l.endsWith(LONGO)), 'cada um inteiro: só os mais velhos ficam de fora');
  assert.equal(lerOQueFuncionou(cerebro), null); for (let i = 0; i < 8; i++) registrarOQueFuncionou(cerebro, [`${i} ${LONGO}`], null);
  const itens = texto => texto.trim().split('\n').filter(l => l.startsWith('- ')).map(l => l.replace(/^.*?: /, '')), n = l => l.map(x => `${x} ${LONGO}`), lidas = lerOQueFuncionou(cerebro);
  assert.deepEqual(itens(fs.readFileSync(path.join(cerebro, 'o-que-funcionou.md'), 'utf8')), n([0, 1, 2, 3, 4, 5, 6, 7]), 'no disco ficam todos'); assert.deepEqual(itens(lidas), n([5, 6, 7])); assert.match(lidas, /^# O que funcionou/);
});
test('um aprendizado que sozinho passa do que a IA lê: inteiro no disco, e só o começo nos pedidos', t => {
  const cerebro = tmp(t), enorme = `começo ${LONGO.repeat(5)}`, disco = nome => fs.readFileSync(path.join(cerebro, nome), 'utf8'); assert.ok(enorme.length > 290_000);
  registrarAprendizado(cerebro, 'roteiro', 'mais curto'); registrarAprendizado(cerebro, 'roteiro', enorme); registrarOQueFuncionou(cerebro, [enorme], null); assert.ok(disco('aprendizados/roteiro.md').includes(enorme) && disco('o-que-funcionou.md').includes(enorme));
  for (const lido of [lerAprendizados(cerebro, 'roteiro'), lerOQueFuncionou(cerebro)]) { assert.ok(lido.length <= 200_100, String(lido.length)); assert.match(lido, /: começo palavra/); assert.ok(lido.endsWith('…')); }
  registrarAprendizado(cerebro, 'roteiro', 'mais leve'); assert.match(lerAprendizados(cerebro, 'roteiro'), /: mais leve$/);
  assert.equal(lerAprendizados(cerebro, 'roteiro', 15, { menos: 'mais leve' }).includes('mais leve'), false); registrarAprendizado(cerebro, 'pesquisa', 'com humor'); registrarAprendizado(cerebro, 'pesquisa', enorme); assert.match(lerAprendizados(cerebro, 'pesquisa', 15, { menos: enorme }), /^- \S+: com humor$/, 'o pedido de hoje sai antes da conta');
});
test('resposta do agente partida no meio de uma letra com acento é lida inteira', async t => {
  const dir = tmp(t), agente = path.join(dir, 'agente.mjs'), fala = tipo => (tipo === 'claude' ? [{ type: 'result', subtype: 'success', result: 'ação' }] : [{ type: 'item.completed', item: { id: 'i', type: 'agent_message', text: 'ação' } }, { type: 'turn.completed', usage: {} }]);
  fs.writeFileSync(agente, "const b = Buffer.from(process.argv[2]), meio = b.indexOf(Buffer.from('ç')) + 1; process.stdout.write(b.subarray(0, meio)); setTimeout(() => process.stdout.write(b.subarray(meio)), 150);");
  const linhas = tipo => fala(tipo).map(e => JSON.stringify(e) + '\n').join(''), comum = { cwd: dir, env: process.env };
  assert.equal((await runClaude({ command: process.execPath, prefixArgs: [agente], args: [linhas('claude')], ...comum })).text, 'ação');
  const config = { motor: 'codex', agente: { command: process.execPath, prefixArgs: [agente] } }; assert.equal((await rodarAgente({ config, args: [linhas('codex')], ...comum })).text, 'ação');
});
test('link de referência comprido vale, e o que não é link continua recusado', () => { const l = `https://www.instagram.com/reel/abc/?igsh=${'a'.repeat(3000)}`; assert.equal(lerLink(l), l); assert.throws(() => lerLink(LONGO), /não parece certo/); });
test('listas e placas mostram só o começo do nome', () => {
  const v = { id: 'v', etapa: 'aprovacao-video', tema: LONGO, criadaEm: 1 }, estado = { videos: [v], salas: [{ chave: 'edicao', nome: 'Edição', fazendo: { estado: 'ocioso', texto: '' } }] }, itens = itensEsperando(estado);
  assert.equal(itens[0].nome, LONGO); const [s] = salasComoEstao(estado, itens); assert.equal(s.texto, comeco(LONGO));
});

// ---- through the real server, up to the agent
async function subir(t) {
  const dados = tmp(t), skills = path.join(dados, 'skills'), log = path.join(dados, 'pedidos.jsonl'); fs.mkdirSync(path.join(skills, MOTOR, 'referencias'), { recursive: true });
  fs.copyFileSync(path.join(RAIZ, 'motor', MOTOR, 'referencias', 'estilo-de-carrossel.md'), path.join(skills, MOTOR, 'referencias', 'estilo-de-carrossel.md'));
  process.env.OFC_TEST_LOG = log; t.after(() => { delete process.env.OFC_TEST_LOG; });
  const config = loadConfig({ OFC_DATA: dados, PORT: '0', OFC_CLAUDE_COMMAND: process.execPath, OFC_CLAUDE_PREFIX_ARGS: JSON.stringify([FAKE]), OFC_SKILLS: skills, OFC_MAQUINA: path.join(dados, 'maquina') });
  salvarPerfil(path.join(dados, 'cerebro'), PERFIL);
  const app = criarServidor({ config, checagem: () => ({ ok: true, mensagem: null, itens: [] }), intervaloCaixa: 0, relogio: false, runners: { renderizar: renderFalso(), previa: async ({ pastaVideo }) => fs.writeFileSync(path.join(pastaVideo, 'edit', 'previa.mp4'), 'x') } });
  await new Promise(r => app.server.listen(0, '127.0.0.1', r)); app.iniciar(); t.after(() => app.fechar());
  const base = `http://127.0.0.1:${app.server.address().port}`, post = async (p, c = {}) => { const r = await fetch(base + p, { method: 'POST', headers: { 'x-oficina': '1' }, body: JSON.stringify(c) }), corpo = await r.json(); assert.equal(r.status, 200, `${p}: ${String(corpo.erro).slice(0, 200)}`); return corpo; };
  const ler = async p => (await fetch(base + p)).json(), pedidos = () => (fs.existsSync(log) ? fs.readFileSync(log, 'utf8').split('\n').slice(0, -1).map(l => JSON.parse(l).entrada ?? '') : []) /* what comes after the last line break is still being written */;
  const ate = async cond => { for (let i = 0; i < 400; i++) { const r = await cond(); if (r) return r; await new Promise(r2 => setTimeout(r2, 25)); } throw new Error('demorou demais'); };
  return { app, base, dados, post, ler, ate, chegou: trecho => ate(() => pedidos().some(p => p.includes(trecho))) };
}
test('ideias: assunto, mudança, ideia escrita e pastas vão inteiras até a IA', { timeout: 60_000 }, async t => {
  const { post, ler, ate, chegou, app } = await subir(t);
  const { pastas: [pasta] } = await post('/api/pastas', { pastas: [{ nome: `P ${LONGO}`, sobre: `S ${ACENTOS}` }] }); assert.deepEqual([pasta.nome, pasta.sobre], [`P ${LONGO}`, `S ${ACENTOS}`]);
  const grande = `tema antigo ${LONGO}`; await post('/api/ideia', { tema: grande }); assert.ok(app.pesquisador.jaTem().every(x => x.length <= 301), 'na lista do que ele já tem vai só o começo de cada um');
  await post('/api/pesquisas', { texto: `assunto ${ACENTOS}` }); await chegou(`assunto ${ACENTOS}`); await chegou(`S ${ACENTOS}`);
  const { ideias: [i] } = await ate(async () => { const b = await ler('/api/ideias'); return b.ideias.length && b; }); await post(`/api/ideias/${i.id}/modificar`, { texto: `mude ${ACENTOS}` }); await chegou(`mude ${ACENTOS}`);
  const f = await post('/api/ideia', { tema: `ideia ${ACENTOS}`, pularPesquisa: true }); assert.equal(f.tema, `ideia ${ACENTOS}`); assert.ok(f.id.length < 80 && fs.existsSync(app.caixa.store.pasta(f.id)), 'a pasta tem nome curto'); await chegou(`ideia ${ACENTOS}`);
});
test('carrossel: do tema ao pedido nos slides, tudo inteiro', { timeout: 60_000 }, async t => {
  const { post, ler, ate, chegou, app } = await subir(t), { id: e } = await post('/api/estilos-de-carrossel'); await app.desenhista.esperarOcioso(); await post(`/api/estilos-de-carrossel/${e}/aprovar`);
  const f = await post('/api/carrosseis', { de: 'tema', texto: `tema ${ACENTOS}`, objetivo: 'ensinar', chamada: { para: 'comentar', palavra: 'GUIA', entrega: `entrega ${ACENTOS}` } }), u = `/api/carrosseis/${f.id}`; assert.equal(f.tema, `tema ${ACENTOS}`); await chegou(`tema ${ACENTOS}`);
  const pronto = () => ate(async () => (await ler('/api/estado')).videos.find(v => v.id === f.id)?.etapa === 'aprovacao-pacote'); await pronto();
  const { slides } = await post(`${u}/mudar`, { tipo: 'texto', slide: 's2', campos: { titulo: ACENTOS } }); assert.equal(slides[1].campos.titulo, ACENTOS); assert.match(JSON.stringify(slides[1].avisos), /passou/);
  await post(`${u}/pedir`, { texto: `pedido ${ACENTOS}` }); await chegou(`pedido ${ACENTOS}`); await pronto(); assert.equal((await ler(u)).chamada.entrega, `entrega ${ACENTOS}`);
  await post(`/api/estilos-de-carrossel/${e}/modificar`, { texto: `estilo ${ACENTOS}` }); assert.equal((await ler('/api/estilos-de-carrossel')).estilos[0].rascunho.pedido, `estilo ${ACENTOS}`); await app.desenhista.esperarOcioso();
});
test('o corpo que chega partido no meio de uma letra com acento é lido inteiro', { timeout: 20_000 }, async t => {
  const { base } = await subir(t), corpo = Buffer.from(JSON.stringify({ tema: 'ação', pularPesquisa: true })), meio = corpo.indexOf(Buffer.from('ç')) + 1;
  const tema = await new Promise((ok, falha) => {
    const r = http.request(`${base}/api/ideia`, { method: 'POST', headers: { 'x-oficina': '1', 'content-length': corpo.length } }, async res => { let b = ''; for await (const p of res.setEncoding('utf8')) b += p; ok(JSON.parse(b).tema); });
    r.on('error', falha); r.write(corpo.subarray(0, meio)); setTimeout(() => r.end(corpo.subarray(meio)), 150);
  }); assert.equal(tema, 'ação');
});
test('edição: o ajuste pedido chega inteiro no motor', { timeout: 60_000 }, async t => {
  const { post, chegou, app } = await subir(t), { store } = app.caixa, f = criarFicha({ id: 'v', porta: 'ideia', tema: 'x' }); fs.mkdirSync(path.join(store.pasta('v'), 'edit'), { recursive: true }); fs.writeFileSync(path.join(store.pasta('v'), 'edit', 'previa.mp4'), 'x');
  store.salvar({ ...f, bruto: 'bruto.mp4', etapa: 'aprovacao-video' }); await post('/api/videos/v/evento', { tipo: 'revisar', texto: `ajuste ${ACENTOS}` }); await chegou(`ajuste ${ACENTOS}`);
});
