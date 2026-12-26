// What may be at Post for Me and the ficha does not know: a send that got no answer, a cancelling that nobody confirmed, a schedule that is gone.
// The student never waits for the network because of it: what gets no answer stays written on the ficha, and the clock (lib/relogio.mjs) tries again.
import { ASSENTA_MS, MARGEM_CANCELAR_MS, OUTRA_CONTA, podeCancelar, presoDeVez, proximoExterno } from './ficha.mjs';
import { ErroPostForMe } from './postforme.mjs';
import { postsQueEsperam } from './remarcar.mjs';

const naoDisse = e => !(e instanceof ErroPostForMe) || (e.code !== 'CHAVE' && !(e.status < 500)); // no answer, or one that says nothing of what was asked
const DESISTE_MS = 60 * 60_000;
// What became of a post that is not scheduled anymore → { saiu, contas, falta }. `saiu`: { em, redes }, the networks where it is out or going, or null (all of
// them refused it); `contas`: each one as the ficha writes it (`ja-saiu`); `falta`: some did not answer yet, and may still refuse it.
async function saidaDe({ cliente, post, postId, conhecidas = {}, signal, agora }) {
  const ditos = await cliente.resultados(postId, signal), hora = Date.parse(post.scheduled_at ?? post.created_at ?? ''), quando = Number.isFinite(hora) ? hora : agora();
  const contas = (post.social_accounts || []).map(c => { const id = c.id ?? c, r = ditos.find(x => x.conta === id); return [id, { plataforma: c.platform ?? conhecidas[id]?.plataforma ?? null, usuario: c.username ?? conhecidas[id]?.usuario ?? '', status: !r ? 'esperando' : r.ok ? 'publicado' : 'falhou', postId, idNaRede: r?.idNaRede ?? null, link: r?.link ?? null, erro: r?.erro ?? null }]; });
  const redes = contas.filter(([, c]) => c.status !== 'falhou').map(([, { plataforma, usuario }]) => ({ plataforma, usuario }));
  return { saiu: redes.length ? { em: new Date(quando).toISOString(), redes } : null, contas: Object.fromEntries(contas), falta: contas.some(([, c]) => c.status === 'esperando') && agora() - quando < DESISTE_MS };
}
const igual = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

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
  const { nome = proximoExterno(f), contas: deOnde = [], chave } = f.envioAnterior; let apagou = false, resta = false, saiu = null, registro = null;
  for (const { id: postId } of await cliente.postsPorExterno(nome, signal)) {
    const post = await cliente.lerPost(postId, signal); if (!post) continue;
    if (post.status === 'scheduled') {
      if (Date.parse(post.scheduled_at) - agora() <= MARGEM_CANCELAR_MS) { resta = true; continue; } // too late to delete: next time it will be out
      if (!parada()) return;
      try { await cliente.cancelar(postId, signal); apagou = true; }
      catch (e) { if (e.status === 404) apagou = true; else if (e.code === 'CHAVE' || signal?.aborted) throw e; else { resta = true; console.error(`envio anterior (${id}):`, e.message); } }
      continue;
    }
    const la = await saidaDe({ cliente, post, postId, conhecidas: f.publicacao?.contas, signal, agora });
    if (!la.saiu) { apagou = true; continue; } // every network refused it
    if (!saiu) { ({ saiu } = la); registro = { nome, contas: la.contas, ...(chave && { chave }) }; }
    if (la.falta) resta = true; // it may still be refused
  }
  // Not found is not enough while what was sent may still arrive, nor from another account. With more than one lost in a row (`varias`), finding one says nothing of the other.
  const chegando = agora() - (em ?? 0) <= ASSENTA_MS, semResposta = resta || (chegando && !!f.envioAnterior.varias) || !(apagou || saiu || (!chegando && await daMesmaConta({ cliente, chave, contas: deOnde, signal })));
  const atual = parada(); if (!atual) return;
  if (!semResposta || !igual(saiu, atual.envioAnterior.saiu) || !igual(registro, atual.envioAnterior.registro)) orquestrador.evento(id, { tipo: 'varreu', semResposta, saiu, registro });
}

