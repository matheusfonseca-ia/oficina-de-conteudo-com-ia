import test from 'node:test';
import assert from 'node:assert/strict';
import { linhasDoMes, mesNaTela, planoNaTela } from '../src/estrategia.js';
import { NO_MESMO_MES, planoDoTexto, planoEmTexto } from '../lib/plano-do-mes.mjs';

const PLANO = { foco: 'Vender mais pelo WhatsApp', mais: ['Conversas de venda'], menos: [], assuntos: ['Um', 'Dois', 'Três'] }, ATUAL = { mes: '2026-12', plano: PLANO, texto: 'Foco: Vender mais pelo WhatsApp\n' };
const RESUMO = { mes: '2026-12', postados: 9, prontos: 11, medidos: 8, marco: '7d', melhor: { nome: 'Cobrar sem medo', views: 12000, vezes: 3 }, pior: { nome: 'Dicas de ferramenta', views: 900, vezes: null }, temNumeros: true };
const linhas = (resumo = {}, { atual = ATUAL, ligado = true } = {}) => linhasDoMes({ resumoDoMes: { ...RESUMO, ...resumo }, atual }, ligado);
const SEM = { medidos: 0, marco: null, melhor: null, pior: null, temNumeros: false };

test('o mês em quatro linhas, do jeito que se fala', () => {
  assert.deepEqual(linhas(), ['Em dezembro você postou 9 vezes.', 'Foi melhor: “Cobrar sem medo”, 12 mil views em 7 dias, 3x o que você costuma ter.', 'Foi pior: “Dicas de ferramenta”.', 'Hoje o foco é: Vender mais pelo WhatsApp.']);
});
test('um é um: 1 vez, 1 view, 1 conteúdo', () => {
  assert.deepEqual(linhas({ postados: 1, melhor: { nome: 'Só este', views: 1, vezes: null }, pior: null }).slice(0, 2), ['Em dezembro você postou 1 vez.', 'Foi melhor: “Só este”, 1 view em 7 dias.']);
  assert.equal(linhas({ ...SEM, postados: 0, prontos: 1 })[0], 'Em dezembro ficou pronto 1 conteúdo.'); assert.equal(linhas({ ...SEM, postados: 0, prontos: 3 })[0], 'Em dezembro ficaram prontos 3 conteúdos.');
});
test('nenhuma comparação que o resumo não trouxe', () => {
  assert.equal(linhas({ melhor: { nome: 'A', views: 1234, vezes: null } })[1], 'Foi melhor: “A”, 1,2 mil views em 7 dias.'); assert.equal(linhas({ melhor: { nome: 'A', views: 0, vezes: null } })[1], 'Foi melhor: “A”, 0 views em 7 dias.');
  assert.equal(linhas({ marco: '48h', melhor: { nome: 'A', views: 1500, vezes: 1.5 } })[1], 'Foi melhor: “A”, 1,5 mil views em 48 horas, 1,5x o que você costuma ter.');
  assert.deepEqual(linhas({ melhor: null, pior: null }), ['Em dezembro você postou 9 vezes.', 'Hoje o foco é: Vender mais pelo WhatsApp.'], 'um empate não é o melhor nem o pior');
});
test('sem números, diz de onde eles vêm, e nunca manda ligar o que já está ligado', () => {
  assert.equal(linhas(SEM, { ligado: false })[1], 'Os números aparecem aqui quando você ligar a publicação, em Conexões.');
  assert.equal(linhas(SEM)[1], 'Os números aparecem aqui depois que a Análise ler os seus posts.');
  assert.deepEqual(linhas({ ...SEM, postados: 0, prontos: 0 }), ['Hoje o foco é: Vender mais pelo WhatsApp.'], 'ligado e sem post nenhum: nada a dizer do mês');
  assert.ok(linhas({ ...SEM, postados: 0, prontos: 3 }, { ligado: false }).length <= 4);
});
test('a estratégia de agora: sem nenhuma, e a que a pessoa mudou à mão', () => {
  assert.equal(linhas({}, { atual: null }).at(-1), 'Você ainda não tem uma estratégia. As salas seguem o seu perfil.');
  assert.equal(linhas({}, { atual: { mes: '2026-12', plano: null, texto: '# Oi\nFoco: Falar de preço!\nMais disto:\n- x' } }).at(-1), 'Hoje o foco é: Falar de preço!');
  assert.equal(linhas({}, { atual: { mes: '2026-12', plano: null, texto: 'Falar só de preço\ne de prazo' } }).at(-1), 'Hoje o foco é: Falar só de preço…');
});
test('no plano, os assuntos vêm logo depois do foco', () => { const html = planoNaTela(PLANO); assert.ok(html.indexOf('Foco') < html.indexOf('Três assuntos') && html.indexOf('Três assuntos') < html.indexOf('Mais disto')); });
test('o plano: lista vazia não vira título, e nada dele vira código', () => {
  const html = planoNaTela({ ...PLANO, foco: '<b>x</b>' }); assert.match(html, /Mais disto/); assert.doesNotMatch(html, /Menos disto|<b>x/); assert.match(html, /&lt;b&gt;x/);
});
test('o plano volta do texto inteiro, e o que foi mudado à mão não', () => {
  for (const p of [PLANO, { ...PLANO, menos: ['Dicas: as de ferramenta', '- traço'] }, { ...PLANO, mais: [] }]) assert.deepEqual(planoDoTexto(planoEmTexto(p)), p);
  for (const t of ['', 'Foco: só isso', planoEmTexto(PLANO) + 'E mais nada.', `Oi\n${planoEmTexto(PLANO)}`, planoEmTexto(PLANO).replace('- Um', '* Um'), planoEmTexto(PLANO).replace('Mais disto:', 'Mais disto:\nsolta')]) assert.equal(planoDoTexto(t), null, t);
});
test('o mês anterior: o mesmo cartão, um pra cada plano do mês, e o texto quando não dá', () => {
  const dois = mesNaTela([PLANO, { ...PLANO, foco: 'Outro foco' }].map(p => planoEmTexto(p).trim()).join(NO_MESMO_MES)); assert.equal(dois.match(/<article/g).length, 2); assert.match(dois, /Depois, no mesmo mês/); assert.match(dois, /<h3>Outro foco/); assert.doesNotMatch(dois, /<button/);
  assert.match(mesNaTela('Escrito <b>à mão</b>'), /escrita-a-mao">Escrito &lt;b&gt;à mão/);
});
