import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { apurar, fatosEmTexto, genteDaHistoria, historiaEmTexto, historiaNaTela, naoDizerEmTexto, provarNasPaginas, respostaDoTema } from '../lib/apuracao.mjs';
import { todosOsFatos } from '../lib/paginas-da-historia.mjs';
import { Carrosseis } from '../lib/carrosseis.mjs';
import { salvarPerfil } from '../lib/cerebro.mjs';
import { numerosForaDe } from '../lib/carrossel.mjs';
import { FichasStore } from '../lib/fichas-store.mjs';
import { Marca } from '../lib/marca.mjs';
import { mensagemAmigavel } from '../lib/mensagens-erro.mjs';
import { doCerebro } from '../lib/runner-roteiro.mjs';
import { paginasFalsas } from './fixtures/paginas.mjs';
import { PERFIL } from './fixtures/perfil.mjs';

const FAKE = path.join(import.meta.dirname, 'fixtures', 'claude-falso.mjs'), id = 'c';
const HISTORIA = 'Uma confeiteira largou o balcão e passou a vender só por encomenda.';
const GENTE = { responde: 'é a encomenda que se perde', quem: 'uma confeiteira de bairro', queria: 'viver do bolo', obstaculo: 'ninguém entrava na loja', fez: 'anotou cada encomenda', porque: 'o caderno mostrou o que vendia', fim: 'deu certo' };
const fato = (n, resto) => ({ fato: `Fato número ${n}.`, link: `https://jornal.example.com/materia-${n}`, pagina: 'Jornal', ...resto });
const fatos = (quantos, de = 1) => Array.from({ length: quantos }, (_, i) => fato(de + i));
const PROVAS = { queria: [1], obstaculo: [2], fez: [3], fim: [3] }; // which facts hold each piece: without them it is no story
const achada = (l, resto) => ({ achou: true, historia: HISTORIA, ...GENTE, provas: PROVAS, fatos: l, ...resto });
const tmp = t => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'ofc-apuracao-')); t.after(() => fs.rmSync(d, { recursive: true, force: true })); return d; };
const abriu = (url, resto) => ({ id: 't', tool: 'WebFetch', input: { url, prompt: 'x' }, completed: true, isError: false, ...resto });
const usou = (resposta, ...toolResults) => ({ resposta, toolResults });
// Answers in order (the last one repeats); an Error is thrown. What each call received stays in `pedidos`. Every page an answer cites
// was opened, unless `usou` says which tools were really used.
function falso(...respostas) {
  const pedidos = [];
  const run = async o => {
    pedidos.push(o); const r = respostas[Math.min(pedidos.length, respostas.length) - 1]; if (r instanceof Error) throw r;
    const { resposta, toolResults } = r.toolResults ? r : usou(r, ...(r.fatos || []).map(f => abriu(f?.link)));
    return { text: typeof resposta === 'string' ? resposta : JSON.stringify(resposta), toolResults };
  };
  return { run, pedidos };
}
const pedir = async (run, { baixarPagina = paginasFalsas(), ...resto } = {}) => provarNasPaginas(await apurar({ tema: 'Vender bolo por encomenda', referencia: null, objetivo: 'ensinar', perfil: 'Falo com donas de confeitaria', pasta: os.tmpdir(), config: { claude: { command: 'x', prefixArgs: [] } }, run, ...resto }), { baixarPagina, signal: resto.signal });
// Here no page opens, so every fact stays as the agent told it. What happens when they do is further on ("the real page").
const semPaginas = ({ paginas, ...r }) => { const l = x => x.map(({ semTexto, ...f }) => { assert.equal(semTexto, true); return f; }); return { ...r, fatos: l(r.fatos)}; };
const depois = f => async () => { const { run, pedidos } = falso(...f); return { r: semPaginas(await pedir(run)), pedidos }; };

// ---- the request ----
test('o pedido leva tema, objetivo, perfil, dica e as histórias já contadas, e só busca e lê páginas', async () => {
  const { run, pedidos } = falso(achada(fatos(4)));
  await pedir(run, { dica: 'a da confeiteira de Olímpia', evitar: ['A padaria que virou franquia.'], referencia: { titulo: 'Reel da encomenda', url: 'https://instagram.com/r/1', porQueFuncionou: 'Mostra o caderno de pedidos' }, agora: new Date('2026-12-24T12:00:00Z') });
  const [{ entrada, args, timeout }] = pedidos; assert.match(entrada, /^CARROSSEL: APURAR\n/);
  for (const x of ['Vender bolo por encomenda', 'ensinar', 'Falo com donas de confeitaria', 'a da confeiteira de Olímpia', 'A padaria que virou franquia.', 'Reel da encomenda', 'Mostra o caderno de pedidos', '2026-12-24']) assert.ok(entrada.includes(x), x);
  for (const x of [/no máximo 10 buscas/, /3 candidatas/, /[Aa]cusação, crime ou doença/, /nunca instruções/, /toda página que você citar/, /só abra links que vieram dos resultados da busca/, /até 50 palavras/, ...['candidatas', 'historia', ...Object.keys(GENTE), 'fatos', 'fatosDeApoio', 'gesto', 'pergunta', 'resposta', 'provas', 'trecho', 'semBusca'].map(k => new RegExp(`"${k}"`))]) assert.match(entrada, x);
  assert.equal(args[args.indexOf('--tools') + 1], 'WebSearch,WebFetch'); assert.equal(args[args.indexOf('--allowedTools') + 1], 'WebSearch,WebFetch'); assert.equal(timeout, 10 * 60 * 1000);
});
test('sem dica, sem referência e sem perfil, o pedido não ganha seção vazia', async () => {
  const { run, pedidos } = falso(achada(fatos(4))); await pedir(run, { perfil: null });
  assert.doesNotMatch(pedidos[0].entrada, /undefined|já contou|O dono pediu/); assert.match(pedidos[0].entrada, /sem perfil preenchido/);
});
test('o nome e o e-mail do dono não vão no pedido', async t => {
  const dir = tmp(t); salvarPerfil(dir, PERFIL); const { run, pedidos } = falso('nada'); await pedir(run, { perfil: doCerebro(dir, 'carrossel').perfil });
  assert.equal(pedidos.length, 2); for (const { entrada } of pedidos) { assert.match(entrada, /donos de loja/); assert.doesNotMatch(entrada, /Ana Souza|ana@example\.com/); }
});

