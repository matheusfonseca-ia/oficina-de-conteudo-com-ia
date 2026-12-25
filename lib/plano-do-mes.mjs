// The plan of the month as text, the way it stays in the Cérebro and the rooms read it, and back into its parts, for the screen.
// Pure — no node:* imports, because the page (src/) bundles it too.
const lista = (nome, itens) => (itens.length ? `${nome}:\n${itens.map(i => `- ${i}`).join('\n')}` : '');
export const planoEmTexto = p => `${[`Foco: ${p.foco}`, lista('Mais disto', p.mais), lista('Menos disto', p.menos), lista('Assuntos pra começar', p.assuntos)].filter(Boolean).join('\n')}\n`;
// null when the text is not exactly one that planoEmTexto writes: changed by hand, nothing of it may be left out of the screen.
export function planoDoTexto(texto) {
  const [primeira, ...linhas] = texto.trim().split('\n'), itens = { 'Mais disto:': [], 'Menos disto:': [], 'Assuntos pra começar:': [] }; let onde = null;
  for (const l of linhas) { if (Object.hasOwn(itens, l)) onde = itens[l]; else onde?.push(l.replace(/^- /, '')); }
  const [mais, menos, assuntos] = Object.values(itens), plano = { foco: primeira.replace(/^Foco: /, ''), mais, menos, assuntos }; return assuntos.length && planoEmTexto(plano).trim() === texto.trim() ? plano : null;
}
// Two plans replaced in the same month come together, in the order they were in force.
export const NO_MESMO_MES = '\n\nDepois, no mesmo mês:\n\n';
