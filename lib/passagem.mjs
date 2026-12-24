// Whether a passage is really in the text of a page (lib/ler-pagina.mjs), and where. What an agent says a page says is only proof when its words are there, one
// after the other; accents, capitals, quotation marks, dashes and spaces do not count.
const semAcento = v => v.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
const PALAVRA = /[\p{L}\p{N}\p{M}]+/gu, PALAVRA_SO = /[\p{L}\p{N}]/u, NEGA = new Set('nao nunca jamais nem sem ninguem nenhum nenhuma nada not never no t nor without nobody none nothing neither cannot'.split(' ')); // "didn't" is "didn" and "t"
const MIN_PALAVRAS = 4, MIN_DE_FATO = 3; // fewer words than this are in any page
// Measured on the 232 passages of the fourth and fifth real runs, against the pages: the ones that are there word for word give 1; the two with a word or two of
// difference, 0.889; and the eight of one page that the summary had rewritten, from 0.40 to 0.844.
export const QUASE_IGUAL = 0.87;
const MAX_TRECHO = 150, JANELAS = 30;

// The words of a text, with where each one is. The last texts are kept: the same page is asked about many times in a row.
const lidos = new Map();
function lerPalavras(texto) {
  let l = lidos.get(texto); if (l) return l;
  l = [...texto.matchAll(PALAVRA)].map(m => ({ p: semAcento(m[0]), de: m.index, ate: m.index + m[0].length }));
  if (lidos.size >= 24) lidos.delete(lidos.keys().next().value); lidos.set(texto, l); return l;
}
const palavrasDe = v => [...v.matchAll(PALAVRA)].map(m => semAcento(m[0]));
// How many words the two have in the same order.
function emOrdem(a, b) {
  let antes = new Array(b.length + 1).fill(0);
  for (const x of a) { const linha = [0]; for (let j = 1; j <= b.length; j++) linha[j] = x === b[j - 1] ? antes[j - 1] + 1 : Math.max(antes[j], linha[j - 1]); antes = linha; }
  return antes[b.length];
}
const conta = (l, serve) => l.filter(serve).toSorted().join(' '), numero = x => /\d/.test(x), nega = x => NEGA.has(x);
// → { de, ate, igual } in words of the page, or null. Almost equal is for a word that was changed or left out: never a number, nor a "não". `exato`: not even
// that. Whoever hands over a proof was told to copy it, and one word is enough to say the opposite ("sold" and "bought").
function ondeEsta(busca, pagina, exato = false) {
  const n = busca.length; if (!n || n > MAX_TRECHO) return null;
  for (let i = 0; i + n <= pagina.length; i++) if (pagina[i].p === busca[0] && busca.every((x, k) => pagina[i + k].p === x)) return { de: i, ate: i + n, igual: 1 };
  if (exato || n < MIN_PALAVRAS) return null;
  // It starts and ends with the same words: a window that could begin one word later would leave a "não" outside.
  const tem = new Set(busca), candidatas = [], somas = [0]; for (const { p } of pagina) somas.push(somas.at(-1) + (tem.has(p) ? 1 : 0));
  for (let de = 0; de < pagina.length; de++) if (pagina[de].p === busca[0]) for (let tam = Math.ceil(n * 0.77); tam <= n * 1.3 && de + tam <= pagina.length; tam++) {
    if (pagina[de + tam - 1].p !== busca[n - 1]) continue; const nota = 2 * Math.min(n, somas[de + tam] - somas[de]) / (n + tam); if (nota >= QUASE_IGUAL) candidatas.push({ de, tam, nota });
  }
  let melhor = null;
  for (const { de, tam } of candidatas.sort((a, b) => b.nota - a.nota).slice(0, JANELAS)) {
    const aqui = pagina.slice(de, de + tam).map(x => x.p), igual = 2 * emOrdem(busca, aqui) / (n + tam);
    if (igual >= QUASE_IGUAL && igual > (melhor?.igual ?? 0) && conta(busca, numero) === conta(aqui, numero) && conta(busca, nega) === conta(aqui, nega)) melhor = { de, ate: de + tam, igual };
  }
  return melhor;
}
// From words back to the text, with the punctuation that closes the sentence. `de` and `ate`: in letters.
function pedaco(texto, palavras, { de, ate }) {
  const inicio = palavras[de].de, fim = palavras[ate - 1].ate + /^[.!?…"”’'»)%]*/.exec(texto.slice(palavras[ate - 1].ate, palavras[ate - 1].ate + 6))[0].length;
  return { passagem: texto.slice(inicio, fim).replace(/\s+/g, ' '), de: inicio, ate: fim };
}

// Where a passage was cut in the middle: "[...]", or only the three dots.
export const pedacosDe = trecho => String(trecho || '').split(/\[\s*(?:…|\.{3})\s*\]|…|\.{3}/).filter(p => PALAVRA_SO.test(p));
// → { passagem, lugares: [{ de, ate }] }, the words as they are in the page and where each piece is, or null. A passage with a cut needs all its pieces there, in
// this order. `exato`: for a proof, word for word; `inteiro`: with no cut, whatever dots it has. `doFato`: for the passage of a fact, that leaves with the words of the page: a short one is good when it is whole and says something
// ("Less is more."), and of one sewn from pieces that the page has in another order, or not at all, the longest that is there is enough.
export function acharTrecho(trecho, texto, { exato = false, doFato = false, inteiro = false } = {}) {
  const partes = (inteiro ? [String(trecho || '')] : pedacosDe(trecho)).map(palavrasDe).filter(p => p.length); if (!partes.length || !texto || (partes.flat().length < MIN_PALAVRAS && !(doFato && curtaBoa(partes)))) return null;
  const palavras = lerPalavras(texto), lugares = []; let desde = 0;
  if (partes.length > 1) { const l = ondeEsta(partes.flat(), palavras, true); if (l) return juntar([pedaco(texto, palavras, l)]); } // the dots are of the page itself
  for (const p of partes) { const l = ondeEsta(p, desde ? palavras.slice(desde) : palavras, exato); if (!l) return doFato && partes.length > 1 ? partes.toSorted((a, b) => b.length - a.length).map(x => x.length >= MIN_PALAVRAS && ondeEsta(x, palavras, exato)).filter(Boolean).map(x => juntar([pedaco(texto, palavras, x)]))[0] || null : null; lugares.push({ de: l.de + desde, ate: l.ate + desde }); desde += l.ate; }
  const de = lugares[0].de, ate = lugares.at(-1).ate; return juntar((ate - de <= MAX_TRECHO ? [{ de, ate }] : lugares).map(x => pedaco(texto, palavras, x)));
}
const curtaBoa = partes => partes.length === 1 && partes[0].length >= MIN_DE_FATO && partes[0].filter(x => !LIGACAO.has(x)).length > 1;
const juntar = l => ({ passagem: l.map(x => x.passagem).join(' […] '), lugares: l.map(({ de, ate }) => ({ de, ate })) });

// ---- when the words are not there: the sentences that say it ----
const LIGACAO = new Set('a o as os e de do da dos das em no na nos nas um uma uns umas que se com sem por pra pro pras pros para ao aos ele ela eles elas seu sua seus suas isso isto mais muito ja so nao era foi tem como mas ou quando the and of to in on at is was were be been it its his her their he she they i we you my your an for with that this from by had have has not but so or if when then than who what which there would could did do'.split(' '));
const pesadas = v => palavrasDe(v).filter(x => numero(x) || (x.length > 1 && !LIGACAO.has(x))).map(x => (numero(x) ? x : x.slice(0, 5)));
const DIZ_AQUILO = 0.6, FRASES_JUNTAS = 3, POR_FRASE = 0.03;
// The words that a "não" is right before of: "never paid all the taxes" has every word of "paid all the taxes". "no" only denies in English.
const INGLES = new Set('the and of to is was were had has with that her his they'.split(' '));
const negadas = v => { const l = palavrasDe(v), ingles = new Set(l.filter(x => INGLES.has(x))).size > 1; return new Set(l.flatMap((x, i) => (NEGA.has(x) && (ingles || x !== 'no') ? pesadas(l.slice(i + 1).join(' ')).slice(0, 1) : []))); };
// `buscas`: texts that say the same, tried in order. → like `acharTrecho`: the one to three sentences in a row that have most of the words of one of them, all its numbers, and nothing denied in one and not in the other.
export function acharPassagem(buscas, texto) {
  if (!texto) return null; const frases = [...texto.matchAll(/[^\n]+?(?:[.!?…]["”’']?(?=\s|$)|(?=\n)|$)/g)].map(m => ({ de: m.index, ate: m.index + m[0].length, tem: new Set(pesadas(m[0])), nega: negadas(m[0]) }));
  for (const busca of buscas) {
    const quer = [...new Set(pesadas(busca || ''))]; if (quer.length < MIN_PALAVRAS) continue; const numeros = quer.filter(numero), nela = negadas(busca); let melhor = null;
    for (let i = 0; i < frases.length; i++) for (let n = 1; n <= FRASES_JUNTAS && i + n <= frases.length; n++) {
      const aqui = frases.slice(i, i + n), tem = x => aqui.some(f => f.tem.has(x)); if (!numeros.every(tem) || quer.some(x => tem(x) && nela.has(x) !== aqui.some(f => f.nega.has(x)))) continue;
      const nota = quer.filter(tem).length / quer.length - POR_FRASE * (n - 1); if (nota >= DIZ_AQUILO && nota > (melhor?.nota ?? 0)) melhor = { nota, de: aqui[0].de, ate: aqui.at(-1).ate };
    }
    if (melhor) return { passagem: texto.slice(melhor.de, melhor.ate).replace(/\s+/g, ' ').trim(), lugares: [{ de: melhor.de, ate: melhor.ate }] };
  }
  return null;
}

// ---- a part of the page, for a request ----
// `lugares`: [{ de, ate }], what has to be in it. `volta`: how much of the page goes on each side; without it, as much as fits in `max` letters, and never less than `minimo` on each side, even if it takes more. Pieces are joined by "[…]".
export function emVolta(texto, lugares, { max = Infinity, volta = null, minimo = 0 } = {}) {
  if (texto.length <= max && volta === null) return texto; if (!lugares.length) return cortar(texto, 0, Math.min(max, texto.length));
  const janelas = quanto => {
    const l = []; for (const { de, ate } of lugares.toSorted((a, b) => a.de - b.de)) { const x = { de: Math.max(0, de - quanto), ate: Math.min(texto.length, ate + quanto) }; if (l.length && x.de <= l.at(-1).ate + 80) l.at(-1).ate = Math.max(l.at(-1).ate, x.ate); else l.push(x); }
    return l;
  };
  const quantas = volta !== null ? [volta] : [8000, 5000, 3000, 2000, 1200, 700, 400, 200, 80].filter(x => x >= minimo), escolhida = quantas.map(janelas).find(l => l.reduce((n, x) => n + x.ate - x.de, 0) <= max) || janelas(quantas.at(-1));
  let sobra = minimo ? Infinity : max; return escolhida.map(({ de, ate }) => { const t = sobra > 0 ? cortar(texto, de, Math.min(ate, de + sobra)) : ''; sobra -= t.length; return t; }).filter(Boolean).join('\n[…]\n');
}
// Never half a word.
const cortar = (texto, de, ate) => { let t = texto.slice(de, ate); if (de > 0 && /\S/.test(texto[de - 1])) t = t.replace(/^\S*\s+/, ''); if (ate < texto.length && /\S/.test(texto[ate])) t = t.replace(/\s+\S*$/, ''); return t.trim(); };
