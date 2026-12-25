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
// One at a time, then two, and so on; with too many of them, one at a time and then all.
function* dePoucosAMuitos(l) {
  const de = (n, i = 0) => (n === 0 ? [[]] : l.slice(i).flatMap((x, j) => de(n - 1, i + j + 1).map(resto => [x, ...resto])));
  for (let n = 1; n <= (l.length > 8 ? 1 : l.length); n++) yield* de(n); if (l.length > 8) yield l;
}
export function estaEmNegrito(texto, de, ate) { const l = abrir(texto), t = trecho(texto, l, de, ate); return !!t && l.slice(t[0], t[1] + 1).every(x => x.forte || branco(x.c)); }
// → { texto, de, ate }, or null when there is no word there. A stretch that is all bold stops being; any other becomes bold whole.
export function alternarNegrito(texto, de, ate) {
  let l = abrir(texto), t = trecho(texto, l, de, ate); if (!t) return null;
  const forte = !l.slice(t[0], t[1] + 1).every(x => x.forte || branco(x.c));
  l = l.map((x, i) => (i >= t[0] && i <= t[1] ? { ...x, forte } : x)); let r = fechar(l), [a, b] = t;
  if (comoSai(r.texto) === comoQuero(l)) return { texto: r.texto, de: r.onde[a], ate: r.onde[b] + 1 };
  // A ** without its pair would close with the new ones and turn it all around. It goes away, but only the ones that do that: the fewest that solve it.
  const soltos = []; for (let i = 0; i < l.length - 1; i++) if (l[i].c === '*' && l[i + 1].c === '*') soltos.push(i++);
  for (const quais of dePoucosAMuitos(soltos)) {
    const sai = new Set(quais.flatMap(i => [i, i + 1])), antes = n => [...sai].filter(i => i < n).length, fica = l.filter((_, i) => !sai.has(i)), [x, y] = [a - antes(a), b - antes(b + 1)]; r = fechar(fica);
    if (x <= y && comoSai(r.texto) === comoQuero(fica)) return { texto: r.texto, de: r.onde[x], ate: r.onde[y] + 1 };
  }
  return null;
}
