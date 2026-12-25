// The angles: the closed list, what a ficha or an idea (new or from before) has, and the call that writes several scripts at once.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ANGULOS, QUANTOS_ANGULOS, nomeDoAngulo, roteirosDe, textoDosAngulos } from '../lib/angulos.mjs';
import { escreverAngulos, escreverRoteiro, rodarRoteiro, roteiroEmTexto } from '../lib/runner-roteiro.mjs';

const config = { claude: { command: 'x', prefixArgs: [] } };
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'ofc-ang-'));
const R = { titulo: 'Velho', gancho: 'Gancho velho', desenvolvimento: ['bloco velho'], cta: 'C', duracaoSegundos: 5 };
const novo = (angulo, gancho = `Abre ${angulo}`) => ({ angulo, titulo: `T ${angulo}`, gancho, desenvolvimento: [`bloco ${angulo}`], cta: 'c' });
// Answers in order (the last one repeats) and keeps every request.
function claude(...respostas) {
  const pedidos = [];
  const run = async ({ entrada }) => { pedidos.push(entrada); const r = respostas[Math.min(pedidos.length, respostas.length) - 1]; return { text: typeof r === 'string' ? r : JSON.stringify(r) }; };
  return { pedidos, chamar: extra => escreverAngulos({ tema: 'Cobrar sem medo', cerebroDir: tmp(), pastaTrabalho: tmp(), config, run, ...extra }) };
}
const chaves = r => r.map(x => x.angulo);
const TRES = { roteiros: [novo('historia'), novo('passos'), novo('contraria')] };

test('a lista é fechada, com o nome e o pra quê que a tela mostra', () => {
  assert.ok(Object.isFrozen(ANGULOS)); assert.equal(QUANTOS_ANGULOS, 3);
  assert.deepEqual(Object.entries(ANGULOS).map(([k, a]) => [k, a.nome, a.pra]), [
    ['historia', 'História', 'Pra criar conexão'], ['passos', 'Passo a passo', 'Pra ser salvo'], ['contraria', 'Opinião contrária', 'Pra dar conversa'],
    ['erro', 'Erro comum', 'Pra pessoa se reconhecer'], ['bastidor', 'Bastidor', 'Pra ganhar confiança'], ['comparacao', 'Comparação', 'Pra ajudar a decidir'],
    ['pergunta', 'Pergunta do público', 'Pra tirar uma dúvida']]);
  for (const a of Object.values(ANGULOS)) assert.ok(a.como && !/—/.test(a.como));
  assert.equal(nomeDoAngulo('erro'), 'Erro comum');
  for (const k of [null, undefined, 'outro', 'toString', ['erro']]) assert.equal(nomeDoAngulo(k), 'Roteiro de antes');
});

test('o que a sala está fazendo com os roteiros, em palavras', () => {
  const TRES_DELA = ['historia', 'passos', null].map(angulo => ({ angulo, roteiro: R })), diz = f => textoDosAngulos({ etapa: 'roteiro', ...f });
  assert.equal(diz({}), 'Escrevendo três jeitos de gravar'); assert.equal(diz({ roteiro: R, maisAngulos: true }), 'Escrevendo outros ângulos');
  assert.equal(diz({ roteiros: TRES_DELA, revisao: 'x', refazerAngulo: 'historia' }), 'Refazendo o roteiro História'); assert.equal(diz({ roteiros: TRES_DELA, revisao: 'x', refazerAngulo: null }), 'Refazendo o roteiro de antes');
  assert.equal(diz({ roteiro: R, revisao: 'x', refazerAngulo: null }), 'Refazendo o roteiro'); assert.equal(diz({ roteiro: R, revisao: 'x' }), 'Refazendo o roteiro'); // 0.9.0, closed in the middle of it
  assert.equal(diz({ etapa: 'aprovacao-roteiro', roteiros: TRES_DELA }), 'Escolha qual você vai gravar');
  for (const f of [{ etapa: 'aprovacao-roteiro', roteiro: R }, { etapa: 'editando' }, { naFila: true }, { tipo: 'carrossel' }]) assert.equal(diz(f), null); // the step says it
});

