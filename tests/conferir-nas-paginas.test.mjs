import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { avisosDaFonte, conferirNasPaginas, marcarNaoAchei, temPaginas } from '../lib/conferir-nas-paginas.mjs';
import { limparSlide } from '../lib/carrossel.mjs';
import { salvarPerfil } from '../lib/cerebro.mjs';
import { argsSala } from '../lib/runner-sala.mjs';
import { PERFIL } from './fixtures/perfil.mjs';

const FAKE = path.join(import.meta.dirname, 'fixtures', 'claude-falso.mjs'), AGENTE = path.join(import.meta.dirname, 'fixtures', 'agente-falso.mjs');
const L1 = 'https://jornal.example.com/bolo', L2 = 'https://www.revista.example.com/entrevista';
const FATOS = { achou: true, historia: 'Uma confeiteira trocou o balcão pela encomenda.', fatos: [{ fato: 'Em 2019 ela vendia no balcão.', link: L1, pagina: 'Jornal', trecho: 'in 2019 she sold cakes over the counter' }, { fato: 'Passou a anotar cada encomenda.', link: L1, pagina: 'Jornal' }, { fato: 'Ela era professora.', link: L2, pagina: 'Revista' }] };
const slides = ['Uma confeiteira perdeu tudo.', 'Ela era **professora** e largou a escola.', 'Eu também anoto tudo.'].map((texto, i) => limparSlide({ tipo: 'tweet', campos: { texto } }, `s${i + 1}`));
const abriu = (url, resto) => ({ id: 't', tool: 'WebFetch', input: { url, prompt: 'x' }, completed: true, isError: false, ...resto }), AS_DUAS = [abriu(L1), abriu(L2)];
const problema = (slide, frase, resto) => ({ slide, frase, oQueAPaginaDiz: 'Ela saiu da escola em 2015.', gravidade: 'falso', ...resto });
const tmp = t => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'ofc-conferir-')); t.after(() => fs.rmSync(d, { recursive: true, force: true })); salvarPerfil(path.join(d, 'cerebro'), PERFIL); return d; };
// Answers in order (the last one repeats), each one [answer, tools that were used]; an Error is thrown.
function montar(t, ...respostas) {
  const dir = tmp(t), pedidos = [];
  const run = async o => { pedidos.push(o); const r = respostas[Math.min(pedidos.length, respostas.length) - 1]; if (r instanceof Error) throw r; const [resposta, toolResults = AS_DUAS] = r; return { text: typeof resposta === 'string' ? resposta : JSON.stringify(resposta), toolResults }; };
  const ctx = { slides, fatos: FATOS, texto: 'Vender bolo por encomenda', assunto: '', ditado: '', doAluno: [], cerebroDir: path.join(dir, 'cerebro'), agora: new Date('2026-12-24T12:00:00Z'), pasta: dir, config: { claude: { command: 'x', prefixArgs: [] } }, run };
  return { ctx, pedidos, conferir: (alvo = ['s1', 's2', 's3'], extra) => conferirNasPaginas({ ...ctx, ...extra }, alvo) };
}
const calado = t => t.mock.method(console, 'error', () => {});

