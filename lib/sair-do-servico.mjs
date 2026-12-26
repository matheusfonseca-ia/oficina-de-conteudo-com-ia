// What stays behind when she leaves a service (signs out of Zernio, disconnects Post for Me), in her words. Pure: the server asks with it, and so does the page.
import { nomeDoServico, servicoDe } from './ficha.mjs';

// `lista`: fichas or the videos of the state, without the ones of another account. → { agendados, semNumeros }
export function postsNoServico(lista, servico) {
  const nas = (...etapas) => lista.filter(f => etapas.includes(f.etapa) && f.publicacao && servicoDe(f.publicacao) === servico);
  return { agendados: nas('publicando', 'agendado'), semNumeros: nas('aguardando-numeros', 'analise') };
}
const COMO = { zernio: { sair: 'sair', entrar: 'entrar de novo', aqui: 'nesta mesma conta' }, postForMe: { sair: 'desconectar', entrar: 'conectar de novo', aqui: 'a mesma conta' } };
// '' when nothing stays behind: then leaving is one click.
export function oQueFica(servico, { agendados: { length: n }, semNumeros: { length: m } }) {
  const nome = nomeDoServico({ servico }), { sair, entrar, aqui } = COMO[servico], quer = `Quer ${sair} mesmo assim?`;
  if (n) return `${n === 1 ? 'Um post agendado ainda vai sair' : `${n} posts agendados ainda vão sair`} pelo ${nome}. Se você ${sair}, ${n === 1 ? 'ele sai na hora marcada' : 'eles saem na hora marcada'} do mesmo jeito, mas a Oficina não consegue mais cancelar, mudar a data nem ler os números até você ${entrar}. ${quer}`;
  return m ? `A Análise ainda vai ler os números de ${m === 1 ? '1 post' : `${m} posts`} que já ${m === 1 ? 'saiu' : 'saíram'} por esta conta. Se você ${sair}, ela só lê depois que você ${entrar} ${aqui}. ${quer}` : '';
}
