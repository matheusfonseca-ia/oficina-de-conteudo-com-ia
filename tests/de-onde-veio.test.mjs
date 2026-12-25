import test from 'node:test';
import assert from 'node:assert/strict';
import { CAPA_SEM_IMAGEM } from '../lib/arte-do-tweet.mjs';
import { antesDeAprovar, comAviso, daTarefa, deOndeVeio, listaDeAvisos, motivoDe, recadosDeAgora, tarefaDe } from '../src/de-onde-veio.js';

const slide = (id, mais = {}) => ({ id, avisos: [], foto: null, segunda: null, temFoto: false, ...mais });
const d = (mais = {}) => ({ slides: [slide('s1'), slide('s2'), slide('s3')], fatos: [], historia: '', daWeb: {}, recado: null, podeContarOutra: true, ...mais });
const RUIM = '<img src=x onerror=alert(1)>';

test('os recados vêm um por um, e o da capa sem imagem some quando ela ganha uma; os de antes desta versão, emendados, são um só', () => {
  const recado = `Um aviso.\n${CAPA_SEM_IMAGEM}\nOutro aviso.`, comFoto = [slide('s1', { temFoto: true })]; assert.deepEqual(recadosDeAgora(d({ recado })), ['Um aviso.', CAPA_SEM_IMAGEM, 'Outro aviso.']); assert.deepEqual(recadosDeAgora(d({ recado, slides: comFoto })), ['Um aviso.', 'Outro aviso.']); assert.deepEqual(recadosDeAgora(d()), []);
  assert.deepEqual(recadosDeAgora(d({ recado: `Um aviso. ${CAPA_SEM_IMAGEM} Outro aviso.`, slides: comFoto })), ['Um aviso. Outro aviso.']); assert.deepEqual(recadosDeAgora(d({ recado: CAPA_SEM_IMAGEM, slides: comFoto })), []);
  const h = antesDeAprovar(d(), ['Leia <isto>', 'E isto']); assert.match(h, /A Oficina avisou[\s\S]*<li>Leia &lt;isto(?:>|&gt;)<\/li><li>E isto<\/li>/);
});
test('De onde veio: nada pra mostrar, nada na tela; o que vem de fora é só texto, e só http(s) vira link', () => {
  assert.equal(deOndeVeio(d(), false), '');
  const h = deOndeVeio(d({ historia: RUIM, fatos: [{ fato: RUIM, link: 'https://a.com/1?x="><b>', pagina: RUIM }, { fato: 'Sem link', link: 'javascript:alert(1)', pagina: 'P' }], slides: [slide('s1', { foto: 'web-1', segunda: { foto: 'web-2' } }), slide('s2', { foto: 'web-1' })], daWeb: { 'web-1': { pagina: 'https://www.b.com/x', titulo: '' }, 'web-2': { pagina: 'data:text/html,x', titulo: 'T' }, 'web-3': { pagina: 'https://c.com', titulo: 'Não usada' } } }), true);
  assert.doesNotMatch(h, /<img|javascript:|data:|Não usada/); assert.equal(h.match(/<a /g).length, 2); assert.match(h, /href="https:\/\/a\.com\/1\?x=&quot;&gt;&lt;b&gt;"/); assert.match(h, /Slides 1 e 2: <a href="https:\/\/www\.b\.com\/x" target="_blank" rel="noopener noreferrer">b\.com/); assert.match(h, /2 fatos e 1 imagem/); assert.match(h, /^<details[^>]* open/);
});
test('a tarefa: só quando a história é da Oficina, e o slide ainda existe; sem o campo do servidor, nada muda', () => {
  const tarefa = { slide: 's2', frase: `Anote ${RUIM}` }; assert.equal(tarefaDe(d()), null); assert.equal(tarefaDe(d({ tarefa: null })), null); assert.equal(tarefaDe(d({ tarefa: { slide: 's9', frase: 'x' } })), null); assert.equal(tarefaDe(d({ tarefa, podeContarOutra: false })), null, 'texto colado e vídeo');
  const com = d({ tarefa, fatos: [1, 2, 3].map(n => ({ fato: 'F', link: `https://a.com/${n}`, pagina: 'Jornal' })) }); assert.equal(tarefaDe(com), tarefa); assert.doesNotMatch(daTarefa(com), /<img/); assert.equal(daTarefa(com).match(/<a /g).length, 1, 'um link por site');
  assert.match(antesDeAprovar(com, []), /Você recomendaria isso a um cliente seu\? Pode fazer mal a alguém\?/);
});
test('a história é de gente de verdade: o nome e o ano quando há, e nunca em texto colado nem vídeo', () => {
  const fatos = [{ fato: 'F', link: 'https://a.com/1', pagina: 'Jornal' }], com = gente => antesDeAprovar(d({ gente, fatos }), []);
  assert.match(com({ nome: 'Neide', ano: 2019 }), /A história é de gente de verdade: Neide, contada em 2019\. Abra a página antes de postar\.[\s\S]*href="https:\/\/a\.com\/1"/);
  assert.match(com({ nome: 'Neide', ano: null }), /de verdade: Neide\. Abra a página/); assert.match(com({ nome: null, ano: null }), /de verdade\. Abra a página/); assert.doesNotMatch(com({ nome: RUIM, ano: null }), /<img/);
  assert.equal(com(null), ''); assert.equal(com(undefined), ''); assert.equal(antesDeAprovar(d({ gente: { nome: 'Neide', ano: 2019 }, podeContarOutra: false }), []), '');
  assert.equal(antesDeAprovar(d({ gente: { nome: 'Neide', ano: 2019 }, fatos, tarefa: { slide: 's2', frase: 'Anote.' } }), []).match(/href=/g).length, 1, 'os links aparecem uma vez só');
});
test('antes de aprovar: sem nada aberto, nada a perguntar; com aviso, quantos e em quais slides', () => {
  assert.equal(antesDeAprovar(d(), []), ''); const com = d({ slides: [slide('s1'), slide('s2', { avisos: [{ motivo: `Não achei “${RUIM}”.` }, { motivo: 'Passou.' }] }), slide('s3', { avisos: [{ motivo: 'x' }] })] });
  assert.deepEqual(comAviso(com).map(x => x.n), [2, 3]); const h = antesDeAprovar(com, []); assert.match(h, /2 slides têm aviso/); assert.match(h, /Slide 2<[\s\S]*Passou\.[\s\S]*Slide 3</); assert.doesNotMatch(h, /<img/); assert.match(antesDeAprovar(d(), ['Leia <isto>']), /Leia &lt;isto>|Leia &lt;isto&gt;/);
  assert.equal(listaDeAvisos(d()), ''); assert.match(listaDeAvisos(com), /2 slides pedem/);
});
test('num Tweet o aviso não diz o nome do campo; nos outros fica como o servidor escreveu', () => {
  const falta = { codigo: 'falta-texto', motivo: 'Falta o texto: Texto.' }, sobra = { codigo: 'limite', motivo: 'Texto: passou 60 letras do que cabe com imagem.' }, t = d({ visual: 'tweet' });
  assert.equal(motivoDe(t, falta), 'Este slide está sem texto.'); assert.equal(motivoDe(t, sobra), 'O texto passou 60 letras do que cabe com imagem.'); assert.equal(motivoDe(d({ visual: 'estilo' }), falta), falta.motivo);
});
