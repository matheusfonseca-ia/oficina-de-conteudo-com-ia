import test from 'node:test';
import assert from 'node:assert/strict';
import { alternarNegrito, estaEmNegrito } from '../src/negrito.js';

// [ and ] are the selection.
const ler = s => { const de = s.indexOf('['), t = s.replace('[', ''), ate = t.indexOf(']'); return [t.replace(']', ''), de, ate]; };
const clicar = s => { const r = alternarNegrito(...ler(s)); return r && `${r.texto.slice(0, r.de)}[${r.texto.slice(r.de, r.ate)}]${r.texto.slice(r.ate)}`; };
test('Negrito marca a seleção, e de novo desmarca, com as mesmas palavras selecionadas', () => {
  assert.equal(clicar('Vendi [300 bolos] num ano.'), 'Vendi **[300 bolos]** num ano.');
  assert.equal(clicar('Vendi **[300 bolos]** num ano.'), 'Vendi [300 bolos] num ano.');
  assert.equal(clicar('Vendi [**300 bolos**] num ano.'), 'Vendi [300 bolos] num ano.', 'os ** também selecionados');
  assert.equal(clicar('Vendi[ 300 bolos ]num ano.'), 'Vendi **[300 bolos]** num ano.', 'o espaço das pontas fica de fora');
});
test('sem seleção, vale a palavra em que o cursor está', () => {
  assert.equal(clicar('Vendi 300 bo[]los hoje'), 'Vendi 300 **[bolos]** hoje'); assert.equal(clicar('Vendi 300 bolos[]'), 'Vendi 300 **[bolos]**');
  assert.equal(clicar('Vendi 300 **bo[]los** hoje'), 'Vendi 300 [bolos] hoje'); assert.equal(clicar('[]'), null); assert.equal(clicar('a\n\n[]\n\nb'), null, 'numa linha vazia não há o que marcar');
});
test('um pedaço de um negrito maior', () => {
  assert.equal(clicar('**um [dois] três**'), '**um** [dois] **três**'); assert.equal(clicar('[um **dois** três]'), '**[um dois três]**', 'parte em negrito: tudo fica');
  assert.equal(clicar('**um** [dois]'), '**um** **[dois]**', 'dois negritos vizinhos');
});
test('parágrafos e emojis', () => {
  assert.equal(clicar('[um\n\ndois] fim'), '**[um\n\ndois]** fim'); assert.equal(clicar('oi [👩‍🍳 bolo] 🇧🇷'), 'oi **[👩‍🍳 bolo]** 🇧🇷');
});
test('** sem par: o negrito novo vale, e nenhuma palavra se perde', () => {
  for (const s of ['a ** [b] c', '**a [b] c', 'a [b] ** c']) {
    const r = alternarNegrito(...ler(s)); assert.ok(r, s); assert.equal(estaEmNegrito(r.texto, r.de, r.ate), true, s);
    assert.equal(r.texto.replaceAll('*', '').replace(/\s+/g, ' ').trim(), ler(s)[0].replaceAll('*', '').replace(/\s+/g, ' ').trim());
  }
});
test('** sem par: só sai o que atrapalha, e os que ela digitou de propósito ficam', () => {
  assert.equal(clicar('2**3 e 4 [bolos] hoje'), '23 e 4 **[bolos]** hoje', 'antes do negrito novo ele fecharia errado');
  assert.equal(clicar('4 [bolos] hoje, 2**3'), '4 **[bolos]** hoje, 2**3', 'depois, não atrapalha');
  assert.equal(clicar('**a** e [c], 2**3'), '**a** e **[c]**, 2**3', 'os pares que já havia ficam'); assert.equal(clicar('nota * e [c]'), 'nota * e **[c]**', 'asterisco sozinho nunca sai');
});
test('estaEmNegrito: só quando tudo está', () => {
  assert.equal(estaEmNegrito(...ler('**[a b]** c')), true); assert.equal(estaEmNegrito(...ler('**[a b** c]')), false); assert.equal(estaEmNegrito('', 0, 0), false);
});
