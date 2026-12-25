// What may be at Post for Me and the ficha does not know: a send that got no answer, a cancelling that nobody confirmed, a schedule that is gone.
// The student never waits for the network because of it: what gets no answer stays written on the ficha, and the clock (lib/relogio.mjs) tries again.
import { ASSENTA_MS, MARGEM_CANCELAR_MS, OUTRA_CONTA, podeCancelar, proximoExterno } from './ficha.mjs';
import { ErroPostForMe } from './postforme.mjs';
import { postsQueEsperam } from './remarcar.mjs';

const naoDisse = e => !(e instanceof ErroPostForMe) || (e.code !== 'CHAVE' && !(e.status < 500)); // no answer, or one that says nothing of what was asked
const DESISTE_MS = 60 * 60_000;

// "It is not there" only means something in the account it was sent from: the same key, or a key whose networks include one of that post. `chave`: the
// fingerprint kept at the send; a ficha from before it has none.
const daMesmaConta = async ({ cliente, chave, contas, signal }) => (!!chave && chave === cliente.impressao) || (await cliente.contas(signal)).some(c => contas.includes(c.id));
const contasDo = (publicacao, postId) => Object.entries(publicacao.contas).filter(([, c]) => c.postId === postId).map(([id]) => id);
const doPost = (cliente, publicacao, postId, signal) => daMesmaConta({ cliente, chave: publicacao.chave, contas: contasDo(publicacao, postId), signal });

// ---- the send without an answer (`envioAnterior.semResposta`) ----
// Looked for by its name. Still scheduled: deleted, because the ficha goes on from here and it would go out on the old day. Out, or going: written down.
// It does not hold the ficha (`reservar`), so the approval may come in the middle: whoever publishes does the same by itself (lib/publicar.mjs), and here
// nothing is deleted nor written once the ficha is being sent. The posts found before that check are always from before the new one.
export async function varrerEnvioAnterior({ store, orquestrador, cliente, id, signal, agora = Date.now }) {
  const em = store.carregar(id)?.envioAnterior?.em; // another one was lost meanwhile: this search says nothing of it
  const parada = () => { const f = store.carregar(id); return f?.envioAnterior?.semResposta && f.envioAnterior.em === em && !['publicando', 'agendado'].includes(f.etapa) ? f : null; };
  const f = parada(); if (!f) return;
  const { nome = proximoExterno(f), contas: deOnde = [], chave } = f.envioAnterior; let apagou = false, resta = false, saiu = null;
  for (const { id: postId } of await cliente.postsPorExterno(nome, signal)) {
    const post = await cliente.lerPost(postId, signal); if (!post) continue;
    if (post.status === 'scheduled') {
      if (Date.parse(post.scheduled_at) - agora() <= MARGEM_CANCELAR_MS) { resta = true; continue; } // too late to delete: next time it will be out
      if (!parada()) return;
      try { await cliente.cancelar(postId, signal); apagou = true; }
      catch (e) { if (e.status === 404) apagou = true; else if (e.code === 'CHAVE' || signal?.aborted) throw e; else { resta = true; console.error(`envio anterior (${id}):`, e.message); } }
      continue;
    }
    const contas = (post.social_accounts || []).map(c => ({ id: c.id ?? c, plataforma: c.platform ?? null, usuario: c.username ?? '' })), ditos = await cliente.resultados(postId, signal), hora = Date.parse(post.scheduled_at ?? post.created_at ?? '');
    const redes = contas.filter(c => ditos.find(r => r.conta === c.id)?.ok !== false), quando = Number.isFinite(hora) ? hora : agora();
    if (!redes.length) { apagou = true; continue; } // every network refused it
    saiu ??= { em: new Date(quando).toISOString(), redes: redes.map(({ plataforma, usuario }) => ({ plataforma, usuario })) };
    if (ditos.length < contas.length && agora() - quando < DESISTE_MS) resta = true; // it may still be refused
  }
  // Not found is not enough while what was sent may still arrive, nor from another account.
  const semResposta = resta || !(apagou || saiu || (agora() - (em ?? 0) > ASSENTA_MS && await daMesmaConta({ cliente, chave, contas: deOnde, signal })));
  const atual = parada(); if (!atual) return;
  if (!semResposta || JSON.stringify(saiu) !== JSON.stringify(atual.envioAnterior.saiu ?? null)) orquestrador.evento(id, { tipo: 'varreu', semResposta, saiu });
}

// ---- the ones that may arrive late (`tardios`) ----
// The content was sent after one that got no answer. Once that one had its time to arrive, whatever is scheduled with its name and is of no ficha goes away.
export async function conferirTardios({ store, orquestrador, cliente, id, signal, agora = Date.now }) {
  const vencidos = (store.carregar(id)?.tardios || []).filter(x => agora() - x.em > ASSENTA_MS), resolvidos = [], outraConta = []; if (!vencidos.length) return;
  for (const { nome, em, contas, chave } of vencidos) {
    const deFicha = new Set(store.listar().flatMap(f => f.publicacao?.postIds || [])), achados = (await cliente.postsPorExterno(nome, signal)).filter(p => !deFicha.has(p.id)); let resta = false;
    if (!achados.length && !(await daMesmaConta({ cliente, chave, contas, signal }))) { outraConta.push(nome); continue; }
    for (const { id: postId } of achados) {
      const post = await cliente.lerPost(postId, signal); if (post?.status !== 'scheduled') continue;
      if (Date.parse(post.scheduled_at) - agora() <= MARGEM_CANCELAR_MS) { resta = true; continue; }
      try { await cliente.cancelar(postId, signal); } catch (e) { if (e.status === 404) continue; if (e.code === 'CHAVE' || signal?.aborted) throw e; resta = true; console.error(`envio atrasado (${id}):`, e.message); }
    }
    if (!resta) resolvidos.push({ nome, em });
  }
  const sabia = nome => store.carregar(id).tardios?.some(x => x.nome === nome && x.outraConta);
  if (resolvidos.length || outraConta.some(n => !sabia(n))) orquestrador.evento(id, { tipo: 'conferiu-tardios', resolvidos, outraConta });
}

