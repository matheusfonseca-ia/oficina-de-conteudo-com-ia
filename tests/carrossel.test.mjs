import test from 'node:test';
import assert from 'node:assert/strict';
import { quantoLeva } from '../lib/carrossel.mjs';
import { TIPOS, limparSlide, limitesDoEstilo, naoCabe, faltaTexto, mover, tirar, acrescentar, motivoDaRede, chamadaPadrao, lerPedidoDeCarrossel, carrosselEmTexto, numerosForaDe, textoDaChamada, tipoDe, VISUAIS, AJUSTES_PADRAO } from '../lib/carrossel.mjs';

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
test('comentar uma palavra exige a palavra; tema vazio, objetivo e chamada errados são recusados', () => {
  assert.throws(() => lerPedidoDeCarrossel({ de: 'tema', texto: 'x', objetivo: 'contato', chamada: { para: 'comentar', palavra: ' ' } }), /palavra/);
  assert.throws(() => lerPedidoDeCarrossel({ de: 'tema', texto: ' ', objetivo: 'ensinar', chamada: { para: 'seguir' } }), /tema/);
  assert.throws(() => lerPedidoDeCarrossel({ de: 'tema', texto: 'x', objetivo: 'viralizar', chamada: { para: 'seguir' } }), /objetivo/i);
  assert.throws(() => lerPedidoDeCarrossel({ de: 'tema', texto: 'x', objetivo: 'ensinar', chamada: { para: 'constructor' } }), /chamada/i);
  assert.throws(() => lerPedidoDeCarrossel({ de: 'link', texto: 'x', objetivo: 'ensinar', chamada: { para: 'seguir' } }), /tema|texto/);
});
test('de um vídeo pronto: o assunto é opcional, de qualquer tamanho, e vem limpo', () => {
  const pedido = { de: 'video', videoId: 'v1', objetivo: 'ensinar', chamada: { para: 'seguir' } }, limpo = { de: 'video', videoId: 'v1', objetivo: 'ensinar', chamada: { para: 'seguir', palavra: '' }, visual: 'estilo' }, longo = 'a '.repeat(20_000).trim();
  assert.deepEqual(lerPedidoDeCarrossel(pedido), { ...limpo, assunto: '' }); assert.deepEqual(lerPedidoDeCarrossel({ ...pedido, assunto: ' A parte\r\ndo caderno ', texto: 'não conta' }), { ...limpo, assunto: 'A parte\ndo caderno' });
  assert.equal(lerPedidoDeCarrossel({ ...pedido, assunto: longo }).assunto, longo); assert.equal(lerPedidoDeCarrossel({ ...pedido, assunto: { a: 1 } }).assunto, '');
  for (const videoId of [undefined, '', 3]) assert.throws(() => lerPedidoDeCarrossel({ ...pedido, videoId }), /Escolha o vídeo/); assert.throws(() => lerPedidoDeCarrossel({ ...pedido, objetivo: 'x' }), /objetivo/);
});
test('pedido limpo: texto colado mantém os parágrafos e a palavra só vai com "comentar"', () => {
  assert.deepEqual(lerPedidoDeCarrossel({ de: 'texto', texto: ' a\n\nb ', objetivo: 'vender', chamada: { para: 'bio', palavra: 'X' } }), { de: 'texto', texto: 'a\n\nb', objetivo: 'vender', chamada: { para: 'bio', palavra: '' }, visual: 'estilo' });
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

// ---- the Tweet
const tweet = (id, texto = 'Oi ' + id, resto = {}) => limparSlide({ tipo: 'tweet', campos: { texto }, ...resto }, id), foto = (arquivo, largura = 900, altura = 600) => ({ arquivo, largura, altura });
test('o Tweet é um tipo à parte: quem percorre os oito não vê ele', () => {
  assert.deepEqual(VISUAIS, { tweet: 'Tweet', estilo: 'Meu estilo' }); assert.equal('tweet' in TIPOS, false); assert.equal('tweet' in limitesDoEstilo(), false);
  assert.equal(tipoDe('tweet').nome, 'Tweet'); assert.deepEqual(Object.keys(tipoDe('tweet').campos), ['texto']); assert.equal(tipoDe('capa'), TIPOS.capa); for (const x of ['meme', 'constructor', undefined, null]) assert.equal(tipoDe(x), null);
});
test('slide de Tweet: guarda parágrafos, até duas imagens e o recorte de cada uma', () => {
  const s = tweet('s1', ' a\r\n\n\nb ', { imagem: foto('a.jpg'), segunda: foto('b.jpg'), ajustes: { titulo: 'maior', cor: 2, alinhamento: 'centro', enquadramento: { x: 10 }, enquadramentoDaSegunda: { y: 200, zoom: 2 } } });
  assert.equal(s.campos.texto, 'a\n\nb'); assert.equal(s.imagem.arquivo, 'a.jpg'); assert.deepEqual(s.segunda, { arquivo: 'b.jpg', fotoId: null, largura: 900, altura: 600 });
  assert.deepEqual(s.ajustes, { ...AJUSTES_PADRAO, enquadramento: { x: 10, y: 50, zoom: 1 }, enquadramentoDaSegunda: { x: 50, y: 100, zoom: 2 } }, 'tamanho, cor e alinhamento são fixos no Tweet');
  assert.equal(tweet('s1', 'a', { segunda: foto('../b.jpg') }).segunda, null); assert.deepEqual(tweet('s1').ajustes.enquadramentoDaSegunda, { x: 50, y: 50, zoom: 1 });
});
test('sem a primeira imagem, a segunda toma o lugar dela, com o recorte', () => {
  const s = tweet('s1', 'a', { segunda: foto('b.jpg'), ajustes: { enquadramento: { x: 1 }, enquadramentoDaSegunda: { x: 80 } } });
  assert.equal(s.imagem.arquivo, 'b.jpg'); assert.equal(s.segunda, null); assert.equal(s.ajustes.enquadramento.x, 80); assert.equal(s.ajustes.enquadramentoDaSegunda.x, 50);
});
test('os oito tipos não ganham nada do Tweet', () => {
  const s = limparSlide({ tipo: 'frase', campos: { frase: 'a' }, segunda: foto('b.jpg'), ajustes: { enquadramentoDaSegunda: { x: 1 } } }, 's1'); assert.equal('segunda' in s, false); assert.deepEqual(s.ajustes, AJUSTES_PADRAO);
});
test('o Tweet tem dois limites, com e sem imagem, e os ** não contam', () => {
  const sobra = s => naoCabe(s, limitesDoEstilo()).map(x => [x.campo, x.sobra]);
  assert.deepEqual(sobra(tweet('a', `**${'a'.repeat(400)}**`)), []); assert.deepEqual(sobra(tweet('a', 'a'.repeat(403))), [['texto', 3]]);
  assert.deepEqual(sobra(tweet('a', 'a'.repeat(240), { imagem: foto('a.jpg') })), []); assert.deepEqual(sobra(tweet('a', 'a'.repeat(241), { imagem: foto('a.jpg') })), [['texto', 1]]);
  assert.deepEqual(faltaTexto(tweet('a', ' ')), ['texto']);
});
test('no Tweet não há capa presa: o primeiro se move, sai, e o novo nasce Tweet', () => {
  const l = [tweet('a'), tweet('b'), tweet('c')], ids = x => x.map(s => s.id).join('');
  assert.equal(ids(mover(l, 'a', 2, 'tweet')), 'bca'); assert.equal(ids(mover(l, 'c', 0, 'tweet')), 'cab'); assert.equal(ids(tirar(l, 'a', 'tweet')), 'bc'); assert.throws(() => tirar(l.slice(1), 'b', 'tweet'), /pelo menos 2/);
  for (const tipo of [undefined, 'lista', 'capa']) { const r = acrescentar(l, tipo, 'a', 'n', 'tweet'); assert.equal(ids(r), 'anbc'); assert.equal(r[1].tipo, 'tweet'); }
  assert.throws(() => acrescentar(tres, 'tweet', 'b', 'n'), /tipo de slide/i);
});
test('o Tweet em texto sai sem os ** e com os parágrafos', () => assert.equal(carrosselEmTexto([tweet('a', 'A **IA** voltou.\n\nE agora?'), tweet('b')]), 'Slide 1 (Tweet)\nTexto: A IA voltou.\n\nE agora?\n\nSlide 2 (Tweet)\nTexto: Oi b'));

test('quanto leva: o tempo de cada caminho, e quem ainda não tem estilo sabe que ele vem antes', () => {
  for (const pedido of [{ visual: 'tweet', de: 'tema' }, { visual: 'tweet' }]) assert.equal(quantoLeva(pedido, false), 'Costuma levar de 5 a 12 minutos.', 'de um tema ou de uma ideia, com a pesquisa');
  for (const pedido of [{ visual: 'tweet', de: 'texto' }, { visual: 'tweet', de: 'video' }, { visual: 'estilo', de: 'video' }, { visual: 'estilo', de: 'tema' }]) assert.equal(quantoLeva(pedido, true), 'Costuma levar de 2 a 5 minutos.');
  assert.match(quantoLeva({ visual: 'estilo', de: 'tema' }, false), /^Antes dos slides vem o seu estilo.*sala Edição.*de 7 a 10 minutos/);
});
