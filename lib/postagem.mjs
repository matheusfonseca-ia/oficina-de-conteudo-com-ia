// The post's captions: the Postagem writes three, the owner approves one, asks for changes in one or refuses it.
// The fields on top of `postagem` (legenda, hashtags) are always the chosen one's: whoever publishes or reads the
// numbers looks only at them. A ficha from before 0.6.0 has just those fields and counts as one single option.
// Pure: the page imports it too.
export const MAX_OPCOES = 12;

export function opcoesDaPostagem(p) {
  if (!p) return [];
  if (Array.isArray(p.opcoes) && p.opcoes.length) return p.opcoes;
  return p.legenda ? [{ numero: 1, angulo: '', titulo: '', legenda: p.legenda, hashtags: p.hashtags || [], recusada: false }] : [];
}
export function escolhidaDaPostagem(p) {
  const o = opcoesDaPostagem(p);
  return o[p?.escolhida]?.recusada === false ? p.escolhida : o.findIndex(x => !x.recusada);
}
// The same post with another list and/or another chosen one. With everything refused, no caption is chosen (null on top).
export function comOpcoes(p, opcoes, escolhida = p?.escolhida ?? 0) {
  const nova = { ...p, opcoes, escolhida }, i = escolhidaDaPostagem(nova), o = opcoes[i];
  return { ...nova, escolhida: i, titulo: o?.titulo || '', legenda: o?.legenda ?? null, hashtags: o?.hashtags || [] };
}
// Three new captions go after the ones that exist; one rewritten caption takes the place of the old one.
export function juntarOpcoes(anterior, novas, refazer = null) {
  const antigas = opcoesDaPostagem(anterior);
  if (Number.isInteger(refazer) && antigas[refazer]) {
    const lista = antigas.map((o, i) => (i === refazer ? { ...o, ...novas[0], numero: o.numero, angulo: novas[0].angulo || o.angulo, recusada: false } : o));
    return { opcoes: lista, escolhida: refazer };
  }
  const maior = Math.max(0, ...antigas.map(o => o.numero));
  const todas = [...antigas, ...novas.map((o, i) => ({ ...o, numero: maior + i + 1, recusada: false }))];
  // Past the limit the oldest refused ones leave first.
  while (todas.length > MAX_OPCOES) { const i = todas.findIndex(o => o.recusada); todas.splice(i < 0 ? 0 : i, 1); }
  return { opcoes: todas, escolhida: todas.length - novas.length };
}
export const legendaInteira = o => [o?.legenda, (o?.hashtags || []).join(' ')].filter(Boolean).join('\n\n');
