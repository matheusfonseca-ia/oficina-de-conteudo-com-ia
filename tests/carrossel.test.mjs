import test from 'node:test';
import assert from 'node:assert/strict';
import { TIPOS, limparSlide, limitesDoEstilo, naoCabe, faltaTexto, mover, tirar, acrescentar, motivoDaRede, chamadaPadrao, lerPedidoDeCarrossel, carrosselEmTexto, numerosForaDe, textoDaChamada, AJUSTES_PADRAO } from '../lib/carrossel.mjs';

const slide = (id, tipo = 'frase', campos = { frase: 'Oi ' + id }) => limparSlide({ tipo, campos }, id);
const capa = slide('capa', 'capa', { titulo: 'Capa' });
const tres = [capa, slide('b'), slide('c')], dois = tres.slice(0, 2);
const dez = [capa, ...'bcdefghij'.split('').map(l => slide(l))];

test('o que não cabe é apontado, nunca cortado', () => {
  const s = limparSlide({ tipo: 'capa', campos: { titulo: ` ${'a'.repeat(75)} `, inventado: 'x' } }, 's1');
  assert.equal(s.campos.titulo.length, 75); assert.equal('inventado' in s.campos, false);
  assert.deepEqual(naoCabe(s, limitesDoEstilo()), [{ campo: 'titulo', indice: null, sobra: 5 }]);
});
test('numa lista, diz qual item passou; item a mais também não cabe', () => {
  const s = limparSlide({ tipo: 'lista', campos: { titulo: 'x', itens: ['ok', 'b'.repeat(82), 'c', 'd', 'e', 'seis!'] } }, 's1');
  assert.deepEqual(naoCabe(s, limitesDoEstilo()), [{ campo: 'itens', indice: 1, sobra: 2 }, { campo: 'itens', indice: 5, sobra: 5 }]);
});
test('emoji conta como uma letra', () => assert.deepEqual(naoCabe(limparSlide({ tipo: 'numero', campos: { numero: '🚀'.repeat(12), titulo: 'a' } }, 's'), limitesDoEstilo()), []));
test('o estilo só diminui o limite', () => {
  const l = limitesDoEstilo({ capa: { titulo: 40, apoio: 900 } });
  assert.equal(l.capa.titulo, 40); assert.equal(l.capa.apoio, 110);
});
test('limite absurdo do estilo não passa: nunca menos que a metade do comum', () => {
  const l = limitesDoEstilo({ capa: { titulo: 0, apoio: 'x' }, lista: null, outro: { a: 1 } });
  assert.equal(l.capa.titulo, 35); assert.equal(l.capa.apoio, 110); assert.equal(l.lista.itens, 80); assert.equal('outro' in l, false);
});
test('slide limpo: tipo desconhecido é erro, ajuste fora da lista volta pro padrão', () => {
  assert.throws(() => limparSlide({ tipo: 'meme' }, 's1'), /tipo de slide/i);
  assert.deepEqual(limparSlide({ tipo: 'frase' }, 's1').ajustes, AJUSTES_PADRAO);
  const s = limparSlide({ tipo: 'frase', campos: { frase: 'a\n b' }, ajustes: { titulo: 'gigante', texto: 'menor', alinhamento: 'centro', enquadramento: { x: 300, y: -5, zoom: 9 }, cor: 2, fonte: 'x' },
    imagem: { arquivo: '../../x.png', fotoId: 'f1', largura: 10, altura: 10 }, opcoes: ['f1', 'f2', 'f3', 'f4', 3] }, 's1');
  assert.equal(s.campos.frase, 'a b');
  assert.deepEqual(s.ajustes, { titulo: 'normal', texto: 'menor', alinhamento: 'centro', enquadramento: { x: 100, y: 0, zoom: 3 }, cor: 2 });
  assert.equal(s.imagem, null); assert.deepEqual(s.opcoes, ['f1', 'f2', 'f3']);
});
test('campo obrigatório vazio é apontado', () => {
  assert.deepEqual(faltaTexto(limparSlide({ tipo: 'comparacao', campos: { ladoA: 'Antes', itensA: ['x'] } }, 's')), ['ladoB', 'itensB']);
  assert.deepEqual(faltaTexto(limparSlide({ tipo: 'lista', campos: { titulo: 't', itens: ['um', ''] } }, 's')), ['itens']);
  assert.deepEqual(faltaTexto(capa), []);
});
test('capa sempre primeira, total entre 2 e 10', () => {
  assert.throws(() => mover(tres, 'capa', 2), /capa é sempre o primeiro/i);
  assert.throws(() => mover(tres, 'b', 0), /capa é sempre o primeiro/i);
  assert.throws(() => tirar(tres, 'capa'), /capa/i);
  assert.throws(() => tirar(dois, 'b'), /pelo menos 2/);
  assert.throws(() => acrescentar(dez, 'lista', 'b', 'n'), /até 10/);
  assert.throws(() => acrescentar(tres, 'capa', 'b', 'n'), /capa/i);
  assert.throws(() => mover(tres, 'zz', 1), /não existe mais/);
});
test('mover, tirar e acrescentar devolvem outra lista', () => {
  assert.deepEqual(mover(tres, 'c', 1).map(s => s.id), ['capa', 'c', 'b']); assert.deepEqual(tirar(tres, 'b').map(s => s.id), ['capa', 'c']);
  const nova = acrescentar(tres, 'lista', 'capa', 'n'); assert.deepEqual(nova.map(s => s.id), ['capa', 'n', 'b', 'c']); assert.equal(nova[1].tipo, 'lista');
  assert.deepEqual(tres.map(s => s.id), ['capa', 'b', 'c']);
});
test('redes: quem recebe e por que não', () => {
  for (const r of ['instagram', 'facebook', 'threads', 'linkedin', 'tiktok', 'tiktok_business']) assert.equal(motivoDaRede(r, 10), null);
  for (const r of ['x', 'bluesky']) { assert.equal(motivoDaRede(r, 4), null); assert.match(motivoDaRede(r, 7), /até 4/); }
  for (const r of ['pinterest', 'youtube', 'orkut']) assert.ok(motivoDaRede(r, 4));
});
test('comentar uma palavra exige a palavra; tema e texto têm tamanho máximo', () => {
  assert.throws(() => lerPedidoDeCarrossel({ de: 'tema', texto: 'x', objetivo: 'contato', chamada: { para: 'comentar', palavra: ' ' } }), /palavra/);
  assert.throws(() => lerPedidoDeCarrossel({ de: 'tema', texto: 'a'.repeat(301), objetivo: 'ensinar', chamada: { para: 'seguir' } }), /300/);
  assert.throws(() => lerPedidoDeCarrossel({ de: 'texto', texto: 'a'.repeat(12_001), objetivo: 'ensinar', chamada: { para: 'seguir' } }), /12\.000/);
  assert.throws(() => lerPedidoDeCarrossel({ de: 'tema', texto: ' ', objetivo: 'ensinar', chamada: { para: 'seguir' } }), /tema/);
  assert.throws(() => lerPedidoDeCarrossel({ de: 'tema', texto: 'x', objetivo: 'viralizar', chamada: { para: 'seguir' } }), /objetivo/i);
  assert.throws(() => lerPedidoDeCarrossel({ de: 'tema', texto: 'x', objetivo: 'ensinar', chamada: { para: 'constructor' } }), /chamada/i);
  assert.throws(() => lerPedidoDeCarrossel({ de: 'video', texto: 'x', objetivo: 'ensinar', chamada: { para: 'seguir' } }), /tema|texto/);
});
test('pedido limpo: texto colado mantém os parágrafos e a palavra só vai com "comentar"', () => {
  assert.deepEqual(lerPedidoDeCarrossel({ de: 'texto', texto: ' a\n\nb ', objetivo: 'vender', chamada: { para: 'bio', palavra: 'X' } }), { de: 'texto', texto: 'a\n\nb', objetivo: 'vender', chamada: { para: 'bio', palavra: '' } });
  assert.equal(textoDaChamada({ para: 'comentar', palavra: 'GUIA' }), 'comentar a palavra GUIA');
  assert.deepEqual(['vender', 'contato', 'ensinar'].map(chamadaPadrao), ['bio', 'comentar', 'seguir']);
});
test('o carrossel em texto traz todos os campos na ordem da tela', () => {
  const t = carrosselEmTexto([capa, limparSlide({ tipo: 'passos', campos: { titulo: 'Como', passos: ['um', 'dois'] } }, 'p')]);
  assert.match(t, /Slide 1 \(Capa\)[\s\S]*Capa[\s\S]*Slide 2 \(Passo a passo\)[\s\S]*Como[\s\S]*- um\n- dois/);
});
test('número inventado no desenho é percebido', () => {
  assert.deepEqual(numerosForaDe('<svg><text>73%</text><text>10</text></svg>', ['cresceu 10 vezes']), ['73']);
  assert.deepEqual(numerosForaDe('<svg viewBox="0 0 99 99"><text>R$ 1.500,00</text><text><tspan>2</tspan><tspan>5</tspan></text></svg>', ['custa 1500', 'uns 25']), []);
});
test('os oito tipos', () => assert.deepEqual(Object.keys(TIPOS), ['capa', 'lista', 'numero', 'comparacao', 'passos', 'frase', 'foto', 'chamada']));
