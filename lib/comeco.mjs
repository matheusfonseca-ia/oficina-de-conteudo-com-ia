// The start of what the student wrote, for the places that only say which one it is (a list, a card, the title of a window, a question):
// the first line, with "…" when something was left out. The whole text is shown where the item opens.
// Pure — no node:* imports, because the page (src/) bundles it too.
let segmentador; // made at the first long text: an old browser without it still opens the page
export function comeco(texto, max = 90) {
  const todo = String(texto ?? '').trim(); let linha = todo.split('\n', 1)[0].trimEnd();
  if (linha.length > max) {
    segmentador ||= new Intl.Segmenter('pt-BR'); let fim = linha.length, n = 0; // an emoji made of several letters is never cut in the middle
    for (const s of segmentador.segment(linha)) if (n++ === max) { fim = s.index; break; }
    const espaco = linha.lastIndexOf(' ', fim); linha = linha.slice(0, fim < linha.length && espaco > fim / 2 ? espaco : fim).trimEnd();
  }
  return linha.length < todo.length ? `${linha}…` : linha;
}
