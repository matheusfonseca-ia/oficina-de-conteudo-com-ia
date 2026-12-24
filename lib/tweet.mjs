// The text of a Tweet slide: paragraphs, **bold** and how much fits. Pure — no node:* imports, because the page (src/) bundles it too.
export const LIMITE_SEM_IMAGEM = 400, LIMITE_COM_IMAGEM = 240;
export const ALTURA_MINIMA_DA_IMAGEM = 320;

const NEGRITO = /\*\*([^]+?)\*\*/g; // a pair may cross lines and paragraphs
let segmentador; // made at the first use: an old browser without it still opens the page

// Repeated spaces go, line breaks stay, and never more than one blank line in a row. Nothing is cut.
export const limparTweet = v => (typeof v === 'string' || typeof v === 'number' ? String(v) : '').replace(/\r\n?|[\u2028\u2029\v\f]/g, '\n').replace(/[^\S\n]+/g, ' ').replace(/ ?\n ?/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
// → one list per line, each with its pieces; a blank line is []. A ** without its pair is ordinary text.
export function partesDoTweet(texto) {
  const linhas = [[]], por = (trecho, negrito) => trecho.split('\n').forEach((t, i) => { if (i) linhas.push([]); if (t) linhas.at(-1).push({ texto: t, negrito }); });
  let fim = 0;
  for (const m of texto.matchAll(NEGRITO)) { por(texto.slice(fim, m.index), false); por(m[1], true); fim = m.index + m[0].length; }
  por(texto.slice(fim), false);
  return linhas;
}
// The text as the slide shows it: the pairs leave their ** behind, and one without a pair stays there to be seen. Whoever counts,
// warns or writes the caption starts from here, so all of them agree with the picture.
export const semNegrito = texto => texto.replace(NEGRITO, '$1');
export const negritoAberto = texto => semNegrito(texto).includes('**');
// What the reader sees as one letter counts as one: a flag, a skin tone or a family is a single emoji.
export function letrasDoTweet(texto) { segmentador ||= new Intl.Segmenter('pt-BR', { granularity: 'grapheme' }); let n = 0; for (const _ of segmentador.segment(semNegrito(texto))) n++; return n; }
