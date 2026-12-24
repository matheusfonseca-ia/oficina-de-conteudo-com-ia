// The six steps of a full edit, in the order the engine works. `passo` and `passos` are written by an agent:
// anything that is not one of these ids is ignored.
export const PASSOS = [{ id: 'transcricao', nome: 'Transcrição' }, { id: 'cortes', nome: 'Cortes' }, { id: 'graficos', nome: 'Gráficos' },
  { id: 'legendas', nome: 'Legendas' }, { id: 'som', nome: 'Som' }, { id: 'conferencia', nome: 'Conferência' }];

const posicao = id => PASSOS.findIndex(p => p.id === id);
export const ehPasso = id => posicao(id) >= 0;
// The ones the format uses, in order; null when it did not say (all of them).
export function passosConhecidos(passos) {
  const usados = Array.isArray(passos) ? PASSOS.map(p => p.id).filter(id => passos.includes(id)) : [];
  return usados.length ? usados : null;
}

// `maior`: the furthest step reached so far (-1: none). The list never goes back from it.
export function andarPassos({ passo, passos, maior = -1 }) {
  const ate = Math.max(maior, posicao(passo)); if (ate < 0) return null;
  const usados = passosConhecidos(passos);
  const lista = PASSOS.flatMap((p, i) => (usados && !usados.includes(p.id) && i !== ate ? [] : [{ nome: p.nome, situacao: i < ate ? 'feito' : i === ate ? 'agora' : 'falta' }]));
  return { maior: ate, lista };
}