test('a página abre sem node:*', () => {
  const codigo = fs.readFileSync(new URL('../lib/angulos.mjs', import.meta.url), 'utf8').replace(/^\s*\/\/.*$/gm, ''); assert.doesNotMatch(codigo, /node:|^import/m);
});

test('roteirosDe entende a ficha da 0.9.0', () => {
  assert.deepEqual(roteirosDe({ roteiro: R }), [{ angulo: null, roteiro: R }]);
  for (const x of [{}, null, undefined, { roteiros: 'x', roteiro: null }, { roteiros: [], roteiro: null }]) assert.deepEqual(roteirosDe(x), []);
  assert.deepEqual(roteirosDe({ roteiros: [], roteiro: R }), [{ angulo: null, roteiro: R }]);
});

test('roteirosDe lê a lista nova: chave desconhecida vira null e item sem roteiro sai', () => {
  assert.deepEqual(roteirosDe({ roteiros: [{ angulo: 'passos', roteiro: R }, { angulo: 'constructor', roteiro: R }, { angulo: ['erro'], roteiro: R }, { angulo: 'erro' }, null], roteiro: R }),
    [{ angulo: 'passos', roteiro: R }, { angulo: null, roteiro: R }, { angulo: null, roteiro: R }]);
});

test('três ângulos diferentes numa chamada só', async () => {
  const c = claude(TRES), r = await c.chamar();
  assert.equal(c.pedidos.length, 1); assert.deepEqual(chaves(r), ['historia', 'passos', 'contraria']);
  for (const { angulo, roteiro } of r) assert.deepEqual(roteiro, { titulo: `T ${angulo}`, gancho: `Abre ${angulo}`, desenvolvimento: [`bloco ${angulo}`], cta: 'c', duracaoSegundos: 5 });
});

test('o pedido leva a ideia, a referência, o perfil e o que cada ângulo faz; a abertura é de um só', async () => {
  const c = claude(TRES), cerebroDir = tmp(); fs.writeFileSync(path.join(cerebroDir, 'perfil.md'), 'Tom: direto'); fs.writeFileSync(path.join(cerebroDir, 'o-que-funcionou.md'), 'Bastidor funciona');
  await c.chamar({ cerebroDir, abertura: 'Abre assim', referencia: { titulo: 'Ref X', url: 'https://x' }, modelos: [{ roteiro: R }] });
  const [p] = c.pedidos;
  for (const s of ['sala de ROTEIRO', 'Cobrar sem medo', 'Tom: direto', 'Ref X', 'Bastidor funciona', 'Gancho velho', 'Abre assim', 'gancho de um roteiro só', 'Roteiros pra escrever: 3']) assert.ok(p.includes(s), s);
  for (const [k, a] of Object.entries(ANGULOS)) assert.ok(p.includes(`- ${k}: `) && p.includes(a.como), k);
  
  // What the owner does for a living is in every profile, so it cannot be what lets a story in.
  assert.match(p, /^- "historia" só entra quando .*um acontecimento que o dono viveu/m); assert.match(p, /^- "bastidor" .*a rotina de trabalho que o dono descreve/m); assert.doesNotMatch(p, /"historia" e "bastidor"|viveu ou faz/);
  assert.ok(!p.includes('anguloDoAtual')); assert.ok(!p.includes('já tem desta ideia'));
});

test('sem abertura nem referência, o pedido não fala delas', async () => {
  const c = claude(TRES); await c.chamar(); assert.doesNotMatch(c.pedidos[0], /Abertura já escolhida|referência/i);
});

test('gancho repetido, mudando só acento e pontuação, pede de novo dizendo o motivo', async () => {
  const c = claude({ roteiros: [novo('historia', 'Você não cobra?'), novo('passos', 'voce NAO cobra...'), novo('erro')] }, TRES), r = await c.chamar();
  assert.equal(c.pedidos.length, 2); assert.match(c.pedidos[1], /não pôde ser usada:.*mesma frase/); assert.deepEqual(chaves(r), ['historia', 'passos', 'contraria']);
});