// ---- cancelling ----
const NAO_CONFIRMOU = 'Não consegui confirmar o cancelamento no Post for Me. A Oficina vai conferir de novo sozinha.';
// Inside `orquestrador.reservar`. A post that is not there anymore (404) is cancelled. Written before anything is sent, so closing in the middle loses nothing.
export async function cancelarAgendamento({ store, orquestrador, cliente, id, signal, agora = Date.now }) {
  const { publicacao } = store.carregar(id), posts = postsQueEsperam(publicacao), anotar = em => orquestrador.evento(id, { tipo: 'cancelando', em }); let algum = false;
  anotar(agora());
  for (const postId of posts) {
    try { await cliente.cancelar(postId, signal); algum = true; continue; }
    catch (e) {
      if (e.status !== 404 && !naoDisse(e)) { if (!algum) anotar(null); throw e; } // a clear no: it is all as it was, unless another one is already gone
      const la = e.status === 404 ? null : await cliente.lerPost(postId, signal).catch(() => undefined); // null: it is not there
      if (la !== null) throw new ErroPostForMe('INCERTO', NAO_CONFIRMOU);
    }
    // Cancelled before, or now with the answer lost; or it never was in this account, and it goes on scheduled in its own.
    const daqui = await doPost(cliente, publicacao, postId, signal).catch(() => { throw new ErroPostForMe('INCERTO', NAO_CONFIRMOU); });
    if (!daqui) { if (!algum) anotar(null); throw new Error(`${OUTRA_CONTA} Cancele por lá: app.postforme.dev.`); }
    algum = true;
  }
  return orquestrador.evento(id, { tipo: 'cancelou-agendamento' });
}
// The clock, on one that stayed `cancelando`. Its hour came first: there is nothing to cancel anymore, and the results say the rest.
export async function terminarCancelamento(args) {
  const { store, orquestrador, cliente, id, signal, agora = Date.now } = args, ficha = store.carregar(id), { publicacao } = ficha; let vivos = 0;
  for (const postId of postsQueEsperam(publicacao)) if (await cliente.lerPost(postId, signal)) vivos++; else if (!(await doPost(cliente, publicacao, postId, signal))) return ficha; // from another account nobody knows
  if (!vivos) return orquestrador.evento(id, { tipo: 'cancelou-agendamento' });
  if (podeCancelar(publicacao, agora())) return cancelarAgendamento(args);
  return orquestrador.evento(id, { tipo: 'cancelando', em: null });
}

// ---- the schedule that is gone, and the one nobody confirms ----
// The posts, of the ones still waiting, that do not exist over there anymore.
export async function sumidos({ store, cliente, id, signal }) {
  const { publicacao } = store.carregar(id), l = [];
  for (const postId of postsQueEsperam(publicacao)) if (!(await cliente.lerPost(postId, signal)) && await doPost(cliente, publicacao, postId, signal)) l.push(postId);
  return l;
}
const AINDA_SAINDO = 'O Post for Me diz que esse post ainda está saindo. Confira nas suas redes: se ele saiu, clique em Já saiu.';
// "Voltar pra aprovação" of one without confirmation: only what is certainly not alive goes back, or approving again would post twice.
// One of another account goes back too, because she asked, and the ficha says to look at the network first (`outraConta`).
// → { resultados, sumiram, outraConta }, for the events that come after (publicou, sumiu). Throws when something is still alive, or nobody answers.
export async function conferirSeSaiu({ store, cliente, id, signal }) {
  const { publicacao } = store.carregar(id), resultados = [], sumiram = [], outraConta = [];
  for (const postId of postsQueEsperam(publicacao)) {
    const ditos = await cliente.resultados(postId, signal); resultados.push(...ditos);
    if (Object.entries(publicacao.contas).every(([conta, c]) => c.status !== 'esperando' || c.postId !== postId || ditos.some(r => r.conta === conta))) continue;
    let post = await cliente.lerPost(postId, signal);
    if (post?.status === 'scheduled') { // an hour late and never sent: out of the way
      try { await cliente.cancelar(postId, signal); } catch (e) { if (naoDisse(e) || e.code === 'CHAVE') throw e; }
      post = await cliente.lerPost(postId, signal);
    }
    if (post) throw new Error(AINDA_SAINDO);
    sumiram.push(postId); if (!(await doPost(cliente, publicacao, postId, signal))) outraConta.push(postId);
  }
  return { resultados, sumiram, outraConta };
}
