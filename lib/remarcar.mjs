// Another date for a post that is already scheduled: the service it went by first (`cliente` is of that one), and the ficha only after it confirms. Both run inside `orquestrador.reservar`,
// so nothing else touches the ficha meanwhile. `conferirData`, in `publicacao`, says that the date over there may be another one (the answer was
// lost, the Oficina was closed halfway): whoever finds it asks before trusting `pedido.quando`, and the clock (lib/relogio.mjs) asks at every lap.
// It holds when something was last sent, because what got no answer may still arrive: only a reading made well after that settles it.
import { ASSENTA_MS, MARGEM_CANCELAR_MS, nomeDoServico, outraConta, podeMudarData, siteDoServico } from './ficha.mjs';
import { mesmaData } from './postforme.mjs';
import { NOMES_REDE } from './redes.mjs';

const esperando = publicacao => Object.values(publicacao?.contas || {}).filter(c => c.status === 'esperando');
export const postsQueEsperam = publicacao => [...new Set(esperando(publicacao).filter(c => c.postId).map(c => c.postId))];

// "It is not there" only means something in the account it was sent from: the same key, or a key whose networks include one of that post. `chave`: the
// fingerprint kept at the send; a ficha from before it has none.
export const daMesmaConta = async ({ cliente, chave, contas, signal }) => (!!chave && chave === cliente.impressao) || (await cliente.contas(signal)).some(c => contas.includes(c.id));
const contasDo = (publicacao, postId) => Object.entries(publicacao.contas).filter(([, c]) => c.postId === postId).map(([id]) => id);
export const doPost = (cliente, publicacao, postId, signal) => daMesmaConta({ cliente, chave: publicacao.chave, contas: contasDo(publicacao, postId), signal });

// The date the service really has, on the ficha. With more than one, the earliest (what may be going out cannot be cancelled nor moved), with the one of
// each network next to it, and still to be asked. A post without a date, next to one that has it, is a different date too.
// → false, with nothing settled: a post is not there, but it was sent from another account, where it goes on with a date that nobody here can read.
export async function acertarData({ store, orquestrador, cliente, id, signal, agora = Date.now() }) {
  const { publicacao } = store.carregar(id), posts = postsQueEsperam(publicacao); if (!publicacao?.conferirData || !posts.length) return;
  const datas = {}; for (const postId of posts) if (!(datas[postId] = await cliente.dataDoPost(postId, signal)) && !(await doPost(cliente, publicacao, postId, signal))) return false;
  const [cedo = null] = Object.values(datas).filter(Boolean).sort(), divididas = !!cedo && Object.values(datas).some(d => !d || !mesmaData(Date.parse(d), Date.parse(cedo)));
  orquestrador.evento(id, { tipo: 'remarcou', em: cedo ?? publicacao.pedido.quando, conferir: divididas || agora - publicacao.conferirData < ASSENTA_MS ? publicacao.conferirData : null, datas: divididas ? datas : null });
}

const horaTexto = iso => new Date(iso).toLocaleString('pt-BR', { weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });

// `em`: ISO, already read by lerData. Returns the ficha with the new date, or throws the reason. One post failing takes the others back to the date they had.
export async function remarcar({ store, orquestrador, cliente, id, em, signal }) {
  await acertarData({ store, orquestrador, cliente, id, signal });
  const { publicacao, ...f } = store.carregar(id), antiga = publicacao.pedido.quando, motivo = podeMudarData({ ...f, publicacao }), posts = postsQueEsperam(publicacao);
  if (motivo) throw new Error(motivo);
  if (!posts.length || esperando(publicacao).some(c => !c.postId)) throw new Error(`Não achei esse post no ${nomeDoServico(cliente)}, então não mudei a data. Cancele o agendamento e agende de novo.`);
  if (!(Date.parse(em) - Date.now() > MARGEM_CANCELAR_MS)) throw new Error('Escolha um horário daqui pra frente.');
  for (const postId of posts) if (!(await doPost(cliente, publicacao, postId, signal))) throw new Error(`${outraConta(publicacao)} Mude a data por lá: ${siteDoServico(publicacao)}.`);
  const anotar = (quando, conferir, datas = null) => orquestrador.evento(id, { tipo: 'remarcou', em: quando, conferir, datas });
  const duvida = Date.now() - (publicacao.conferirData ?? 0) < ASSENTA_MS; // something sent a moment ago, without an answer, may still land on top of this
  const redes = Object.fromEntries(Object.entries(publicacao.contas).map(([conta, c]) => [conta, c.plataforma]));
  const datas = new Map(posts.map(p => [p, antiga])), mudados = []; let falha = null, ficou = false;
  for (const postId of posts) {
    anotar(antiga, Date.now()); // written before anything is sent; after a failure it stays, and the clock has the last word
    try { mudados.push({ postId, ...await cliente.remarcar(postId, em, signal, redes) }); }
    catch (e) { falha = e; if (e.incerto) datas.set(postId, null); break; }
  }
  if (!falha) return anotar(em, duvida ? Date.now() : null);
  for (const { postId, de } of mudados) {
    try { await cliente.remarcar(postId, de, signal, redes); datas.set(postId, de); }
    catch (e) { ficou = true; datas.set(postId, e.incerto ? null : em); }
  }
  const divididas = ficou || (posts.length > 1 && falha.incerto);
  anotar(ficou ? [antiga, em].sort()[0] : antiga, Date.now(), divididas ? Object.fromEntries(datas) : null);
  if (!divididas) throw falha;
  const nomes = postId => Object.values(publicacao.contas).filter(c => c.postId === postId).map(c => [NOMES_REDE[c.plataforma] || c.plataforma, c.usuario].filter(Boolean).join(' · ')).join(' e ');
  throw new Error(`Não consegui mudar a data em todas as redes. Ficou assim: ${[...datas].map(([p, d]) => `${nomes(p)}: ${d ? horaTexto(d) : 'data por confirmar'}`).join('; ')}. Tente de novo daqui a pouco.`);
}