test('ângulo fora da lista ou repetido não entra; na segunda vez ficam os bons', async () => {
  const c = claude({ roteiros: [novo('historia'), novo('toString'), novo('historia', 'Outra'), novo('erro')] }), r = await c.chamar();
  assert.equal(c.pedidos.length, 2); assert.match(c.pedidos[1], /toString.*fora da lista/); assert.match(c.pedidos[1], /historia.*repetido/);
  assert.deepEqual(chaves(r), ['historia', 'erro']); assert.equal(r[0].roteiro.gancho, 'Abre historia');
});

test('roteiro sem gancho ou a menos pede de novo; a mais, ficam os primeiros', async () => {
  const c = claude({ roteiros: [novo('historia'), novo('passos'), { ...novo('erro'), gancho: '' }] }, { roteiros: [novo('historia'), novo('passos')] }, TRES);
  assert.deepEqual(chaves(await c.chamar()), ['historia', 'passos']); assert.match(c.pedidos[1], /sem gancho/);
  const d = claude({ roteiros: [...TRES.roteiros, novo('erro')] }); assert.deepEqual(chaves(await d.chamar()), ['historia', 'passos', 'contraria']); assert.equal(d.pedidos.length, 1);
});

test('nenhum bom nas duas vezes é o erro da sala; o erro da própria sala sobe como veio', async () => {
  const c = claude('nada'); await assert.rejects(c.chamar(), { message: 'A sala de Roteiro não devolveu os roteiros. Tente de novo.' }); assert.equal(c.pedidos.length, 2);
  await assert.rejects(claude().chamar({ run: async () => { throw new Error('limite do plano'); } }), /limite do plano/);
});

test('a segunda chamada que falha não joga fora o que a primeira já trouxe', async t => {
  t.mock.method(console, 'error', () => {}); const limite = new Error('Claude AI usage limit reached'), semGancho = { ...novo('erro'), gancho: '' };
  const falha = (primeira, extra = {}) => { let n = 0; return claude().chamar({ ...extra, run: async () => { if (n++) throw limite; return { text: JSON.stringify(primeira) }; } }); };
  assert.deepEqual(chaves(await falha({ roteiros: [novo('historia'), novo('passos'), semGancho] })), ['historia', 'passos']);
  assert.deepEqual(chaves(await falha({ anguloDoAtual: 'erro', roteiros: [novo('passos')] }, { ja: [{ angulo: null, roteiro: R }] })), ['erro', 'passos']);
  await assert.rejects(falha({ roteiros: [semGancho] }), limite); await assert.rejects(falha(TRES.roteiros.slice(0, 1).map(x => ({ x }))), limite);
  // Closing the Oficina is not a failure: it goes on when it opens again.
  const ctrl = new AbortController(); let n = 0; await assert.rejects(claude().chamar({ signal: ctrl.signal, run: async () => { if (n++) { ctrl.abort(limite); throw limite; } return { text: JSON.stringify({ roteiros: [novo('historia')] }) }; } }), limite);
});

test('com um roteiro de antes, escreve só os que faltam e não toca nele', async () => {
  const antes = JSON.stringify(R), c = claude({ anguloDoAtual: 'erro', roteiros: [novo('historia'), novo('passos')] });
  const r = await c.chamar({ ja: [{ angulo: null, roteiro: R }], abertura: 'Gancho velho' });
  assert.equal(c.pedidos.length, 1); assert.equal(JSON.stringify(r[0].roteiro), antes); assert.deepEqual(chaves(r), ['erro', 'historia', 'passos']);
  const [p] = c.pedidos; assert.match(p, /Roteiros pra escrever: 2/); assert.ok(p.includes(roteiroEmTexto(R))); assert.match(p, /"anguloDoAtual"/);
  assert.ok(!p.includes('Abertura já escolhida')); // it is already the hook of the one from before
});

