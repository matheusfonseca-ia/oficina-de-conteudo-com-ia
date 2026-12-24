import test from 'node:test';
import assert from 'node:assert/strict';
import { LIMITE_COM_IMAGEM, LIMITE_SEM_IMAGEM, letrasDoTweet, limparTweet, negritoAberto, partesDoTweet, semNegrito } from '../lib/tweet.mjs';

const n = texto => ({ texto, negrito: true }), c = texto => ({ texto, negrito: false });
test('parágrafos, linhas e negrito', () => {
  assert.deepEqual(partesDoTweet('Oi **você**.\n\n1️⃣ a\n2️⃣ b'), [[c('Oi '), n('você'), c('.')], [], [c('1️⃣ a')], [c('2️⃣ b')]]);
  assert.equal(letrasDoTweet('**abc** 👩🏽‍🍳'), 5);
  assert.equal(negritoAberto('a **b'), true); assert.deepEqual(partesDoTweet('a **b'), [[c('a **b')]]);
  assert.equal(limparTweet('a\r\n\n\n\nb  '), 'a\n\nb');
});
test('negrito que atravessa linhas vale em todas elas', () => {
  assert.deepEqual(partesDoTweet('x **a\nb** y'), [[c('x '), n('a')], [n('b'), c(' y')]]);
  assert.deepEqual(partesDoTweet('**a\n\nb**'), [[n('a')], [], [n('b')]]); assert.equal(negritoAberto('**a\n\nb**'), false);
});
test('asterisco sozinho, sobrando ou em sequência não quebra nada', () => {
  assert.equal(negritoAberto('2 * 3 = 6'), false); assert.equal(negritoAberto('**a** e **b'), true); assert.equal(negritoAberto('****'), true);
  assert.deepEqual(partesDoTweet('**a** e **b'), [[n('a'), c(' e **b')]]); assert.deepEqual(partesDoTweet('****'), [[c('****')]]);
  assert.deepEqual(partesDoTweet(''), [[]]);
});
test('emoji composto, bandeira e número com moldura contam uma letra cada', () => {
  for (const e of ['👩🏽‍🍳', '🇧🇷', '1️⃣', '👨‍👩‍👧‍👦', '❤️']) assert.equal(letrasDoTweet(e), 1, e);
  assert.equal(letrasDoTweet('a\n\nb'), 4); assert.equal(semNegrito('A **IA** voltou\n\n**Agora**'), 'A IA voltou\n\nAgora');
});
test('texto limpo: espaços repetidos saem, parágrafos ficam e nada é cortado', () => {
  assert.equal(limparTweet('\n\n  oi\t  você \n  tudo?\u2028sim\n \n \n fim '), 'oi você\ntudo?\nsim\n\nfim');
  assert.equal(limparTweet('a'.repeat(5000)).length, 5000); assert.deepEqual([null, undefined, {}, 7].map(limparTweet), ['', '', '', '7']);
});
test('os dois limites, tirados da medição dos slides', () => assert.deepEqual([LIMITE_SEM_IMAGEM, LIMITE_COM_IMAGEM], [400, 240]));
