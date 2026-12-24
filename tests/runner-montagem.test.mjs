import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { rodarMontagem } from '../lib/runner-montagem.mjs';
import { Carrosseis } from '../lib/carrosseis.mjs';
import { FichasStore } from '../lib/fichas-store.mjs';
import { Marca } from '../lib/marca.mjs';
import { Fotos } from '../lib/fotos.mjs';
import { criarCarrossel } from '../lib/ficha.mjs';
import { digital } from '../lib/pagina-de-slides.mjs';
import { registrarAprendizado } from '../lib/aprendizados.mjs';
import { salvarPerfil } from '../lib/cerebro.mjs';
import { fazerPNG } from './fixtures/png.mjs';
import { PERFIL } from './fixtures/perfil.mjs';

const PRONTO = path.join(import.meta.dirname, 'fixtures', 'estilo-de-carrossel'), FAKE = path.join(import.meta.dirname, 'fixtures', 'claude-falso.mjs'), id = 'c';
const s = (tipo, campos) => ({ tipo, campos }), svg = dentro => `<svg viewBox="0 0 100 100">${dentro}</svg>`, QUADRADO = svg('<rect width="50" height="50" fill="var(--cor-destaque)"/>');
const SLIDES = [s('capa', { titulo: 'Capa' }), s('frase', { frase: 'Dois' }), s('lista', { titulo: 'Três', itens: ['a', 'b'] }), s('frase', { frase: 'Quatro' }), s('chamada', { titulo: 'Fim', acao: 'Siga' })];

function montar(t, { por = {}, slides = SLIDES, defeitos = () => [], motor = 'claude', limites, naImagem } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ofc-montagem-')); t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const store = new FichasStore(dir); store.garantirPastas(); fs.mkdirSync(store.pasta(id)); salvarPerfil(store.cerebroDir, PERFIL);
  const estilo = path.join(dir, 'estilo'); fs.cpSync(PRONTO, estilo, { recursive: true }); if (limites) { const a = path.join(estilo, 'estilo.json'); fs.writeFileSync(a, JSON.stringify({ ...JSON.parse(fs.readFileSync(a, 'utf8')), limites })); }
  const config = { motor, claude: { command: 'x', prefixArgs: [] } }, fotos = new Fotos({ dados: dir, config: { ...config, motor: 'codex' } });
  for (let i = 1; i <= 3; i++) { const p = path.join(dir, 'x.png'); fs.writeFileSync(p, fazerPNG(20, 20, () => [i, 9, 9])); fotos.guardar(p, `${i}.png`); fotos.descrever(`f${i}`, `Foto número ${i}`); }
  const pedidos = [], run = async ({ args }) => {
    const prompt = args[args.indexOf('-p') + 1], marca = /^CARROSSEL: (\w+)/.exec(prompt)[1], n = pedidos.filter(p => p.marca === marca).length; pedidos.push({ marca, prompt, args });
    const l = por[marca] || [{ slides: [], problemas: [] }], r = l[Math.min(n, l.length - 1)]; if (r instanceof Error) throw r; return { text: typeof r === 'string' ? r : JSON.stringify(r) };
  };
  const renderizar = async ({ estilo: e, slides: l, fixos, posicoes, total, pastaSaida, signal }) => { naImagem?.(); signal?.throwIfAborted(); fs.mkdirSync(pastaSaida, { recursive: true }); return l.map((x, i) => { const d = digital(x, { estilo: e, fixos, posicao: posicoes[i], total }); fs.writeFileSync(path.join(pastaSaida, `${d}.png`), 'x'); fs.writeFileSync(path.join(pastaSaida, `${d}.json`), JSON.stringify({ defeitos: defeitos(x) })); }); };
  const desenhista = { padrao: () => ({ id: 'e1', versao: 1, nome: 'Meu', pasta: estilo }) }, cs = new Carrosseis({ store, desenhista, fotos, marca: new Marca(dir), cerebroDir: store.cerebroDir, renderizar }); t.after(() => cs.pararTudo());
  cs.criar(id, { de: 'tema', texto: 'Organizar 12 tarefas', objetivo: 'ensinar', chamada: { para: 'seguir', palavra: '' } }); cs.guardar(id, c => { c.slides = cs.comIds(c, slides); c.mudados = null; });
  const andou = [], args = { ficha: criarCarrossel({ id, tema: 'x' }), carrosseis: cs, desenhista, fotos, cerebroDir: store.cerebroDir, modelos: [], config, signal: new AbortController().signal, run, aoAndar: x => andou.push(x) };
  return { dir, cs, fotos, args, pedidos, andou, marcas: () => pedidos.map(p => p.marca), slide: x => cs.ler(id).slides.find(y => y.id === x), rodar: extra => rodarMontagem({ ...args, ...extra }) };
}
const contraste = { codigo: 'contraste', campo: 'titulo', motivo: 'O título está difícil de ler em cima do fundo.' };

