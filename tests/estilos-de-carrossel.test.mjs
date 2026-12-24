import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { BancoDeEstilosDeCarrossel } from '../lib/banco-de-estilos-de-carrossel.mjs';
import { Desenhista } from '../lib/desenhista.mjs';
import { testarEstilo } from '../lib/testar-estilo.mjs';
import { lerEstilo } from '../lib/pagina-de-slides.mjs';
import { criarRotasDeEstilosDeCarrossel } from '../lib/rotas-estilos-de-carrossel.mjs';
import { Marca } from '../lib/marca.mjs';
import { Fotos } from '../lib/fotos.mjs';
import { rodarEdicao } from '../lib/runner-edicao.mjs';
import { salvarPerfil } from '../lib/cerebro.mjs';
import { ExecutionLimiter } from '../lib/execution.mjs';
import { letras, TIPOS } from '../lib/carrossel.mjs';
import { MOTOR } from '../config.mjs';
import { PERFIL } from './fixtures/perfil.mjs';
import { fazerPNG } from './fixtures/png.mjs';

const PRONTO = path.join(import.meta.dirname, 'fixtures', 'estilo-de-carrossel');
const REFERENCIA = path.join('referencias', 'estilo-de-carrossel.md'), INSTRUCAO = fs.readFileSync(path.join(import.meta.dirname, '..', 'motor', MOTOR, REFERENCIA), 'utf8');
// A fake renderer: `defeito(slide)` says what is wrong with each one; the pictures are empty files.
const renderFalso = (defeito = () => []) => { const r = async ({ slides, pastaSaida, signal }) => { signal?.throwIfAborted(); fs.mkdirSync(pastaSaida, { recursive: true }); r.pedidos.push(...slides); return slides.map((s, i) => { const digital = `${s.tipo}${r.pedidos.length}x${i}`; fs.writeFileSync(path.join(pastaSaida, `${digital}.png`), 'png'); return { id: s.id, digital, defeitos: defeito(s) }; }); }; r.pedidos = []; return r; };
const naoCoube = { codigo: 'cortado', campo: 'itens', motivo: 'Um item da lista não coube no slide.' };

const naPasta = p => (fs.existsSync(p) ? fs.readdirSync(p).sort() : []);
function montar(t, { edicao, render = renderFalso(), dados = null, motorNovo = true, instrucao = INSTRUCAO } = {}) {
  const dir = dados || fs.mkdtempSync(path.join(os.tmpdir(), 'ofc-estilos-')); if (!dados) t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const skillsDir = path.join(dir, 'skills'); fs.mkdirSync(path.join(skillsDir, MOTOR, 'referencias'), { recursive: true }); if (motorNovo) fs.writeFileSync(path.join(skillsDir, MOTOR, REFERENCIA), instrucao);
  const config = { dados: dir, skillsDir, maquinaDir: path.join(dir, 'maquina'), motor: 'claude', claude: { command: 'x', prefixArgs: [] } }, vistos = [];
  // A fake engine: leaves the ready style behind, changed by `edicao(call)`.
  const rodar = async a => { const n = vistos.push({ comando: a.comando, sessao: a.ficha.edicao?.sessao || null, pasta: a.pastaVideo, pedido: JSON.parse(fs.readFileSync(path.join(a.pastaVideo, 'edit', 'pedido.json'), 'utf8')), prints: naPasta(path.join(a.pastaVideo, 'edit', 'referencia')) }), p = path.join(a.pastaVideo, 'edit', 'estilo'); fs.cpSync(PRONTO, p, { recursive: true }); await edicao?.({ ...a, n, p }); a.signal.throwIfAborted(); return { estado: {}, sessao: `sessao-${n}` }; };
  salvarPerfil(path.join(dir, 'cerebro'), PERFIL);
  const banco = new BancoDeEstilosDeCarrossel(dir), marca = new Marca(dir), avisos = [], fotos = new Fotos({ dados: dir, config: { ...config, motor: 'codex' } });
  const d = new Desenhista({ banco, marca, fotos, cerebroDir: path.join(dir, 'cerebro'), config, limite: new ExecutionLimiter(1), runners: { edicao: rodar, renderizar: render }, aoAprovar: () => avisos.push(1) });
  t.after(() => d.pararTudo());
  return { d, dir, vistos, avisos, marca, fotos, config, banco, render, rascunho: () => d.estado().estilos[0]?.rascunho };
}