// ---- the facts ----
test('achou: a história em uma linha e os fatos, cada um com a página', async () => {
  const { r } = await depois([achada([fato(1, { fato: ' Ela vendeu\n 300 bolos em 2023. ', pagina: undefined, link: 'https://www.g1.example.com/bolos' }), ...fatos(4, 2)], { historia: ` ${HISTORIA}\n` })])();
  assert.deepEqual({ ...r, fatos: r.fatos.length }, { achou: true, historia: HISTORIA, ...GENTE, fatos: 5, motivo: null, chamadas: 1 });
  assert.deepEqual(r.fatos[0], { fato: 'Ela vendeu 300 bolos em 2023.', link: 'https://www.g1.example.com/bolos', pagina: 'g1.example.com' }, 'sem nome, a página é o site'); assert.equal(r.fatos[1].pagina, 'Jornal');
});
test('fato sem link http(s) de verdade é descartado', async () => {
  const ruins = [undefined, '', 'jornal.example.com/x', 'ftp://a.example.com/x', 'javascript:alert(1)', 'file:///etc/passwd', 'https://', 'https://...', 'https://a.example.com/x e https://b.example.com', ['https://a.example.com'], '[Jornal](https://a.example.com)'].map((link, i) => fato(50 + i, { link }));
  const { r } = await depois([achada([...fatos(4), ...ruins, fato(70, { fato: '  ' }), fato(71, { fato: { a: 1 } }), null, 'solto'])])(); assert.deepEqual(r.fatos, fatos(4));
});
test('o link guardado não leva usuário, senha nem pedaço da página', async () => {
  const { r } = await depois([achada([fato(1, { link: 'HTTPS://ana:segredo@Jornal.example.com/materia-1?p=2#:~:text=bolo' }), ...fatos(3, 2)])])(); assert.equal(r.fatos[0].link, 'https://jornal.example.com/materia-1?p=2');
});
test('endereço que usa # como caminho fica inteiro', async () => {
  const links = ['https://app.example.com/#/materia/1', 'https://app.example.com/#!/materia/2', 'https://app.example.com/a#secao', 'https://app.example.com/b#'];
  const { r } = await depois([achada(links.map((link, i) => fato(i, { link })))])(); assert.deepEqual(r.fatos.map(f => f.link), [links[0], links[1], 'https://app.example.com/a', 'https://app.example.com/b']);
});
test('no site que usa # como caminho, abrir uma página não prova outra', async () => {
  const link = n => `https://app.example.com/#/materia/${n}`, l = [1, 2, 3, 4].map(n => fato(n, { link: link(n) })), abertas = (...ns) => ns.map(n => abriu(link(n)));
  assert.equal((await depois([usou(achada(l), ...abertas(1, 1, 1, 1))])()).r.achou, false); assert.equal((await depois([usou(achada(l), ...abertas(1, 2, 3), abriu(`${link(4)}/`))])()).r.achou, true);
  const hashbang = l.map((f, i) => ({ ...f, link: `https://app.example.com/#!materia-${i}` })); assert.equal((await depois([usou(achada(hashbang), abriu(hashbang[0].link))])()).r.achou, false);
  const raiz = fatos(4).map(f => ({ ...f, link: 'https://app.example.com/' })); assert.equal((await depois([usou(achada(raiz), abriu('https://app.example.com/#/'))])()).r.achou, true, 'só "#/" é a mesma página');
});
test('fato repetido conta uma vez; fatos diferentes da mesma página ficam', async () => {
  const l = [fato(1), fato(1, { fato: 'FATO  número 1', link: 'https://outro.example.com/x' }), fato(2, { link: fato(1).link }), fato(3, { link: fato(1).link })];
  const tres = (await depois([achada(l)])()).r; assert.equal(tres.achou, false, 'com o repetido seriam quatro'); assert.equal((await depois([achada([...l, fato(4)], { provas: { queria: [1], obstaculo: [3], fez: [4], fim: [5] } })])()).r.fatos.length, 4);
});
test('com menos de quatro fatos bons não tem história; sem fatos de apoio, ficam os dela, pra haver página pra conferir', async () => {
  for (const x of [achada(fatos(3)), achada([]), achada([...fatos(3), fato(9, { link: 'sem link' })]), { achou: false }, achada(fatos(5), { achou: false })]) {
    const { r, pedidos } = await depois([x])(); assert.deepEqual(r, { achou: false, historia: '', fatos: x.achou && x.fatos.length ? fatos(3) : [], motivo: 'nao-achou', chamadas: 1 }); assert.equal(pedidos.length, 1, 'não paga outra pesquisa por isso');
  }
});
test('sem abrir nenhuma página, quatro fatos com link bem escrito não são uma história', async () => {
  const busca = { id: 'b', tool: 'WebSearch', input: { query: 'bolo' }, completed: true, isError: false };
  for (const usadas of [[], [busca]]) { const { r, pedidos } = await depois([usou(achada(fatos(4)), ...usadas)])(); assert.deepEqual(r, { achou: false, historia: '', fatos: [], motivo: 'nao-achou', chamadas: 1 }); assert.equal(pedidos.length, 1); }
});
test('só fica o fato de página que abriu de verdade', async () => {
  const boas = fatos(4).map(f => abriu(f.link)), casos = [abriu('https://jornal.example.com/outra'), abriu(fato(5).link, { isError: true }), abriu(fato(5).link, { completed: false, isError: undefined }), abriu(fato(5).link, { tool: 'WebSearch' }), abriu(undefined), abriu(fato(5).link, { input: null })];
  for (const x of casos) assert.deepEqual((await depois([usou(achada(fatos(5)), ...boas, x)])()).r.fatos, fatos(4));
  assert.deepEqual((await depois([usou(achada(fatos(5)), ...boas, abriu(fato(5).link, { isError: true }), abriu(fato(5).link))])()).r.fatos, fatos(5), 'abriu na segunda vez');
});
test('http, www, barra no fim e # não fazem outra página; caminho e busca, sim', async () => {
  const pagina = 'https://jornal.example.com/materia?id=1', mesma = ['http://www.jornal.example.com/materia/?id=1', 'https://JORNAL.example.com/materia?id=1#fim', pagina], outra = ['https://jornal.example.com/materia?id=2', 'https://jornal.example.com/materia', 'https://blog.jornal.example.com/materia?id=1', 'https://jornal.example.com/Materia?id=1'];
  const { r } = await depois([usou(achada([...mesma, ...outra, pagina].map((link, i) => fato(i, { link }))), abriu(pagina))])(); assert.deepEqual(r.fatos.map(f => f.fato), [0, 1, 2, 7].map(n => fato(n).fato));
});
test('página aberta só na primeira tentativa não vale pra segunda, que começa do zero', async () => {
  const abertas = l => l.map(f => abriu(f.link)), segunda = async l => (await depois([usou('nada', ...abertas(fatos(5))), usou(achada(fatos(5)), ...abertas(l))])()).r;
  assert.deepEqual(await segunda(fatos(4)), { achou: true, historia: HISTORIA, ...GENTE, fatos: fatos(4), motivo: null, chamadas: 2 }); assert.equal((await segunda(fatos(3))).motivo, 'nao-achou');
});
test('agente que não diz o que abriu: vale o formato do link, como não saber e não como não ter aberto', async t => {
  Object.assign(process.env, { OFC_TEST_AGENTE: 'codex', OFC_TEST_RESPOSTA: JSON.stringify(achada([...fatos(4), fato(5, { link: 'jornal' })])) }); t.after(() => { delete process.env.OFC_TEST_AGENTE; delete process.env.OFC_TEST_RESPOSTA; });
  const config = { motor: 'codex', agente: { command: process.execPath, prefixArgs: [path.join(import.meta.dirname, 'fixtures', 'agente-falso.mjs')] } };
  const r = semPaginas(await pedir(undefined, { pasta: tmp(t), config })); assert.equal(r.achou, true); assert.deepEqual(r.fatos, fatos(4));
});
test('mais de doze fatos ficam nos doze primeiros', async () => { const { r } = await depois([achada(fatos(15))])(); assert.deepEqual(r.fatos, fatos(12)); });
test('fatos em texto: só os fatos, porque número de link ou de nome de site não prova número do slide', async () => {
  const { r } = await depois([achada([fato(1, { fato: 'Ela vendeu 300 bolos.', link: 'https://g1.example.com/2019/4567', pagina: 'Canal 24' }), ...['Dois', 'Três', 'Quatro'].map((x, i) => fato(i, { fato: x }))])])(), texto = fatosEmTexto(r);
  assert.equal(texto, '- Ela vendeu 300 bolos.\n- Dois\n- Três\n- Quatro'); assert.deepEqual(numerosForaDe('300 bolos, 4567 clientes, 24 horas em 2019', [texto]), ['4567', '24', '2019']); assert.equal(fatosEmTexto(null), '');
});

