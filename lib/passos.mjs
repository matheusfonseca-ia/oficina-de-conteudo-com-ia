// The six steps of a full edit, in the order of the screen: the engine may work in another one (the sound before the graphics). `passo` and
// `passos` are written by an agent: anything that is not one of these ids is ignored.
export const PASSOS = [{ id: 'transcricao', nome: 'Transcrição' }, { id: 'cortes', nome: 'Cortes' }, { id: 'graficos', nome: 'Gráficos' },
  { id: 'legendas', nome: 'Legendas' }, { id: 'som', nome: 'Som' }, { id: 'conferencia', nome: 'Conferência' }];

const posicao = id => PASSOS.findIndex(p => p.id === id);
export const ehPasso = id => posicao(id) >= 0;
// The ones the format uses, in order; null when it did not say (all of them).
export function passosConhecidos(passos) {
  const usados = Array.isArray(passos) ? PASSOS.map(p => p.id).filter(id => passos.includes(id)) : [];
  return usados.length ? usados : null;
}

// `vistos`: the steps that were already the current one, the last to be so at the end: that is what is being done now. The engine may go back to
// one (it plans the graphics, does the sound and then draws them), and the others stay done. Only a step that was really there gets its ✓.
// The checking comes at the end: whatever the format uses is done by then, even what the engine never said, and going back to put something
// right does not move the list any more.
const FIM = 'conferencia';
export function andarPassos({ passo, passos, vistos = [] }) {
  const usados = passosConhecidos(passos) || PASSOS.map(p => p.id), agora = [passo, vistos.at(-1)].includes(FIM) ? [...new Set([...vistos, ...usados])].filter(id => id !== FIM).concat(FIM)
    : ehPasso(passo) ? [...vistos.filter(id => id !== passo), passo] : vistos;
  if (!agora.length) return null;
  const lista = PASSOS.filter(p => usados.includes(p.id) || agora.includes(p.id)).map(p => ({ nome: p.nome, situacao: p.id === agora.at(-1) ? 'agora' : agora.includes(p.id) ? 'feito' : 'falta' }));
  return { vistos: agora, lista };
}