test('com ângulos já escolhidos, eles saem da lista e não voltam', async () => {
  const ja = [{ angulo: 'historia', roteiro: R }, { angulo: 'passos', roteiro: { ...R, gancho: 'Outro' } }];
  const c = claude({ roteiros: [novo('historia')] }, { roteiros: [novo('erro', 'gancho, velho!')] }), d = claude({ roteiros: [novo('erro')] });
  await assert.rejects(c.chamar({ ja }), /não devolveu os roteiros/); assert.match(c.pedidos[1], /historia.*repetido/);
  assert.deepEqual(chaves(await d.chamar({ ja })), ['historia', 'passos', 'erro']);
  const [p] = d.pedidos; assert.match(p, /Roteiros pra escrever: 1/); assert.ok(!p.includes('- historia: ') && !p.includes('- passos: ') && p.includes('- erro: ')); assert.ok(!p.includes('anguloDoAtual'));
});

test('anguloDoAtual inválido ou igual a um novo deixa null', async () => {
  for (const anguloDoAtual of ['historia', 'nada', 'toString', ['erro'], '', null, undefined]) {
    const r = await claude({ anguloDoAtual, roteiros: [novo('historia'), novo('passos')] }).chamar({ ja: [{ angulo: null, roteiro: R }] });
    assert.deepEqual(chaves(r), [null, 'historia', 'passos'], String(anguloDoAtual));
  }
  const r = await claude({ anguloDoAtual: 'erro', roteiros: [novo('historia')] }).chamar({ ja: [{ angulo: null, roteiro: R }, { angulo: 'erro', roteiro: { ...R, gancho: 'Outro' } }] });
  assert.deepEqual(chaves(r), [null, 'erro', 'historia']);
});

test('um ângulo que não é texto não entra', async () => {
  assert.deepEqual(chaves(await claude({ roteiros: [novo(['historia'], 'A'), novo('erro')] }).chamar()), ['erro']);
});

test('dois sem ângulo: não dá pra saber de qual a resposta fala, e nenhum ganha a chave', async () => {
  const c = claude({ anguloDoAtual: 'erro', roteiros: [novo('historia')] });
  assert.deepEqual(chaves(await c.chamar({ ja: [{ angulo: null, roteiro: R }, { angulo: null, roteiro: { ...R, gancho: 'Outro' } }] })), [null, null, 'historia']); assert.ok(!c.pedidos[0].includes('anguloDoAtual'));
});

test('com três já escritos, não chama ninguém', async () => {
  const ja = ['historia', 'passos', null].map(angulo => ({ angulo, roteiro: R })), c = claude(TRES); assert.deepEqual(await c.chamar({ ja }), ja); assert.equal(c.pedidos.length, 0);
});

test('o ajuste repetido fica quando a segunda chamada falha, menos se a Oficina está fechando', async t => {
  t.mock.method(console, 'error', () => {}); const outros = [{ angulo: 'passos', roteiro: R }], ctrl = new AbortController();
  const ajustar = extra => { let n = 0; return escreverRoteiro({ tema: 'x', angulo: 'erro', anterior: R, revisao: 'y', outros, cerebroDir: tmp(), pastaTrabalho: tmp(), config, run: async () => { if (n++) { if (extra?.signal) ctrl.abort(); throw new Error('limite'); } return { text: JSON.stringify(R) }; }, ...extra }); };
  assert.equal((await ajustar()).gancho, 'Gancho velho'); await assert.rejects(ajustar({ signal: ctrl.signal }), /limite/);
});

