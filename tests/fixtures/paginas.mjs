// Stands in for lib/ler-pagina.mjs: no page of a test comes from the internet. `textos`: address → the text of the page; any other did not open.
export function paginasFalsas(textos = {}) {
  const f = async ({ endereco, signal }) => { signal?.throwIfAborted(); f.pedidos.push(endereco); if (!Object.hasOwn(textos, endereco)) throw new Error('página de teste fechada'); return { titulo: `Título de ${new URL(endereco).hostname}`, texto: textos[endereco] }; };
  return Object.assign(f, { pedidos: [] });
}
// The sentences a check was asked about: [[n, frase], …].
export const frasesDoPedido = prompt => [...prompt.matchAll(/^((?:s|t|l|novo-)\d+\.\d+) (.+)$/gm)].map(m => [m[1], m[2]]);
// An answer of a check, completed: the sentences it says nothing of are the owner's opinion.
export function comFrases(prompt, r) {
  if (!r || typeof r !== 'object' || r.incompleta) return r; const ditas = new Set((r.frases || []).map(f => f.n));
  return { ...r, frases: [...(r.frases || []), ...frasesDoPedido(prompt).filter(([n]) => !ditas.has(n)).map(([n]) => ({ n, fora: 'opinião' }))] };
}
// The pages behind the facts that claude-falso.mjs "finds", for who runs the whole Oficina.
const FIM = 'O movimento da rua caiu, e quem ficou aprendeu a ir atrás do cliente.', DO_JORNAL = {
  confeiteira: `Uma confeiteira vendia bolo no balcão em 2019. Ela perdeu metade dos pedidos num mês. Passou a anotar cada encomenda num caderno. Em um ano vendeu 300 bolos por encomenda.\n${FIM}`,
  sapateiro: `Um sapateiro fechou a loja em 2021. Ele devia três aluguéis. Passou a buscar o sapato na casa do cliente. No primeiro mês consertou 40 pares. Em 2023 abriu a loja de novo. Hoje atende 5 bairros.\n${FIM}`,
  apoio: 'O serviço de apoio às empresas recomenda anotar o pedido na hora, com o nome e o dia da entrega.',
};
export async function paginaDoJornal({ endereco, signal }) {
  signal?.throwIfAborted(); const qual = Object.keys(DO_JORNAL).find(k => endereco.includes(k)); if (!qual) throw new Error('página de teste fechada'); return { titulo: `Sobre ${qual}`, texto: DO_JORNAL[qual] };
}
