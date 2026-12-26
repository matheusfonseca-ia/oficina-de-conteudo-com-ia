// What stays behind when she leaves a service (signs out of Zernio, disconnects Post for Me), in her words. Pure: the server asks with it, and so does the page.
import { nomeDoServico, semConfirmacao, servicoDe } from './ficha.mjs';

// `lista`: fichas or the videos of the state, without the ones of another account. `chave`: the account she is leaving, when it is known. → { agendados, semResposta, semNumeros }
// A sending that failed is only there if nobody knows what became of it (`semResposta`), like the ones she went back from and the ones long past their hour.
export function postsNoServico(lista, servico, chave = null) {
  const dele = f => !!f.publicacao && servicoDe(f.publicacao) === servico, nas = (...etapas) => lista.filter(f => etapas.includes(f.etapa) && dele(f));
  const perdido = x => !!x && !x.saiu && servicoDe(x) === servico && (!chave || !x.chave || x.chave === chave);
  const semResposta = lista.filter(f => (dele(f) && ((f.etapa === 'publicando' && !!f.erro && (!!f.publicacao.semResposta || !!f.publicacao.perdido)) || semConfirmacao(f))) || (f.envioAnterior?.semResposta && perdido(f.envioAnterior)) || f.tardios?.some(perdido));
  return { agendados: nas('publicando', 'agendado').filter(f => !f.erro && !semResposta.includes(f)), semResposta, semNumeros: nas('aguardando-numeros', 'analise') };
}
const COMO = { zernio: { sair: 'sair', entrar: 'entrar de novo', aqui: 'nesta mesma conta' }, postForMe: { sair: 'desconectar', entrar: 'conectar de novo', aqui: 'a mesma conta' } };
// '' when nothing stays behind: then leaving is one click.
export function oQueFica(servico, { agendados: { length: n }, semResposta: { length: k }, semNumeros: { length: m } }) {
  const nome = nomeDoServico({ servico }), { sair, entrar, aqui } = COMO[servico], partes = [];
  if (n) partes.push(`${n === 1 ? 'Um post agendado ainda vai sair' : `${n} posts agendados ainda vão sair`} pelo ${nome}. Se você ${sair}, ${n === 1 ? 'ele sai na hora marcada' : 'eles saem na hora marcada'} do mesmo jeito, mas a Oficina não consegue mais cancelar, mudar a data nem ler os números até você ${entrar}.`);
  if (k) partes.push(`${k === 1 ? 'Um envio ficou sem resposta, e ainda não dá pra saber se ele vai sair' : `${k} envios ficaram sem resposta, e ainda não dá pra saber se eles vão sair`}. Se você ${sair}, a Oficina para de procurar por ${k === 1 ? 'ele' : 'eles'} até você ${entrar}.`);
  if (m && !n) partes.push(`A Análise ainda vai ler os números de ${m === 1 ? '1 post' : `${m} posts`} que já ${m === 1 ? 'saiu' : 'saíram'} por esta conta. Se você ${sair}, ela só lê depois que você ${entrar} ${aqui}.`);
  return partes.length ? `${partes.join(' ')} Quer ${sair} mesmo assim?` : '';
}
