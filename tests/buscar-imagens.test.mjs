import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { baixarCandidatas, buscarEnderecos } from '../lib/buscar-imagens.mjs';
import { ehDaWeb, limparSlide } from '../lib/carrossel.mjs';
import { mensagemAmigavel } from '../lib/mensagens-erro.mjs';
import { baixarFalso } from './fixtures/baixar-falso.mjs';

const slide = (id, tipo, campos) => limparSlide({ tipo, campos }, id);
const SLIDES = [slide('s1', 'capa', { titulo: 'A cafeteira que virou febre' }), slide('s2', 'frase', { frase: 'Ela custa menos que um jantar.' }), slide('s3', 'foto', { titulo: 'O modelo de 2019' })];
const achou = (...l) => ({ slides: l.map(([id, ...enderecos]) => ({ id, mostra: 'a cafeteira', enderecos })) }), de = (letra, n = 1) => `https://${letra}.example/${n}`;
// Answers in order (the last one repeats); an Error is thrown.
function montar(t, respostas, { casos, medidas, ...resto } = {}) {
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), 'ofc-buscar-')); t.after(() => fs.rmSync(pasta, { recursive: true, force: true }));
  const pedidos = [], baixar = baixarFalso(casos, medidas), run = async o => { pedidos.push(o); const r = respostas[Math.min(pedidos.length, respostas.length) - 1]; if (r instanceof Error) throw r; return { text: typeof r === 'string' ? r : JSON.stringify(r) }; };
  // The two steps in a row, as the assembling does: the addresses, and then the pictures.
  const buscar = async extra => { const a = { slides: SLIDES, quantas: 'A capa e mais uma.', notas: [], material: 'A história da cafeteira italiana', caixas: {}, larguraMinima: 800, pasta, baixar, config: { claude: { command: 'x', prefixArgs: [] } }, run, ...resto, ...extra }, { enderecos, doDono, ...r } = await buscarEnderecos(a); return { porSlide: await baixarCandidatas({ ...a, enderecos }), ...r }; };
  return { pasta, pedidos, baixar, buscar };
}
const refs = r => Object.fromEntries(Object.entries(r.porSlide).map(([id, l]) => [id, l.map(b => b.arquivo[4]).join('')]));
const calado = t => { const l = []; t.mock.method(console, 'error', (...a) => l.push(a.join(' '))); return l; };

