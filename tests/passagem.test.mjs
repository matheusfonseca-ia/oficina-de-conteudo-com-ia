// The pages here were written by us, in the shape of the real ones.
import test from 'node:test';
import assert from 'node:assert/strict';
import { acharPassagem, acharTrecho, emVolta } from '../lib/passagem.mjs';

const PAGINA = `Menu
Uma padaria terá que indenizar um padeiro por informar errado ao sindicato os turnos que ele fez.
Além de não avisar que o curso pago por ela é gratuito para o aluno, a padaria registrou turnos que não aconteceram.
Ao descontar o curso e não anotar isso na folha de turnos encaminhada ao sindicato do bairro, a padaria levou o sindicato a erro, e consequentemente, à cobrança indevida da taxa.
“He didn’t have $1 million—he probably didn’t have $30,000,” daughter Ana told the paper at the time.
Tudo isso, de acordo com a juíza, trouxe “cansaço e aperto”. Ela fixou o valor em R$ 10 mil. Cabe recurso contra a sentença.`;
const passa = (x, opcoes) => acharTrecho(x, PAGINA, opcoes)?.passagem ?? null;

test('literal: aspas, traço, acento, caixa e espaço não contam, e volta com as palavras da página', () => {
  assert.equal(passa('"HE DIDN\'T have $1 million - he probably  didn\'t have $30,000"'), 'He didn’t have $1 million—he probably didn’t have $30,000');
  assert.equal(passa('alem de nao avisar que o curso pago por ela e gratuito'), 'Além de não avisar que o curso pago por ela é gratuito');
  assert.equal(passa('Ela fixou o valor em R$ 10 mil. Cabe recurso contra a sentença'), 'Ela fixou o valor em R$ 10 mil. Cabe recurso contra a sentença.', 'passa de uma frase pra outra');
});
test('quase igual: uma palavra trocada passa; número ou "não" trocado, não', () => {
  assert.ok(passa('Uma padaria terá que indenizar um padeiro por informar errado ao sindicato os horários que ele fez'));
  assert.equal(passa('Além de avisar que o curso pago por ela é gratuito para o aluno, a padaria registrou turnos que não aconteceram'), null, 'sem o "não"');
  assert.equal(passa('trouxe cansaço e aperto. Ela fixou o valor em R$ 20 mil. Cabe recurso contra a sentença'), null, 'outro número');
});
test('o resumo do outro modelo, com outras palavras, não passa', () => {
  for (const x of ['A padaria informou ao sindicato turnos errados do padeiro.', 'ao descontar o curso e não anotar isso na folha enviada ao sindicato, a padaria induziu o sindicato a erro',
    'Para a juíza, isso causou cansaço e aperto, o que gerou dano. O valor foi fixado em R$ 10 mil. Cabe recurso da sentença.', 'ele não sabia de nada disso até a cobrança', '', 'Cabe recurso', undefined]) assert.equal(passa(x), null, x);
});
test('com corte no meio: os pedaços na ordem da página passam; costurados fora de ordem, não, ou só o maior', () => {
  const x = 'Uma padaria terá que indenizar um padeiro [...] a padaria registrou turnos que não aconteceram'; assert.match(passa(x), /^Uma padaria terá[\s\S]*não aconteceram\.$/); assert.equal(passa(x.replace('[...]', '…')), passa(x));
  const costurado = 'a padaria registrou turnos que não aconteceram ... Uma padaria terá que indenizar'; assert.equal(passa(costurado), null); assert.equal(passa(costurado, { doFato: true }), 'a padaria registrou turnos que não aconteceram.'); assert.equal(passa('ninguém disse isto aqui [...] nem isto que está aqui', { doFato: true }), null);
});
test('a passagem que diz aquilo, quando as palavras são outras: do trecho, ou do fato na mesma língua', () => {
  const acha = (...x) => acharPassagem(x, PAGINA)?.passagem ?? null;
  assert.match(acha('ao descontar o curso e não anotar isso na folha enviada ao sindicato, a padaria levou o sindicato a erro'), /^Ao descontar o curso e não anotar isso na folha de turnos encaminhada/);
  assert.match(acha('', 'O padeiro teve turnos informados errado ao sindicato, e a padaria terá que indenizar.'), /^Uma padaria terá que indenizar/);
  assert.equal(acha('A juíza fixou o valor em R$ 25 mil, e cabe recurso contra a sentença'), null, 'o número é outro'); assert.equal(acha('O padeiro abriu a própria loja em outra cidade com a irmã'), null); assert.equal(acha('', ''), null); assert.equal(acharPassagem(['x'], null), null);
});
test('um pedaço da página pra um pedido: em volta do que importa, sem passar do tamanho nem cortar palavra', () => {
  const longa = `${'começo da página. '.repeat(400)}${PAGINA}${' fim da página.'.repeat(400)}`, l = acharTrecho('Ela fixou o valor em R$ 10 mil', longa), m = acharTrecho('Uma padaria terá que indenizar', longa);
  const r = emVolta(longa, [...l.lugares, ...m.lugares], { max: 2000 }); assert.ok(r.length <= 2000 && r.length > 1000, String(r.length)); assert.match(r, /Uma padaria terá[\s\S]*Cabe recurso contra a sentença\./); assert.doesNotMatch(r, /\[…\]/, 'perto um do outro, vai corrido');
  const perto = emVolta(longa, m.lugares, { volta: 40 }); assert.ok(perto.length < 130); assert.match(perto, /Uma padaria terá que indenizar/); assert.equal(emVolta('curta e inteira', [], { max: 100 }), 'curta e inteira'); assert.ok(emVolta(longa, [], { max: 100 }).length <= 100);
  const dois = emVolta(`Primeira cena aqui. ${'x '.repeat(3000)}Segunda cena ali.`, [{ de: 0, ate: 19 }, { de: 6020, ate: 6037 }], { max: 500 }); assert.match(dois, /^Primeira cena[\s\S]*\n\[…\]\n[\s\S]*Segunda cena ali\.$/); assert.ok(dois.length <= 510);
});
test('trecho com corte diz onde está cada pedaço, e a janela leva os dois, sem o que há entre eles', () => {
  const longa = `Primeira cena, a moça entrou na loja vazia. ${'Nada disso importa aqui. '.repeat(1200)}Última cena, o pai voltou com a chave na mão.`, l = acharTrecho('a moça entrou na loja vazia [...] o pai voltou com a chave na mão', longa);
  assert.equal(l.passagem, 'a moça entrou na loja vazia. […] o pai voltou com a chave na mão.'); assert.deepEqual(l.lugares.map(x => longa.slice(x.de, x.ate)), ['a moça entrou na loja vazia.', 'o pai voltou com a chave na mão.']);
  for (const r of [emVolta(longa, l.lugares, { volta: 100 }), emVolta(longa, l.lugares, { max: 3000 })]) { assert.match(r, /^Primeira cena[^]*\n\[…\]\n[^]*chave na mão\.$/); assert.ok(r.length <= 3000, `${r.length}`); }
});
test('citação curta e literal serve pra um fato, nunca pra uma prova; e a passagem achada não pode negar o que o fato diz', () => {
  const p = '“Don’t mess with it too much, OK? Less is more.” It was the last thing her mother told her.\nHer accountants never paid all the taxes that the singer owed. O contador não pagou todos os impostos do cantor no ano passado.', acha = x => acharPassagem([x], p)?.passagem ?? null;
  assert.equal(acharTrecho('Less is more.', p, { doFato: true }).passagem, 'Less is more.”'); assert.equal(acharTrecho('Less is more.', p), null); assert.equal(acharTrecho('Less is less.', p, { doFato: true }), null); for (const x of ['mother', 'less is', 'it was the', 'was the last', 'Less [...] more']) assert.equal(acharTrecho(x, p, { doFato: true }), null, x);
  assert.equal(acha('The accountants of the singer paid all the taxes he owed'), null); assert.match(acha('The accountants of the singer had never paid all the taxes he owed'), /never paid/); assert.equal(acha('O contador pagou todos os impostos do cantor ano passado'), null); assert.match(acha('O contador do cantor não pagou os impostos todos ano passado'), /não pagou/);
});
test('os três pontos da própria página não são corte: a cópia inteira vale, também como prova', async () => {
  const { provado } = await import('../lib/frase-por-frase.mjs'), p = 'Ela disse: “Olha... eu não sei. Mas... vamos ver”, e riu. Depois foi embora pela rua.'; assert.equal(acharTrecho('Olha... eu não sei. Mas... vamos ver', p).passagem, 'Olha... eu não sei. Mas... vamos ver”'); assert.equal(provado('Olha... eu não sei. Mas... vamos ver', [p]), true);
  assert.equal(provado('Olha... eu não sei... foi embora pela rua', [p]), false, 'pedaço curto demais'); assert.equal(provado('Olha... eu sei. Mas... vamos ver', [p]), false); assert.equal(provado('Olha eu não sei [...] foi embora pela rua', [p]), true);
});
test('com um mínimo de cada lado, a janela não encolhe pra caber: quem confere vê o que viu quem escreveu', () => {
  const p = Array.from({ length: 12 }, (_, i) => `cena ${i} aqui. ${'x'.repeat(9)} ${'nada disso. '.repeat(200)}`).join(''), lugares = [...p.matchAll(/cena \d+ aqui\./g)].map(m => ({ de: m.index, ate: m.index + m[0].length })), larga = emVolta(p, lugares, { max: 4000, minimo: 400 }), estreita = emVolta(p, lugares, { max: 4000 }); assert.ok(estreita.length <= 4100); assert.ok(larga.length > 9000); assert.match(larga, /cena 11 aqui/);
  for (const parte of emVolta(p, lugares, { volta: 400 }).split('\n[…]\n')) assert.ok(larga.includes(parte));
});
