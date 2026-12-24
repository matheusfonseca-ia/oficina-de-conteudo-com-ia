// The Tweet: a look that comes with the Oficina, the same for every student. It stands where a style stands in `montarPagina`,
// but draws its slide by itself, from the texts and the images, instead of filling in a template. Only text ever comes from the student.
import fs from 'node:fs';
import path from 'node:path';
import { FONTES, sha } from './pagina-de-slides.mjs';
import { ALTURA_MINIMA_DA_IMAGEM, LIMITE_SEM_IMAGEM, partesDoTweet } from './tweet.mjs';

const UMA = 640, PAR = 560; // the most an image may take of the height
const INTER = FONTES.find(f => f.id === 'inter').arquivo;
// The slide shows 18 lines and a bit before its edge. Past this nothing else would be seen, and every line and piece costs time to measure.
const MAX_LINHAS = 20, MAX_PEDACOS = 1000, MAX_LETRAS = 4000;
const no = (tag, attrs, ...filhos) => ({ tag, attrs, filhos });
const caixa = (classe, ...filhos) => no('div', { class: classe }, ...filhos);

// The capitals of Inter sit in the middle of the line box: that is what puts name, badge and @ in their places.
// 59 px is 1.35 of 44, whole, so that the lines fall on whole pixels: 17 of them fit without an image and 10 with one.
// No optical sizing: at this size Inter would change into its display drawing, which is not the one of a tweet.
const CSS = `.slide{background:var(--cor-fundo);font-optical-sizing:none}
.tweet{display:flex;flex-direction:column;padding:90px 80px}
.tweet .tudo{margin:auto 0}
.tweet .perfil{display:flex;align-items:center;gap:20px;height:100px}
.tweet .retrato{flex:none;width:100px;height:100px;border-radius:50%;overflow:hidden}
.tweet .retrato img{display:block;width:100%;height:100%;object-fit:cover}
.tweet .letra{background:#7856ff;color:#fff;font-size:48px;font-weight:700;line-height:100px;text-align:center}
.tweet .quem{min-width:0;padding-bottom:3px}
.tweet .linha{display:flex;align-items:center;gap:8px}
.tweet .nome{min-width:0;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;font-size:36px;font-weight:700;line-height:48px}
.tweet .selo{flex:none;width:32px;height:32px}
.tweet .arroba{margin-top:-7px;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;font-size:28px;line-height:36px;color:var(--cor-apoio)}
.tweet .texto{margin-top:61px;font-size:44px;line-height:59px;overflow-wrap:anywhere}
.tweet .demais{min-height:1200px}
.tweet .texto p{margin:0;min-height:59px}
.tweet .texto b{font-weight:700}
.tweet .imagem{border-radius:24px}
.tweet .uma,.tweet .par{margin:72px auto 0}
.tweet .par{display:flex;gap:16px}
.tweet .par .imagem{width:452px;height:100%}`;

const SELO = no('svg', { class: 'selo', viewBox: '0 0 32 32' }, no('circle', { cx: 16, cy: 16, r: 15, fill: 'var(--cor-destaque)' }), no('path', { d: 'M8.5 16.5 14 22 23.5 10.5', fill: 'none', stroke: '#fff', 'stroke-width': 3.2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }));
const primeiraLetra = nome => (nome.match(/[\p{L}\p{N}]/u)?.[0] || [...nome][0] || '').toUpperCase();

// The beginning of the text, as much as can show. `demais`: something was left out, so the box is made taller than the slide holds
// and the measuring says that it did not fit, whatever the letters are. Only the drawing is shortened, never what is kept.
function oQueAparece(linhas) {
  let pedacos = MAX_PEDACOS, letras = MAX_LETRAS, demais = linhas.length > MAX_LINHAS;
  const vistas = linhas.slice(0, MAX_LINHAS).map(linha => linha.flatMap(p => {
    if (pedacos <= 0 || letras <= 0) { demais = true; return []; }
    const texto = p.texto.slice(0, letras); if (texto.length < p.texto.length) demais = true;
    pedacos--; letras -= texto.length; return [{ ...p, texto }];
  }));
  return { vistas, demais };
}

// `retrato` and `imagens`: the <img> of each one, already cropped as the student chose. The height of the images is worked out in the
// page (lib/medidor-de-slides.js), from what the text leaves: `data-encaixe` says between how much and how much.
function desenhar(slide, { fixos, retrato, imagens }) {
  const { vistas, demais } = oQueAparece(partesDoTweet(slide.campos.texto)), texto = vistas.map(linha => no('p', {}, ...linha.map(p => (p.negrito ? no('b', {}, p.texto) : p.texto))));
  // The name is not measured: a long one ends in "…" on purpose.
  const partes = [caixa('perfil', retrato ? caixa('retrato', retrato) : caixa('retrato letra', primeiraLetra(fixos.nome || '')), caixa('quem', caixa('linha', caixa('nome', fixos.nome || ''), SELO), no('div', { class: 'arroba', 'data-fixo': 'arroba' }, fixos.arroba || ''))), no('div', { class: demais ? 'texto demais' : 'texto', 'data-campo': 'texto' }, ...texto)];
  if (imagens.length === 1) partes.push(no('div', { class: 'imagem uma', 'data-visual': '', 'data-encaixe': `${ALTURA_MINIMA_DA_IMAGEM} ${UMA}`, 'data-proporcao': slide.imagem.largura / slide.imagem.altura }, imagens[0]));
  if (imagens.length === 2) partes.push(no('div', { class: 'par', 'data-encaixe': `${ALTURA_MINIMA_DA_IMAGEM} ${PAR}` }, ...imagens.map(i => no('div', { class: 'imagem', 'data-visual': '' }, i))));
  return [caixa('tudo', ...partes)];
}

// The version comes out of the drawing itself: whatever changes in it, or in the file that works out the size of the images, makes the
// pictures of the Tweets again. Only at the first use: a missing file is a problem of the Tweets, not of the whole Oficina.
const amostra = quantas => desenhar({ campos: { texto: 'a **b**\n\nc' }, imagem: { largura: 3, altura: 2 } }, { fixos: { nome: 'a', arroba: '@a' }, retrato: quantas ? 'r' : null, imagens: Array(quantas).fill('i') });
const combinacoes = [{ nome: 'Tweet', fundo: '#ffffff', texto: '#0f1419', destaque: '#1d9bf0', apoio: '#536471' }];
let versao = null;
export const ESTILO_DO_TWEET = {
  dados: { nome: 'Tweet', combinacoes, limites: { tweet: { texto: LIMITE_SEM_IMAGEM } } }, css: CSS, fontes: { titulo: INTER, texto: INTER }, desenhar,
  get versao() { return versao ||= sha(CSS, JSON.stringify([combinacoes, [0, 1, 2].map(amostra)]), fs.readFileSync(INTER), fs.readFileSync(path.join(import.meta.dirname, 'medidor-de-slides.js'))); },
};