test('o ajuste que abre como outro roteiro é pedido mais uma vez, e aí fica', async () => {
  const outros = [{ angulo: 'passos', roteiro: { ...R, gancho: 'Você não cobra?' } }], igual = { ...R, gancho: 'voce NAO cobra' }, bom = { ...R, gancho: 'Outra coisa' };
  const ajustar = (c, extra) => c.chamar({ outros, ...extra });
  const montar = (...respostas) => { const pedidos = []; return { pedidos, chamar: extra => escreverRoteiro({ tema: 'x', angulo: 'erro', anterior: R, revisao: 'y', cerebroDir: tmp(), pastaTrabalho: tmp(), config, run: async o => { pedidos.push(o.entrada); return { text: JSON.stringify(respostas[pedidos.length - 1]) }; }, ...extra }) }; };
  const a = montar(igual, bom); assert.deepEqual(await ajustar(a), bom); assert.match(a.pedidos[1], /não pôde ser usada:.*mesma/);
  for (const respostas of [[igual, igual], [{}, igual], [igual, {}]]) { const c = montar(...respostas); assert.deepEqual(await ajustar(c), igual); assert.equal(c.pedidos.length, 2); }
  await assert.rejects(ajustar(montar({}, {})), { message: 'A sala de Roteiro não devolveu o roteiro. Tente de novo.' });
  const so = montar(igual); assert.deepEqual(await ajustar(so, { outros: [] }), igual); assert.equal(so.pedidos.length, 1);
});

const comConselho = (angulo, conselho) => ({ conselho, ...novo(angulo) });
test('dois roteiros com o mesmo conselho, ou quase, são pedidos de novo; o conselho não fica guardado', async () => {
  const lista = 'Montar a lista de quem te pagou pelo extrato do banco', bons = { roteiros: [comConselho('passos', lista), comConselho('erro', 'Pedir o informe antes de março'), comConselho('pergunta', 'Conferir a declaração pronta')] };
  for (const outro of [lista.toUpperCase() + '!', 'Montar a lista de quem te pagou, pelo extrato']) {
    const c = claude({ roteiros: [comConselho('historia', lista), comConselho('contraria', outro), novo('erro')] }, bons), r = await c.chamar();
    assert.match(c.pedidos[1], /não pôde ser usada:.*mesmo conselho/); assert.deepEqual(chaves(r), ['passos', 'erro', 'pergunta']); for (const x of r) assert.ok(!('conselho' in x) && !('conselho' in x.roteiro));
  }
  // The same words about two different things to do are two pieces of advice, and an answer without any is still an answer.
  const d = claude({ roteiros: [comConselho('passos', 'Conferir a luz do canto antes de comprar a planta'), comConselho('erro', 'Conferir a terra do canto antes de regar a planta'), novo('pergunta')] }); await d.chamar(); assert.equal(d.pedidos.length, 1);
});

test('conselho repetido custa uma nova tentativa, nunca um roteiro', async () => {
  const iguais = { roteiros: ['passos', 'erro', 'pergunta'].map(a => comConselho(a, 'Fazer a lista hoje')) };
  for (const segunda of [iguais, 'nada', { roteiros: [novo('historia')] }]) { const c = claude(iguais, segunda); assert.deepEqual(chaves(await c.chamar()), ['passos', 'erro', 'pergunta']); assert.equal(c.pedidos.length, 2); }
});