// ---- the ones that may arrive late (`tardios`) ----
// The content was sent after one that got no answer. Once that one had its time to arrive, whatever is scheduled with its name and is of no ficha goes away,
// and what is already out is written down.
export async function conferirTardios({ store, orquestrador, cliente, id, signal, agora = Date.now }) {
  const vencidos = (store.carregar(id)?.tardios || []).filter(x => agora() - x.em > ASSENTA_MS), resolvidos = [], outraConta = []; let saiu = null, registro = null, recusado = null; if (!vencidos.length) return;
  for (const { nome, em, contas, chave, antes } of vencidos) {
    const deFicha = new Set(store.listar().flatMap(f => f.publicacao?.postIds || [])), achados = (await cliente.postsPorExterno(nome, signal)).filter(p => !deFicha.has(p.id)); let resta = false;
    if (!achados.length && !(await daMesmaConta({ cliente, chave, contas, signal }))) { outraConta.push(nome); continue; }
    for (const { id: postId } of achados) {
      const post = await cliente.lerPost(postId, signal); if (!post) continue;
      if (post.status !== 'scheduled') {
        const la = await saidaDe({ cliente, post, postId, signal, agora }); if (!la.saiu) recusado = nome; else if (!saiu) { ({ saiu } = la); registro = { nome, contas: la.contas, tardio: true, ...(chave && { chave }), ...(antes && { antes }) }; }
        if (la.falta) resta = true; continue;
      }
      if (Date.parse(post.scheduled_at) - agora() <= MARGEM_CANCELAR_MS) { resta = true; continue; }
      try { await cliente.cancelar(postId, signal); } catch (e) { if (e.status === 404) continue; if (e.code === 'CHAVE' || signal?.aborted) throw e; resta = true; console.error(`envio atrasado (${id}):`, e.message); }
    }
    if (!resta) resolvidos.push({ nome, em });
  }
  const atual = store.carregar(id), sabia = nome => atual.tardios?.some(x => x.nome === nome && x.outraConta);
  if (resolvidos.length || outraConta.some(n => !sabia(n)) || (saiu && !igual(registro, atual.envioAnterior?.registro))) orquestrador.evento(id, { tipo: 'conferiu-tardios', resolvidos, outraConta, saiu, registro, recusado });
}

