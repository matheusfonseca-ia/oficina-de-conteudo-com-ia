// What the check took out of a carousel does not come back. The answers are the ones of the real Claude (fixtures/o-que-voltava.json): in the fourth
// round, "ela largou o emprego" was refused by the pages, taken out by the correction, and put back by the second reading, because the line of the story said it. After
// a correction only the check comes, once more, on the whole carousel. (No page opens here: the texts are in conferir-nas-paginas.test.mjs.)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Carrosseis } from '../lib/carrosseis.mjs';
import { salvarPerfil } from '../lib/cerebro.mjs';
import { criarCarrossel } from '../lib/ficha.mjs';
import { FichasStore } from '../lib/fichas-store.mjs';
import { Marca } from '../lib/marca.mjs';
import { contextoDoTexto, corrigirTextos, encurtarSlides, mudarSlides, rodarTextoDoCarrossel } from '../lib/runner-texto-carrossel.mjs';
import { limitesDoEstilo } from '../lib/carrossel.mjs';
import { historiaNaTela } from '../lib/apuracao.mjs';
import { comFrases, paginasFalsas } from './fixtures/paginas.mjs';
import { PERFIL } from './fixtures/perfil.mjs';

const REAL = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, 'fixtures', 'o-que-voltava.json'), 'utf8')), VOLTOU = /largou o emprego/;
function montar(t, { corrigir = REAL.CORRIGIR, revisar = [{ slides: [] }, REAL.REVISAR] } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ofc-volta-')); t.after(() => fs.rmSync(dir, { recursive: true, force: true })); const store = new FichasStore(dir); store.garantirPastas(); fs.mkdirSync(store.pasta('c')); salvarPerfil(store.cerebroDir, PERFIL);
  const ficha = criarCarrossel({ id: 'c', tema: REAL.tema }), desenhista = { padrao: () => null }, cs = new Carrosseis({ store, desenhista, fotos: null, marca: new Marca(dir), cerebroDir: store.cerebroDir }), pedidos = [];
  cs.criar('c', { de: 'tema', texto: REAL.tema, objetivo: 'vender', chamada: { para: 'bio', palavra: '' }, visual: 'tweet' }); const links = REAL.apuracao.fatos.map(f => f.link);
  const por = { APURAR: [{ fim: 'A loja deu certo.', provas: { queria: [1], obstaculo: [2], fez: [3], fim: [4] }, ...REAL.apuracao }], ESCREVER: [{ slides: REAL.slides.map(texto => ({ campos: { texto } })) }], REVISAR: revisar, CONFERIR: [REAL.CONFERIR, { problemas: [] }], CORRIGIR: [corrigir] };
  const run = async ({ entrada }) => { const marca = /^CARROSSEL: (\w+)/.exec(entrada)[1], n = pedidos.filter(p => p.marca === marca).length, l = por[marca] || [{ slides: [] }]; pedidos.push({ marca, entrada }); const r = l[Math.min(n, l.length - 1)]; return { text: JSON.stringify(marca === 'CONFERIR' ? comFrases(entrada, r) : r), toolResults: links.map((url, i) => ({ id: `t${i}`, tool: 'WebFetch', input: { url }, completed: true, isError: false })) }; };
  const config = { claude: { command: 'x', prefixArgs: [] } }, resto = { cerebroDir: store.cerebroDir, modelos: [], config, run, baixarPagina: paginasFalsas() }, rodar = (a = {}) => rodarTextoDoCarrossel({ ficha: { ...ficha, ...a }, carrosseis: cs, desenhista, ...resto });
  return { cs, pedidos, rodar, por, ctx: () => contextoDoTexto({ id: 'c', c: cs.ler('c'), ficha, carrosseis: cs, limites: limitesDoEstilo(), ...resto }), marcas: () => pedidos.map(p => p.marca), textos: () => cs.ler('c').slides.map(s => s.campos.texto).join('\n') };
}