test('o pedido decide o conselho antes do roteiro, não anuncia as partes e não põe palavra na boca do dono', async () => {
  const c = claude(TRES); await c.chamar(); const [p] = c.pedidos;
  assert.match(p, /"roteiros": \[\{"conselho": "\.\.\.", "angulo"/); assert.match(p, /^- .*"conselho".*antes|^- Decida.*"conselho"/m); assert.match(p, /sem anunciar/); assert.match(p, /se contradiz/);
  // What leaked from the description of the angles into the speech of the scripts.
  for (const a of Object.values(ANGULOS)) assert.doesNotMatch(a.como, /parece certo|correção|a cena|o detalhe que faz dar certo|no lugar|o porquê|discorda|filtro|critério/i);
  assert.match(ANGULOS.contraria.como, /perfil, os produtos ou a ideia/);
});

test('o ajuste de um leva o ângulo, a versão de agora e os outros', async () => {
  let p; const run = async o => { p = o.entrada; return { text: JSON.stringify(R) }; };
  await escreverRoteiro({ tema: 'x', angulo: 'contraria', anterior: R, revisao: 'mais curto', outros: [{ angulo: 'passos', roteiro: { ...R, gancho: 'Gancho do outro' } }], cerebroDir: tmp(), pastaTrabalho: tmp(), config, run });
  for (const s of ['Opinião contrária', ANGULOS.contraria.como, '## Versão anterior', 'Gancho velho', 'mais curto', '### Passo a passo', 'Gancho do outro']) assert.ok(p.includes(s), s);
});

// What the ROTEIRO room does with a ficha.
function sala(resposta) {
  const pastaVideo = tmp(), md = path.join(pastaVideo, 'roteiro.md'), pedidos = [];
  const run = async o => { pedidos.push(o.entrada); return { text: JSON.stringify(resposta) }; };
  return { pedidos, md: () => (fs.existsSync(md) ? fs.readFileSync(md, 'utf8') : null), rodar: ficha => rodarRoteiro({ pastaVideo, ficha: { tema: 'x', ...ficha }, cerebroDir: tmp(), config, run }) };
}

test('rodarRoteiro: com três, ninguém escolheu ainda; com um só, é ele', async () => {
  const a = sala(TRES), r = await a.rodar({}); assert.deepEqual(chaves(r.roteiros), ['historia', 'passos', 'contraria']); assert.equal(r.roteiro, null); assert.equal(a.md(), null);
  const b = sala({ roteiros: [novo('erro')] }), u = await b.rodar({}); assert.equal(u.roteiros.length, 1); assert.equal(u.roteiro, u.roteiros[0].roteiro); assert.equal(b.md(), roteiroEmTexto(u.roteiro));
});

test('rodarRoteiro: o ajuste muda só o que foi pedido, na mesma posição', async () => {
  const roteiros = ['historia', 'passos', 'erro'].map(angulo => ({ angulo, roteiro: { ...R, gancho: angulo } })), a = sala(R), r = await a.rodar({ roteiros, refazerAngulo: 'passos', revisao: 'mais curto' });
  assert.deepEqual(r.roteiros, [roteiros[0], { angulo: 'passos', roteiro: R }, roteiros[2]]); assert.equal(r.roteiro, null); assert.equal(a.pedidos.length, 1); assert.ok(a.pedidos[0].includes(ANGULOS.passos.como));
  // The one from before the angles has no key, alone or among others.
  const b = sala(R), so = await b.rodar({ roteiro: { ...R, gancho: 'de antes' }, revisao: 'mais curto' }); assert.deepEqual(so, { roteiros: [{ angulo: null, roteiro: R }], roteiro: R }); assert.equal(b.md(), roteiroEmTexto(R));
  const c = await sala(R).rodar({ roteiros: [roteiros[0], { angulo: null, roteiro: { ...R, gancho: 'x' } }], refazerAngulo: null, revisao: 'y' }); assert.deepEqual(c.roteiros, [roteiros[0], { angulo: null, roteiro: R }]);
});

test('rodarRoteiro: ajuste num ângulo que não está na ficha é erro, e nenhum outro é reescrito', async () => {
  const roteiros = ['historia', 'passos'].map(angulo => ({ angulo, roteiro: R }));
  for (const refazerAngulo of ['erro', null, undefined]) { const a = sala(R); await assert.rejects(a.rodar({ roteiros, refazerAngulo, revisao: 'y' }), /Esse roteiro não existe mais/); assert.equal(a.pedidos.length, 0); }
});

test('rodarRoteiro: "Ver outros ângulos" completa o que a ficha tem', async () => {
  const a = sala({ anguloDoAtual: 'erro', roteiros: [novo('historia'), novo('passos')] }), r = await a.rodar({ roteiro: R, maisAngulos: true });
  assert.deepEqual(chaves(r.roteiros), ['erro', 'historia', 'passos']); assert.deepEqual(r.roteiros[0].roteiro, R); assert.equal(r.roteiro, null);
});