// ---- cancelling ----
const NAO_CONFIRMOU = 'Não consegui confirmar o cancelamento no Post for Me. A Oficina vai conferir de novo sozinha.';
// Inside `orquestrador.reservar`. A post that is not there anymore (404) is cancelled. Written before anything is sent, so closing in the middle loses nothing.
export async function cancelarAgendamento({ store, orquestrador, cliente, id, signal, agora = Date.now }) {
  const { publicacao } = store.carregar(id), posts = postsQueEsperam(publicacao), anotar = em => orquestrador.evento(id, { tipo: 'cancelando', em }), quer = () => !!store.carregar(id).publicacao.cancelando; let algum = false;
  anotar(agora());
  for (const postId of posts) {
    if (!quer()) return store.carregar(id); // she gave up meanwhile ("Deixar como está")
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
  if (!store.carregar(id).publicacao.cancelando) return store.carregar(id); // she gave up while it was being read: what is gone is of `conferirDesistencia`
  if (!vivos) return orquestrador.evento(id, { tipo: 'cancelou-agendamento' });
  if (podeCancelar(publicacao, agora())) return cancelarAgendamento(args);
  return orquestrador.evento(id, { tipo: 'cancelando', em: null });
}

// After "Deixar como está" (`publicacao.desistiu`): is it still there? Only reads. Gone, it goes back to the approval, saying so; there, it is settled once what
// was asked had its time to arrive. Inside `orquestrador.reservar`.
export async function conferirDesistencia({ store, orquestrador, cliente, id, signal, agora = Date.now }) {
  const { publicacao } = store.carregar(id), foram = []; let naoSei = false;
  for (const postId of postsQueEsperam(publicacao)) if (!(await cliente.lerPost(postId, signal))) if (await doPost(cliente, publicacao, postId, signal)) foram.push(postId); else naoSei = true;
  const { em } = store.carregar(id).publicacao.desistiu; if (foram.length) return orquestrador.evento(id, { tipo: 'sumiu', postIds: foram });
  return orquestrador.evento(id, { tipo: 'desistiu-de-cancelar', em: !naoSei && agora() - em > ASSENTA_MS ? null : em, visto: !naoSei });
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
// Alive a whole day after its hour (`presoDeVez`), it is her choice: `mesmoAssim` goes back too, trying to take it out of the way (`guardados`: it did not leave).
// → { resultados, sumiram, outraConta, guardados }, for the events that come after (publicou, sumiu). Throws when something is still alive (`code` AINDA_GUARDA:
// she may be asked), or nobody answers.
// `parados`, when there are any: held posts (`post.parada`, only Zernio has it), out in some networks, and all they still wait for is one that was disconnected,
// which goes out when she connects it again. Nothing was done to them yet: see `voltarSemConfirmacao`.
export const AINDA_GUARDA = 'ainda-guarda';
const aindaSaindo = preso => Object.assign(new Error(AINDA_SAINDO), preso && { code: AINDA_GUARDA });
export async function conferirSeSaiu({ store, cliente, id, signal, mesmoAssim = false }) {
  const ficha = store.carregar(id), { publicacao } = ficha, resultados = [], sumiram = [], outraConta = [], guardados = [], parados = [], preso = presoDeVez(ficha);
  for (const postId of postsQueEsperam(publicacao)) {
    const ditos = await cliente.resultados(postId, signal); resultados.push(...ditos);
    const faltam = Object.entries(publicacao.contas).filter(([conta, c]) => c.status === 'esperando' && c.postId === postId && !ditos.some(r => r.conta === conta)).map(([conta]) => conta);
    if (!faltam.length) continue;
    let post = await cliente.lerPost(postId, signal);
    if (post?.status === 'scheduled') { // an hour late and never sent: out of the way
      try { await cliente.cancelar(postId, signal); } catch (e) { if (naoDisse(e) || e.code === 'CHAVE') throw e; }
      post = await cliente.lerPost(postId, signal);
    }
    if (post && post.status !== 'scheduled' && post.parada?.length && faltam.every(conta => post.parada.some(c => c.id === conta))) { parados.push(postId); continue; }
    if (post && !(preso && mesmoAssim)) throw aindaSaindo(preso);
    sumiram.push(postId); if (post) { if (!(await cliente.cancelar(postId, signal).then(() => true, e => e.status === 404))) guardados.push(postId); } else if (!(await doPost(cliente, publicacao, postId, signal))) outraConta.push(postId);
  }
  return { resultados, sumiram, outraConta, guardados, ...(parados.length && { parados }) };
}
// The held ones out of the way. Refused, still there, or with nobody able to say: she is asked, as above, and nothing goes back until then.
async function tirarParados({ store, cliente, id, signal, mesmoAssim, parados }) {
  const preso = presoDeVez(store.carregar(id)), sumiram = [], guardados = [];
  for (const postId of parados) {
    try { await cliente.cancelar(postId, signal, { oQueFalta: true }); }
    catch (e) {
      const foi = e.status === 404 || (naoDisse(e) && (await cliente.lerPost(postId, signal).catch(() => undefined)) === null); // the answer was lost, and it is gone
      if (!foi && (signal?.aborted || !(preso && mesmoAssim))) throw e.code === 'CHAVE' || signal?.aborted ? e : aindaSaindo(preso);
      if (!foi) guardados.push(postId);
    }
    sumiram.push(postId);
  }
  return { sumiram, guardados };
}
// The whole click → the ficha. `antes(signal)`: what is checked first, with the ficha already held. The service forgets the results together with the post, so
// what the networks said is on the ficha before a held post is deleted: whatever happens to that, a network that is out stays out. It is written between two
// reservations, because a result is not something the server writes while it holds the ficha (`SEM_ESPERAR`, lib/orquestrador.mjs).
export async function voltarSemConfirmacao({ store, orquestrador, cliente, id, mesmoAssim = false, antes = async () => {} }) {
  const { resultados, sumiram, outraConta, guardados, parados } = await orquestrador.reservar(id, async signal => { await antes(signal); return conferirSeSaiu({ store, cliente, id, signal, mesmoAssim }); });
  let atual = resultados.length ? orquestrador.evento(id, { tipo: 'publicou', resultados }) : store.carregar(id);
  if (sumiram.length && atual.etapa === 'agendado') atual = orquestrador.evento(id, { tipo: 'sumiu', postIds: sumiram, outraConta, guardados });
  if (!parados) return atual;
  const foram = await orquestrador.reservar(id, signal => tirarParados({ store, cliente, id, signal, mesmoAssim, parados }));
  return orquestrador.evento(id, { tipo: 'sumiu', postIds: foram.sumiram, guardados: foram.guardados });
}
