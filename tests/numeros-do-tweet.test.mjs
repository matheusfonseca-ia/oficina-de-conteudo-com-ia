import test from 'node:test';
import assert from 'node:assert/strict';
import { afirmacoesSemFonte, avisoDosNumeros, numerosSemFonte } from '../lib/numeros-do-tweet.mjs';

const AGORA = new Date('2026-12-24T12:00:00Z'), afirma = (texto, ...fontes) => afirmacoesSemFonte(texto, fontes, AGORA);
test('avisa o que soa como afirmação: porcentagem, dinheiro, mil e milhão, ano, e o que passa de 10', () => {
  for (const [texto, quais] of [['Cresceu **347%** em um ano', ['347%']], ['Vendeu 480 bolos', ['480 bolos']], ['Foram 480 bolos.', ['480 bolos']], ['Tem 10 mil seguidores', ['10 mil seguidores']], ['Chegou a 40 mil', ['40 mil']], ['Em 2017 abriu a loja', ['2017']], ['Custa R$ 90 por mês', ['R$ 90']],
    ['Subiu 3%', ['3%']], ['Subiu 30 por cento', ['30 por cento']], ['Por 5 reais', ['5 reais']], ['Fez 2 milhões de vendas', ['2 milhões']], ['Trabalhava 30h por semana', ['30h']], ['Entre 2019–2021', ['2019', '2021']], ['Em Curitiba, 40 mil pessoas', ['40 mil pessoas']], ['Na Black Friday 2017', ['2017']], ['480 bolos e mais 480 bolos', ['480 bolos']],
    ['1️⃣ Vendeu 480 bolos\n2️⃣ Cresceu 12%', ['480 bolos', '12%']], ['Anotou por 4 anos 15 pedidos', ['15 pedidos']]]) assert.deepEqual(afirma(texto), quais, texto);
});
test('não avisa o que todo mundo escreve sem fonte', () => {
  for (const texto of ['Atende 24 horas', 'Aberto 24h', 'Funciona 24/7', '7 dias por semana', '100% do tempo', 'Leva 10 minutos', 'Às 8h ela abre', 'Às 14 horas', 'Das 9h às 18h30', '09:00 em ponto', '8 em cada 10', 'Só 1 folha de papel', 'Os 3 pedidos mais antigos', 'os 3 primeiros passos', 'Passo 1:', 'Passo 12: confira', 'No 1º mês', 'A 1ª venda', 'No 15º dia', 'É a #1', 'Anos 90', 'Nos anos 2000', 'Em 2026', '3️⃣ Confira',
    'Windows 11', 'No Windows 11 dá certo', 'iPhone 16', 'ChatGPT 5', 'ChatGPT 15', 'Claude Opus 5.6', 'Claude Opus 15.6', 'Office 365', 'Office 2019', 'Saiu no G1', 'GPT-15', 'No **Galaxy** 24', '11. Anote\n12. Confira']) assert.deepEqual(afirma(texto), [], texto);
  assert.deepEqual(afirmacoesSemFonte('Em 2026', [], new Date('2027-03-01T12:00:00Z')), ['2026'], 'o ano de agora é o do relógio que veio');
});
test('o mesmo número escrito de outro jeito tem fonte; arredondado, só com "mais de", "quase" ou "cerca de" do lado', () => {
  for (const [texto, fonte] of [['Por R$ 2,5 mil', 'Custou R$ 2.500,00.'], ['Foram 1.500.000 de vendas', 'Fez 1,5 milhão de vendas.'], ['Foram 2,3 milhões', 'Fez 2.300.000 vendas.'], ['Mais de 3 mil clientes', 'Atendeu 3.200 clientes.'], ['Quase 10 mil', 'Foram 9.400.'], ['Cerca de **300** bolos', 'Vendeu 290 bolos.'], ['Subiu 30 por cento', 'Subiu 30%.'], ['Fez 3 mil', 'Fez três mil bolos.'], ['Fez 1.000 bolos', 'Fez mil bolos.'], ['**347%** a mais', 'Cresceu 347% em 2017.']]) assert.deepEqual(afirma(texto, fonte), [], texto);
  for (const [texto, fonte] of [['Fez 3 mil bolos', 'Fez 3.200 bolos.'], ['Mais de 4 mil', 'Fez 3.200.'], ['Quase 100 mil', 'Fez 5 mil.'], ['Mais de 3 mil', 'Fez 9.000.'], ['Fez 10 mil', 'Levou 10 dias.'], ['Fez 480 bolos', 'Saiu no G1 às 4h.']]) assert.equal(afirma(texto, fonte).length, 1, texto);
  assert.deepEqual(numerosSemFonte('Foram 3 vezes, às 09:00 e às 10h30', ['Tentou três vezes, das 9h às 10:30.']), []);
});
test('quem revisa continua com a lista larga', () => {
  assert.deepEqual(numerosSemFonte('Em 4 anos, 24 horas por dia, 10 mil e **12%** em 2026', []), ['4 anos', '24 horas', '10 mil', '12%', '2026']); assert.deepEqual(numerosSemFonte('Saiu no G1 em 3 passos:\n1. Anote\n2. Confira em 3D 1️⃣', []), []);
});
test('o aviso diz o número com a palavra do lado', () => {
  assert.equal(avisoDosNumeros(['347%']), 'Não achei de onde saiu 347%. Confira antes de aprovar.'); assert.equal(avisoDosNumeros(['347%', '480 bolos']), 'Não achei de onde saíram 347% e 480 bolos. Confira antes de aprovar.'); assert.equal(avisoDosNumeros(['a', 'b', 'c']), 'Não achei de onde saíram a, b e c. Confira antes de aprovar.');
});