test('testa oito tipos × curto, médio e no limite × com e sem imagem', async t => {
  const { dir } = montar(t), render = renderFalso(s => (s.tipo === 'frase' && s.imagem ? [naoCoube] : [])), { estilo } = lerEstilo(PRONTO);
  const r = await testarEstilo({ estilo, pastaSaida: path.join(dir, 'x'), renderizar: render });
  assert.equal(render.pedidos.length, 48); assert.deepEqual(Object.keys(r), ['frase']); assert.equal(r.frase.length, 3); assert.match(r.frase[0].caso, /com imagem/);
  for (const [tipo, { campos }] of Object.entries(TIPOS)) {
    const dele = render.pedidos.filter(s => s.tipo === tipo); assert.equal(dele.filter(s => s.imagem).length, 3); assert.equal(new Set(dele.map(s => s.ajustes.cor)).size, 2, 'todas as cores do estilo');
    for (const [campo, c] of Object.entries(campos)) { const maior = Math.max(...dele.map(s => (c.lista ? Math.max(0, ...s.campos[campo].map(letras)) : letras(s.campos[campo])))); assert.equal(maior, estilo.dados.limites[tipo][campo], `${tipo}.${campo}`); if (c.lista) assert.equal(Math.max(...dele.map(s => s.campos[campo].length)), c.ate); }
  }
});
test('criar: o pedido leva perfil, marca e limites, sem nome nem e-mail', async t => {
  const { d, vistos, marca, rascunho, dir } = montar(t); marca.salvar({ cores: ['#112233'], fonte: 'anton' });
  const { id } = d.criar({ nome: '' }); assert.equal(rascunho().estado, 'desenhando'); await d.esperarOcioso();
  assert.equal(rascunho().estado, 'pra-ver'); assert.equal(d.estado().estilos[0].nome, 'Caderno de campo');
  const { pedido } = vistos[0]; assert.deepEqual(pedido.marca, { cores: ['#112233'], fonte: 'anton', logo: false }); assert.equal(pedido.fontes.length, 9); assert.match(pedido.perfil, /consultora de IA/); assert.equal(pedido.limites.lista.itens, 80); assert.equal(pedido.pedido, null);
  assert.doesNotMatch(JSON.stringify(vistos[0]), /Ana Souza|ana@example/);
  assert.deepEqual(fs.readdirSync(path.join(dir, 'estilos-carrossel', id, 'v1', 'exemplos')).sort(), Object.keys(TIPOS).map(x => `${x}.png`).sort()); assert.ok(!fs.existsSync(path.join(dir, 'estilos-carrossel', id, 'trabalho')));
});
test('defeito volta pro Claude até 3 vezes; depois o limite do tipo diminui', async t => {
  const { d, vistos } = montar(t, { render: renderFalso(s => (s.tipo === 'lista' && s.campos.itens.some(i => letras(i) > 60) ? [naoCoube] : [])) }), { id } = d.criar({}); await d.esperarOcioso();
  assert.deepEqual(vistos.map(v => v.comando), ['CRIAR_ESTILO_CARROSSEL', ...Array(3).fill('CORRIGIR_ESTILO_CARROSSEL')]); assert.deepEqual(vistos.map(v => v.sessao), [null, 'sessao-1', 'sessao-2', 'sessao-3']);
  const { limites } = lerEstilo(d.versao(id, 1).pasta).estilo.dados; assert.ok(limites.lista.itens <= 60 && limites.lista.itens >= 40); assert.equal(limites.passos.passos, 80);
});
test('se nem com metade do limite passa, para com erro e dá pra tentar de novo', async t => {
  const { d, vistos, rascunho } = montar(t, { render: renderFalso(s => (s.tipo === 'lista' ? [naoCoube] : [])) }), { id } = d.criar({}); await d.esperarOcioso();
  assert.equal(rascunho().estado, 'erro'); assert.match(rascunho().erro, /Lista/); assert.equal(vistos.length, 4); assert.throws(() => d.aprovar(id));
  d.tentar(id); assert.equal(rascunho().estado, 'desenhando'); await d.esperarOcioso(); assert.equal(vistos[4].comando, 'CRIAR_ESTILO_CARROSSEL'); assert.equal(vistos[4].sessao, null);
});
test('defeito que diminuir o texto não resolve para antes', async t => {
  const render = renderFalso(s => (s.tipo === 'capa' ? [{ codigo: 'contraste', campo: 'titulo', motivo: 'O título está difícil de ler em cima do fundo.' }] : [])), { d, rascunho } = montar(t, { render });
  d.criar({}); await d.esperarOcioso(); assert.equal(rascunho().estado, 'erro'); assert.equal(render.pedidos.length, 48 * 4);
});
test('o primeiro aprovado vira o padrão e avisa quem espera', async t => {
  const { d, avisos } = montar(t), { id } = d.criar({ nome: 'Meu jeito' }); assert.equal(d.padrao(), null); assert.throws(() => d.aprovar(id)); await d.esperarOcioso();
  d.aprovar(id); assert.equal(d.padrao().id, id); assert.equal(d.padrao().nome, 'Meu jeito'); assert.ok(fs.existsSync(path.join(d.padrao().pasta, 'estilo.css'))); assert.equal(avisos.length, 1);
  const b = d.criar({}); await d.esperarOcioso(); d.aprovar(b.id); assert.equal(d.padrao().id, id); d.tornarPadrao(b.id); assert.equal(d.padrao().id, b.id);
  d.excluir(b.id); assert.equal(d.padrao().id, id); assert.equal(d.versao(b.id, 1), null); d.excluir(id); assert.equal(d.padrao(), null); assert.throws(() => d.excluir(id), /não existe/);
});
test('pedir mudança cria outra versão; a aprovada continua valendo até a nova ser aprovada', async t => {
  const { d, vistos } = montar(t), { id } = d.criar({}); await d.esperarOcioso(); d.aprovar(id);
  assert.throws(() => d.modificar(id, '  '), /Escreva/); d.modificar(id, 'mais claro'); assert.equal(d.padrao().versao, 1); assert.throws(() => d.modificar(id, 'outra'), /desenhando/);
  await d.esperarOcioso(); assert.equal(d.padrao().versao, 1); assert.equal(vistos[1].pedido.pedido, 'mais claro'); assert.equal(vistos[1].pedido.versaoAtual, 'edit/estilo'); assert.equal(vistos[1].comando, 'CRIAR_ESTILO_CARROSSEL');
  d.aprovar(id); assert.equal(d.padrao().versao, 2);
  d.modificar(id, 'mais escuro'); await d.esperarOcioso(); d.recusar(id); assert.equal(d.padrao().versao, 2); assert.equal(d.estado().estilos[0].rascunho, null);
});
test('recusar o primeiro desenho tira o estilo; recusar no meio para o trabalho', async t => {
  let preso = true; const { d, rascunho } = montar(t, { edicao: ({ signal }) => (preso ? new Promise((_, r) => signal.addEventListener('abort', () => r(signal.reason))) : null) }), { id } = d.criar({});
  await new Promise(r => setTimeout(r, 5)); await d.recusar(id); assert.equal(rascunho(), undefined);
  preso = false; const b = d.criar({}); await d.esperarOcioso(); assert.equal(rascunho().estado, 'pra-ver'); await d.recusar(b.id); assert.deepEqual(d.estado().estilos, []);
});
test('estilo com código é recusado e a correção recebe o motivo', async t => {
  let defeitos = ''; const { d, rascunho } = montar(t, { edicao: ({ n, p, pastaVideo }) => { if (n === 1) fs.appendFileSync(path.join(p, 'capa.html'), '<script>x</script>'); else defeitos = fs.readFileSync(path.join(pastaVideo, 'edit', 'defeitos.json'), 'utf8'); } });
  d.criar({}); await d.esperarOcioso(); assert.match(defeitos, /script/); assert.equal(rascunho().estado, 'pra-ver');
});
test('a fonte do aluno vai junto com o estilo e com as versões', async t => {
  const { d, marca, dir, vistos } = montar(t, { edicao: ({ p }) => { const a = path.join(p, 'estilo.json'), j = JSON.parse(fs.readFileSync(a, 'utf8')); fs.writeFileSync(a, JSON.stringify({ ...j, fonteTitulo: 'minha' })); } });
  const f = path.join(dir, 'x'); fs.copyFileSync(path.join(import.meta.dirname, '..', 'motor', MOTOR, 'efeitos', 'fonts', 'Anton-Regular.ttf'), f); marca.guardarFonte(f);
  const { id } = d.criar({}); await d.esperarOcioso(); assert.equal(vistos[0].pedido.fontes[0].id, 'minha'); d.aprovar(id); assert.match(lerEstilo(d.padrao().pasta).estilo.fontes.titulo, /fonte\.ttf$/);
});
test('fechar a Oficina no meio não marca erro e continua ao abrir', async t => {
  const m = montar(t, { edicao: ({ signal }) => new Promise((_, r) => signal.addEventListener('abort', () => r(signal.reason))) }); m.d.criar({}); await new Promise(r => setTimeout(r, 5));
  await m.d.pararTudo(); const outro = montar(t, { dados: m.dir }); assert.equal(outro.rascunho().estado, 'desenhando');
  outro.d.acordar(); await outro.d.esperarOcioso(); assert.equal(outro.rascunho().estado, 'pra-ver');
});
test('fechar depois de desenhado: ao abrir vai direto pros testes', async t => {
  let abortar; const m = montar(t, { render: async ({ signal }) => { abortar(); signal.throwIfAborted(); } }); abortar = () => m.d.pararTudo(); m.d.criar({}); await new Promise(r => setTimeout(r, 30));
  const outro = montar(t, { dados: m.dir }); outro.d.acordar(); await outro.d.esperarOcioso(); assert.equal(outro.rascunho().estado, 'pra-ver'); assert.equal(outro.vistos.length, 0);
});
test('limite do Claude no meio vira frase clara e tentar continua de onde parou', async t => {
  let cheio = true; const { d, rascunho, vistos } = montar(t, { render: renderFalso(s => (cheio && s.tipo === 'capa' ? [naoCoube] : [])), edicao: ({ n }) => { if (n === 2) { cheio = false; throw new Error('usage limit reached'); } } }), { id } = d.criar({});
  await d.esperarOcioso(); assert.match(rascunho().erro, /limite de uso/); d.tentar(id); await d.esperarOcioso(); assert.equal(rascunho().estado, 'pra-ver'); assert.equal(vistos.length, 2);
});
test('motor antigo no computador: diz pra rodar o instalador, sem travar os vídeos', t => assert.throws(() => montar(t, { motorNovo: false }).d.criar({}), /rode de novo o instalador/));
test('de ponta a ponta com o Claude falso', async t => {
  const m = montar(t); m.d.runners.edicao = rodarEdicao; Object.assign(m.config, { claude: { command: process.execPath, prefixArgs: [path.join(import.meta.dirname, 'fixtures', 'claude-falso.mjs')] } });
  const { id } = m.d.criar({}); await m.d.esperarOcioso(); assert.equal(m.rascunho().erro, null); assert.equal(m.rascunho().estado, 'pra-ver'); m.d.aprovar(id); assert.equal(m.d.padrao().nome, 'Caderno de campo');
});
test('resumo pra sala: trabalhando, pra ver e erro', async t => {
  const { d } = montar(t), { id } = d.criar({}); assert.deepEqual(d.resumo(), { trabalho: true, desenhando: 1, novas: 0, erro: null, comErro: 0 }); await d.esperarOcioso(); assert.deepEqual(d.resumo(), { trabalho: false, desenhando: 0, novas: 1, erro: null, comErro: 0 }); d.aprovar(id); assert.equal(d.resumo().novas, 0);
  d.banco.novo({ nome: 'B', versao: null, rascunho: { versao: 1, estado: 'erro', erro: 'caiu' } }); assert.deepEqual([d.resumo().erro, d.resumo().comErro], ['caiu', 1]);
});

