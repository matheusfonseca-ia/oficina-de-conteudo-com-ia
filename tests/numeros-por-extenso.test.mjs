import test from 'node:test';
import assert from 'node:assert/strict';
import { lerNumeros } from '../lib/numeros-por-extenso.mjs';

const valores = texto => lerNumeros(texto).filter(n => !n.vago).map(n => n.valor);
// A second way of writing the numbers, that knows nothing of the reader.
const ATE_19 = 'zero um dois três quatro cinco seis sete oito nove dez onze doze treze quatorze quinze dezesseis dezessete dezoito dezenove'.split(' '), DEZENAS = '- - vinte trinta quarenta cinquenta sessenta setenta oitenta noventa'.split(' '), CENTENAS = '- cento duzentos trezentos quatrocentos quinhentos seiscentos setecentos oitocentos novecentos'.split(' ');
function ate999(n) { if (n === 100) return 'cem'; const c = Math.floor(n / 100), r = n % 100, d = Math.floor(r / 10), u = r % 10; return [c && CENTENAS[c], r && r < 20 ? ATE_19[r] : d && DEZENAS[d], r >= 20 && u && ATE_19[u]].filter(Boolean).join(' e '); }
function porExtenso(n) {
  const mi = Math.floor(n / 1e6), mil = Math.floor(n / 1000) % 1000, r = n % 1000, partes = [mi && `${ate999(mi)} ${mi > 1 ? 'milhões' : 'milhão'}`, mil && (mil > 1 ? `${ate999(mil)} mil` : 'mil'), r && ate999(r)].filter(Boolean);
  return partes.map((p, i) => (i === 0 ? p : `${i === partes.length - 1 && (r === 0 || r < 100 || r % 100 === 0) ? ' e ' : ' '}${p}`)).join('');
}
function sorteio(semente) { let s = semente; return () => { s = (s * 1664525 + 1013904223) % 4294967296; return s / 4294967296; }; }
const algum = r => Math.floor(10 ** (r() * 9)) || 1; // as many small ones as big ones

