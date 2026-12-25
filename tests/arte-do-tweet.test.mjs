import test from 'node:test';
import assert from 'node:assert/strict';
import { apontaPraDele, escolherImagens, pedidoDaArte, pedidoDeNovo, pedidoDoOlhar, vaiEmPar, vaiSozinha } from '../lib/arte-do-tweet.mjs';
import { limparSlide } from '../lib/carrossel.mjs';

const W = 'web-aaaaaaaaaaaa';
test('o texto que aponta pra uma coisa do próprio dono, e o que só parece', () => {
  for (const [texto, oque] of [['Essa samambaia aqui é a minha **maior vergonha** e o meu maior orgulho.', 'a samambaia'], ['Essa daqui é uma das três. Tem quatro anos.\n\nEu não vendo.', 'o que você mostra no texto'], ['Olha esse caderno velho aqui: é meu.', 'o caderno'], ['Nestas marmitas aqui eu ponho feijão.', 'as marmitas']]) assert.equal(apontaPraDele(texto), oque, texto);
  for (const texto of ['Essa história aqui mexe comigo.', 'Uma samambaia é a minha preferida.', 'Essa samambaia aqui é da Célia.', 'Eu ponho a planta aqui.', 'Essa conta aqui eu vejo toda semana.', '', undefined]) assert.equal(apontaPraDele(texto), null, texto);
});
test('imagem sozinha se julga pelo quanto cresce no tamanho em que aparece, e não pela largura', () => {
  const casos = [[634, 663, true, 'em pé: aparece em 612 x 640'], [500, 700, true], [650, 455, false, 'cresceria 41%'], [767, 500, true, '920 / 767 = 1,2'], [760, 500, false], [800, 450, true], [500, 533, false], [500, 534, true], [5040, 3360, true], [2000, 600, false, 'ficaria com 276 de altura'], [2000, 700, true]];
  for (const [largura, altura, serve, porque] of casos) assert.equal(vaiSozinha(W, { largura, altura }), serve, `${largura} x ${altura} ${porque || ''}`);
  assert.equal(vaiSozinha('f1', { largura: 10, altura: 10 }), true, 'a foto do dono é com ele');
});
test('em par, cada uma enche um quadro em pé: também se julga pelo quanto cresce', () => {
  for (const [largura, altura, serve, porque] of [[640, 360, false, 'cresceria 56%'], [650, 455, false, 'cresceria 23%'], [750, 393, false], [640, 480, true], [377, 467, true], [376, 900, false], [800, 400, false, 'vai sozinha, mas não em par']]) assert.equal(vaiEmPar(W, { largura, altura }), serve, `${largura} x ${altura} ${porque || ''}`);
  assert.equal(vaiEmPar('f1', { largura: 10, altura: 10 }), true, 'a foto do dono é com ele');
  const medidas = { [W]: [640, 360], 'web-bbbbbbbbbbbb': [1200, 900], 'web-cccccccccccc': [1200, 900] }, abrir = r => ({ fotoId: r, arquivo: `${r}.png`, largura: medidas[r][0], altura: medidas[r][1] }), escolhe = (p, r = []) => escolherImagens(p, r, abrir).map(i => i.fotoId[4]).join('');
  assert.equal(escolhe([W, 'web-bbbbbbbbbbbb']), 'b', 'a pequena sai, e a outra vai inteira'); assert.equal(escolhe(['web-bbbbbbbbbbbb', 'web-cccccccccccc']), 'bc'); assert.equal(escolhe([W], ['web-cccccccccccc']), 'c');
});
const arte = resto => pedidoDaArte({ slides: 'x', fotos: '', daWeb: ['- s1: web'], abrir: true, notas: null, atuais: [], aprendizados: '', ...resto });
const olhar = resto => pedidoDoOlhar({ fotosDosSlides: 'x', slides: 'x', dele: [], tema: '', fatos: '', achados: [], pedido: null, daWeb: ['- s1: web'], fotos: '', ...resto });
test('o pedido da arte: a capa escolhe antes, entre todas; foto comum da própria coisa serve, a que engana não', () => {
  const p = arte(); for (const x of [/primeiro slide sempre ganha imagem[^\n]*antes dos outros[^\n]*a pessoa, a coisa ou o lugar da história/, /qualquer uma pode ir em qualquer slide/, /as duas têm a ver com o texto daquele slide/, /feita por IA/, /contradiz o texto/]) assert.match(p, x); assert.doesNotMatch(p, /coisa do próprio dono|só serve no slide em que está listada/);
  for (const x of [p, olhar(), pedidoDeNovo({ capa: true, quais: ['s1'], slides: 'x', fatos: '', fotos: '', daWeb: ['- s1: web'], motivos: [] })]) for (const y of [/até de banco de imagens, serve quando mostra a própria coisa/, /outra pessoa no lugar da personagem/, /outra língua/, /assinatura/, /Tamanho não é motivo/, /CPF/, /mais à frente vai revelar/, /slide do meio, sem imagem é melhor/]) assert.match(x, y);
  assert.doesNotMatch(arte({ notas: [{ slide: 's2', nota: 'x' }] }), /antes dos outros/, 'num pedido, só o slide pedido');
});
test('o olhar: capa sem imagem é problema e vem com a troca; num pedido por escrito, não se fala disso', () => {
  const p = olhar(); for (const x of [/primeiro slide sem imagem/, /mesmo que ela esteja em outro slide/, /Antes de tirar uma imagem, procure outra/]) assert.match(p, x); assert.doesNotMatch(p, /só serve no slide/); const q = olhar({ pedido: 'tira a imagem da capa' }); assert.doesNotMatch(q, /primeiro slide sem imagem|mesmo que ela esteja em outro/);
});
test('slide com coisa do próprio dono: só foto dele, menos na capa, que aceita o mesmo objeto comum', () => {
  const p = arte({ doDono: { s8: 'o kit' }, capa: 's1' }); assert.match(p, /## Slides que mostram coisa do próprio dono\n- s8: o kit\n[^#]*só foto dele/); assert.doesNotMatch(p, /objeto igual/);
  const q = arte({ doDono: { s1: 'a sacola' }, capa: 's1' }); assert.match(q, /No primeiro slide[^#]*objeto igual[^#]*nunca de pessoa/); assert.doesNotMatch(q, /deixe sem/);
});
test('o lembrete de foto fica no Tweet e não existe nos outros slides', () => {
  assert.equal(limparSlide({ tipo: 'tweet', campos: { texto: 'a' }, fotoSua: 'o kit' }, 's1').fotoSua, 'o kit'); assert.equal('fotoSua' in limparSlide({ tipo: 'tweet', campos: { texto: 'a' }, fotoSua: 7 }, 's1'), false); assert.equal('fotoSua' in limparSlide({ tipo: 'frase', campos: { frase: 'a' }, fotoSua: 'o kit' }, 's1'), false);
});