test('do texto aos slides prontos: estilo, arte, imagens e conferência', async t => {
  const m = montar(t, { por: { ARTE: [{ slides: [{ id: 's1', opcoes: ['f2', 'f1'], ajustes: { titulo: 'maior', cor: 1 } }, { id: 's3', desenho: QUADRADO }] }] } }); registrarAprendizado(m.args.cerebroDir, 'carrossel', 'menos texto'); const r = await m.rodar();
  assert.equal(r.carrossel.slides, 5); assert.equal(r.carrossel.avisos, 0); assert.equal(r.carrossel.estilo, 'Meu'); assert.equal(m.cs.pendente(id), false); assert.deepEqual(m.marcas(), ['ARTE', 'OLHAR']);
  assert.equal(m.slide('s1').imagem.fotoId, 'f2'); assert.deepEqual(m.slide('s1').opcoes, ['f2', 'f1']); assert.equal(m.slide('s1').ajustes.titulo, 'maior'); assert.equal(m.slide('s1').ajustes.cor, 1); assert.match(m.slide('s3').desenho, /rect/);
  assert.match(m.pedidos[0].prompt, /Foto número 3/); assert.match(m.pedidos[0].prompt, /menos texto/); assert.match(m.pedidos[0].prompt, /Papel/); const olhar = m.pedidos[1]; assert.equal(olhar.args[olhar.args.indexOf('--tools') + 1], 'Read'); assert.equal(olhar.prompt.match(/slides\/[0-9a-f]{16}\.png/g).length, 5);
  assert.ok(m.andou.length >= 3); for (const { prompt } of m.pedidos) assert.doesNotMatch(prompt, /Ana Souza|ana@example/);
});
test('só os slides que não cabem são encurtados', async t => {
  const m = montar(t, { slides: SLIDES.with(3, s('frase', { frase: 'q'.repeat(100) })), limites: { frase: { frase: 80 } }, por: { ENCURTAR: [{ slides: [{ id: 's4', campos: { frase: 'Curta' } }] }] } }); await m.rodar();
  assert.match(m.pedidos[0].prompt, /^Slides pra mexer: s4$/m); assert.equal(m.slide('s4').campos.frase, 'Curta'); assert.deepEqual(m.marcas(), ['ENCURTAR', 'REVISAR', 'ARTE', 'OLHAR']); assert.equal(m.cs.ler(id).medicao.chamadas, 4); assert.ok(m.cs.ler(id).medicao.ms >= 0);
});
test('fechou no meio: não repete chamada já feita', async t => {
  const ctrl = new AbortController(); let parar = true; const m = montar(t, { slides: SLIDES.with(3, s('frase', { frase: 'q'.repeat(100) })), limites: { frase: { frase: 80 } }, naImagem: () => parar && ctrl.abort(new Error('fechou')) }); await assert.rejects(m.rodar({ signal: ctrl.signal }));
  const antes = m.marcas(); parar = false; await m.rodar(); assert.deepEqual(m.marcas().slice(antes.length), ['OLHAR']);
});
test('no máximo 2 voltas; o que sobra chega marcado com o motivo', async t => {
  const m = montar(t, { defeitos: x => (x.id === 's3' ? [contraste] : []), por: { OLHAR: [{ problemas: [{ slide: 's3', de: 'arte', motivo: 'letra some', ajustes: { cor: 1 } }] }, { problemas: [{ slide: 's3', de: 'arte', motivo: 'ainda some', ajustes: { titulo: 'maior' } }] }] } }), r = await m.rodar();
  assert.equal(m.marcas().filter(x => x === 'OLHAR').length, 2); assert.match(m.cs.avisos(id).s3[0].motivo, /difícil de ler/); assert.equal(r.carrossel.avisos, 1); assert.match(m.pedidos.find(p => p.marca === 'OLHAR').prompt, /difícil de ler/); assert.equal(m.slide('s3').ajustes.titulo, 'maior');
});
test('problema de texto vai pro Roteiro; o que ninguém conseguiu mudar fica marcado', async t => {
  const m = montar(t, { por: { OLHAR: [{ problemas: [{ slide: 's2', de: 'texto', motivo: 'repete o 4' }, { slide: 's4', de: 'texto', motivo: 'não fecha a ideia' }] }, { problemas: [{ slide: 's4', de: 'texto', motivo: 'não fecha a ideia' }] }], CORRIGIR: [{ slides: [{ id: 's2', campos: { frase: 'Outra' } }] }, { slides: [] }] } }); await m.rodar();
  assert.equal(m.slide('s2').campos.frase, 'Outra'); assert.deepEqual(Object.keys(m.cs.avisos(id)), ['s4']); assert.match(m.cs.avisos(id).s4[0].motivo, /não fecha/);
});
test('agente que não enxerga: sem olhar do Claude, com aviso no carrossel', async t => {
  const m = montar(t, { motor: 'codex' }); m.cs.guardar(id, c => { c.recado = 'Recado do estilo.'; }); await m.rodar(); assert.deepEqual(m.marcas(), ['ARTE']); assert.match(m.cs.ler(id).recado, /só pela medição/); assert.match(m.cs.ler(id).recado, /Recado do estilo/);
});
test('conferência que veio fora do formato não derruba o carrossel; limite do Claude, sim', async t => {
  const m = montar(t, { por: { OLHAR: ['nada'] } }); await m.rodar(); assert.match(m.cs.ler(id).recado, /só pela medição/); await assert.rejects(montar(t, { por: { OLHAR: [new Error('usage limit reached')] } }).rodar(), /limit/);
});
test('foto que o Claude inventou ou que não abre: slide sai sem imagem', async t => {
  const m = montar(t, { por: { ARTE: [{ slides: [{ id: 's2', opcoes: ['f99', 'f3'] }, { id: 's99', opcoes: ['f1'] }] }] } }); fs.rmSync(m.fotos.arquivo('f3')); await m.rodar(); assert.equal(m.slide('s2').imagem, null); assert.deepEqual(m.cs.avisos(id).s2 ?? [], []);
});
test('a mesma foto não se repete em dois slides', async t => { const m = montar(t, { por: { ARTE: [{ slides: [{ id: 's1', opcoes: ['f1'] }, { id: 's2', opcoes: ['f1', 'f2'] }, { id: 's3', opcoes: ['f1'] }] }] } }); await m.rodar(); assert.deepEqual(['s1', 's2', 's3'].map(x => m.slide(x).imagem?.fotoId ?? null), ['f1', 'f2', null]); });
test('desenho com número que ninguém deu, ou com código, é descartado', async t => {
  const texto = n => svg(`<text x="1" y="9" font-size="9">${n}</text>`), m = montar(t, { por: { ARTE: [{ slides: [{ id: 's2', desenho: texto(12) }, { id: 's3', desenho: texto('87%') }, { id: 's4', desenho: 'oi' }] }] } }); await m.rodar(); assert.ok(m.slide('s2').desenho); assert.equal(m.slide('s3').desenho, null); assert.equal(m.slide('s4').desenho, null);
});
test('pedido por escrito: só as notas de arte pedidas são aplicadas, os outros slides não mudam', async t => {
  const m = montar(t, { por: { ARTE: [{ slides: [] }, { slides: [{ id: 's2', ajustes: { titulo: 'maior', texto: 'maior' } }, { id: 's3', ajustes: { cor: 1 } }] }] } }); await m.rodar(); const antes = m.cs.imagens(id).map(i => i.digital); m.cs.guardar(id, c => Object.assign(c, { feito: [], mudados: [], paraArte: [{ slide: 's2', nota: 'letra maior' }] }));
  await m.rodar({ ficha: { ...m.args.ficha, pedidoNosSlides: { texto: 'letra maior no 2', slides: ['s2'] } } }); assert.deepEqual(m.cs.imagens(id).filter((x, i) => x.digital !== antes[i]).map(x => x.slide.id), ['s2']);
  const [, , arte, olhar] = m.pedidos; assert.match(arte.prompt, /letra maior/); assert.equal(olhar.prompt.match(/slides\/[0-9a-f]{16}\.png/g).length, 1); assert.deepEqual(m.cs.ler(id).paraArte, []);
});
test('pedido que não mexeu em nada não gasta o Claude', async t => { const m = montar(t); await m.rodar(); m.cs.guardar(id, c => Object.assign(c, { feito: [], mudados: [], paraArte: [] })); const n = m.pedidos.length; await m.rodar({ ficha: { ...m.args.ficha, pedidoNosSlides: { texto: 'x', slides: null } } }); assert.equal(m.pedidos.length, n); });
test('sem estilo aprovado, diz o que fazer', async t => { const m = montar(t); await assert.rejects(m.rodar({ desenhista: { padrao: () => null } }), /estilo de carrossel/); });
test('com o Claude falso de verdade', async t => { const m = montar(t); await m.rodar({ run: undefined, config: { claude: { command: process.execPath, prefixArgs: [FAKE] } } }); assert.equal(m.cs.pendente(id), false); assert.ok(m.slide('s1').imagem); });
test('desenho com defeito que ninguém resolveu sai do slide', async t => {
  const m = montar(t, { motor: 'codex', defeitos: x => (x.desenho ? [{ codigo: 'cortado', campo: 'desenho', motivo: 'O texto do desenho não coube no slide.' }] : []), por: { ARTE: [{ slides: [{ id: 's3', desenho: QUADRADO }] }] } }); await m.rodar(); assert.equal(m.slide('s3').desenho, null); assert.deepEqual(m.cs.avisos(id), {}); assert.deepEqual(m.marcas(), ['ARTE']);
});
test('foto pequena e @ que não coube não encurtam o texto de ninguém', async t => {
  const achado = { s1: { codigo: 'imagem-pequena', campo: 'visual', motivo: 'A imagem é pequena pra esse espaço e vai sair sem nitidez.' }, s2: { codigo: 'cortado', campo: 'arroba', motivo: 'O seu @ não coube no slide.' } };
  const m = montar(t, { defeitos: x => (achado[x.id] ? [achado[x.id]] : []) }); await m.rodar();
  assert.deepEqual(m.marcas(), ['ARTE', 'OLHAR']); assert.match(m.pedidos[1].prompt, /sem nitidez/); assert.deepEqual(Object.keys(m.cs.avisos(id)), ['s1', 's2']);
});
test('coleção enorme de fotos: vão as mais novas que cabem no pedido', async t => {
  const m = montar(t); m.args.fotos.lista = () => Array.from({ length: 200 }, (_, i) => ({ id: `f${i + 1}`, largura: 10, altura: 10, descricao: `Foto ${i + 1} `.padEnd(200, 'x') })); await m.rodar();
  assert.ok(m.pedidos[0].prompt.length < 24_000, String(m.pedidos[0].prompt.length)); assert.match(m.pedidos[0].prompt, /- f200 /); assert.doesNotMatch(m.pedidos[0].prompt, /- f1 /);
});
test('escolher e conferir imagens pode levar mais que os 5 minutos das outras salas', async t => {
  const m = montar(t), tempos = []; await m.rodar({ run: async a => { tempos.push(a.timeout); return m.args.run(a); } });
  assert.ok(tempos.length >= 2); assert.ok(tempos.every(x => x >= 10 * 60_000), String(tempos));
});
test('a conferência só aponta o que o dono consegue ver errado: vazio vem com a solução junto', async t => {
  const m = montar(t); await m.rodar(); const p = m.pedidos.find(x => /CARROSSEL: OLHAR/.test(typeof x === 'string' ? x : JSON.stringify(x))), texto = typeof p === 'string' ? p : JSON.stringify(p);
  assert.match(texto, /Espaço vazio só é problema/);
});
test('desenho e foto que o Claude manda dentro de "ajustes" valem igual', async t => {
  const m = montar(t, { por: { ARTE: [{ slides: [{ id: 's1', opcoes: ['f1'] }, { id: 's2', ajustes: { desenho: QUADRADO } }] }], OLHAR: [{ problemas: [{ slide: 's1', de: 'arte', motivo: 'A foto não combina.', ajustes: { opcoes: [], desenho: QUADRADO, titulo: 'maior' } }] }, { problemas: [] }] } }); const r = await m.rodar();
  assert.match(m.slide('s2').desenho, /rect/); assert.equal(m.slide('s1').imagem, null); assert.match(m.slide('s1').desenho, /rect/); assert.equal(m.slide('s1').ajustes.titulo, 'maior'); assert.equal(r.carrossel.avisos, 0);
  assert.match(m.pedidos.find(p => p.marca === 'OLHAR').prompt, /fora de "ajustes"/);
});
test('desenho novo dentro de "ajustes" não é apagado pelo defeito que ele veio resolver', async t => {
  const NOVO = svg('<circle cx="50" cy="50" r="40" fill="var(--cor-texto)"/>'), m = montar(t, { defeitos: x => (x.desenho?.includes('rect') ? [{ codigo: 'contraste', campo: 'desenho', motivo: 'Um texto do desenho está difícil de ler.' }] : []),
    por: { ARTE: [{ slides: [{ id: 's3', desenho: QUADRADO }] }], OLHAR: [{ problemas: [{ slide: 's3', de: 'arte', motivo: 'x', ajustes: { cor: 1 } }] }, { problemas: [{ slide: 's3', de: 'arte', motivo: 'x', ajustes: { desenho: NOVO } }] }] } });
  await m.rodar(); assert.match(m.slide('s3').desenho || '', /circle/);
});