test('a ajuda do teste escreve como se escreve', () => {
  for (const [n, t] of [[21, 'vinte e um'], [100, 'cem'], [1200, 'mil e duzentos'], [1250, 'mil duzentos e cinquenta'], [2005, 'dois mil e cinco'], [1200000, 'um milhão e duzentos mil'], [999999999, 'novecentos e noventa e nove milhões novecentos e noventa e nove mil novecentos e noventa e nove']]) assert.equal(porExtenso(n), t);
});
test('ida e volta: 2.000 números de 1 a 999.999.999, ditos inteiros ou com "e" em toda parte', () => {
  const r = sorteio(7), numeros = [1, 999_999_999, 100, 1000, 1001, 100_000, 1_000_000, 100_000_100, ...Array.from({ length: 1992 }, () => algum(r))];
  for (const n of numeros) { const t = porExtenso(n); assert.deepEqual(valores(`Foram ${t} pessoas.`), [n], t); const comE = t.replace(/(mil|milhão|milhões) (?!e )(?=\p{L})/gu, (m, x) => (x === 'mil' || !/^mil\b/.test(m) ? `${x} e ` : m)).replace(/ e mil\b/g, ' mil'); assert.deepEqual(valores(comE), [n], comE); }
});
// "vinte e cinco mil" is one number for anybody: what comes after "e" cannot be the end of the number that was open.
const ORDEM = p => (p === 'mil' ? 4 : /^milh/.test(p) ? 5 : p === 'cem' ? 1 : CENTENAS.includes(p) ? 3 : DEZENAS.includes(p) ? 2 : 1);
const escalaDe = (t, onde) => { const l = t.split(' ').filter(p => /^mil/.test(p)); return !l.length ? 0 : onde === 'fim' && !/^mil/.test(t.split(' ').at(-1)) ? 0 : ORDEM(l.at(onde === 'fim' ? -1 : 0)); };
const doisNumeros = (a, b) => escalaDe(b, 'começo') >= escalaDe(a, 'fim') && (/^mil/.test(a.split(' ').at(-1)) || ORDEM(b.split(' ')[0]) >= ORDEM(a.split(' ').at(-1)));
test('500 pares em que o segundo não é de escala menor são dois números', () => {
  const r = sorteio(11), ligas = [' e ', ' a ', ' ou ', ', ']; let feitos = 0, comE = 0;
  while (feitos < 500) { const a = algum(r), b = algum(r), liga = ligas[feitos % 4], [x, y] = [porExtenso(a), porExtenso(b)]; if (!doisNumeros(x, y)) continue; feitos++; comE += liga === ' e '; assert.deepEqual(valores(`entre ${x}${liga}${y} reais`), [a, b], `${x}${liga}${y}`); }
  assert.equal(comE, 125);
});
test('algarismos e palavras se juntam pela mesma regra', () => {
  for (const [texto, quais] of [['1 milhão e 200 mil', [1_200_000]], ['1 milhão e 2 milhões', [1e6, 2e6]], ['1 milhão num ano, 2 milhões no outro', [1e6, 2e6]], ['2 bilhões e 300 milhões e 40 mil', [2_300_040_000]], ['3 mil e duzentos', [3200]], ['um milhão e 200 mil', [1_200_000]], ['5 mi e 300 mil', [5_300_000]], ['10mil', [10_000]], ['cinco mil e dez mil', [5000, 10_000]], ['cem mil e um milhão', [100_000, 1e6]], ['cem mil e duzentos mil', [100_000, 200_000]],
    ['dois milhões e meio', [2_500_000]], ['dois vírgula cinco mil', [2500]], ['dois vírgula zero cinco', [2.05]], ['três e quatro', [3, 4]], ['dez e vinte', [10, 20]], ['cem e duzentos', [100, 200]], ['vinte e trinta e dois', [20, 32]], ['mil. Duzentos', [1000, 200]], ['mil e\n\nduzentos', [1000, 200]], ['constructor e __proto__ e toString mil', [1000]]]) assert.deepEqual(valores(texto), quais, texto);
  const [n] = lerNumeros('Fez 1 milhão e 200 mil.'); assert.deepEqual([n.inicio, n.fim, n.composto, n.digitos], [4, 22, true, true]);
});
test('número com vírgula ou ponto, colado em letra ou com "por cento" não vira outro número', () => {
  for (const [texto, quais] of [['2,5 mil', [2500]], ['1.200 mil', []], ['G1 mil', []], ['10h30', [10]], ['dez por cento e vinte clientes', [10, 20]], ['30 por cento e dois', [30, 2]], ['vendi por cento e vinte', [120]], ['por cento', []], ['um pouco', []]]) assert.deepEqual(valores(texto), quais, texto);
});
test('quantia vaga é marcada, inteira', () => {
  for (const texto of ['vinte e poucos', 'cento e poucos', 'cento e um pouco', 'trinta e tantos mil', 'cento e tantos mil', 'três e meio', 'dois mil e duzentos e poucos']) { const l = lerNumeros(`Foram ${texto} ali`); assert.deepEqual(l.map(n => n.vago), [true], texto); assert.equal(l[0].fim, `Foram ${texto}`.length, texto); }
});
test('não trava com texto enorme', () => {
  for (const parte of ['duzentos e ', 'trezentos e duzentos e vinte e ', 'mil ', 'cento e ', 'um milhão e ', '200 milhões e ', 'dois vírgula zero ', 'por cento ', 'e ', ' ']) { const texto = parte.repeat(Math.ceil(300_000 / parte.length)), inicio = performance.now(); lerNumeros(texto); assert.ok(performance.now() - inicio < 2000, `${parte}: ${Math.round(performance.now() - inicio)} ms`); }
});
test('depois da escala, unidade só entra no número quando é dele', () => {
  for (const [texto, quais] of [['5 mil e uma semana', [5000, 1]], ['5 mil e dois', [5000, 2]], ['5 mil e vinte', [5000, 20]], ['3 mil e cem', [3100]], ['3 mil e cento e vinte', [3120]], ['1 milhão e cinco mil', [1_005_000]], ['dez mil e um mês depois', [10_000, 1]], ['um milhão e uma equipe nova', [1e6, 1]],
    ['mil e uma noites', [1001]], ['dois mil e um reais', [2001]], ['dois mil e um', [2001]], ['dois mil e um.\n\nDepois', [2001]], ['mil e um por cento', [1001]], ['ano de dois mil e um abri', [2001]], ['mil cento e um cliente', [1101]]]) assert.deepEqual(valores(texto), quais, texto);
});