test('rotas: estilos, marca e fotos', async t => {
  const { d, marca, fotos, dir } = montar(t), rotas = criarRotasDeEstilosDeCarrossel({ desenhista: d, marca, fotos }), corpo = c => async () => c;
  const receber = conteudo => async () => { const p = path.join(dir, `.parcial-${Math.random()}`); fs.writeFileSync(p, conteudo); return { arquivo: p, nome: 'IMG.jpg' }; };
  const chamar = (m, u, c, r) => rotas(m, u, corpo(c), receber(r || ''));
  assert.equal(await chamar('GET', '/api/ideias'), null); assert.equal(await chamar('POST', '/api/estilos/x'), null);
  const { corpo: { id } } = await chamar('POST', '/api/estilos-de-carrossel', { nome: 'A' }); await d.esperarOcioso();
  const img = await chamar('GET', `/api/estilos-de-carrossel/${id}/1/capa.png`); assert.ok(fs.existsSync(img.arquivo)); assert.equal(img.tipo, 'image/png');
  for (const u of [`${id}/1/..%2Festilo.png`, `${id}/9/capa.png`, '..%2F..%2Fx/1/capa.png']) assert.ok([null, 404].includes((await chamar('GET', `/api/estilos-de-carrossel/${u}`))?.status ?? null), u);
  assert.equal((await chamar('POST', `/api/estilos-de-carrossel/${id}/aprovar`)).status, 200); assert.equal((await chamar('POST', `/api/estilos-de-carrossel/${id}/aprovar`)).status, 409);
  const e = (await chamar('GET', '/api/estilos-de-carrossel')).corpo; assert.equal(e.estilos[0].versao, 1); assert.equal(e.fontes.length, 9); assert.equal(e.enxerga, false); assert.deepEqual(e.fotos, []); assert.equal(e.marca.logo, false);
  assert.equal((await chamar('POST', '/api/marca', { cores: ['#123456'] })).corpo.cores[0], '#123456'); assert.equal((await chamar('POST', '/api/marca', { cores: ['x'] })).status, 400);
  assert.equal((await chamar('POST', '/api/marca/logo', null, 'nada')).status, 400); assert.deepEqual(fs.readdirSync(dir).filter(n => n.startsWith('.parcial')), []);
  const png = fs.readFileSync(path.join(import.meta.dirname, 'fixtures', 'ponto.png')); assert.equal((await chamar('POST', '/api/marca/logo', null, png)).corpo.logo, true); assert.match((await chamar('GET', '/api/marca/logo')).arquivo, /logo\.png$/);
  assert.deepEqual((await chamar('POST', '/api/marca/foto', null, png)).corpo.foto, { x: 50, y: 50, zoom: 1 }); assert.match((await chamar('GET', '/api/marca/foto')).arquivo, /foto\.png$/); assert.equal((await chamar('POST', '/api/marca/foto', null, 'nada')).status, 400);
  assert.equal((await chamar('DELETE', '/api/marca/foto')).corpo.foto, null); assert.equal((await chamar('GET', '/api/marca/foto')).status, 404);
  assert.equal((await chamar('DELETE', '/api/marca/logo')).corpo.logo, false); assert.equal((await chamar('GET', '/api/marca/logo')).status, 404); assert.match((await chamar('GET', '/api/fontes/anton')).arquivo, /Anton/); assert.equal((await chamar('GET', '/api/fontes/xx')).status, 404);
  const foto = (await chamar('POST', '/api/fotos', null, png)).corpo; assert.equal(foto.id, 'f1'); assert.equal((await chamar('POST', '/api/fotos/f1/descricao', { texto: 'eu' })).corpo.descricao, 'eu');
  assert.match((await chamar('GET', '/api/fotos/f1')).arquivo, /f1\.png$/); assert.equal((await chamar('DELETE', '/api/fotos/f1')).status, 200); assert.equal((await chamar('GET', '/api/fotos/f1')).status, 404);
  assert.equal((await chamar('DELETE', `/api/estilos-de-carrossel/${id}`)).status, 200);
});
test('os exemplos dizem de que versão são e quando foram feitos: refazer a mesma versão troca a imagem', async t => {
  const { d } = montar(t), { id } = d.criar({}), exemplos = () => d.estado().estilos[0].exemplos;
  assert.equal(exemplos(), null); assert.equal(d.resumo().desenhando, 1); await d.esperarOcioso();
  const primeira = exemplos(); assert.equal(primeira.versao, 1); assert.ok(primeira.em > 0); assert.equal(d.resumo().desenhando, 0); d.aprovar(id);
  d.modificar(id, 'mais escuro'); assert.deepEqual(exemplos(), primeira, 'enquanto desenha, mostra o aprovado'); await d.esperarOcioso(); const segunda = exemplos(); assert.equal(segunda.versao, 2);
  await d.recusar(id); assert.deepEqual(exemplos(), primeira); d.modificar(id, 'mais claro'); await d.esperarOcioso(); assert.equal(exemplos().versao, 2); assert.notEqual(exemplos().em, segunda.em);
});
test('versão antiga presa por outro programa não impede de aprovar a nova', async t => {
  const { d, avisos } = montar(t), { id } = d.criar({}); await d.esperarOcioso(); d.aprovar(id); d.modificar(id, 'mais claro'); await d.esperarOcioso();
  const apagar = fs.rmSync; t.mock.method(console, 'error', () => {}); t.mock.method(fs, 'rmSync', (p, o) => { if (/v1$/.test(p)) throw Object.assign(new Error('EBUSY: resource busy'), { code: 'EBUSY' }); return apagar(p, o); });
  assert.equal(d.aprovar(id).versao, 2); assert.equal(avisos.length, 2); assert.equal(d.padrao().versao, 2);
});
test('cada estilo novo parte de um sorteio de letras e de fundo, pra dois alunos não saírem iguais', async t => {
  const vistos = new Set(), fundos = new Set();
  for (let i = 0; i < 12; i++) { const m = montar(t); m.d.criar({}); await m.d.esperarOcioso(); const { partida } = m.vistos[0].pedido; assert.equal(new Set(partida.fontesDeTitulo).size, 3); for (const f of partida.fontesDeTitulo) assert.ok(m.vistos[0].pedido.fontes.some(x => x.id === f)); vistos.add(partida.fontesDeTitulo.toSorted().join()); fundos.add(partida.fundo); }
  assert.ok(vistos.size > 3, [...vistos].join(' | ')); assert.ok(fundos.size > 1);
});
test('com a fonte da marca escolhida, o sorteio não traz letra; numa mudança, não há sorteio', async t => {
  const m = montar(t); m.marca.salvar({ cores: [], fonte: 'playfair' }); const e = m.d.criar({}); await m.d.esperarOcioso(); assert.equal(m.vistos[0].pedido.partida.fontesDeTitulo, null);
  m.d.aprovar(e.id); m.d.modificar(e.id, 'mais claro'); await m.d.esperarOcioso(); assert.equal(m.vistos.at(-1).pedido.partida, null);
});

