import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { escrever, limparCSS, limparDesenho, limparMolde } from '../lib/limpar-visual.mjs';

const FRASE = '<div class="folha"><div data-visual></div><p class="f" data-campo="frase">exemplo</p><p data-campo="autor"></p></div>';
const LISTA = '<h1 data-campo="titulo"></h1><ul data-lista="itens"><li data-item><span class="n" data-fixo="ordem"></span><span data-campo="item"></span></li></ul><div data-visual></div>';

for (const ruim of ['<script>alert(1)</script>', '<div onclick="x()">a</div>', '<img src="https://x.y/a.png">', '<svg><foreignObject><p>a</p></foreignObject></svg>', '<svg><image href="http://x.y/a.png"/></svg>', '<a href="javascript:x">a</a>', '<iframe></iframe>', '<style>*{}</style>',
  '<SCRIPT>a</SCRIPT>', '<div style="background:url(x)"></div>', '<svg><use href="#a"/></svg>', '<svg><animate attributeName="href"/></svg>', '<svg><rect fill="url(https://x.y)"/></svg>', '<svg><rect id="a" fill="&#106;avascript:x"/></svg>', '<script/x>', '<div class=a>', '<div', '<!doctype html>', '<div><p></div></p>', '<object data="https://a.b"></object>', '<div data-visual="x" srcset="https://a"></div>'])
  test(`recusa ${ruim.slice(0, 40)}`, () => {
    const { arvore, recusados } = limparMolde(FRASE + ruim, 'frase');
    assert.ok(recusados.length); assert.doesNotMatch(escrever(arvore), /script|onclick|https?:|foreignObject|<img|iframe|<style|style=|<use|animate|srcset/i);
  });
