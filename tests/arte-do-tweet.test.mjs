import test from 'node:test';
import assert from 'node:assert/strict';
import { escolherImagens, pedidoDaArte, pedidoDoOlhar, vaiEmPar, vaiSozinha } from '../lib/arte-do-tweet.mjs';
import { limparSlide } from '../lib/carrossel.mjs';

const W = 'web-aaaaaaaaaaaa';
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
test('o pedido da arte: capa que mostra o que diz, par em que as duas têm a ver, e nada com cara de IA ou de banco de imagem', () => {
  const p = arte(); for (const x of [/[Dd]o primeiro slide mostra o que o texto dele diz/, /as duas têm a ver com o texto daquele slide/, /feita por IA/, /banco de imagem/, /contradiz o texto/]) assert.match(p, x); assert.doesNotMatch(p, /coisa do próprio dono/);
  const olhar = pedidoDoOlhar({ fotosDosSlides: 'x', slides: 'x', dele: [], tema: '', fatos: '', achados: [], pedido: null, daWeb: [], fotos: '' }); for (const x of [/feita por IA/, /contradiz o texto/]) assert.match(olhar, x);
});
test('slide com coisa do próprio dono: só foto dele', () => { const p = arte({ doDono: { s8: 'o kit' } }); assert.match(p, /## Slides que mostram coisa do próprio dono\n- s8: o kit\n[^#]*só foto dele/); });
test('o lembrete de foto fica no Tweet e não existe nos outros slides', () => {
  assert.equal(limparSlide({ tipo: 'tweet', campos: { texto: 'a' }, fotoSua: 'o kit' }, 's1').fotoSua, 'o kit'); assert.equal('fotoSua' in limparSlide({ tipo: 'tweet', campos: { texto: 'a' }, fotoSua: 7 }, 's1'), false); assert.equal('fotoSua' in limparSlide({ tipo: 'frase', campos: { frase: 'a' }, fotoSua: 'o kit' }, 's1'), false);
});