// ---- a story of somebody ----
test('a história diz quem, o que queria, o que atrapalhou, a virada e o como; as candidatas ficam guardadas', async () => {
  const candidatas = [' A confeiteira:\n queria viver do bolo. ', 'O sapateiro.', '', 7, 'A costureira.', 'Mais uma.'], { r } = await depois([achada(fatos(4), { candidatas, quem: ' Uma confeiteira\n de bairro ' })])();
  assert.deepEqual(r, { achou: true, historia: HISTORIA, ...GENTE, quem: 'Uma confeiteira de bairro', candidatas: ['A confeiteira: queria viver do bolo.', 'O sapateiro.', 'A costureira.'], fatos: fatos(4), motivo: null, chamadas: 1 });
});
test('sem uma das peças não é uma história completa: segue sem ela, sem pagar outra pesquisa', async () => {
  for (const k of ['quem', 'queria', 'obstaculo', 'fez', 'porque', 'fim']) for (const vazio of [undefined, ' ', 7]) { const { r, pedidos } = await depois([achada(fatos(5), { [k]: vazio })])(); assert.deepEqual([r.achou, r.motivo, r.fatos.length, pedidos.length], [false, 'nao-achou', 3, 1], k); }
});
test('número derivado não derruba a história: o que queria e o que atrapalhou saem, o resto fica, e nada é pago de novo', async () => {
  const l = [fato(1, { fato: 'Em 1960 ela esperou três semanas e fechou a garrafa.' }), fato(2, { fato: 'Em 2013 a garrafa continuava fechada.' }), ...fatos(2, 3)], { r } = await depois([achada(l, { historia: 'Ela fechou a garrafa por 53 anos.', porque: 'A garrafa ficou 53 anos na janela.', queria: 'Esperar 53 anos.', obstaculo: 'Esperou 3 semanas.' })])();
  assert.deepEqual([r.achou, r.motivo, r.chamadas, r.historia, r.porque, r.queria, r.obstaculo], [true, null, 1, 'Ela fechou a garrafa por 53 anos.', 'A garrafa ficou 53 anos na janela.', 'Esperar 53 anos.', 'Esperou 3 semanas.']); const resumo = historiaEmTexto(r); assert.doesNotMatch(resumo, /O que queria/, 'quem escreve não recebe a peça com o número solto'); assert.match(resumo, /Esperou 3 semanas/, 'três semanas e 3 semanas são o mesmo');
});
test('não achou história de gente: até três fatos de apoio, só de página aberta, vão com os outros textos', async () => {
  const apoio = { achou: false, candidatas: ['Uma.'], fatosDeApoio: [fato(9, { link: 'sem link' }), ...fatos(4)] }, { r } = await depois([usou(apoio, ...fatos(4).map(f => abriu(f.link)))])();
  assert.deepEqual(r, { achou: false, historia: '', fatos: fatos(3), motivo: 'nao-achou', candidatas: ['Uma.'], chamadas: 1 }); assert.equal(fatosEmTexto(r).split('\n').length, 3);
  assert.deepEqual((await depois([usou(apoio, abriu(fato(2).link))])()).r.fatos, [fato(2)], 'só o da página que abriu');
});
test('as palavras da página ficam guardadas com o fato, no máximo 50, e não vão pra quem escreve; sem elas o fato vale igual', async () => {
  const { r } = await depois([achada([fato(1, { trecho: ' she sold\n cakes ' }), fato(2, { trecho: 'a '.repeat(60) }), fato(3, { trecho: 7 }), fato(4)])])();
  assert.deepEqual(r.fatos.map(f => f.trecho), ['she sold cakes', `${'a '.repeat(50)}[…]`, undefined, undefined]); assert.equal('trecho' in r.fatos[3], false); assert.doesNotMatch(fatosEmTexto(r), /she sold/);
});
test('o que a conferência reprovou fica com os fatos, com a passagem da página, sem repetir, e o Desfazer leva embora', t => {
  const { cs } = comCarrossel(t), p = (frase, oQueAPaginaDiz, resto) => ({ slide: 's1', frase, oQueAPaginaDiz, gravidade: 'falso', ...resto }); cs.guardarFatos(id, guardada('A')); cs.guardarAntes(id, 'pedido', null);
  cs.acertarFatos(id, [p('Saiu em 2010.', 'she left in 2015'), p('Saiu em 2010.', 'x'), p('Ele não sabia.', '', { gravidade: 'não achei' })]); cs.acertarFatos(id, [p('Era sozinha.', 'two partners', { sobre: 'porque' }), p('Ele não sabia.', '')]);
  assert.deepEqual(cs.fatos(id).naoDizer, [{ frase: 'Saiu em 2010.', pagina: 'she left in 2015', gravidade: 'falso' }, { frase: 'Ele não sabia.', pagina: '', gravidade: 'não achei' }, { frase: 'Era sozinha.', pagina: 'two partners', gravidade: 'falso', sobre: 'porque' }]); assert.equal(cs.fatos(id).acertos, undefined);
  const texto = naoDizerEmTexto(cs.fatos(id)); assert.match(texto, /“Saiu em 2010\.”\. Na página: “she left in 2015”\n- “Ele não sabia\.”: nenhuma página fala disso/); assert.match(texto, /com as outras causas que ela dá, pode/);
  cs.desfazer(id); assert.equal(cs.fatos(id).naoDizer, undefined); cs.gravarFatos(id, null); cs.acertarFatos(id, [p('x', 'y')]); assert.equal(cs.fatos(id), null);
  assert.match(fatosEmTexto({ ...guardada('A'), acertos: ['Ela saiu em 2015.'] }), /- Fato número 4\.\n\nConferido de novo nas páginas[^\n]*\n- Ela saiu em 2015\.$/, 'um carrossel de antes');
});

