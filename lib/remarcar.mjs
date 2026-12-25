// Another date for a post that is already scheduled: Post for Me first, and the ficha only after it confirms. Both run inside `orquestrador.reservar`,
// so nothing else touches the ficha meanwhile. `conferirData`, in `publicacao`, says that the date over there may be another one (the answer was
// lost, the Oficina was closed halfway): whoever finds it asks before trusting `pedido.quando`, and the clock (lib/relogio.mjs) asks at every lap.
import { MARGEM_CANCELAR_MS, podeMudarData } from './ficha.mjs';
import { NOMES_REDE } from './publicar.mjs';

export const postsQueEsperam = publicacao => [...new Set(Object.values(publicacao?.contas || {}).filter(c => c.status === 'esperando' && c.postId).map(c => c.postId))];

// The date Post for Me really has, on the ficha. With more than one, the earliest: what may be going out cannot be cancelled nor moved.
export async function acertarData({ store, orquestrador, cliente, id, signal }) {
  const { publicacao } = store.carregar(id); if (!publicacao?.conferirData) return;
  const datas = []; for (const postId of postsQueEsperam(publicacao)) datas.push(await cliente.dataDoPost(postId, signal));
  const [cedo = publicacao.pedido.quando, ...outras] = datas.filter(Boolean).sort();
  orquestrador.evento(id, { tipo: 'remarcou', em: cedo, conferir: outras.some(d => d !== cedo) });
}

const horaTexto = iso => new Date(iso).toLocaleString('pt-BR', { weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });

// `em`: ISO, already read by lerData. Returns the ficha with the new date, or throws the reason. One post failing takes the others back to the date they had.
export async function remarcar({ store, orquestrador, cliente, id, em, signal }) {
  await acertarData({ store, orquestrador, cliente, id, signal });
  const f = store.carregar(id), antiga = f.publicacao.pedido.quando, motivo = podeMudarData(f), posts = postsQueEsperam(f.publicacao);
  if (motivo) throw new Error(motivo);
  if (!(Date.parse(em) - Date.now() > MARGEM_CANCELAR_MS)) throw new Error('Escolha um horário daqui pra frente.');
  const anotar = (quando, conferir) => orquestrador.evento(id, { tipo: 'remarcou', em: quando, conferir });
  anotar(antiga, true); // written before anything is sent; after a failure it stays, and the clock has the last word
  const datas = new Map(posts.map(p => [p, antiga])), mudados = []; let falha = null;
  for (const postId of posts) {
    try { mudados.push({ postId, ...await cliente.remarcar(postId, em, signal) }); }
    catch (e) { falha = e; if (e.incerto) datas.set(postId, null); break; }
  }
  if (!falha) return anotar(em, false);
  let ficou = false;
  for (const { postId, de } of mudados) {
    try { await cliente.remarcar(postId, de, signal); datas.set(postId, de); }
    catch (e) { ficou = true; datas.set(postId, e.incerto ? null : em); }
  }
  if (!ficou) throw falha;
  anotar([antiga, em].sort()[0], true);
  const redes = postId => Object.values(f.publicacao.contas).filter(c => c.postId === postId).map(c => [NOMES_REDE[c.plataforma] || c.plataforma, c.usuario].filter(Boolean).join(' · ')).join(' e ');
  throw new Error(`Não consegui mudar todas as redes, nem voltar atrás. Ficou assim: ${[...datas].map(([p, d]) => `${redes(p)}: ${d ? horaTexto(d) : 'data por confirmar'}`).join('; ')}. Tente de novo daqui a pouco.`);
}
