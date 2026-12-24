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
test('porcentagem só se prova com porcentagem, e dinheiro com dinheiro ou com número grande', () => {
  const fonte = 'Levou 12 meses, três tentativas, abre às 9h.';
  for (const [texto, quais] of [['Cresceu 12%', '12%'], ['Cresceu 3%', '3%'], ['Subiu 9 por cento', '9 por cento'], ['Custa R$ 12', 'R$ 12'], ['Custa R$ 9', 'R$ 9'], ['Custa 12 reais', '12 reais']]) { assert.deepEqual(afirma(texto, fonte), [quais], texto); assert.deepEqual(numerosSemFonte(texto, [fonte]), [quais], 'quem revisa também vê'); }
  for (const [texto, outra] of [['Cresceu 12%', 'Subiu 12 por cento.'], ['Subiu 9 por cento', 'Foram 9%.'], ['Mais de 30% a mais', 'Subiu 34%.'], ['Custa R$ 90', 'Sai por 90 reais.'], ['Faturou R$ 1,5 milhão', 'A loja faturou 1,5 milhão.'], ['Faturou R$ 2.500', 'Faturou 2.500 no mês.'], ['Faturou R$ 40 mil', 'Faturou 40k.'], ['Foram 12 meses', fonte], ['Foram 300 bolos', 'Fez R$ 300.']]) assert.deepEqual(afirma(texto, outra), [], texto);
  assert.deepEqual(afirma('Quase 100% e quase R$ 100', 'Foram 95 pedidos.'), ['R$ 100']); assert.deepEqual(afirma('Mais de 30%', 'Foram 34 pedidos.'), ['30%'], 'arredondar também é dentro do mesmo tipo');
});
test('"k", "mi" e "bi" são escalas', () => {
  for (const [texto, quais] of [['Tem 10k seguidores', ['10k seguidores']], ['5 mi de visualizações', ['5 mi']], ['Vale 2 bi', ['2 bi']], ['Faturou R$ 40K', ['R$ 40K']], ['Correu 42km', ['42']], ['Grava em 4K', []], ['Tem 4K seguidores', ['4K seguidores']]]) assert.deepEqual(afirma(texto), quais, texto);
  for (const [texto, fonte] of [['Tem 40k', 'Tem 40 mil seguidores.'], ['Tem 40 mil', 'Chegou a 40k.'], ['5 mi de visualizações', 'Foram 5 milhões.'], ['Vale 2 bilhões', 'Vale 2 bi.'], ['Mais de 3k', 'São 3.200.']]) assert.deepEqual(afirma(texto, fonte), [], texto);
});
test('minuto, segundo, grau, dia do mês, R$ 0 e 50/50 não são afirmação; prazo, idade e lei são', () => {
  for (const texto of ['Leva 45 minutos', 'Em 30 min', 'Por 45min', 'Espere 90 segundos', 'Um vídeo de 15s', 'Forno a 180 graus', 'Forno a 180°C', 'No dia 15 ele abre', 'Dia 20', 'Custa R$ 0', 'Divisão 50/50']) assert.deepEqual(afirma(texto), [], texto);
  for (const [texto, quais] of [['Pague em 30 dias', '30 dias'], ['Ela tem 34 anos', '34 anos'], ['A Lei 8.078 vale', '8.078'], ['O artigo 49 dá', '49'], ['Atende por dia 40 clientes', '40 clientes'], ['Levou 10 mil minutos', '10 mil minutos'], ['No dia 45', '45']]) assert.deepEqual(afirma(texto), [quais], texto);
});
test('só leva junto a palavra que é contada', () => {
  for (const [texto, quais] of [['O artigo 49 dá 7 dias', ['49']], ['A conta do dia: 20 vence', ['20']], ['Fez 480 bolos', ['480 bolos']], ['Fez 480 vezes', ['480 vezes']], ['São 480 mais ou menos', ['480']], ['Dos 480 depois', ['480']], ['Aos 40 vamos', ['40']]]) assert.deepEqual(afirma(texto), quais, texto);
});
test('4K e 8K só são imagem quando se fala de imagem do lado; no resto são mil', () => {
  for (const [texto, quais] of [['Faturou R$ 4K', ['R$ 4K']], ['Faturou R$ 8K por mês', ['R$ 8K']], ['Faturou R$ 2,8K', ['R$ 2,8K']], ['Faturou R$ 1.4K', ['R$ 1.4K']], ['Chegou a 8K', ['8K']], ['Ganhou 8K em um mês', ['8K']], ['Vendeu a câmera por 4K', ['4K']], ['O vídeo chegou em 4K', ['4K']], ['Gravei e cheguei em 4K', ['4K']],
    ['Vídeo R$ 4K', ['R$ 4K']], ['Fiz um vídeo\n4K em vendas', ['4K']], ['No vídeo 4K pessoas compraram', ['4K pessoas']], ['Um vídeo, 4K de vendas', ['4K']], ['Um vídeo em 4K por mês', ['4K']], ['Grava em 4K e 8K seguidores viram', ['8K seguidores']], ['Entrevista em 4K', ['4K']]]) assert.deepEqual(afirma(texto), quais, texto);
  for (const texto of ['Grava em 4K', 'Tela 8K', 'Grave em **4K**', 'Vídeo em 4K', 'Vídeos 4K', 'TV 4K de parede', 'Câmera 4K', 'Monitor 4K barato', 'Resolução 4K', 'Resolução de 4K', 'Qualidade: 8K', 'Gravei tudo em 4K', 'Filma as aulas em 4K', 'Exporta em 4K ou 8K', 'grava em 4k']) assert.deepEqual(afirma(texto), [], texto);
});
test('escala grudada no número é a mesma escala', () => {
  for (const [texto, quais] of [['Tem 10mil seguidores', ['10mil seguidores']], ['Fez 5milhões', ['5milhões']], ['Fez 1milhão', ['1milhão']], ['Faturou R$10mil', ['R$10mil']], ['Vale 2,5bilhões', ['2,5bilhões']], ['Andou 10milhas', []]]) assert.deepEqual(afirma(texto), quais, texto);
  for (const [texto, fonte] of [['Tem 10mil seguidores', 'Tem 10 mil seguidores.'], ['Tem 10 mil', 'Tem 10mil.'], ['Fez 5milhões', 'Fez 5.000.000.'], ['Faturou R$10mil', 'Faturou R$ 10.000,00.'], ['Tem 10mil', 'Tem 10k.']]) assert.deepEqual(afirma(texto, fonte), [], texto);
});
test('"porcento" e "pontos percentuais" são porcentagem', () => {
  for (const [texto, quais] of [['Subiu 10 porcento', ['10 porcento']], ['Subiu 5 pontos percentuais', ['5 pontos percentuais']], ['Subiu 1 ponto percentual', ['1 ponto percentual']], ['Caiu 1,5 ponto percentual', ['1,5 ponto percentual']], ['Caiu 3 pontos porcentuais', ['3 pontos porcentuais']], ['Subiu 5 p.p.', ['5 p.p.']], ['Veja 5 pontos', []]]) { assert.deepEqual(afirma(texto), quais, texto); assert.deepEqual(numerosSemFonte(texto, []), quais, texto); }
  assert.deepEqual(afirma('Subiu 10 porcento', 'Subiu 10%.'), []); assert.deepEqual(afirma('Subiu 5 pontos percentuais', 'Levou 5 dias.'), ['5 pontos percentuais']);
});
test('ano continua sendo ano depois de "erro", "etapa", "regra" e "passo"', () => {
  for (const [texto, quais] of [['Erro 2017', ['2017']], ['Etapa 2019', ['2019']], ['Regra 2018', ['2018']], ['Passo 2017', ['2017']], ['Erro 404', []], ['Etapa 12', []], ['Regra 2026', []]]) assert.deepEqual(afirma(texto), quais, texto);
});
test('texto enorme cheio de números não trava', () => {
  const texto = Array.from({ length: 1500 }, (_, i) => `quase ${i + 20000}`).join(' '), fonte = Array.from({ length: 9000 }, (_, i) => `${i + 500000}`).join(' '); assert.ok(texto.length >= 10_000 && fonte.length >= 60_000);
  const inicio = performance.now(); assert.equal(afirma(texto, fonte).length, 1500); assert.ok(performance.now() - inicio < 5000, `${Math.round(performance.now() - inicio)} ms`);
});
test('número por extenso na fonte prova o mesmo número em algarismos, até 999 mil', () => {
  for (const [texto, fonte] of [['Vendeu 300 bolos', 'Vendi trezentos bolos.'], ['Foram 25 pedidos', 'Foram vinte e cinco pedidos.'], ['Foram 1.200 pessoas', 'Vieram mil e duzentas pessoas.'], ['Foram 1.250', 'Mil duzentos e cinquenta.'], ['Tem 2 mil clientes', 'Tem dois mil clientes.'], ['Em 2019 abriu', 'Abriu em dois mil e dezenove.'], ['Em 1998 abriu', 'Em mil novecentos e noventa e oito.'],
    ['Subiu 15%', 'Subiu quinze por cento.'], ['Subiu 35 por cento', 'Subiu trinta e cinco porcento.'], ['Custa R$ 30', 'Custa trinta reais.'], ['Faturou R$ 45 mil', 'Faturou quarenta e cinco mil reais.'], ['Faturou R$ 45 mil', 'Faturou quarenta e cinco mil.'], ['São 999.999', 'Novecentos e noventa e nove mil, isso: novecentos e noventa e nove mil novecentos e noventa e nove.'], ['Foram 125.342', 'Cento e vinte e cinco mil e trezentos e quarenta e dois.'],
    ['Tem 100 vagas', 'São CEM vagas.'], ['Foram 14 e 16', 'Catorze ou quatorze, e dezesseis.'], ['Foram 101 pedidos', 'Cento e um pedidos.'], ['Foram 3.200', 'Uns 3 mil e duzentos.'], ['Foram 25 bolos', 'Foram vinte e\ncinco bolos.'], ['Fez 25 milhões', 'Fez vinte e cinco milhões.'], ['Subiu 2,5%', 'Subiu dois vírgula cinco por cento.'], ['Subiu 12,05%', 'Subiu doze vírgula zero cinco por cento.'], ['Quase 300 bolos', 'Foram duzentos e noventa bolos.'], ['Mais de 3 mil', 'Foram três mil e duzentos.']]) assert.deepEqual(afirma(texto, fonte), [], `${texto} <- ${fonte}`);
});
test('número por extenso não prova o que não disse', () => {
  for (const [texto, fonte] of [['Cresceu 1%', 'Era um bolo e uma ideia, por um cento de salgados.'], ['Custa R$ 1', 'Era um bolo.'], ['Foram 100 bolos', 'Foram cento e poucos bolos.'], ['Foram 101 bolos', 'Foram cento e um pouco mais.'], ['Foram 200 bolos', 'Foram duzentos e poucos.'], ['Foram 20 bolos', 'Foram vinte e um pouco mais.'], ['Foram 1.000', 'Cento e tantos mil.'], ['Foram 1.000', 'Trinta e poucos mil.'], ['Tem 30 clientes', 'Tem trinta e tantos clientes.'], ['Foram 100', 'Subiu quinze por cento.'],
    ['Subiu 30%', 'Custa trinta reais.'], ['Subiu 15%', 'Levou quinze dias.'], ['Custa R$ 30', 'Levou trinta dias.'], ['Foram 200', 'Mil e duzentos.'], ['Foram 1.000', 'Mil e duzentos.'], ['Foram 200', 'Uns 3 mil e duzentos.'], ['Foram 20 bolos', 'Foram vinte e cinco.'], ['Foram 300', 'Trezentos e cinquenta.'], ['Fez 3 mil bolos', 'Fez três mil e duzentos bolos.'], ['Subiu 25%', 'Dois vírgula vinte e cinco por cento.'], ['Foram 60 bolos', 'Os sessentões do bairro.'], ['Foram 35', 'Foram trinta, cinco voltaram.'], ['Foram 30', 'Vendi trinta e meio.']]) assert.equal(afirma(texto, fonte).length, 1, `${texto} <- ${fonte}`);
});
test('uma fala enorme cheia de números por extenso não trava', () => {
  const fonte = 'duzentos e vinte e cinco mil e trezentos e quarenta e '.repeat(3000) + 'mil '.repeat(5000) + 'cento e '.repeat(5000), inicio = performance.now(); assert.deepEqual(afirma('Foram 225.340 e 77 bolos', fonte), ['77 bolos']); assert.ok(performance.now() - inicio < 3000, `${Math.round(performance.now() - inicio)} ms`);
});
test('"por cento" é porcentagem, mesmo com outro número logo depois', () => {
  for (const [fonte, avisa, quieto] of [['A taxa foi de vinte por cento e trinta por cento.', 'Subiu 130%', ['Subiu 20%', 'Subiu 30%']], ['Dez por cento e vinte clientes entraram.', 'Foram 120 clientes', ['Subiu 10%', 'Foram 20 clientes']], ['São cinco por cento e trinta reais de taxa.', 'Custa R$ 130', ['Subiu 5%', 'Custa R$ 30']], ['Foram 30 por cento e dois meses depois parou.', 'Foram 102 dias', ['Subiu 30%']],
    ['Dois vírgula cinco por cento e vinte clientes.', 'Foram 120 clientes', ['Subiu 2,5%']], ['Três e meio por cento e vinte clientes.', 'Foram 120 clientes', ['Foram 20 clientes']], ['Foram 2,5 por\ncento e vinte clientes.', 'Foram 120 clientes', ['Subiu 2,5%']]]) { assert.equal(afirma(avisa, fonte).length, 1, `${avisa} <- ${fonte}`); for (const x of quieto) assert.deepEqual(afirma(x, fonte), [], `${x} <- ${fonte}`); }
  assert.deepEqual(afirma('Custa R$ 120', 'Vendi por cento e vinte reais.'), []); assert.deepEqual(afirma('Foram 120 mil', 'Passou por cento e vinte mil pessoas.'), []);
});
test('milhão e bilhão valem pelo número inteiro, por extenso e em algarismos', () => {
  for (const fonte of ['Faturou um milhão e duzentos mil reais.', 'Faturou 1 milhão e 200 mil reais.', 'Faturou 1 milhão e duzentos mil reais.', 'Faturou R$ 1 milhão e 200 mil.', 'Faturou um milhão duzentos mil reais.']) {
    for (const x of ['Faturou R$ 1,2 milhão', 'Faturou R$ 1.200.000', 'Faturou R$ 1 milhão e 200 mil', 'Faturou 1 milhão e 200 mil reais', 'Mais de R$ 1 milhão']) assert.deepEqual(afirma(x, fonte), [], `${x} <- ${fonte}`); for (const x of ['Faturou R$ 200 mil', 'Faturou R$ 1 milhão', 'Foram 200 mil']) assert.equal(afirma(x, fonte).length, 1, `${x} <- ${fonte}`);
  }
  for (const [texto, fonte] of [['Vale 2,3 bilhões', 'Vale dois bilhões e trezentos milhões.'], ['Vale 2.300.040.005', 'Dois bilhões, isto é, dois bilhões trezentos milhões quarenta mil e cinco.'], ['Fez 2,5 milhões', 'Fez dois milhões e meio.'], ['Fez 2 milhões e meio', 'Fez dois milhões e meio.'], ['Fez 2,5 milhões', 'Fez 2 milhões e meio.'], ['Fez 25 milhões', 'Fez vinte e cinco milhões.'], ['Vale 2 bilhões e 300 milhões', 'Vale 2,3 bi.']]) assert.deepEqual(afirma(texto, fonte), [], `${texto} <- ${fonte}`);
  for (const [texto, fonte] of [['Fez 300 bolos', 'Fez dois milhões e trezentos.'], ['Fez 2 milhões', 'Fez dois milhões e meio.'], ['Vale 300 milhões', 'Vale dois bilhões e trezentos milhões.']]) assert.equal(afirma(texto, fonte).length, 1, `${texto} <- ${fonte}`);
  assert.deepEqual(afirma('Fez 1 milhão e 200 mil vendas'), ['1 milhão e 200 mil vendas']); assert.deepEqual(afirma('Fez 2 milhões, 300 mil por mês'), ['2 milhões', '300 mil']); assert.deepEqual(numerosSemFonte('10 mil e 12%', []), ['10 mil', '12%']);
});
test('de um valor a outro são dois números, com a unidade dita duas vezes', () => {
  for (const fonte of ['Entre 1 milhão e 2 milhões.', 'Entre um milhão e dois milhões.', 'Entre 1 milhão e dois milhões de reais.']) { assert.deepEqual(afirma('Faturou R$ 3 milhões', fonte), ['R$ 3 milhões'], fonte); for (const x of ['Faturou R$ 1 milhão', 'Faturou R$ 2 milhões', 'Entre 1 milhão e 2 milhões', 'De R$ 1 milhão a R$ 2 milhões']) assert.deepEqual(afirma(x, fonte), [], `${x} <- ${fonte}`); }
  assert.deepEqual(afirma('Entre 1 milhão e 2 milhões', 'Fez 1 milhão num ano, 2 milhões no outro.'), []); assert.deepEqual(afirma('Entre 1 milhão e 2 milhões'), ['1 milhão', '2 milhões']);
  const f = 'Custa entre cinco mil e dez mil reais.'; assert.deepEqual(afirma('Custa R$ 5.010', f), ['R$ 5.010']); for (const x of ['Custa R$ 5 mil', 'Custa R$ 10 mil']) assert.deepEqual(afirma(x, f), [], x);
  assert.deepEqual(afirma('Vale R$ 1 milhão', 'Entre cem mil e um milhão.'), []); for (const x of ['Vale R$ 100 mil', 'Vale R$ 200 mil']) assert.deepEqual(afirma(x, 'Entre cem mil e duzentos mil.'), [], x);
  assert.deepEqual(afirma('Foram 3 mil e duzentos', 'Foram três mil e duzentos.'), []); assert.deepEqual(afirma('Foram R$ 2,5 mil', 'Foram dois vírgula cinco mil reais.'), []);
});
test('"e uma semana" depois de um valor não é mais uma unidade dele', () => {
  for (const [texto, fonte] of [['Gastou R$ 5 mil e uma semana inteira', 'Gastei R$ 5 mil no curso.'], ['Investiu R$ 2 mil e um fim de semana', 'Investi 2 mil reais e o sábado.'], ['Vendeu 1 milhão e uma equipe nasceu', 'Vendeu 1 milhão.'], ['Gastou R$ 5 mil', 'Gastei R$ 5 mil e uma semana inteira.'], ['Faturou R$ 10 mil', 'Faturei R$ 10 mil e dois meses depois dobrei.'], ['Faturou R$ 10 mil', 'Faturei dez mil e um mês depois dobrei.'], ['Gastou R$ 10 mil', 'Gastei dez mil e uma semana.'], ['Foram 3.200', 'Foram 3 mil e duzentos.'], ['Em 2001 abriu', 'Em dois mil e um abri a loja.']]) assert.deepEqual(afirma(texto, fonte), [], `${texto} <- ${fonte}`);
  assert.deepEqual(afirma('Gastou R$ 5 mil e uma semana inteira'), ['R$ 5 mil']);
});