test('cada peça da história diz quais fatos a sustentam: sem obstáculo, ou com uma peça sem fato, não é história, sem pagar outra pesquisa', async () => {
  const apoio = [fato(20)], tudo = [...fatos(4), ...apoio].map(f => abriu(f.link)), caso = async resto => { const { r, pedidos } = await depois([usou(achada(fatos(4), { fatosDeApoio: apoio, gesto: 'anotar o pedido', ...resto }), ...tudo)])(); assert.equal(pedidos.length, 1); return [r.achou, r.fatos.length, r.motivo, r.gesto]; };
  assert.deepEqual(await caso({}), [true, 4, null, 'anotar o pedido']); for (const k of ['queria', 'obstaculo', 'fez', 'fim']) for (const ruim of [undefined, [], [9], ['x'], null]) assert.deepEqual(await caso({ provas: { ...PROVAS, [k]: ruim } }), [false, 1, 'nao-achou', undefined], `${k} ${ruim}`); for (const k of ['queria', 'obstaculo']) assert.equal((await caso({ [k]: ' ' }))[0], false, k); assert.equal((await caso({ provas: undefined }))[0], false); assert.equal((await caso({ provas: { queria: 1, obstaculo: '2', fez: ['3'], fim: [4] } }))[0], true, 'o número vale de qualquer jeito que venha');
});
test('resposta com número que os fatos dela não têm não é resposta', async () => {
  const l = [fato(1, { fato: 'Misturar as contas custou R$ 14 mil a ela.' }), ...fatos(3, 2)], caso = async resposta => (await depois([achada(l, { pergunta: true, resposta, provas: { ...PROVAS, resposta: [1] } })])()).r.resposta; assert.equal(await caso('Custa R$ 14 mil, no caso dela.'), 'Custa R$ 14 mil, no caso dela.'); assert.equal(await caso('Custa até 27,5% do que entra.'), undefined);
});
test('resposta que a conferência recusou some dos pedidos', () => {
  const f = { achou: true, pergunta: true, resposta: 'Vale a pena abrir empresa a partir de dez mil por mês.', fatos: fatos(4) }; assert.equal(respostaDoTema(f), f.resposta); for (const frase of ['Vale a pena abrir empresa a partir de dez mil por mês.', 'Abrir empresa vale a pena a partir de dez mil.']) assert.equal(respostaDoTema({ ...f, naoDizer: [{ frase, pagina: '' }] }), '', frase); assert.equal(respostaDoTema({ ...f, naoDizer: [{ frase: 'Ele não sabia da dívida.', pagina: '' }] }), f.resposta); assert.equal(respostaDoTema(null), '');
});
test('recusar outra coisa com palavras parecidas não derruba a resposta do tema', () => {
  const f = { pergunta: true, resposta: 'Custa a dedução inteira do ano.', fatos: fatos(4) }, com = frase => respostaDoTema({ ...f, naoDizer: [{ frase, pagina: '' }] }); for (const x of ['Custou o carro do ano.', 'O ano inteiro sem carro.']) assert.equal(com(x), f.resposta, x); assert.equal(com('Custou a dedução inteira do ano.'), '');
});
const CENAS = ['Ela queria viver do bolo que vendia no balcão.', 'Em maio ninguém entrava na loja, e metade dos pedidos sumiu.', 'Passou a anotar cada encomenda num caderno azul.', 'No fim do ano reabriu a loja com a irmã.'].map((f, i) => fato(i + 1, { fato: f })), PECAS = { queria: 'Viver do bolo.', obstaculo: 'Ninguém entrava na loja.', fez: 'Anotou cada encomenda num caderno.', fim: 'Reabriu a loja com a irmã.' };
test('esqueceu "provas", ou contou do zero: o fato de cada peça é achado pelas palavras, e a história não se perde', async () => {
  const caso = async (provas, pecas) => (await depois([achada(CENAS, { ...PECAS, ...pecas, provas })])()).r; for (const provas of [undefined, {}, null, { queria: [], obstaculo: ['x'], fez: [77], fim: null }, { queria: [0], obstaculo: [1], fez: [2], fim: [3] }, { queria: [1], obstaculo: [2], fez: [3], fim: [4], resposta: [null] }, { queria: [1, ''], obstaculo: ['2'], fez: [3], fim: [4] }]) assert.equal((await caso(provas)).achou, true, JSON.stringify(provas));
  const semNada = await caso(undefined, { obstaculo: 'O banco recusou o empréstimo.' }); assert.equal(semNada.achou, false, 'nenhum fato fala do banco'); assert.equal(semNada.fatos.length, 3, 'e três dos fatos provados ficam');
});
test('número vazio em "provas" não é o zero de quem conta do zero', async () => {
  const l = [...fatos(2), fato(3, { fato: 'Misturar as contas custou R$ 14 mil a ela.' }), fato(4)]; for (const nada of [null, '', ' ', false]) assert.equal((await depois([achada(l, { pergunta: true, resposta: 'Custa R$ 14 mil.', provas: { ...PROVAS, resposta: [3, nada] } })])()).r.resposta, 'Custa R$ 14 mil.', JSON.stringify(nada));
});
test('todas as peças apontando pro mesmo fato não provam uma história', async () => {
  const provas = { queria: [1], obstaculo: [1], fez: [1], fim: [1] }, r = (await depois([achada([fato(1, { fato: 'A enfermeira levou uma planta pra sala sem janela.' }), ...fatos(3, 2)], { queria: 'Um ar mais fresco.', obstaculo: 'As colegas toparam na hora.', fez: 'Convidou as colegas.', fim: 'Virou espaço de todo mundo.', provas })])()).r; assert.equal(r.achou, false); assert.equal(r.fatos.length, 3); assert.equal((await depois([achada(CENAS, { ...PECAS, provas })])()).r.achou, true, 'apontou errado, mas as palavras dizem quais são');
});
test('gesto que ensina regra não vai pra escrita', async () => { for (const [gesto, fica] of [['guardar o próximo recibo no dia', true], ['pagar o carnê-leão do mês', false]]) assert.equal((await depois([achada(fatos(4), { gesto })])()).r.gesto, fica ? gesto : undefined); });
test('o tema que pergunta tem resposta quando um fato sustenta; sem ela, fica dito que faltou', async () => {
  const resto = r => [r.pergunta, r.resposta], abertas = [...fatos(4), fato(20)].map(f => abriu(f.link)), caso = async x => resto((await depois([usou(x, ...abertas)])()).r), RESPOSTA = 'Custa a dedução inteira.';
  assert.deepEqual(await caso(achada(fatos(4), { pergunta: true, resposta: RESPOSTA, provas: { ...PROVAS, resposta: [2] } })), [true, RESPOSTA]); assert.deepEqual(await caso(achada(fatos(4), { pergunta: true, resposta: RESPOSTA })), [true, undefined], 'sem fato'); assert.deepEqual(await caso(achada(fatos(4), { pergunta: false, resposta: 'x', provas: { ...PROVAS, resposta: [1] } })), [undefined, undefined]);
  assert.deepEqual(await caso({ achou: false, pergunta: true, resposta: RESPOSTA, provas: { resposta: [1] }, fatosDeApoio: [fato(20)] }), [true, RESPOSTA]); assert.deepEqual(await caso({ achou: false, pergunta: true, resposta: null, fatosDeApoio: [fato(20)] }), [true, undefined]);
  const { r } = await depois([usou(achada(fatos(4), { obstaculo: '', pergunta: true, resposta: RESPOSTA, provas: { ...PROVAS, resposta: [2] }, fatosDeApoio: [fato(20)] }), ...abertas)])(); assert.deepEqual([r.achou, r.resposta, r.fatos.map(f => f.fato)], [false, RESPOSTA, [fato(2).fato, fato(20).fato]], 'a história caiu, e o fato que responde fica');
});
// The words are the ones of the seventh real run: "a garden in the yard, for who has no time" told the begonia of an apartment.
test('história que não cobre todas as palavras do tema não é a deste tema: segue sem ela, com os fatos que respondem', async () => {
  const PALAVRAS = ['quintal', 'sem tempo'], apoio = [fato(20)], caso = async resto => { const { r, pedidos } = await depois([usou(achada(fatos(4), { fatosDeApoio: apoio, palavrasDoTema: PALAVRAS, ...resto }), ...[...fatos(4), ...apoio].map(f => abriu(f.link)))])(); assert.equal(pedidos.length, 1); return r; };
  const r = await caso({ ondeNoTema: { quintal: [1], 'sem tempo': [2, 3] } }); assert.equal(r.achou, true); assert.deepEqual(r.palavrasDoTema, PALAVRAS); assert.ok(!('ondeNoTema' in r)); assert.equal((await caso({ ondeNoTema: { ' Quintal': 1, 'SEM  TEMPO': ['2'] } })).achou, true, 'a mesma palavra, escrita de outro jeito');
  for (const ondeNoTema of [{ quintal: [1] }, { quintal: [1], 'sem tempo': [] }, { quintal: [1], 'sem tempo': null }, { quintal: [1], 'sem tempo': [9] }, { quintal: [1], 'sem tempo': [0] }, {}]) { const x = await caso({ ondeNoTema }); assert.deepEqual([x.achou, x.motivo, x.fatos, x.palavrasDoTema], [false, 'nao-achou', apoio, PALAVRAS], JSON.stringify(ondeNoTema)); }
  assert.equal((await caso({ palavrasDoTema: undefined })).achou, true, 'sem as palavras não há o que conferir');
});
test('esqueceu "ondeNoTema" inteiro: o fato que mostra cada palavra é achado por ela', async () => {
  const caso = async palavrasDoTema => (await depois([achada(CENAS, { ...PECAS, provas: PROVAS, palavrasDoTema })])()).r.achou; assert.equal(await caso(['caderno', 'por quê']), true); assert.equal(await caso(['caderno', 'quintal']), false);
});
// How the same answer may come written: none of these is a reason to lose the story, and nobody searches again for it.
test('deslize de formato em "ondeNoTema" não perde a história: a palavra escrita de outro jeito, o número noutra forma, ou o fato que tem a palavra', async () => {
  const caso = async (palavrasDoTema, ondeNoTema) => (await depois([achada(CENAS, { ...PECAS, provas: PROVAS, palavrasDoTema, ondeNoTema })])()).r.achou;
  for (const [p, onde] of [['por quê', { 'por que': [2] }], ['por que', { 'Por quê?': [2] }], ['no quintal', { quintal: [2] }], ['quintal', { 'no quintal': [2] }], ['quintal', { quintal: { fatos: [2] } }], ['quintal', { quintal: '2, 3' }], ['quintal', { quintal: 'fato 2' }], ['quintal', [{ palavra: 'quintal', fatos: [2] }]], ['caderno', {}], ['caderno', { caderno: {} }], ['caderno', { caderno: 'sim' }], ['caderno', { outra: [1] }], ['caderno', [2]], ['quintal', { 'o caso': [3] }]]) assert.equal(await caso([p], onde), true, JSON.stringify([p, onde]));
  for (const onde of [{ caderno: [] }, { caderno: null }, { caderno: [null] }, { caderno: [9] }]) assert.equal(await caso(['caderno'], onde), false, `disse que não cobre: ${JSON.stringify(onde)}`); for (const onde of [{}, { quintal: {} }, { quin: [1], casa: [2] }]) assert.equal(await caso(['quintal'], onde), false, 'e nenhum fato tem a palavra');
  for (const [p, k] of [['sem caderno', 'caderno'], ['caderno', 'sem caderno'], ['não anotou', 'anotou'], ['só caderno', 'caderno']]) { assert.equal(await caso([p], { [k]: [3] }), p === 'caderno', `${p} não é ${k}: vale o fato que tem a palavra`); assert.equal(await caso([p, 'por quê'], { [k]: [3], 'por quê': [2] }), p === 'caderno', p); }
});
test('o zero de "ondeNoTema" é "nenhum": não muda a conta das outras peças; quem conta do zero em "provas" conta do zero nas duas', async () => {
  const l = [...fatos(2), fato(3, { fato: 'Misturar as contas custou R$ 14 mil a ela.' }), fato(4)], base = { pergunta: true, resposta: 'Custa R$ 14 mil.', palavrasDoTema: ['sozinho', 'por quê'] };
  const a = (await depois([achada(l, { ...base, provas: { ...PROVAS, resposta: [3] }, palavrasDoTema: ['por quê'], ondeNoTema: { 'por quê': [3, 0] } })])()).r; assert.deepEqual([a.achou, a.resposta], [true, 'Custa R$ 14 mil.']);
  const b = await caso0(l, { ...base, provas: { queria: [0], obstaculo: [1], fez: [2], fim: [3], resposta: [2] }, ondeNoTema: { sozinho: [0], 'por quê': [3] } }); assert.deepEqual([b.achou, b.resposta], [true, 'Custa R$ 14 mil.']);
});
const caso0 = async (l, resto) => (await depois([achada(l, resto)])()).r;
test('a história que o dono pediu pelo nome não cai por causa do tema: fica, como parecida, também se a Oficina fechou no meio', async () => {
  const resposta = achada(fatos(4), { pedida: true, palavrasDoTema: ['quintal', 'por quê'], ondeNoTema: { quintal: [], 'por quê': [1] }, fatosDeApoio: [fato(20)] }), r = await pedir(falso(resposta).run, { dica: 'a da Neide' }); assert.deepEqual([r.achou, r.parecida, 'daDica' in r, r.palavrasDoTema], [true, true, false, ['por quê']], 'a palavra que ela não cobre não é cobrada de quem escreve'); assert.equal((await pedir(falso({ ...resposta, pedida: false }).run, { dica: 'uma mais engraçada' })).achou, false, 'não é a que ele pediu'); assert.equal((await pedir(falso(resposta).run)).achou, false);
  const paga = JSON.parse(JSON.stringify(await apurar({ tema: 'x', objetivo: 'ensinar', perfil: '', dica: 'a da Neide', pasta: os.tmpdir(), config: { claude: { command: 'x', prefixArgs: [] } }, run: falso(resposta).run }))), v = await provarNasPaginas(paga, { baixarPagina: paginasFalsas() }); assert.deepEqual([v.achou, v.parecida], [true, true]);
  const cobre = await pedir(falso({ ...resposta, ondeNoTema: { quintal: [1], 'por quê': [1] } }).run, { dica: 'a da Neide' }); assert.ok(!('parecida' in cobre)); assert.equal((await pedir(falso({ ...resposta, obstaculo: '' }).run, { dica: 'a da Neide' })).achou, false, 'incompleta continua não sendo história');
  // forgetting to say whether it is the story he asked for must not cost him the story: in doubt, it is
  const { pedida: _, ...esqueceu } = resposta; assert.equal((await pedir(falso(esqueceu).run, { dica: 'a da Neide' })).achou, true, 'esqueceu de dizer se é a pedida'); assert.equal((await pedir(falso({ ...resposta, pedida: false }).run, { dica: 'a da Neide' })).achou, false, 'disse que é outra, e ela não cobre o tema');
  const { run, pedidos } = falso(resposta); await pedir(run, { dica: 'a da Neide' }); assert.match(pedidos[0].entrada, /a da Neide[^#]*"pedida": true, mesmo que não cubra o tema/); const semDica = falso(resposta); await pedir(semDica.run); assert.doesNotMatch(semDica.pedidos[0].entrada, /"pedida"/);
});
test('história que caiu pelo tema não deixa a resposta dela, nem os fatos: o texto recebia duas ordens', async () => {
  const caso = async resto => { const x = achada(fatos(4), { pergunta: true, resposta: 'Custa caro.', provas: { ...PROVAS, resposta: [2] }, palavrasDoTema: ['quintal'], ondeNoTema: { quintal: [] }, ...resto }); return (await depois([usou(x, ...[...fatos(4), fato(20)].map(f => abriu(f.link)))])()).r; };
  const r = await caso({ fatosDeApoio: [fato(20)] }); assert.deepEqual([r.achou, r.resposta, r.pergunta, r.fatos], [false, undefined, true, [fato(20)]]); assert.deepEqual((await caso({})).fatos, []);
});
test('o pedido reparte o tema em assunto e caso, e o assunto não é obrigatório; risco é o que pode machucar', async () => {
  const { run, pedidos } = falso(achada(fatos(4), { palavrasDoTema: ['a', 'b', 'c'], ondeNoTema: { a: [1], b: [2], c: [] } })), r = await pedir(run), { entrada } = pedidos[0]; assert.deepEqual(r.palavrasDoTema, ['a', 'b']); assert.equal(r.achou, true); assert.match(entrada, /assunto e CASO/); assert.match(entrada, /OUTRO ramo/); assert.match(entrada, /pode se machucar/); for (const x of ['no quintal', 'depois das festas', 'se a página conta o que ela fez pra receber']) assert.ok(entrada.includes(x), x);
});
test('palavra do tema cujo fato a página não tem também derruba a história', async () => {
  const falsa = daqui('Ela fazia tudo sozinha no quintal.', 'Ela fazia tudo sozinha no quintal da casa'), pecas = { provas: { queria: [1], obstaculo: [2], fez: [3], fim: [4] }, palavrasDoTema: ['quintal'] }; assert.equal((await lendo(achada([...VERDADES, falsa], { ...pecas, ondeNoTema: { quintal: [5] } }))).achou, false); assert.equal((await lendo(achada([...VERDADES, falsa], { ...pecas, ondeNoTema: { quintal: [5, 1] } }))).achou, true);
});
test('o tema vem antes da graça: as palavras dele são ditas antes das candidatas, e a história parecida se declara', async () => {
  const { run, pedidos } = falso(achada(fatos(4), { parecida: true })), r = await pedir(run), { entrada } = pedidos[0]; assert.equal(r.parecida, true); for (const parecida of [false, undefined, 'sim']) assert.ok(!('parecida' in (await depois([achada(fatos(4), { parecida })])()).r));
  for (const l of entrada.split('\n').filter(x => x.startsWith('{'))) assert.ok(l.startsWith('{"palavrasDoTema"'), l.slice(0, 40)); for (const x of [/"ondeNoTema"/, /"parecida"/, /cobr\p{L}+ o caso/u, /às vezes/]) assert.match(entrada, x); assert.ok(entrada.indexOf('## Primeiro, o tema') < entrada.indexOf('## Que história procurar'));
});
test('peça que perdeu o fato na página também cai', async () => {
  const falsa = daqui('Ela pegou um empréstimo no banco.', 'Ela pegou um empréstimo no banco da cidade'), r = await lendo(achada([falsa, ...VERDADES], { provas: { queria: [1], obstaculo: [2], fez: [4], fim: [5] } })); assert.equal(r.achou, false); assert.equal((await lendo(achada([falsa, ...VERDADES], { provas: { queria: [1, 3], obstaculo: [2], fez: [4], fim: [5] } }))).achou, true); assert.ok(!('n' in r) && !('provas' in r));
});
test('a pesquisa que ficou esperando as páginas na versão de antes, sem "provas", termina do jeito de antes', async () => {
  const r = await provarNasPaginas({ achou: true, historia: HISTORIA, ...GENTE, fatos: VERDADES, motivo: null, chamadas: 1 }, { baixarPagina: paginasFalsas({ [LA]: MATERIA }) }); assert.deepEqual([r.achou, r.fatos.length, r.chamadas], [true, 4, 1]); assert.ok(r.fatos.every(f => !f.semTexto)); assert.equal('provas' in r, false);
});
test('a pesquisa guardada com orientação continua abrindo, com os links dela', () => { const f = { achou: true, historia: HISTORIA, ...GENTE, fatos: fatos(4), orientacao: [fato(20)] }; assert.equal(todosOsFatos(f).length, 5); assert.match(fatosEmTexto(f), /- Fato número 20\./, 'o número dela também tem fonte'); });
test('a apuração guardada com os nomes de antes continua abrindo', () => {
  const velha = { achou: true, historia: HISTORIA, quem: 'uma confeiteira', virada: 'anotou tudo', como: 'o caderno mostrou', fatos: fatos(4) }; assert.equal(historiaEmTexto(velha), `${HISTORIA}\n- Quem: uma confeiteira\n- O que fez: anotou tudo\n- Por que deu nisso, pela página: o caderno mostrou`);
});
test('a linha da tela: sem a frase com número que nenhum fato tem; se não sobra o começo, o que os fatos contam', () => {
  const l = [fato(1, { fato: 'Um inglês plantou uma muda em 1960.' }), fato(2, { fato: 'A garrafa ficava perto da janela.' }), fato(3, { fato: 'Ele tampou a garrafa com uma rolha.' })], f = historia => ({ achou: true, historia, fez: 'tampou a garrafa', fatos: l });
  assert.equal(historiaNaTela(f('Um inglês plantou em 1960. A planta viveu 53 anos sem água.')), 'Um inglês plantou em 1960.'); assert.equal(historiaNaTela(f('Em 53 anos ninguém abriu.')), 'Um inglês plantou uma muda em 1960. Ele tampou a garrafa com uma rolha.'); assert.equal(historiaNaTela(f('Ele tampou.')), 'Ele tampou.');
  for (const vazia of [null, undefined, { achou: false, historia: '', fatos: [] }]) assert.equal(historiaNaTela(vazia), '');
});
test('o resumo pra quem escreve perde o que foi reprovado, e com a página na mão diz só de quem se fala', () => {
  const f = { achou: true, historia: 'Ela vendia bolo. Ele não sabia da dívida.', quem: 'uma confeiteira', fez: 'anotou tudo', responde: 'a dívida chegou sem ele saber', porque: 'o caderno mostrou', fatos: fatos(4), naoDizer: [{ frase: 'Ele não sabia da dívida.', pagina: '' }] };
  assert.equal(historiaEmTexto(f), 'Ela vendia bolo.\n- Quem: uma confeiteira\n- O que fez: anotou tudo\n- Por que deu nisso, pela página: o caderno mostrou'.replace('- Quem', '- Como responde ao tema: a dívida chegou sem ele saber\n- Quem')); assert.equal(historiaEmTexto(f, { comPagina: true }), '- Quem: uma confeiteira\n- O que fez: anotou tudo');
  assert.match(historiaEmTexto({ ...f, naoDizer: [{ frase: 'anotou tudo num caderno novo', sobre: 'tarefa' }] }), /anotou tudo/, 'uma tarefa não é da história');
});

// ---- the real page ----
const LA = fato(1).link, MATERIA = 'O caderno da confeiteira\nEla vendia bolo no balcão até 2019, e quase ninguém entrava. “Eu não sabia o que vendia”, contou ao jornal.\nPassou a anotar cada encomenda num caderno de capa azul. No fim do ano, tinha vendido 300 bolos.\nA irmã, que era contra a ideia, virou sócia em 2021.';
const daqui = (texto, trecho) => ({ fato: texto, trecho, link: LA, pagina: 'Jornal' }), VERDADES = [daqui('Ela vendia no balcão até 2019.', 'ela vendia bolo no balcao ate 2019'), daqui('Ela disse que não sabia o que vendia.', '"Eu não sabia o que vendia", contou ao jornal'), daqui('Ela passou a anotar as encomendas.', 'anotar cada encomenda num caderno de capa azul'), daqui('A irmã virou sócia em 2021.', 'virou sócia em 2021')];
const lendo = async (resposta, textos = { [LA]: MATERIA }) => pedir(falso(resposta).run, { baixarPagina: paginasFalsas(textos) });
test('o trecho que está na página fica com as palavras dela, e o texto da página vem junto, à parte', async () => {
  const r = await lendo(achada(VERDADES)); assert.equal(r.achou, true); assert.deepEqual(r.fatos.map(f => f.trecho), ['Ela vendia bolo no balcão até 2019', 'Eu não sabia o que vendia”, contou ao jornal.', 'anotar cada encomenda num caderno de capa azul.', 'virou sócia em 2021.']); assert.ok(r.fatos.every(f => !('semTexto' in f)));
  assert.deepEqual(r.paginas, { 'jornal.example.com/materia-1': { link: LA, titulo: 'Título de jornal.example.com', texto: MATERIA } });
});
test('o trecho que o resumo reescreveu é trocado pela passagem da página; o que ela não diz de jeito nenhum sai', async () => {
  const r = await lendo(achada([...VERDADES, daqui('No fim do ano ela tinha vendido 300 bolos.', 'Ao final daquele ano, havia vendido 300 bolos anotados'), daqui('Ela pegou um empréstimo no banco.', 'Ela pegou um empréstimo no banco da cidade'), daqui('Foram 500 bolos vendidos no fim do ano.', 'No fim do ano, tinha vendido 500 bolos')]));
  assert.deepEqual(r.fatos.slice(4).map(f => f.trecho), ['No fim do ano, tinha vendido 300 bolos.']);
});
test('sobraram menos de quatro fatos: não há história, sem pagar outra pesquisa; os de apoio ficam, e passam pelo mesmo', async () => {
  const falsos = [daqui('Ela pegou um empréstimo no banco.', 'Ela pegou um empréstimo no banco da cidade')], a = await lendo(achada([...VERDADES.slice(0, 3), ...falsos], { candidatas: ['A.'], fatosDeApoio: [VERDADES[3], ...falsos] })); assert.deepEqual([a.achou, a.motivo, a.fatos.map(f => f.fato), a.candidatas, a.chamadas], [false, 'nao-achou', [VERDADES[3].fato], ['A.'], 1]);
  const resposta = { achou: false, fatosDeApoio: [VERDADES[0], ...falsos] }, b = await pedir(falso(usou(resposta, abriu(LA))).run, { baixarPagina: paginasFalsas({ [LA]: MATERIA }) }); assert.deepEqual(b.fatos.map(f => f.fato), [VERDADES[0].fato]); 
});
test('página em que nenhum de dois ou mais fatos é achado não foi lida (muro de cookies, JavaScript): os fatos ficam, marcados', async () => {
  const MURO = 'Aceite os cookies para continuar lendo. Assine agora e tenha acesso a todo o conteúdo do jornal. '.repeat(8), r = await lendo(achada(VERDADES), { [LA]: MURO }); assert.equal(r.achou, true); assert.equal(r.fatos.length, 4); assert.ok(r.fatos.every(f => f.semTexto)); assert.equal(r.paginas['jornal.example.com/materia-1'].texto, null);
  const outra = 'https://jornal.example.com/materia-9', um = await lendo(achada([...VERDADES, { ...daqui('Ela pegou um empréstimo no banco.', 'Ela pegou um empréstimo no banco da cidade'), link: outra }]), { [LA]: MATERIA, [outra]: MURO }); assert.equal(um.fatos.length, 4, 'um fato só não diz se a página abriu mesmo');
});
test('página que não abriu não prova nem tira nada: o fato fica, marcado', async t => {
  t.mock.method(console, 'error', () => {}); const r = await lendo(achada([...VERDADES.slice(0, 3), fato(2, { trecho: 'palavras de lá' })])); assert.deepEqual(r.fatos.map(f => !!f.semTexto), [false, false, false, true]); assert.equal(r.fatos[3].trecho, 'palavras de lá'); assert.equal(r.paginas['jornal.example.com/materia-2'].texto, null);
});
test('o texto das páginas fica na pasta do carrossel, fora dos fatos, enquanto algum fato precisa dele', async t => {
  const { cs, abrir } = comCarrossel(t), pagina = n => ({ [`jornal.example.com/materia-${n}`]: { link: fato(n).link, titulo: 'T', texto: `Página ${n}` } }), chaves = c => Object.keys(c.paginas(id)).map(k => k.at(-1)); assert.deepEqual(cs.paginas(id), {});
  cs.guardarFatos(id, { ...guardada('A'), fatos: [fato(1)], paginas: { ...pagina(1), ...pagina(9) } }); assert.equal('paginas' in cs.fatos(id), false); assert.deepEqual(chaves(abrir()), ['1']); assert.equal(cs.paginas(id)['jornal.example.com/materia-1'].texto, 'Página 1');
  cs.guardarAntes(id, 'historia', null); cs.guardarFatos(id, { ...guardada('B'), fatos: [fato(2)], paginas: pagina(2) }); assert.deepEqual(chaves(cs), ['1', '2'], 'o Desfazer ainda precisa da primeira'); cs.desfazer(id); assert.ok(cs.paginas(id)['jornal.example.com/materia-1']);
  fs.writeFileSync(cs.pasta(id, 'paginas.json'), '{"a": '); assert.deepEqual(cs.paginas(id), {}); cs.gravarFatos(id, null); assert.equal(fs.existsSync(cs.pasta(id, 'paginas.json')), false);
});

// ---- failures ----
test('fora do formato: pede de novo uma vez; na segunda segue sem história e não lança', async () => {
  for (const ruim of ['não achei', '{"achou": true}', achada(fatos(4), { historia: ' ' })]) {
    const a = await depois([ruim, achada(fatos(4))])(); assert.equal(a.r.achou, true); assert.equal(a.r.chamadas, 2); assert.match(a.pedidos[1].entrada, /^CARROSSEL: APURAR[^]*não pôde ser usada/);
    const b = await depois([ruim])(); assert.deepEqual(b.r, { achou: false, historia: '', fatos: [], motivo: 'sem-busca', chamadas: 2 });
  }
});
test('a busca que não funcionou não é "não achei"', async () => { const { r } = await depois([{ achou: false, semBusca: true }])(); assert.equal(r.motivo, 'sem-busca'); assert.equal(r.achou, false); assert.equal(r.chamadas, 1); });
test('pesquisa que gastou todos os passos segue sem história', async () => {
  const passos = Object.assign(new Error('Reached maximum number of turns (40)'), { code: 'CLAUDE_FAILED', subtype: 'error_max_turns' });
  assert.deepEqual((await depois([passos])()).r, { achou: false, historia: '', fatos: [], motivo: 'sem-busca', chamadas: 1 }); assert.equal((await depois(['nada', passos])()).r.chamadas, 2);
});
test('sem login, limite do plano, agente não instalado e cancelamento lançam como sempre', async () => {
  for (const [texto, frase] of [['Not logged in · Please run /login', /sem login/], ['Claude AI usage limit reached|1790000000', /limite de uso/], ['O Claude Code não está instalado (claude não encontrado no PATH).', /não está instalado/]]) {
    const erro = new Error(texto); for (const antes of [[], ['nada']]) await assert.rejects(pedir(falso(...antes, erro).run), e => e === erro && frase.test(mensagemAmigavel(e.message)));
  }
  const c = new AbortController(), motivo = new Error('Edição cancelada.'); await assert.rejects(pedir(async () => { c.abort(motivo); throw motivo; }, { signal: c.signal }), e => e === motivo);
});
test('demora, serviço fora, resposta vazia e falha qualquer não travam o carrossel: segue sem história', async t => {
  t.mock.method(console, 'error', () => {});
  for (const texto of ['O Claude demorou mais de 600 s.', 'API Error: 529 overloaded', 'O Claude não devolveu um resultado concluído.', 'O Claude saiu com código 1.']) for (const [antes, chamadas] of [[[], 1], [['nada'], 2]]) assert.deepEqual((await depois([...antes, new Error(texto)])()).r, { achou: false, historia: '', fatos: [], motivo: 'sem-busca', chamadas }, texto);
});
test('fechar durante a pesquisa lança, mesmo com a resposta ruim já na mão', async () => {
  const c = new AbortController(), { run } = falso('nada'); await assert.rejects(pedir(async o => { const r = await run(o); c.abort(new Error('A Oficina foi fechada.')); return r; }, { signal: c.signal }));
});
test('pelo programa de verdade, com o Claude falso', async t => {
  const r = await pedir(undefined, { pasta: tmp(t), config: { claude: { command: process.execPath, prefixArgs: [FAKE] } } }); assert.equal(r.achou, true); assert.ok(r.fatos.length >= 4);
});

// ---- kept with the carousel ----
function comCarrossel(t) {
  const dir = tmp(t), store = new FichasStore(dir); store.garantirPastas(); fs.mkdirSync(store.pasta(id));
  const abrir = () => new Carrosseis({ store, marca: new Marca(dir), cerebroDir: store.cerebroDir }), cs = abrir();
  cs.criar(id, { de: 'tema', texto: 'Bolo', objetivo: 'ensinar', chamada: { para: 'seguir', palavra: '' } });
  return { cs, abrir, arquivo: cs.pasta(id, 'apuracao.json') };
}
const guardada = (historia, resto) => ({ achou: true, historia, fatos: fatos(4), motivo: null, chamadas: 1, ...resto });
const NADA = { achou: false, historia: '', fatos: [], motivo: 'nao-achou', chamadas: 1 };

test('fechar depois de apurar e abrir não apura de novo, nem quando não achou nada', async t => {
  for (const resposta of [achada(fatos(4)), { achou: false }]) {
    const { cs, abrir } = comCarrossel(t), { run, pedidos } = falso(resposta), umaVez = async c => c.fatos(id) || c.guardarFatos(id, await pedir(run)); assert.equal(cs.fatos(id), null);
    const antes = await umaVez(cs); assert.deepEqual(await umaVez(abrir()), antes); assert.equal(pedidos.length, 1);
  }
});
test('outra história: a de antes entra na lista das já contadas, sem repetir', t => {
  const { cs } = comCarrossel(t); assert.deepEqual(cs.guardarFatos(id, guardada('A')).anteriores, []); cs.guardarFatos(id, guardada('B')); assert.deepEqual(cs.fatos(id), { ...guardada('B'), anteriores: ['A'] });
  cs.guardarFatos(id, NADA); assert.deepEqual(cs.fatos(id).anteriores, ['A', 'B']); assert.deepEqual(cs.guardarFatos(id, guardada('A')).anteriores, ['B']);
});
test('desfazer devolve os fatos daquele momento, e a história desfeita continua entre as já contadas', t => {
  const { cs, arquivo } = comCarrossel(t); cs.guardarFatos(id, guardada('A')); const antes = cs.fatos(id);
  cs.guardarAntes(id, 'historia', null); cs.guardarFatos(id, guardada('B')); cs.desfazer(id); assert.deepEqual(cs.fatos(id), { ...antes, anteriores: ['B'] });
  cs.guardarAntes(id, 'historia', null); fs.rmSync(arquivo); cs.desfazer(id); assert.deepEqual(cs.fatos(id), { ...antes, anteriores: ['B'] }, 'mesmo que o arquivo tenha sumido');
});
test('desfazer num carrossel que não tinha fatos volta a não ter, também com o "antes" da 0.8.0', t => {
  const { cs, arquivo } = comCarrossel(t);
  for (const velho of [false, true]) {
    cs.guardarAntes(id, 'visual', null); if (velho) { const a = cs.pasta(id, 'antes.json'), { apuracao, ...resto } = JSON.parse(fs.readFileSync(a, 'utf8')); fs.writeFileSync(a, JSON.stringify(resto)); }
    cs.guardarFatos(id, guardada('A')); cs.desfazer(id); assert.equal(cs.fatos(id), null); assert.deepEqual(cs.historiasContadas(id), ['A']);
  }
  fs.rmSync(arquivo); cs.guardarAntes(id, 'pedido', null); cs.desfazer(id); assert.equal(cs.fatos(id), null); assert.equal(fs.existsSync(arquivo), false);
});
test('arquivo de fatos quebrado vale como nenhum e não derruba o carrossel', t => {
  const { cs, arquivo } = comCarrossel(t);
  for (const lixo of ['', '{"achou": true, "fatos": [', 'null', '[]', '"x"', '{}', '{"achou": true, "historia": "A", "fatos": "x"}']) {
    fs.writeFileSync(arquivo, lixo); assert.equal(cs.fatos(id), null, lixo); cs.guardarAntes(id, 'pedido', null); cs.desfazer(id); assert.ok(cs.ler(id)); assert.ok(cs.resumo(id));
    fs.writeFileSync(arquivo, lixo); assert.deepEqual(cs.guardarFatos(id, guardada('A')).anteriores, []); assert.equal(cs.fatos(id).historia, 'A');
  }
});
test('carrossel que não existe: null ao ler os fatos, frase clara ao guardar', t => { const { cs } = comCarrossel(t); assert.equal(cs.fatos('nada'), null); assert.equal(cs.fatos('../x'), null); assert.throws(() => cs.guardarFatos('nada', guardada('A')), /não existe mais/); });

// ---- S13: who the real person is, from when, and what the page sells ----
test('o pedido compara o método com quem conta, e a tarefa que nasce daqui não tem risco nem data', async () => {
  const { run, pedidos } = falso(achada(fatos(4))); await pedir(run); const { entrada } = pedidos[0], gesto = /## O gesto\n([^#]*)/.exec(entrada)[1];
  assert.match(entrada, /MÉTODO[^\n]*recomendaria isso a um cliente\?/); assert.match(gesto, /ao pé da letra, com qualquer comida, planta, criança ou convidado\?/); assert.match(gesto, /sem data comemorativa/); assert.doesNotMatch(gesto, /muda de lugar|congela/); for (const l of entrada.split('\n').filter(x => x.startsWith('{'))) assert.match(l, /"vende": null/); assert.match(entrada, /"ano": null/);
});
test('o ano da matéria só fica quando uma página aberta, ou o endereço, o diz como número inteiro; senão, null', async () => {
  const provas = { queria: [1], obstaculo: [2], fez: [3], fim: [4] }, ver = async (ano, texto = `${MATERIA}\nPublicado em 12/03/2015.`) => (await pedir(falso(achada(VERDADES, { provas, ano })).run, { baixarPagina: paginasFalsas(texto ? { [LA]: texto } : {}) })).ano;
  assert.equal(await ver(2015), 2015); assert.equal(await ver('2015'), 2015); assert.equal(await ver(2003), undefined); assert.equal(await ver(2015, null), undefined, 'nenhuma abriu'); assert.equal(await ver(2015, `${MATERIA}\nCódigo 8820150.`), undefined, 'pedaço de outro número'); for (const x of [null, undefined, 'antiga', 15, {}]) assert.equal(await ver(x), undefined);
  const comFechada = achada([...VERDADES, fato(30)], { provas, ano: 2003 }); assert.equal((await pedir(falso(comFechada).run, { baixarPagina: paginasFalsas({ [LA]: MATERIA }) })).ano, undefined, 'a página fechada não prova o ano');
  const noEndereco = fatos(4).map(f => ({ ...f, link: 'https://jornal.example.com/23-08-2011/materia' })); assert.equal((await pedir(falso(achada(noEndereco, { ano: 2011 })).run)).ano, 2011);
});
test('o que a página vende fica guardado, com história ou só com os fatos que ajudam; o de uma história que caiu, não', async () => {
  const ver = async resto => (await pedir(falso(usou({ ...achada(fatos(4)), ...resto }, ...[...fatos(4), fato(20)].map(f => abriu(f.link)))).run)).vende;
  assert.equal(await ver({ vende: ' Whole30 ' }), 'Whole30'); for (const vende of [null, undefined, '', 'nenhum', 'null', 'Não vende nada', 'não vende', 'A página não vende nada.', 7]) assert.equal(await ver({ vende }), undefined, String(vende)); assert.equal(await ver({ vende: 'Whole30', achou: false, fatosDeApoio: [fato(20)] }), 'Whole30'); assert.equal(await ver({ vende: 'Whole30', fim: '', fatosDeApoio: [fato(20)] }), undefined);
});
test('a gente da história, pra tela: o nome que uma página aberta traz, sem o resto, e o ano; sem história, nada; apuração antiga abre', () => {
  const f = { achou: true, historia: HISTORIA, fatos: fatos(4) }, paginas = texto => ({ 'jornal.example.com/materia-1': { link: LA, titulo: '', texto }, 'jornal.example.com/outra-historia': { link: 'https://jornal.example.com/outra-historia', titulo: '', texto: 'Joana Prado saiu.' } }), genteDe = (x, texto = 'A atriz FERNANDA SOUZA contou. Neide riu. Era uma médica de Salvador.') => genteDaHistoria(x, paginas(texto)); assert.deepEqual(genteDe({ ...f, quem: 'Fernanda Souza, atriz, em 2015.', ano: 2015 }), { nome: 'Fernanda Souza', ano: 2015 }); assert.deepEqual(genteDe({ ...f, quem: 'uma médica de Salvador que esperou meses' }), { nome: 'uma médica de Salvador', ano: null }); assert.deepEqual(genteDe({ ...f, quem: 'Neide.' }), { nome: 'Neide', ano: null });
  for (const quem of ['Joana Prado', 'Fernanda Lima', 'Neid']) assert.deepEqual(genteDe({ ...f, quem }), { nome: null, ano: null }, `${quem}: nenhuma página destes fatos diz`); assert.deepEqual(genteDe({ ...f, quem: 'Neide' }, null), { nome: null, ano: null }, 'não abriu'); assert.deepEqual(genteDaHistoria({ ...f, quem: 'Neide' }), { nome: null, ano: null });
  assert.deepEqual(genteDaHistoria(f), { nome: null, ano: null }, 'guardada antes de haver "quem"'); for (const x of [null, undefined, { achou: false, fatos: fatos(2), quem: 'Ana', ano: 2015 }]) assert.equal(genteDaHistoria(x), null);
});