test('molde bom passa inteiro, sem nada recusado', () => {
  for (const [html, tipo] of [[FRASE, 'frase'], [LISTA, 'lista']]) assert.deepEqual(limparMolde(html, tipo).recusados, []);
  const saida = escrever(limparMolde(FRASE, 'frase').arvore); assert.match(saida, /<p class="f" data-campo="frase">/);
  assert.deepEqual(limparMolde('<!-- nota -->' + FRASE.replace('<div data-visual>', '<svg xmlns="http://www.w3.org/2000/svg" aria-hidden="true" viewbox="0 0 9 9"><path d="M0 0L9 9" stroke="var(--cor-destaque)"/></svg><div data-visual>'), 'frase').recusados, []);
});
test('texto e atributos saem sempre escapados, mesmo disfarçados', () => {
  const { arvore } = limparMolde('<p data-campo="frase">&lt;script&gt;x&#60;/script&#62; & "a"</p>', 'frase');
  assert.match(escrever(arvore), /&lt;script&gt;x&lt;\/script&gt; &amp;/); assert.doesNotMatch(escrever(arvore), /<script/);
  assert.equal(escrever({ tag: null, filhos: [{ tag: 'div', attrs: { class: 'a"><b' }, filhos: ['<b>'] }] }), '<div class="a&quot;&gt;&lt;b">&lt;b&gt;</div>');
});
for (const ruim of ['@import "a.css";', '.a{background:url(https://x.y/a.png)}', '.a{background:u\\72l(a.png)}', '</style><script>', '@font-face{font-family:x}', '.a{position:fixed}',
  '.a{background:URL ("x")}', '.a{background:image-set("a.png" 1x)}', '.a{width:expression(1)}', '.a{font-family:Arial}', '.a{font:12px Arial}', '.a{animation:x 1s}', '@media print{.a{color:red}}', '.a{color:var(--cor-texto)', '/* aberto', 'body{margin:0}', ':root{--a:1}', '.a{--cor-texto:red}', '.a{color:#fff}', '.a{background:rgb(0 0 0)}', '.a{color:white}', '.a::before{content:"Dica"}', '.a::before{content:attr(class)}', '.a{-webkit-text-fill-color:transparent}', '.a{background-clip:text}', '.a{.b{top:0}}', 'a[href^="http"]{top:0}{', '.a{background-image:src("x")}'])
  test(`CSS recusado: ${ruim}`, () => { const r = limparCSS(ruim); assert.ok(r.recusados.length); assert.doesNotMatch(r.css, /url|@|<|fixed|expression|src\(|image-set|\\/i); });
test('CSS bom passa, preso dentro do slide', () => {
  const r = limparCSS(`/* base */ .slide { background: var(--cor-fundo); padding: 90px 80px }
    .capa h1, .capa .fio > span { font-family: var(--fonte-titulo); font-size: 96px; color: color-mix(in srgb, var(--cor-texto) 80%, transparent); }
    li:nth-child(2)::before { content: "→;"; transform: rotate(-3deg); background: linear-gradient(90deg, var(--cor-destaque), transparent) }
    .p { grid-template-columns: repeat(2, minmax(0, 1fr)); --passo: 12px; }`);
  assert.deepEqual(r.recusados, []);
  assert.match(r.css, /^\.slide\{background:var\(--cor-fundo\);padding:90px 80px\}/); assert.match(r.css, /\.slide \.capa h1,\.slide \.capa \.fio > span\{/); assert.match(r.css, /content:"→;"/);
});
test('CSS com um pedaço ruim perde só o pedaço', () => assert.equal(limparCSS('.a{top:0;background:url(x);left:1px}').css, '.slide .a{top:0;left:1px}'));
test('desenho mantém o gradiente interno e perde o resto', () => {
  const s = limparDesenho('<svg viewBox="0 0 10 10"><defs><linearGradient id="g"><stop offset="0" stop-color="#fff"/></linearGradient></defs><rect width="10" height="10" fill="url(#g)" onload="x()"/><script>x</script></svg>');
  assert.match(s, /url\(#g\)/); assert.match(s, /<linearGradient id="g">/); assert.match(s, /viewBox="0 0 10 10"/); assert.doesNotMatch(s, /onload|script/);
});
test('desenho: tira referência pra fora, aceita cerca de código e tamanho sem viewBox', () => {
  const s = limparDesenho('```svg\n<?xml version="1.0"?><svg width="200" height="100"><rect width="9" height="9" fill="url(#nada)" style="fill:red"/><image href="https://a.b/c.png"/><text font-family="Arial" font-size="40">Olá & tchau</text></svg>\n```');
  assert.match(s, /^<svg viewBox="0 0 200 100">/); assert.doesNotMatch(s, /nada|https|style|Arial|image/); assert.match(s, /Olá &amp; tchau/);
});
test('desenho que não presta vira null', () => {
  for (const ruim of ['', null, 'oi', '<svg viewBox="0 0 1 1"></svg>', '<svg viewBox="0 0 1 1"><script>x</script></svg>', '<svg viewBox="0 0 1 1"><rect></svg>', '<svg><rect width="1" height="1"/></svg>', '<div>a</div>', '<svg viewBox="0 0 1 1">' + '<rect width="1" height="1"/>'.repeat(401) + '</svg>', '<svg viewBox="0 0 1 1"><text>' + 'a'.repeat(60_001) + '</text></svg>'])
    assert.equal(limparDesenho(ruim), null, String(ruim).slice(0, 50));
});
test('limpar duas vezes dá o mesmo resultado', () => {
  const uma = limparDesenho('<svg viewBox="0 0 9 9"><text x="1" y="2">a &lt; b &amp;amp; "c"</text></svg>'); assert.equal(limparDesenho(uma), uma);
});
test('prefixo separa os ids de dois slides na mesma página', () => {
  const { arvore } = limparMolde(FRASE.replace('<div data-visual>', '<svg viewBox="0 0 9 9"><defs><clipPath id="c"><rect width="9" height="9"/></clipPath></defs><g clip-path="url(#c)"><circle r="3"/></g></svg><div data-visual>'), 'frase');
  assert.match(escrever(arvore, { prefixo: 's1-' }), /id="s1-c"[\s\S]*url\(#s1-c\)/);
});
test('molde sem um campo do tipo é recusado com o nome do campo', () =>
  assert.match(limparMolde('<div data-visual></div><h1 data-campo="titulo"></h1>', 'lista').recusados.join(), /itens/));
test('molde: lugar da imagem, campo repetido, campo de outro tipo, item perdido e texto fixo', () => {
  const recusa = (html, tipo, re) => assert.match(limparMolde(html, tipo).recusados.join(' '), re);
  recusa('<p data-campo="frase"></p><p data-campo="autor"></p>', 'frase', /data-visual/);
  recusa(FRASE + '<p data-campo="frase"></p>', 'frase', /"frase" aparece 2/);
  recusa(FRASE + '<p data-campo="titulo"></p>', 'frase', /titulo/);
  recusa(LISTA.replace(' data-item', ''), 'lista', /data-item/);
  recusa(FRASE + '<b></b>', 'frase', /<b>/);
  recusa(FRASE + '<span>Dica</span>', 'frase', /Dica/);
  recusa(FRASE + '<svg viewBox="0 0 1 1"><rect fill="#fff"/></svg>', 'frase', /cor/);
  assert.deepEqual(limparMolde(FRASE + '<span class="aspas">“</span>', 'frase').recusados, []);
});
test('um campo pode ter um lugar com imagem e outro sem, desde que nunca falte', () => {
  const dois = '<div data-so-com-visual><div data-visual></div><p data-campo="frase"></p><p data-campo="autor"></p></div><div data-so-sem-visual><p data-campo="frase"></p><p data-campo="autor"></p></div>';
  assert.deepEqual(limparMolde(dois, 'frase').recusados, []);
  assert.match(limparMolde(dois.replace('data-so-sem-visual><p data-campo="frase"></p>', 'data-so-sem-visual>'), 'frase').recusados.join(), /"frase".*sem imagem/);
});
test('encolher a letra por zoom ou scale não pode: a medida do tamanho não enxerga', () => {
  for (const d of ['zoom: .3', 'scale: .3']) { const { css, recusados } = limparCSS(`.a { ${d}; top: 0 }`); assert.equal(css, '.slide .a{top:0}'); assert.match(recusados[0], /font-size/); }
});
test('o CSS que a instrução do estilo ensina passa no limpador', () => {
  const texto = fs.readFileSync(path.join(import.meta.dirname, '..', 'motor', 'oficina-de-conteudo-motor', 'referencias', 'estilo-de-carrossel.md'), 'utf8');
  const exemplos = [...texto.matchAll(/`(\.[a-z][^`{]*\{[^`]*\})`/g)].map(m => m[1].replace('...', 'color: var(--cor-texto);')); assert.ok(exemplos.length >= 2);
  for (const e of exemplos) assert.deepEqual(limparCSS(e).recusados, [], e);
});
