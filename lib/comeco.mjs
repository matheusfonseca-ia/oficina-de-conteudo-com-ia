// The start of what the student wrote, for the places that only say which one it is (a list, a card, the title of a window, a question):
// the first line, with "…" when something was left out. The whole text is shown where the item opens.
// Pure — no node:* imports, because the page (src/) bundles it too.
const FIM = / \(versão \d+\)$| \d{1,3}$/; // what tells two long names apart (nomeDaVersao, nomeLivre): it stays, after the "…"
let segmentador; // made at the first long text: an old browser without it still opens the page
export function comeco(texto, max = 90) {
  const todo = String(texto ?? '').trim(), linha = todo.split('\n', 1)[0].trimEnd(), so = linha === todo; if (linha.length <= max) return so ? linha : `${linha}…`;
  const fim = (so && FIM.exec(linha)?.[0]) || '', corpo = linha.slice(0, linha.length - fim.length); let corte = corpo.length, n = 0;
  segmentador ||= new Intl.Segmenter('pt-BR'); // an emoji made of several letters is never cut in the middle
  for (const s of segmentador.segment(corpo)) if (n++ === max - fim.length) { corte = s.index; break; }
  if (corte === corpo.length) return so ? linha : `${linha}…`;
  const espaco = corpo.lastIndexOf(' ', corte); return `${corpo.slice(0, espaco > corte / 2 ? espaco : corte).trimEnd()}…${fim}`;
}