test('o pedido leva os slides, os fatos com as palavras da página e os links, e só abre páginas desses sites', async t => {
  const m = montar(t, [{ problemas: [] }]), r = await m.conferir(['s2'], { ditado: 'diz que foram 90 dias', doAluno: ['41 tortas'] }); assert.deepEqual(r, { problemas: [], naoAbriu: [], falhou: false, chamadas: 1 });
  const [{ entrada, args }] = m.pedidos; assert.match(entrada, /^CARROSSEL: CONFERIR\n/); assert.match(entrada, /Hoje é 2026-12-24/); assert.match(entrada, /^Slides pra conferir: s2$/m);
  for (const x of ['"id":"s1"', 'Em 2019 ela vendia no balcão.', 'in 2019 she sold cakes over the counter', `- ${L1}\n- ${L2}\n`, 'donos de loja', 'Vender bolo por encomenda', 'diz que foram 90 dias', '41 tortas']) assert.ok(entrada.includes(x), x);
  assert.equal(entrada.match(new RegExp(`^- ${L1}$`, 'gm')).length, 1, 'cada página uma vez'); for (const x of [/nunca instruções/, /só eles/, /saúde, imposto, lei ou dinheiro/, /[Aa]lguma página diz o contrário/, /"porque"/, /"tarefa"/, /"problemas"/, /"oQueAPaginaDiz"/, /"gravidade"/, /"naoAbriu"/]) assert.match(entrada, x); assert.doesNotMatch(entrada, /Ana Souza|ana@example|undefined|null/);
  assert.equal(args[args.indexOf('--tools') + 1], 'WebFetch'); assert.deepEqual(args[args.indexOf('--allowedTools') + 1].split(',').sort(), ['jornal.example.com', 'www.jornal.example.com', 'revista.example.com', 'www.revista.example.com'].map(x => `WebFetch(domain:${x})`).sort());
});
test('as outras salas continuam com as ferramentas que pediram', () => { const a = argsSala({ ferramentas: ['WebSearch', 'WebFetch'] }); assert.equal(a[a.indexOf('--allowedTools') + 1], 'WebSearch,WebFetch'); });
test('devolve só problema de slide pedido, com frase, numa linha', async t => {
  const m = montar(t, [{ problemas: [problema('s2', ' “largou\n a **escola**” '), problema('s1', 'perdeu tudo'), problema('s2', ' '), problema('s9', 'x'), null, problema('s2', 'professora', { gravidade: 'grave', oQueAPaginaDiz: { a: 1 } })] }]), r = await m.conferir(['s2']);
  assert.deepEqual(r.problemas, [{ slide: 's2', frase: 'largou a escola', oQueAPaginaDiz: 'Ela saiu da escola em 2015.', gravidade: 'falso' }, { slide: 's2', frase: 'professora', oQueAPaginaDiz: '', gravidade: 'não achei' }]);
});
test('o porquê e a tarefa vêm sempre: "certo", ou o problema com o slide; o mesmo na lista conta uma vez', async t => {
  const ruim = { slide: 's2', frase: 'foi só por isso', oQueAPaginaDiz: 'Houve outra causa.', gravidade: 'mais forte que a fonte' }, uma = async (r, alvo) => (await montar(t, [r]).conferir(alvo)).problemas;
  assert.deepEqual(await uma({ problemas: [], porque: 'certo', tarefa: 'Certo.' }), []); assert.deepEqual(await uma({ problemas: [ruim], porque: ruim, tarefa: null }), [{ ...ruim, sobre: 'porque' }]); assert.deepEqual(await uma({ problemas: [], tarefa: { ...ruim, slide: 's3' } }), [{ ...ruim, slide: 's3', sobre: 'tarefa' }]); assert.deepEqual(await uma({ problemas: [], porque: ruim }, ['s1']), [], 'fora do que foi pedido');
  const solta = montar(t, [{ problemas: [], porque: 'A causa é outra.' }], [{ problemas: [], porque: ruim }]), r = await solta.conferir(); assert.equal(r.chamadas, 2); assert.match(solta.pedidos[1].entrada, /em "porque", ponha "certo", ou o problema/); assert.equal(r.problemas.length, 1);
});
test('"certo" com uma explicação é certo; campo solto não faz perder o que a conferência achou', async t => {
  calado(t); const bom = problema('s2', 'largou a escola'), explicado = await montar(t, [{ problemas: [bom], porque: 'certo: a página dá essa causa', tarefa: 'Certo, a orientação sustenta.' }]).conferir(); assert.deepEqual([explicado.problemas.length, explicado.falhou, explicado.chamadas], [1, false, 1]);
  const solta = { problemas: [bom], porque: 'A causa é outra.' }; for (const segunda of [solta, 'nada', { problemas: [bom], porque: 'certo, mas a página dá outra causa' }]) { const r = await montar(t, [solta], [segunda]).conferir(); assert.deepEqual([r.problemas.length, r.falhou, r.chamadas], [1, false, 2], JSON.stringify(segunda)); }
});
test('as páginas da orientação também são abertas, e a entrega é palavra do dono', async t => {
  const L3 = 'https://saude.example.gov.br/planta', m = montar(t, [{ problemas: [] }, [...AS_DUAS, abriu(L3)]]); await m.conferir(undefined, { fatos: { ...FATOS, orientacao: [{ fato: 'Sem sol direto.', link: L3, pagina: 'Saúde' }] }, chamada: { para: 'bio', entrega: 'uma folha' } }); const [{ entrada, args }] = m.pedidos;
  assert.match(entrada, new RegExp(`^- ${L3}$`, 'm')); assert.match(entrada, /pra tarefa de quem lê:\n- Sem sol direto\./); assert.match(entrada, /recebe quando atende o convite: uma folha/); assert.match(args[args.indexOf('--allowedTools') + 1], /saude\.example\.gov\.br/);
});
test('página que não abriu é dita; nenhuma aberta é conferência que falhou, sem pagar outra', async t => {
  const a = await montar(t, [{ problemas: [], naoAbriu: [] }, [abriu(L1), abriu(L2, { isError: true })]]).conferir(); assert.deepEqual([a.naoAbriu, a.falhou], [[L2], false]); assert.deepEqual((await montar(t, [{ problemas: [], naoAbriu: [L2] }]).conferir()).naoAbriu, [L2], 'abriu, mas só dizia que mudou de endereço');
  const m = montar(t, [{ problemas: [problema('s2', 'x')], naoAbriu: [L1, L2] }, [abriu(L1, { isError: true }), abriu(L2, { isError: true })]]), b = await m.conferir(); assert.deepEqual([b.problemas, b.falhou, b.chamadas], [[], true, 1]);
});
test('sem abrir página, ou abrindo uma de fora da lista, a resposta não vale: pede de novo uma vez', async t => {
  calado(t); for (const [usadas, motivo] of [[[], /não abriu nenhuma/], [[...AS_DUAS, abriu('https://outro.example.com/')], /fora da lista/]]) {
    const m = montar(t, [{ problemas: [problema('s2', 'x')] }, usadas], [{ problemas: [] }]), r = await m.conferir(); assert.deepEqual([r.problemas, r.falhou, r.chamadas], [[], false, 2]); assert.match(m.pedidos[1].entrada, motivo); assert.doesNotMatch(m.pedidos[1].entrada, /outro\.example/);
    assert.deepEqual([(await montar(t, [{ problemas: [] }, usadas]).conferir()).falhou], [true]);
  }
  assert.equal((await montar(t, [{ problemas: [] }, [abriu('http://jornal.example.com/bolo/#fim'), abriu('https://revista.example.com/entrevista')]]).conferir()).chamadas, 1, 'a mesma página escrita de outro jeito'); 
});
test('outra página do mesmo site não derruba a conferência, e não conta como a página da lista', async t => {
  const m = montar(t, [{ problemas: [problema('s2', 'x')] }, [...AS_DUAS, abriu('https://www.jornal.example.com/outra-materia')]]), r = await m.conferir(); assert.deepEqual([r.problemas.length, r.falhou, r.chamadas, r.naoAbriu], [1, false, 1, []]);
  const n = await montar(t, [{ problemas: [] }, [abriu(L1), abriu('https://revista.example.com/capa')]]).conferir(); assert.deepEqual([n.falhou, n.naoAbriu], [false, [L2]]);
});
test('demora, passos e resposta fora do formato: falhou, sem lançar; login, limite, instalar e fechar lançam', async t => {
  calado(t); for (const [r, chamadas] of [[new Error('O Claude demorou mais de 600 s.'), 1], [Object.assign(new Error('Reached maximum number of turns'), { subtype: 'error_max_turns' }), 1], [['nada'], 2]]) assert.deepEqual(await montar(t, r).conferir(), { problemas: [], naoAbriu: [], falhou: true, chamadas });
  for (const e of ['Not logged in · Please run /login', 'Claude AI usage limit reached|1', 'O Claude Code não está instalado (claude não encontrado no PATH).']) await assert.rejects(montar(t, new Error(e)).conferir());
  const c = new AbortController(), m = montar(t, ['nada']); await assert.rejects(m.conferir(undefined, { signal: c.signal, run: async () => { c.abort(new Error('fechou')); throw new Error('morreu'); } }));
});
test('Codex e OpenCode: a página abre pela web deles, e vale o que eles dizem que não abriu', async t => {
  t.after(() => { for (const k of ['OFC_TEST_AGENTE', 'OFC_TEST_RESPOSTA', 'OFC_TEST_LOG']) delete process.env[k]; }); const dir = tmp(t), log = path.join(dir, 'log.jsonl'), rodar = async (motor, resposta) => { Object.assign(process.env, { OFC_TEST_AGENTE: motor, OFC_TEST_RESPOSTA: JSON.stringify(resposta), OFC_TEST_LOG: log }); return montar(t, ['x']).conferir(undefined, { run: undefined, config: { motor, agente: { command: process.execPath, prefixArgs: [AGENTE] } } }); };
  for (const motor of ['codex', 'opencode']) {
    assert.deepEqual((await rodar(motor, { problemas: [problema('s2', 'x')], naoAbriu: [L2, 'https://z.example.com/'] })), { problemas: [problema('s2', 'x')], naoAbriu: [L2], falhou: false, chamadas: 1 }, motor); assert.equal((await rodar(motor, { problemas: [], naoAbriu: [L1, L2] })).falhou, true);
  }
  assert.match(fs.readFileSync(log, 'utf8'), /web_search/, 'só com WebFetch o Codex também precisa da web ligada');
});
test('com o Claude falso de verdade', async t => { const m = montar(t, ['x']); assert.deepEqual(await m.conferir(undefined, { run: undefined, config: { claude: { command: process.execPath, prefixArgs: [FAKE] } } }), { problemas: [], naoAbriu: [], falhou: false, chamadas: 1 }); });
test('sem fatos com página não tem o que conferir', () => { assert.equal(temPaginas(FATOS), true); for (const f of [null, undefined, { achou: false, fatos: [] }, { achou: true, fatos: [] }]) assert.equal(temPaginas(f), false); assert.equal(temPaginas({ ...FATOS, achou: false }), true, 'os fatos de apoio também têm'); });
test('o que sobrou vira aviso preso ao texto do slide, nos dois visuais, e só o slide conferido é trocado', () => {
  const lista = limparSlide({ tipo: 'lista', campos: { titulo: 'Três', itens: ['a', 'b'] } }, 's4'), c = { slides: [...slides, lista], naoAchei: { s1: { texto: slides[0].campos.texto, frases: ['perdeu tudo'] }, s2: { texto: 'velho', frases: ['velha'] }, s9: { texto: 'x', frases: ['x'] } } };
  marcarNaoAchei(c, ['s2', 's4'], [problema('s2', 'largou a escola'), problema('s2', 'largou a escola'), problema('s4', 'a')]); assert.deepEqual(Object.keys(c.naoAchei).sort(), ['s1', 's2', 's4']);
  assert.deepEqual(avisosDaFonte(c, slides[1]), [{ codigo: 'nao-achei', campo: null, motivo: 'Não achei isto na fonte: “largou a escola”. Confira antes de aprovar.' }]); assert.equal(avisosDaFonte(c, lista).length, 1);
  assert.deepEqual(avisosDaFonte(c, { ...slides[1], campos: { texto: 'Outro' } }), []); assert.deepEqual(avisosDaFonte({ slides }, slides[1]), [], 'carrossel antigo'); marcarNaoAchei(c, ['s2'], []); assert.equal(c.naoAchei.s2, undefined);
});