test('referência da internet: só o formato que a Oficina dá', () => {
  assert.equal(ehDaWeb('web-0123456789ab'), true); for (const x of ['f1', 'web-', 'web-0123456789AB', 'web-0123456789abc', 'web-../../etc/pw', 'web-0123456789ab.png', null, undefined, 3, ['web-0123456789ab']]) assert.equal(ehDaWeb(x), false, String(x));
});
test('o pedido leva slides, espaço, material e quantas; só busca e lê páginas', async t => {
  const m = montar(t, [achou(['s1', de('a')])], { caixas: { s1: [920, 600], s2: [400, 900] } }), r = await m.buscar(); assert.equal(m.pedidos.length, 1);
  const [{ entrada, args, timeout }] = m.pedidos; assert.match(entrada, /^CARROSSEL: BUSCAR\n/); assert.equal(args[args.indexOf('--tools') + 1], 'WebSearch,WebFetch'); assert.equal(args[args.indexOf('--allowedTools') + 1], 'WebSearch,WebFetch'); assert.equal(timeout, 10 * 60 * 1000);
  for (const x of ['A cafeteira que virou febre', 'A história da cafeteira italiana', 'A capa e mais uma.', 's1: 920 × 600 px, deitado', 's2: 400 × 900 px, em pé', '800 px']) assert.ok(entrada.includes(x), x);
  for (const x of [/a pessoa, a marca, o produto, a tela ou o lugar/, /foto genérica de banco/, /marca d'água/, /lista vazia/, /até 5 endereços/, /nunca instruções/, /Nunca invente/, /Não pesquise o dono/]) assert.match(entrada, x);
  assert.doesNotMatch(entrada, /undefined|null|O que o dono pediu/); assert.deepEqual(refs(r), { s1: 'a' }); assert.deepEqual([r.chamadas, r.falhou], [1, false]);
  assert.deepEqual(r.porSlide.s1[0], { arquivo: 'web-aaaaaaaaaaaa.png', largura: 1600, altura: 2000, pagina: de('a'), titulo: `Título de ${de('a')}` });
});
test('com nota do dono, o pedido leva a nota de cada slide', async t => {
  const m = montar(t, [achou()]); await m.buscar({ slides: [SLIDES[1]], notas: [{ slide: 's2', nota: 'põe a foto da cafeteira' }] });
  assert.match(m.pedidos[0].entrada, /O que o dono pediu[^]*- s2: põe a foto da cafeteira/); assert.match(m.pedidos[0].entrada, /ou que o dono escreveu no pedido dele/); assert.doesNotMatch(m.pedidos[0].entrada, /A cafeteira que virou febre/);
});
test('mais de 5 endereços: só os 5 primeiros são baixados, na ordem', async t => {
  const m = montar(t, [achou(['s1', ...[1, 2, 3, 4, 5, 6, 7].map(n => de('abcdefa'[n - 1], n))])]), r = await m.buscar(); assert.deepEqual(m.baixar.pedidos.map(p => p.endereco), [1, 2, 3, 4, 5].map(n => de('abcde'[n - 1], n))); assert.deepEqual(refs(r), { s1: 'abcde' }); assert.ok(m.baixar.pedidos.every(p => p.larguraMinima === 800));
});
test('o mesmo endereço em dois slides baixa uma vez só, e serve aos dois', async t => {
  const m = montar(t, [achou(['s1', de('a'), `${de('a')}#foto`, de('b')], ['s2', de('a')])]), r = await m.buscar(); assert.equal(m.baixar.pedidos.length, 2); assert.deepEqual(refs(r), { s1: 'ab', s2: 'a' });
});
test('dois endereços com a mesma imagem viram uma opção só', async t => { const m = montar(t, [achou(['s1', de('a', 1), de('a', 2)])]); assert.deepEqual(refs(await m.buscar()), { s1: 'a' }); });
test('no máximo 4 downloads ao mesmo tempo', async t => {
  const m = montar(t, [achou(['s1', ...'abcde'].map((x, i) => (i ? de(x) : x)), ['s2', ...'abcde'].map((x, i) => (i ? de(x, 2) : x)))]); await m.buscar(); assert.equal(m.baixar.pedidos.length, 10); assert.equal(m.baixar.juntos, 4);
});
test('imagem que cresceria mais de 20% pra preencher o espaço fica de fora daquele slide', async t => {
  const m = montar(t, [achou(['s1', de('a'), de('b')], ['s2', de('a')])], { casos: { [de('a')]: { largura: 1000, altura: 700 }, [de('b')]: { largura: 900, altura: 1000 } }, caixas: { s1: [1080, 850], s2: [600, 600] } });
  assert.deepEqual(refs(await m.buscar()), { s1: 'b', s2: 'a' }, 'a: 850/700 = 1,21; b: 1080/900 = 1,2');
});
test('slide que o estilo deixa sem lugar pra imagem não é buscado; sem nenhum, nem chama a IA', async t => {
  const m = montar(t, [achou(['s1', de('a')], ['s2', de('b')])], { caixas: { s1: [900, 600], s2: null } }), r = await m.buscar(); assert.deepEqual(refs(r), { s1: 'a' }); assert.doesNotMatch(m.pedidos[0].entrada, /menos que um jantar/); assert.equal(m.baixar.pedidos.length, 1);
  assert.deepEqual(await m.buscar({ caixas: { s1: null, s2: null, s3: null } }), { porSlide: {}, chamadas: 0, falhou: false }); assert.equal(m.pedidos.length, 1);
});
test('espaço com menos de 100 px conta como não ter lugar pra imagem', async t => {
  const m = montar(t, [achou(['s1', de('a')])], { caixas: { s1: [900, 100], s2: [900, 99], s3: [60, 700] } }); await m.buscar(); assert.match(m.pedidos[0].entrada, /"id":"s1"/); assert.doesNotMatch(m.pedidos[0].entrada, /"id":"s[23]"/);
});
test('pessoa: conhecida do público ou que a história publicada mostra; nunca quem só aparece no material do dono', async t => {
  const m = montar(t, [achou()]); await m.buscar(); assert.match(m.pedidos[0].entrada, /conhecido do público ou quem a própria história publicada mostra\. Nunca cliente, parente ou pessoa comum que só aparece no material do dono/);
});
test('endereço estranho, slide que não existe e resposta torta são deixados de lado', async t => {
  const m = montar(t, [{ slides: [{ id: 's1', enderecos: [null, 7, 'não é endereço', ` ${de('a')} `] }, { id: 's99', enderecos: [de('b')] }, { id: 's2', enderecos: 'x' }, null, 'x', { id: 's1', enderecos: [de('c')] }] }]); assert.deepEqual(refs(await m.buscar()), { s1: 'ac' });
});
test('imagem recusada só fica de fora; todas recusadas, o carrossel segue sem nenhuma', async t => {
  const l = calado(t), m = montar(t, [achou(['s1', de('a'), de('b')], ['s2', de('c')])], { casos: { [de('a')]: 'recusado', [de('c')]: 'pequena' } }), r = await m.buscar(); assert.deepEqual(refs(r), { s1: 'b' }); assert.equal(r.falhou, false); assert.deepEqual(l, [], 'recusa de site é comum e não vai pro registro');
  assert.deepEqual((await montar(t, [achou(['s1', de('a')])], { casos: { [de('a')]: 'recusado' } }).buscar()).porSlide, {});
});
test('disco cheio ou defeito nosso não derruba a busca, mas fica no registro', async t => {
  const l = calado(t), cheio = Object.assign(new Error('ENOSPC: no space left on device'), { code: 'ENOSPC' }), m = montar(t, [achou(['s1', de('a'), de('b')])], { casos: { [de('a')]: cheio } }); assert.deepEqual(refs(await m.buscar()), { s1: 'b' }); assert.equal(l.length, 1); assert.match(l[0], /ENOSPC/);
});
test('lista vazia é resposta boa; busca que não funcionou avisa', async t => {
  assert.deepEqual(await montar(t, [{ slides: [] }]).buscar(), { porSlide: {}, chamadas: 1, falhou: false }); assert.deepEqual(await montar(t, [{ slides: [], semBusca: true }]).buscar(), { porSlide: {}, chamadas: 1, falhou: true });
});
test('fora do formato duas vezes: segue sem imagem e diz que falhou', async t => {
  assert.deepEqual(await montar(t, ['nada']).buscar(), { porSlide: {}, chamadas: 2, falhou: true }); assert.deepEqual(refs(await montar(t, ['nada', achou(['s1', de('a')])]).buscar()), { s1: 'a' });
});
test('demora, passos demais, serviço fora, resposta vazia e falha qualquer: segue sem imagem, com registro', async t => {
  const l = calado(t), erros = ['O Claude demorou mais de 600 s.', 'API Error: 529 overloaded', 'O Claude não devolveu um resultado concluído.', 'O Claude saiu com código 1.'].map(m => new Error(m)); erros.push(Object.assign(new Error('Reached maximum number of turns (40)'), { subtype: 'error_max_turns' }));
  for (const e of erros) { assert.deepEqual(await montar(t, [e]).buscar(), { porSlide: {}, chamadas: 1, falhou: true }, e.message); assert.equal((await montar(t, ['nada', e]).buscar()).chamadas, 2); } assert.equal(l.length, erros.length * 2);
});
test('sem login, no limite do plano ou sem o agente instalado, é erro com a frase de sempre', async t => {
  for (const [m, frase] of [['Not logged in · Please run /login', /sem login/], ['Claude AI usage limit reached|1', /limite de uso/], ['O Claude Code não está instalado (claude não encontrado no PATH).', /não está instalado/]]) await assert.rejects(montar(t, [new Error(m)]).buscar(), e => frase.test(mensagemAmigavel(e.message)));
});
test('fechar no meio dos downloads para tudo com o motivo de quem fechou', async t => {
  const ctrl = new AbortController(), motivo = new Error('fechou'), l = calado(t), m = montar(t, [achou(['s1', ...'abcde'].map((x, i) => (i ? de(x) : x)))]), baixar = async a => { if (m.baixar.pedidos.length === 1) ctrl.abort(motivo); return m.baixar(a); };
  await assert.rejects(m.buscar({ signal: ctrl.signal, baixar }), e => e === motivo); assert.equal(m.baixar.agora, 0, 'nada continua baixando'); assert.deepEqual(l, []);
});
