// The start of what the student wrote, for the places that only say which one it is (a list, a card, the title of a window, a question):
// the first line, with "…" when something was left out. The whole text is shown where the item opens.
// Pure — no node:* imports, because the page (src/) bundles it too.
import { ANGULOS, nomeDoAngulo } from './angulos.mjs';

const curto = angulo => nomeDoAngulo(angulo).toLowerCase(), CURTOS = [...Object.keys(ANGULOS), null].map(curto).join('|');
// What tells two long names apart (nomeDaVersao, comAngulo, nomeLivre): it stays, after the "…".
const FIM = new RegExp(`(?: \\((?:versão \\d+|${CURTOS})\\)){1,2}$| \\d{1,3}$`), DE_OUTRO = new RegExp(` \\((?:${CURTOS})\\)(?=(?: \\(versão \\d+\\))?$)`);
// "Cobrar sem medo" → "Cobrar sem medo (história)": the name of a video made from another script of the same idea.
// A name has one angle: the one it already had gives its place.
export const comAngulo = (tema, angulo) => { const fim = ` (${curto(angulo)})`; return DE_OUTRO.test(tema) ? tema.replace(DE_OUTRO, fim) : tema + fim; };
let segmentador; // made at the first long text: an old browser without it still opens the page
export function comeco(texto, max = 90) {
  const todo = String(texto ?? '').trim(), linha = todo.split('\n', 1)[0].trimEnd(), so = linha === todo; if (linha.length <= max) return so ? linha : `${linha}…`;
  const fim = (so && FIM.exec(linha)?.[0]) || '', corpo = linha.slice(0, linha.length - fim.length); let corte = corpo.length, n = 0;
  segmentador ||= new Intl.Segmenter('pt-BR'); // an emoji made of several letters is never cut in the middle
  for (const s of segmentador.segment(corpo)) if (n++ === max - fim.length) { corte = s.index; break; }
  if (corte === corpo.length) return so ? linha : `${linha}…`;
  const espaco = corpo.lastIndexOf(' ', corte); return `${corpo.slice(0, espaco > corte / 2 ? espaco : corte).trimEnd()}…${fim}`;
}