test('o que a conferência reprovou e a correção tirou não volta, e o carrossel inteiro é conferido de novo', async t => {
  const m = montar(t); await m.rodar(); assert.doesNotMatch(m.textos(), VOLTOU); assert.match(m.textos(), /Em 2012 ela fez uma vaquinha/); assert.deepEqual(m.marcas(), ['APURAR', 'ESCREVER', 'REVISAR', 'CONFERIR', 'CORRIGIR', 'CONFERIR']); assert.equal(m.cs.ler('c').medicao.chamadas, 6);
});
test('o reprovado vai pra toda etapa de texto depois, com o que a página diz, e sai do resumo da história e da linha da tela', async t => {
  const m = montar(t); await m.rodar(); const guardado = m.cs.fatos('c').naoDizer; assert.equal(guardado.length, 2); assert.equal(guardado[1].frase, 'Em 2012 ela largou o emprego'); assert.match(guardado[1].pagina, /nenhuma diz que ela largou/);
  const n = m.pedidos.length, ctx = m.ctx(); m.por.CORRIGIR = m.por.ENCURTAR = m.por.MUDAR = [{ slides: [{ id: 's6', campos: { texto: 'A planta e as instruções.' } }] }]; m.por.REVISAR = [{ slides: [] }];
  await encurtarSlides(ctx, { slides: ['s6'], limites: ctx.limites }); await corrigirTextos(ctx, { problemas: [{ slide: 's6', motivo: 'x' }] }); await mudarSlides(ctx, { pedido: 'x' });
  const depois = m.pedidos.slice(n); assert.deepEqual(depois.map(p => p.marca), ['ENCURTAR', 'REVISAR', 'CORRIGIR', 'REVISAR', 'MUDAR', 'REVISAR']);
  for (const { marca, entrada } of depois) { assert.match(entrada, /“Em 2012 ela largou o emprego”[^\n]*nenhuma diz que ela largou/, marca); assert.doesNotMatch(entrada, /Aí ela largou o emprego/, marca); }
  assert.match(m.cs.fatos('c').historia, VOLTOU, 'guardada como veio'); const tela = historiaNaTela(m.cs.fatos('c')); assert.doesNotMatch(tela, /emprego|26 anos/); assert.match(tela, /Eliza Blank/);
});
// The slide of the task, "s8", and of the cause, "s7", as they came, and what a page would say of them.
const DIZ = { tarefa: { slide: 's8', frase: 'descobre o nome dela', oQueAPaginaDiz: 'only in spring', gravidade: 'mais forte que a fonte', sobre: 'tarefa' }, porque: { slide: 's7', frase: 'A Eliza só fez questão de mandar a bula junto.', oQueAPaginaDiz: 'offices were the biggest buyers', gravidade: 'falso', sobre: 'porque' }, solta: { slide: 's6', frase: 'que saía', oQueAPaginaDiz: '', gravidade: 'não achei' } };
test('causa consertada com as outras causas está consertada: não se paga outra correção nem vira aviso', async t => {
  const m = montar(t); m.por.CONFERIR = [{ problemas: [DIZ.porque] }, { problemas: [] }]; m.por.CORRIGIR = [{ slides: [{ id: 's7', campos: { texto: `${REAL.slides[6]}\n\nE vendia mais pra empresas.` } }] }]; await m.rodar();
  assert.deepEqual(m.marcas().slice(-3), ['CONFERIR', 'CORRIGIR', 'CONFERIR']); assert.deepEqual(m.cs.avisos('c'), {}); assert.match(m.pedidos.at(-2).entrada, /dizer a causa que a página dá, com as outras/);
});
test('a tarefa reprovada se troca por outra: com uma condição colada, ainda é ela', async t => {
  t.mock.method(console, 'error', () => {}); const m = montar(t), com = texto => ({ slides: [{ id: 's8', campos: { texto } }] }), RUIM = { slide: 's8', frase: 'descobre o nome dela', oQueAPaginaDiz: '', gravidade: 'não achei', sobre: 'tarefa' }; m.por.APURAR[0].gesto = 'descobrir o nome da planta que você já tem'; m.por.CONFERIR = [{ problemas: [RUIM] }, { problemas: [] }];
  m.por.CORRIGIR = [com(`${REAL.slides[7]}\n\nDesde que seja primavera.`), com('Procura na internet o nome da planta que você tem aí.')]; await m.rodar(); assert.deepEqual(m.marcas().slice(-4), ['CONFERIR', 'CORRIGIR', 'CORRIGIR', 'CONFERIR']); const [um, dois] = m.pedidos.filter(p => p.marca === 'CORRIGIR').map(p => p.entrada);
  assert.match(m.pedidos.find(p => p.marca === 'ESCREVER').entrada, /## O gesto da tarefa[^\n]*\ndescobrir o nome da planta que você já tem/); assert.match(um, /## O gesto da tarefa[^\n]*\ndescobrir o nome da planta/, 'não foi por técnica: o gesto continua'); assert.match(um, /TROQUE inteira por outra ação/); assert.match(um, /Não emende condição/); assert.match(dois, /ainda diz “descobre o nome dela”/); assert.match(m.textos(), /Procura na internet/);
});
test('tarefa em duas frases, com outra no meio: recusada, é cobrada enquanto uma delas estiver lá, e vira aviso com o motivo', async t => {
  t.mock.method(console, 'error', () => {}); const DUAS = 'Hoje, cobre a muda com um saco plástico. Cabe na mesa. Rega duas vezes por semana.', m = montar(t); m.por.ESCREVER = [{ slides: REAL.slides.with(7, DUAS).map(texto => ({ campos: { texto } })) }]; m.por.REVISAR = [{ slides: [] }];
  m.por.CONFERIR = [{ problemas: [], tarefa: { slide: 's8', frases: ['s8.1', 's8.3'], tecnica: true, condicao: false, apoio: null } }]; m.por.CORRIGIR = [{ slides: [{ id: 's8', campos: { texto: 'Cabe na mesa. Rega duas vezes por semana.' } }] }]; await m.rodar();
  assert.deepEqual(m.marcas().slice(3, 6), ['CONFERIR', 'CORRIGIR', 'CORRIGIR']); assert.match(m.pedidos[5].entrada, /o slide s8 ainda diz/); const avisos = m.cs.avisos('c').s8.map(a => a.motivo); assert.equal(avisos.length, 1); assert.match(avisos[0], /^A tarefa deste slide ensina uma regra técnica ou envolve segurança: “/); assert.doesNotMatch(avisos[0], /Não achei isto na fonte/);
});
test('o gesto só some quando a tarefa caiu por técnica ou segurança; por condição ele continua, sem ela; e ninguém recebe duas ordens', async t => {
  t.mock.method(console, 'error', () => {}); const GESTO = 'levar a planta pra janela da sala', ver = async quais => { const m = montar(t), tarefa = { slide: 's8', frases: ['s8.1'], tecnica: false, condicao: false, apoio: null, ...quais }; m.por.APURAR[0].gesto = GESTO; m.por.CONFERIR = [{ problemas: [], tarefa }, { problemas: [] }]; m.por.CORRIGIR = [{ slides: [{ id: 's8', campos: { texto: 'Separa os vasos sem furo.' } }] }]; await m.rodar(); return { p: m.pedidos.find(x => x.marca === 'CORRIGIR').entrada, m }; };
  const { p: porCondicao, m } = await ver({ condicao: true }); assert.match(porCondicao, new RegExp(`## O gesto da tarefa[^\\n]*\\n${GESTO}\\n[^#]*sem a condição`)); assert.match(porCondicao, /Volte pro gesto/); assert.doesNotMatch(porCondicao, /não volte a ele/); assert.match(m.cs.fatos('c').naoDizer.find(n => n.sobre === 'tarefa').motivo, /condição/);
  for (const quais of [{ tecnica: true }, { tecnica: true, condicao: true }]) { const { p, m: n } = await ver(quais); assert.ok(!p.includes(GESTO)); assert.match(p, /não volte a ele/); assert.doesNotMatch(p, /[Vv]olte pro gesto|gesto que veio no material/); const antes = n.pedidos.length; n.por.CONFERIR = [{ problemas: [] }]; n.cs.guardar('c', c => { c.objetivo = 'contato'; }); await n.rodar(); for (const x of n.pedidos.slice(antes).filter(y => ['ESCREVER', 'REVISAR'].includes(y.marca))) { assert.ok(!x.entrada.includes(GESTO), x.marca); assert.doesNotMatch(x.entrada, /[Vv]olte pro gesto|troque pelo gesto|gesto que veio no material/, x.marca); } }
});
test('tarefa técnica que o dono ditou: ninguém corrige, e fica só o aviso', async t => {
  const DELE = 'Rega a samambaia duas vezes por semana.', m = montar(t); m.por.CONFERIR = [{ problemas: [] }]; await m.rodar(); const n = m.pedidos.length; m.por.MUDAR = [{ slides: [{ id: 's8', campos: { texto: DELE } }] }]; m.por.REVISAR = [{ slides: [] }]; m.por.CONFERIR = [{ problemas: [], tarefa: { slide: 's8', frases: ['s8.1'], tecnica: true, condicao: false, apoio: null } }];
  await m.rodar({ pedidoNosSlides: { texto: `no 8, põe: ${DELE}`, slides: ['s8'] } }); assert.deepEqual(m.marcas().slice(n), ['MUDAR', 'REVISAR', 'CONFERIR']); assert.equal(m.cs.ler('c').slides[7].campos.texto, DELE); assert.match(m.cs.avisos('c').s8.map(a => a.motivo).join(), /^A tarefa deste slide ensina uma regra técnica/); assert.equal((m.cs.fatos('c').naoDizer || []).length, 0);
});
test('depois do conserto a Oficina sabe qual é a tarefa nova: quem consertou diz', async t => {
  const { tarefaAgora } = await import('../lib/tarefa.mjs'), NOVA = 'Procura na internet o nome da planta que você tem aí.', m = montar(t), T = { slide: 's8', frases: ['s8.1'], tecnica: true, condicao: false, apoio: null }; m.por.CONFERIR = [{ problemas: [], tarefa: T }, { problemas: [], tarefa: T }];
  m.por.CORRIGIR = [{ slides: [{ id: 's8', campos: { texto: 'Leva a planta pra outra janela amanhã.' } }] }, { slides: [{ id: 's8', campos: { texto: `Agora sem desculpa. ${NOVA}` } }], tarefa: { slide: 's8', frase: NOVA } }]; await m.rodar(); const c = m.cs.ler('c'); assert.deepEqual(m.marcas().slice(-4), ['CONFERIR', 'CORRIGIR', 'CONFERIR', 'CORRIGIR']); assert.deepEqual(tarefaAgora(c.tarefa, c.slides), { slide: 's8', frase: NOVA }); assert.match(m.pedidos.at(-1).entrada, /"tarefa": \{"slide": "s8", "frase"/);
});
test('ainda diz: o slide que não mudou nada, ou a frase sem apoio que voltou igual', async t => {
  t.mock.method(console, 'error', () => {}); const pede = async (problema, texto) => { const m = montar(t), id = problema.slide; m.por.CONFERIR = [{ problemas: [problema] }]; m.por.CORRIGIR = [{ slides: texto ? [{ id, campos: { texto } }] : [] }]; await m.rodar(); return (/ainda diz “[^”]+”/.exec(m.pedidos.filter(p => p.marca === 'CORRIGIR')[1].entrada) || [''])[0]; };
  assert.equal(await pede(DIZ.tarefa), 'ainda diz “descobre o nome dela”'); assert.equal(await pede(DIZ.solta, `${REAL.slides[5]} Sempre.`), 'ainda diz “que saía”'); assert.equal(await pede(DIZ.porque, `${REAL.slides[6]} E mais.`), '', 'a segunda foi da outra volta');
});
test('a correção que muda outra coisa e deixa a frase reprovada é pedida de novo; se insistir, vira aviso', async t => {
  const deixa = { slides: [{ id: 's5', campos: { texto: 'Em 2012 ela **largou o emprego** e foi à luta.' } }] }, m = montar(t, { corrigir: deixa }); m.por.CORRIGIR = [deixa, REAL.CORRIGIR]; await m.rodar(); assert.deepEqual(m.marcas().slice(-3), ['CORRIGIR', 'CORRIGIR', 'CONFERIR']); assert.match(m.pedidos.at(-2).entrada, /o slide s5 ainda diz “Em 2012 ela largou o emprego”/); assert.doesNotMatch(m.textos(), VOLTOU);
  const n = montar(t, { corrigir: deixa }); n.por.CONFERIR = [REAL.CONFERIR]; await n.rodar(); assert.deepEqual(n.marcas().slice(3), ['CONFERIR', 'CORRIGIR', 'CORRIGIR', 'CONFERIR', 'CORRIGIR', 'CORRIGIR'], 'duas voltas, e para'); assert.ok(n.cs.avisos('c').s5.some(a => a.codigo === 'nao-achei'));
});
test('a correção das páginas que não cabe, ou traz defeito novo, volta uma vez; se insistir, fica a verdade e o caminho de sempre encurta', async t => {
  const longo = `Em 2012 ela fez uma vaquinha. ${'E esperou. '.repeat(50)}`.trim(), com = texto => ({ slides: [{ id: 's5', campos: { texto } }] });
  const m = montar(t, { corrigir: com(longo) }); await m.rodar(); assert.deepEqual(m.marcas().slice(-3), ['CORRIGIR', 'CORRIGIR', 'CONFERIR']); assert.match(m.pedidos.at(-2).entrada, /passou do tamanho que cabe/); assert.equal(m.cs.ler('c').slides[4].campos.texto, longo);
  const n = montar(t, { corrigir: com('Em 2012 ela fez — uma vaquinha.') }); await n.rodar(); assert.match(n.pedidos.at(-2).entrada, /tem travessão/);
});

test('a tarefa com risco se troca, e o gesto dela não volta: quem conserta e quem escreve depois sabem por quê', async t => {
  t.mock.method(console, 'error', () => {}); const GESTO = 'levar a planta pra janela da sala', RISCO = 'planta de sombra queima no sol', m = montar(t); m.por.APURAR[0].gesto = GESTO; m.por.CONFERIR = [{ problemas: [], tarefa: { slide: 's8', frases: ['s8.1'], tecnica: false, condicao: false, risco: RISCO, apoio: null } }, { problemas: [] }]; m.por.CORRIGIR = [{ slides: [{ id: 's8', campos: { texto: 'Pergunta quem cuida dela.' } }] }]; await m.rodar();
  const p = m.pedidos.find(x => x.marca === 'CORRIGIR').entrada; assert.match(p, /é a tarefa, e tem um risco \(planta de sombra queima no sol\)/); assert.match(p, /TROQUE inteira/); assert.ok(!p.includes(GESTO)); assert.match(p, /não volte a ele[^#]*perguntar, escolher, separar, combinar/); assert.doesNotMatch(p, /[Vv]olte pro gesto/); assert.match(p, /era a tarefa, e tem um risco \(planta de sombra/);
  const antes = m.pedidos.length; m.por.CONFERIR = [{ problemas: [] }]; m.cs.guardar('c', c => { c.objetivo = 'contato'; }); await m.rodar(); for (const x of m.pedidos.slice(antes).filter(y => ['ESCREVER', 'REVISAR'].includes(y.marca))) { assert.ok(!x.entrada.includes(GESTO), x.marca); assert.match(x.entrada, /tem um risco/, x.marca); }
});
test('a regra que vale só pra uma parte: dizer pra quem é conserta, com a frase no lugar', async t => {
  const m = montar(t), FRASE = 'que saía', ruim = { slide: 's6', frase: FRASE, oQueAPaginaDiz: '', gravidade: 'não achei', sobre: 'publico' }; m.por.CONFERIR = [{ problemas: [ruim] }, { problemas: [] }]; m.por.CORRIGIR = [{ slides: [{ id: 's6', campos: { texto: `${REAL.slides[5]} Pra quem tem loja.` } }] }]; await m.rodar();
  assert.deepEqual(m.marcas().slice(-3), ['CONFERIR', 'CORRIGIR', 'CONFERIR']); const p = m.pedidos.at(-2).entrada; assert.match(p, /“que saía” vale só pra uma parte desse público/); assert.match(p, /diga pra quem é/); assert.doesNotMatch(p, /“que saía” não está em nenhuma página|“que saía”: nenhuma página fala disso/); assert.deepEqual(m.cs.avisos('c'), {});
});
