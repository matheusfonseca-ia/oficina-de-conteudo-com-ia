// The "Negrito" button of a Tweet: the bold of a stretch of the text goes in, or out, and the same words stay selected. The text keeps its
// **pairs** (lib/tweet.mjs), so here it is opened into letters, each one bold or not, and closed again. Pure: tests/negrito.test.mjs.
import { partesDoTweet } from '../lib/tweet.mjs';

const PAR = /\*\*([^]+?)\*\*/g; // the same pairs as in lib/tweet.mjs
// → [{ c, forte, em }]: the letters without the pairs, and where each one is in the text.
function abrir(texto) {
  const l = []; let fim = 0;
  const por = (ate, forte) => { for (; fim < ate; fim++) l.push({ c: texto[fim], forte, em: fim }); };
  for (const m of texto.matchAll(PAR)) { por(m.index, false); fim += 2; por(m.index + m[0].length - 2, true); fim += 2; }
  por(texto.length, false); return l;
}
const branco = c => /\s/.test(c);
// A pair never opens or closes on a space. `onde[i]`: where the letter i went.
function fechar(l) {
  let texto = '', dentro = false; const onde = [];
  l.forEach((x, i) => {
    if (dentro && (!x.forte || (branco(x.c) && !l.slice(i).find(y => !branco(y.c) || !y.forte)?.forte))) { texto += '**'; dentro = false; }
    if (!dentro && x.forte && !branco(x.c)) { texto += '**'; dentro = true; }
    onde.push(texto.length); texto += x.c;
  });
  return { texto: dentro ? `${texto}**` : texto, onde };
}
const comoSai = texto => JSON.stringify(partesDoTweet(texto).map(linha => linha.flatMap(p => p.texto.split('').filter(c => !branco(c)).map(c => [c, p.negrito]))));
const comoQuero = l => { const linhas = [[]]; for (const x of l) if (x.c === '\n') linhas.push([]); else if (!branco(x.c)) linhas.at(-1).push([x.c, x.forte]); return JSON.stringify(linhas); };

// The letters the button is about: the selection without the spaces around it or, with nothing selected, the word where the cursor is. null = none.
function trecho(texto, l, de, ate) {
  const dentro = l.map((x, i) => (x.em >= de && x.em < ate ? i : -1)).filter(i => i >= 0); let a = dentro[0], b = dentro.at(-1);
  if (de === ate) {
    const i = l.findIndex(x => x.em >= de), perto = [i, (i < 0 ? l.length : i) - 1].find(n => l[n] && !branco(l[n].c)); if (perto === undefined) return null;
    for (a = b = perto; a > 0 && !branco(l[a - 1].c);) a--; while (b < l.length - 1 && !branco(l[b + 1].c)) b++;
  }
  while (a <= b && branco(l[a].c)) a++; while (b >= a && branco(l[b].c)) b--;
  return a <= b ? [a, b] : null;
}
export function estaEmNegrito(texto, de, ate) { const l = abrir(texto), t = trecho(texto, l, de, ate); return !!t && l.slice(t[0], t[1] + 1).every(x => x.forte || branco(x.c)); }
// → { texto, de, ate }, or null when there is no word there. A stretch that is all bold stops being; any other becomes bold whole.
export function alternarNegrito(texto, de, ate) {
  let l = abrir(texto), t = trecho(texto, l, de, ate); if (!t) return null;
  const forte = !l.slice(t[0], t[1] + 1).every(x => x.forte || branco(x.c));
  l = l.map((x, i) => (i >= t[0] && i <= t[1] ? { ...x, forte } : x)); let r = fechar(l), [a, b] = t;
  // A ** left without its pair would close with the new ones and turn it all around: it goes away, as it was only the rest of a bold.
  if (comoSai(r.texto) !== comoQuero(l)) {
    const sobra = l.map((x, i) => x.c === '*' && (l[i + 1]?.c === '*' || l[i - 1]?.c === '*')), antes = n => sobra.slice(0, n).filter(Boolean).length;
    [a, b] = [a - antes(a), b - antes(b + 1)]; l = l.filter((_, i) => !sobra[i]); r = fechar(l);
    if (a > b || comoSai(r.texto) !== comoQuero(l)) return null;
  }
  return { texto: r.texto, de: r.onde[a], ate: r.onde[b] + 1 };
}