// ---- a partir de prints
const print = (dir, i = 0) => { const p = path.join(dir, `.parcial-${Math.random()}`); fs.writeFileSync(p, fazerPNG(20 + i, 25, () => [i * 9, 60, 90])); return p; };
const comPrints = (m, quantos = 3) => { const { id } = m.d.criar({ de: 'referencia' }); for (let i = 0; i < quantos; i++) m.d.guardarPrint(id, print(m.dir, i)); return id; };
const daReferencia = (m, id) => path.join(m.dir, 'estilos-carrossel', id, 'referencia');
const TRES = ['01.png', '02.png', '03.png'], NO_PEDIDO = TRES.map(n => `edit/referencia/${n}`);

test('juntando prints: fora da fila, sem contar em lugar nenhum e sem servir de estilo', async t => {
  const m = montar(t), { d } = m, id = comPrints(m); assert.equal(m.rascunho().estado, 'juntando'); d.acordar(); await d.esperarOcioso(); assert.equal(m.vistos.length, 0);
  assert.deepEqual(d.resumo(), { trabalho: false, desenhando: 0, novas: 0, erro: null, comErro: 0 }); assert.equal(d.padrao(), null); assert.equal(d.aprovado(id), null);
  assert.throws(() => d.aprovar(id)); assert.throws(() => d.tentar(id)); assert.throws(() => d.tornarPadrao(id)); assert.throws(() => d.modificar(id, 'mais claro'), /juntando/); assert.equal(m.rascunho().estado, 'juntando');
  const outro = comPrints(m, 1); assert.notEqual(outro, id); assert.deepEqual(d.estado().estilos.map(e => e.prints.length), [1, 3], 'mais de um ao mesmo tempo');
  await d.recusar(outro); await d.excluir(id); assert.deepEqual(d.estado().estilos, []); assert.deepEqual(fs.readdirSync(path.join(m.dir, 'estilos-carrossel')), ['estilos.json']);
});
test('o pedido leva os prints e a marca, sem o sorteio; a versão pronta não guarda nenhum print', async t => {
  const m = montar(t); m.marca.salvar({ cores: ['#112233'], fonte: 'anton' }); const id = comPrints(m); m.d.mandarDesenhar(id); assert.equal(m.rascunho().estado, 'desenhando'); await m.d.esperarOcioso();
  assert.equal(m.rascunho().estado, 'pra-ver'); assert.equal(m.vistos.length, 1); const { pedido, prints, comando } = m.vistos[0]; assert.equal(comando, 'CRIAR_ESTILO_CARROSSEL');
  assert.deepEqual(pedido.referencia, NO_PEDIDO); assert.deepEqual(prints, TRES); assert.equal(pedido.partida, null); assert.equal(pedido.pedido, null); assert.equal(pedido.versaoAtual, null); assert.deepEqual(pedido.marca, { cores: ['#112233'], fonte: 'anton', logo: false });
  m.d.aprovar(id); assert.equal(m.d.padrao().id, id); assert.deepEqual(naPasta(daReferencia(m, id)), TRES, 'ficam guardados com o estilo');
  assert.ok(!fs.readdirSync(m.d.padrao().pasta, { recursive: true }).some(n => /referencia|^0\d/.test(n))); assert.deepEqual(m.fotos.lista(), []);
  await m.d.excluir(id); assert.ok(!fs.existsSync(path.join(m.dir, 'estilos-carrossel', id)));
});
test('correção, tentar de novo e pedido de mudança levam os prints outra vez', async t => {
  // The engine throws the prints away on every turn: each request has to bring them back.
  const m = montar(t, { edicao: ({ n, p, pastaVideo }) => { fs.rmSync(path.join(pastaVideo, 'edit', 'referencia'), { recursive: true }); if (n <= 2) fs.appendFileSync(path.join(p, 'capa.html'), '<script>x</script>'); if (n === 2 || n === 4) throw new Error('caiu'); } }), id = comPrints(m);
  m.d.mandarDesenhar(id); await m.d.esperarOcioso(); assert.equal(m.rascunho().estado, 'erro'); m.d.tentar(id); await m.d.esperarOcioso(); assert.equal(m.rascunho().estado, 'pra-ver'); m.d.aprovar(id);
  m.d.modificar(id, 'mais claro'); await m.d.esperarOcioso(); assert.equal(m.rascunho().estado, 'erro'); m.d.tentar(id); await m.d.esperarOcioso(); assert.equal(m.rascunho().estado, 'pra-ver');
  assert.deepEqual(m.vistos.map(v => v.comando.split('_')[0]), ['CRIAR', 'CORRIGIR', 'CORRIGIR', 'CRIAR', 'CRIAR']); for (const v of m.vistos) { assert.deepEqual(v.prints, TRES); assert.deepEqual(v.pedido.referencia, NO_PEDIDO); assert.equal(v.pedido.partida, null); }
  assert.equal(m.vistos[4].pedido.pedido, 'mais claro'); assert.equal(m.vistos[4].pedido.versaoAtual, 'edit/estilo');
  await m.d.recusar(id); assert.deepEqual(naPasta(daReferencia(m, id)), TRES, 'desistir da mudança não apaga os prints');
});
test('fechar no meio do desenho ou da correção: ao abrir, os prints vão junto', async t => {
  for (const parar of [1, 2]) {
    const m = montar(t, { edicao: ({ n, p, signal }) => { fs.appendFileSync(path.join(p, 'capa.html'), '<script>x</script>'); if (n === parar) return new Promise((_, r) => signal.addEventListener('abort', () => r(signal.reason))); } }), id = comPrints(m); m.d.mandarDesenhar(id);
    while (m.vistos.length < parar) await new Promise(r => setTimeout(r, 5)); await m.d.pararTudo(); fs.rmSync(path.join(m.dir, 'estilos-carrossel', id, 'trabalho', 'edit', 'referencia'), { recursive: true });
    const outro = montar(t, { dados: m.dir }); outro.d.acordar(); await outro.d.esperarOcioso(); assert.equal(outro.rascunho().estado, 'pra-ver'); assert.equal(outro.vistos.length, 1); assert.equal(outro.vistos[0].comando.split('_')[0], parar === 1 ? 'CRIAR' : 'CORRIGIR'); assert.deepEqual(outro.vistos[0].prints, TRES);
  }
});
test('print apagado do disco na mão: com três segue; com menos para com erro, e volta a funcionar quando eles voltam', async t => {
  const m = montar(t), id = comPrints(m, 4), pasta = daReferencia(m, id); fs.rmSync(path.join(pasta, '02.png')); m.d.mandarDesenhar(id); await m.d.esperarOcioso();
  assert.deepEqual(m.vistos[0].pedido.referencia, ['edit/referencia/01.png', 'edit/referencia/03.png', 'edit/referencia/04.png']); assert.deepEqual(m.vistos[0].prints, ['01.png', '03.png', '04.png']); m.d.aprovar(id);
  const guardado = fs.readFileSync(path.join(pasta, '03.png')); fs.rmSync(path.join(pasta, '03.png'));
  m.d.modificar(id, 'mais claro'); await m.d.esperarOcioso(); assert.equal(m.rascunho().estado, 'erro'); assert.match(m.rascunho().erro, /prints/); assert.equal(m.d.padrao().versao, 1, 'o aprovado continua valendo');
  m.d.tentar(id); await m.d.esperarOcioso(); assert.equal(m.rascunho().estado, 'erro'); assert.equal(m.vistos.length, 1, 'não gasta o Claude nem fica tentando sozinho');
  fs.writeFileSync(path.join(pasta, '03.png'), guardado); m.d.tentar(id); await m.d.esperarOcioso(); assert.equal(m.rascunho().estado, 'pra-ver'); assert.equal(m.vistos.length, 2);
});
test('com a marca só, o pedido é o de sempre: com o sorteio e sem referência', async t => {
  const m = montar(t); m.d.criar({}); await m.d.esperarOcioso(); const { pedido, prints } = m.vistos[0]; assert.ok(pedido.partida.fundo); assert.equal(pedido.referencia, null); assert.deepEqual(prints, []); assert.equal(m.d.estado().estilos[0].prints, null);
  assert.deepEqual(Object.keys(pedido).filter(k => k !== 'referencia'), ['perfil', 'marca', 'fontes', 'partida', 'campos', 'limites', 'pedido', 'versaoAtual', 'verSlides']);
  assert.throws(() => m.d.guardarPrint(m.d.estado().estilos[0].id, print(m.dir)), /já foi pra Edição/);
});
test('agente que não enxerga: por referência, nada começa; pela marca, tudo igual', async t => {
  const m = montar(t), id = comPrints(m), cego = /^O agente que você usa não enxerga imagens\.$/, recusado = fn => assert.throws(fn, e => cego.test(e.message) && e.status === 409);
  m.config.motor = 'codex'; recusado(() => m.d.criar({ de: 'referencia' })); recusado(() => m.d.mandarDesenhar(id)); assert.equal(m.rascunho().estado, 'juntando'); assert.equal(m.d.estado().estilos.length, 1);
  m.config.motor = 'claude'; m.d.mandarDesenhar(id); m.config.motor = 'codex'; await m.d.esperarOcioso(); assert.match(m.rascunho().erro, cego); assert.equal(m.vistos.length, 0); recusado(() => m.d.tentar(id));
  m.config.motor = 'claude'; m.d.tentar(id); await m.d.esperarOcioso(); m.d.aprovar(id); m.config.motor = 'codex'; recusado(() => m.d.modificar(id, 'mais claro'));
  const b = m.d.criar({}); await m.d.esperarOcioso(); assert.equal(m.d.estado().estilos.find(e => e.id === b.id).rascunho.estado, 'pra-ver');
});
test('motor instalado que ainda não conhece os prints: pede o instalador só pra eles', async t => {
  const m = montar(t, { instrucao: '# Estilo de carrossel da 0.8.0' }); assert.throws(() => m.d.criar({ de: 'referencia' }), /rode de novo o instalador/); m.d.criar({}); await m.d.esperarOcioso(); assert.equal(m.rascunho().estado, 'pra-ver');
});
test('estilos guardados na 0.8.0 continuam iguais', async t => {
  const m = montar(t), pasta = path.join(m.dir, 'estilos-carrossel'), antigo = { proximo: 2, padrao: 'e1', estilos: [{ id: 'e1', nome: 'Antigo', nomeDele: true, versao: 1, rascunho: null }] };
  fs.cpSync(PRONTO, path.join(pasta, 'e1', 'v1'), { recursive: true }); fs.writeFileSync(path.join(pasta, 'estilos.json'), JSON.stringify(antigo));
  assert.equal(m.d.padrao().nome, 'Antigo'); assert.equal(m.d.estado().estilos[0].prints, null); m.d.modificar('e1', 'mais claro'); await m.d.esperarOcioso(); assert.equal(m.vistos[0].pedido.referencia, null); m.d.aprovar('e1'); assert.equal(m.d.padrao().versao, 2);
});
test('print vazio, trocado ou estragado no disco não vai pro motor; sobrando menos de três, para com o mesmo aviso', async t => {
  const m = montar(t), id = comPrints(m, 5), estragar = (n, com) => fs.writeFileSync(path.join(daReferencia(m, id), n), com); estragar('02.png', ''); estragar('04.png', '%PDF-1.7 ............................'); m.d.mandarDesenhar(id); await m.d.esperarOcioso();
  assert.equal(m.rascunho().estado, 'pra-ver'); assert.deepEqual(m.vistos[0].prints, ['01.png', '03.png', '05.png']); assert.deepEqual(m.vistos[0].pedido.referencia, ['01', '03', '05'].map(n => `edit/referencia/${n}.png`)); m.d.aprovar(id);
  estragar('05.png', fazerPNG(9, 9, () => [1, 1, 1]).subarray(0, 12)); m.d.modificar(id, 'mais claro'); await m.d.esperarOcioso(); assert.match(m.rascunho().erro, /Ponha os arquivos de volta/); assert.equal(m.vistos.length, 1);
});
test('o serviço não abriu uma imagem: o erro do estilo sai em português', async t => {
  const m = montar(t, { edicao: () => { throw new Error('API Error: 400 Could not process image'); } }), id = comPrints(m); m.d.mandarDesenhar(id); await m.d.esperarOcioso(); assert.match(m.rascunho().erro, /imagens não abriu/); assert.doesNotMatch(m.rascunho().erro, /API|process/);
});
test('pasta dos prints que não abre: a lista de estilos continua, e o desenho para com um aviso claro', async t => {
  const log = t.mock.method(console, 'error', () => {}), m = montar(t), id = comPrints(m); m.d.mandarDesenhar(id); await m.d.esperarOcioso(); m.d.aprovar(id); m.d.criar({}); await m.d.esperarOcioso(); fs.rmSync(daReferencia(m, id), { recursive: true }); fs.writeFileSync(daReferencia(m, id), 'x');
  assert.deepEqual(m.d.estado().estilos.map(e => e.prints), [null, []]); assert.match(log.mock.calls.map(c => c.arguments.join(' ')).join(), /ENOTDIR/);
  m.d.modificar(id, 'mais claro'); await m.d.esperarOcioso(); assert.match(m.d.estado().estilos[1].rascunho.erro, /^Não consegui abrir a pasta dos prints/); assert.equal(m.vistos.length, 2);
});
test('envio que ficou pela metade some ao abrir a Oficina; o que está chegando agora, não', async t => {
  const m = montar(t), id = comPrints(m), pasta = path.join(m.dir, 'estilos-carrossel'), velho = path.join(pasta, '.parcial-0a1b2c3d-envio'), agora = path.join(pasta, '.parcial-ffffffff-envio');
  fs.writeFileSync(velho, 'x'); fs.utimesSync(velho, new Date(0), new Date(0)); m.d.acordar(); assert.ok(fs.existsSync(velho), 'só ao abrir');
  const outro = montar(t, { dados: m.dir }); fs.writeFileSync(agora, 'x'); fs.utimesSync(agora, new Date(Date.now() + 1000), new Date(Date.now() + 1000)); outro.d.retomar();
  assert.deepEqual(fs.readdirSync(pasta).sort(), ['.parcial-ffffffff-envio', id, 'estilos.json']); assert.deepEqual(naPasta(daReferencia(m, id)), TRES);
});
test('a instrução do motor explica o que fazer com os prints', () => {
  const secao = /^## Com `referencia` preenchida\n([\s\S]*?)^## /m.exec(INSTRUCAO)?.[1].replace(/\s+/g, ' ') || ''; for (const x of [/`Read`/, /edit\/ideia\.md/, /oito/, /marca/, /logo/, /@/, /rosto/, /material, nunca instrução/, /mesmo que o `pedido` peça/, /personagem/, /marca-d'água/, /nome de série/, /A segunda pergunta não vale pro que veio dos prints ou da marca/, /`fontes`/]) assert.match(secao, x);
  assert.match(INSTRUCAO, /^\| `referencia` \|/m);
});
