// What may be at Post for Me and the ficha does not know: a send that got no answer, a cancelling that nobody confirmed, a schedule that is gone.
// The student never waits for the network because of it: what gets no answer stays written on the ficha, and the clock (lib/relogio.mjs) tries again.
import { MARGEM_CANCELAR_MS, podeCancelar, proximoExterno } from './ficha.mjs';
import { ErroPostForMe } from './postforme.mjs';
import { ASSENTA_MS, postsQueEsperam } from './remarcar.mjs';

const naoDisse = e => !(e instanceof ErroPostForMe) || (e.code !== 'CHAVE' && !(e.status < 500)); // no answer, or one that says nothing of what was asked
const DESISTE_MS = 60 * 60_000;

// ---- the send without an answer (`envioAnterior.semResposta`) ----
// Looked for by its name. Still scheduled: deleted, because the ficha goes on from here and it would go out on the old day. Out, or going: written down.
// It does not hold the ficha (`reservar`), so the approval may come in the middle: whoever publishes does the same by itself (lib/publicar.mjs), and here
// nothing is deleted nor written once the ficha is being sent. The posts found before that check are always from before the new one.
export async function varrerEnvioAnterior({ store, orquestrador, cliente, id, signal, agora = Date.now }) {
  const parada = () => { const f = store.carregar(id); return f?.envioAnterior?.semResposta && !['publicando', 'agendado'].includes(f.etapa) ? f : null; };
  const f = parada(); if (!f) return;
  const nome = proximoExterno(f); let apagou = false, resta = false, saiu = null;
  for (const { id: postId } of await cliente.postsPorExterno(nome, signal)) {
    const post = await cliente.lerPost(postId, signal); if (!post) continue;
    if (post.status === 'scheduled') {
      if (Date.parse(post.scheduled_at) - agora() <= MARGEM_CANCELAR_MS) { resta = true; continue; } // too late to delete: next time it will be out
      if (!parada()) return;
      try { await cliente.cancelar(postId, signal); apagou = true; }
      catch (e) { if (e.status === 404) apagou = true; else if (e.code === 'CHAVE' || signal?.aborted) throw e; else { resta = true; console.error(`envio anterior (${id}):`, e.message); } }
      continue;
    }
    const contas = (post.social_accounts || []).map(c => ({ id: c.id ?? c, plataforma: c.platform ?? null, usuario: c.username ?? '' })), ditos = await cliente.resultados(postId, signal), em = Date.parse(post.scheduled_at ?? post.created_at ?? '');
    const redes = contas.filter(c => ditos.find(r => r.conta === c.id)?.ok !== false), quando = Number.isFinite(em) ? em : agora();
    if (!redes.length) { apagou = true; continue; } // every network refused it
    saiu ??= { em: new Date(quando).toISOString(), redes: redes.map(({ plataforma, usuario }) => ({ plataforma, usuario })) };
    if (ditos.length < contas.length && agora() - quando < DESISTE_MS) resta = true; // it may still be refused
  }
  const atual = parada(); if (!atual) return;
  // Not found is not enough while what was sent may still arrive.
  const semResposta = resta || !(apagou || saiu || agora() - (atual.envioAnterior.em ?? 0) > ASSENTA_MS);
  if (!semResposta || JSON.stringify(saiu) !== JSON.stringify(atual.envioAnterior.saiu ?? null)) orquestrador.evento(id, { tipo: 'varreu', semResposta, saiu });
}

// ---- cancelling ----
const NAO_CONFIRMOU = 'Não consegui confirmar o cancelamento no Post for Me. A Oficina vai conferir de novo sozinha.';
// Inside `orquestrador.reservar`. A post that is not there anymore (404) is cancelled. Written before anything is sent, so closing in the middle loses nothing.
export async function cancelarAgendamento({ store, orquestrador, cliente, id, signal, agora = Date.now }) {
  const posts = postsQueEsperam(store.carregar(id).publicacao), anotar = em => orquestrador.evento(id, { tipo: 'cancelando', em }); let algum = false;
  anotar(agora());
  for (const postId of posts) {
    try { await cliente.cancelar(postId, signal); algum = true; }
    catch (e) {
      if (e.status === 404) { algum = true; continue; }
      if (!naoDisse(e)) { if (!algum) anotar(null); throw e; } // a clear no: it is all as it was, unless another one is already gone
      const la = await cliente.lerPost(postId, signal).catch(() => undefined); // null: it was done, and only the answer was lost
      if (la !== null) throw new ErroPostForMe('SEM_CONEXAO', NAO_CONFIRMOU);
      algum = true;
    }
  }
  return orquestrador.evento(id, { tipo: 'cancelou-agendamento' });
}
// The clock, on one that stayed `cancelando`. Its hour came first: there is nothing to cancel anymore, and the results say the rest.
export async function terminarCancelamento(args) {
  const { store, orquestrador, cliente, id, signal, agora = Date.now } = args, { publicacao } = store.carregar(id); let vivos = 0;
  for (const postId of postsQueEsperam(publicacao)) if (await cliente.lerPost(postId, signal)) vivos++;
  if (!vivos) return orquestrador.evento(id, { tipo: 'cancelou-agendamento' });
  if (podeCancelar(publicacao, agora())) return cancelarAgendamento(args);
  return orquestrador.evento(id, { tipo: 'cancelando', em: null });
}

// ---- the schedule that is gone, and the one nobody confirms ----
// The posts, of the ones still waiting, that do not exist over there anymore.
export async function sumidos({ store, cliente, id, signal }) {
  const l = []; for (const postId of postsQueEsperam(store.carregar(id).publicacao)) if (!(await cliente.lerPost(postId, signal))) l.push(postId);
  return l;
}
const AINDA_SAINDO = 'O Post for Me diz que esse post ainda está saindo. Confira nas suas redes: se ele saiu, clique em Já saiu.';
// "Voltar pra aprovação" of one without confirmation: only what is certainly not alive goes back, or approving again would post twice.
// → { resultados, sumiram }, for the events that come after (publicou, sumiu). Throws when something is still alive, or nobody answers.
export async function conferirSeSaiu({ store, cliente, id, signal }) {
  const { publicacao } = store.carregar(id), resultados = [], sumiram = [];
  for (const postId of postsQueEsperam(publicacao)) {
    const ditos = await cliente.resultados(postId, signal); resultados.push(...ditos);
    if (Object.entries(publicacao.contas).every(([conta, c]) => c.status !== 'esperando' || c.postId !== postId || ditos.some(r => r.conta === conta))) continue;
    let post = await cliente.lerPost(postId, signal);
    if (post?.status === 'scheduled') { // an hour late and never sent: out of the way
      try { await cliente.cancelar(postId, signal); } catch (e) { if (naoDisse(e) || e.code === 'CHAVE') throw e; }
      post = await cliente.lerPost(postId, signal);
    }
    if (post) throw new Error(AINDA_SAINDO);
    sumiram.push(postId);
  }
  return { resultados, sumiram };
}
