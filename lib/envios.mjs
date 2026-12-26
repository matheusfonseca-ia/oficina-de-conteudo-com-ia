// What may be at the service (Post for Me or Zernio) and the ficha does not know: a send that got no answer, a cancelling that nobody confirmed, a schedule
// that is gone. Each send is only asked about in the service it went by (`servicoDe`): `cliente` is always of that one.
// The student never waits for the network because of it: what gets no answer stays written on the ficha, and the clock (lib/relogio.mjs) tries again.
import { ASSENTA_MS, envioQueSaiu, MARGEM_CANCELAR_MS, marcaDoEnvio, nomeDoServico, outraConta as deOutraConta, mesmoLugar, perdidosFora, podeCancelar, presoDeVez, proximoExterno, semNoticia, servicoDe, siteDoServico, soParadas } from './ficha.mjs';
import { ErroPostForMe } from './postforme.mjs';
import { daMesmaConta, doPost, postsQueEsperam } from './remarcar.mjs';

const naoDisse = e => !(e instanceof ErroPostForMe) || (e.code !== 'CHAVE' && !(e.status < 500)); // no answer, or one that says nothing of what was asked
const DESISTE_MS = 60 * 60_000;
// What became of a post that is not scheduled anymore → { saiu, contas, falta }. `saiu`: { em, redes }, the networks where it is out or going, or null (all of
// them refused it); `contas`: each one as the ficha writes it (`ja-saiu`); `falta`: some did not answer yet, and may still refuse it. A held network
// (`post.parada`, only Zernio) is neither out nor on its way: it goes when she connects it again, maybe days from now, so nobody waits for it.
async function saidaDe({ cliente, post, postId, conhecidas = {}, signal, agora }) {
  const ditos = await cliente.resultados(postId, signal), hora = Date.parse(post.scheduled_at ?? post.created_at ?? ''), quando = Number.isFinite(hora) ? hora : agora();
  const contas = (post.social_accounts || []).map(c => { const id = c.id ?? c, r = ditos.find(x => x.conta === id); const parada = !r && post.parada?.find(p => p.id === id)?.motivo; return [id, { plataforma: c.platform ?? conhecidas[id]?.plataforma ?? null, usuario: c.username ?? conhecidas[id]?.usuario ?? '', status: !r ? 'esperando' : r.ok ? 'publicado' : 'falhou', postId, idNaRede: r?.idNaRede ?? null, link: r?.link ?? null, erro: r?.erro ?? null, ...(parada && { parada }) }]; });
  const redes = contas.filter(([, c]) => c.status !== 'falhou' && !c.parada).map(([, { plataforma, usuario }]) => ({ plataforma, usuario }));
  return { saiu: redes.length ? { em: new Date(quando).toISOString(), redes } : null, contas: Object.fromEntries(contas), falta: contas.some(([, c]) => c.status === 'esperando' && !c.parada) && agora() - quando < DESISTE_MS };
}
const igual = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

// Out of the way: the scheduled one whole or, with `oQueFalta`, what is held of one that is out in other networks. → null: it is not there anymore; or the refusal.
async function tirarDoCaminho({ cliente, postId, signal, oQueFalta, quem }) {
  try { await cliente.cancelar(postId, signal, ...(oQueFalta ? [{ oQueFalta }] : [])); return null; }
  catch (e) { if (e.status === 404) return null; if (e.code === 'CHAVE' || signal?.aborted) throw e; console.error(`${quem}:`, e.message); return e; }
}

// ---- the send without an answer (`envioAnterior.semResposta`) ----
// Looked for by its name. Still scheduled: deleted, because the ficha goes on from here and it would go out on the old day. Out, or going: written down.
// It does not hold the ficha (`reservar`), so the approval may come in the middle: whoever publishes does the same by itself (lib/publicar.mjs), and here
// nothing is deleted nor written once the ficha is being sent. The posts found before that check are always from before the new one.
// → { saindo, recusa }: there is one going out right now, or too close to it; and what the service said when it did not take one out.
export async function varrerEnvioAnterior({ store, orquestrador, cliente, id, signal, agora = Date.now }) {
  const em = store.carregar(id)?.envioAnterior?.em; // another one was lost meanwhile: this search says nothing of it
  const quieta = () => { const f = store.carregar(id); return f?.envioAnterior?.semResposta && f.envioAnterior.em === em && servicoDe(f.envioAnterior) === servicoDe(cliente) && !['publicando', 'agendado'].includes(f.etapa) ? f : null; };
  const f = quieta(); if (!f) return {};
  const { nome = proximoExterno(f), contas: deOnde = [], chave, servico } = f.envioAnterior, quem = `envio anterior (${id})`, presos = []; let recusa = null, apagou = false, resta = false, saindo = false, achou = false, saiu = null, registro = null;
  for (const { id: postId } of await cliente.postsPorExterno(nome, signal)) {
    const post = await cliente.lerPost(postId, signal); if (!post) continue; achou = true;
    if (post.status === 'scheduled') {
      if (!soParadas(post) && Date.parse(post.scheduled_at) - agora() <= MARGEM_CANCELAR_MS) { resta = saindo = true; continue; } // too late to delete: next time it will be out
      if (!quieta()) return {};
      if ((recusa = await tirarDoCaminho({ cliente, postId, signal, quem }))) resta = true; else apagou = true;
      continue;
    }
    const la = await saidaDe({ cliente, post, postId, conhecidas: f.publicacao?.contas, signal, agora });
    if (post.parada?.length && !la.falta) presos.push(postId); else if (!la.saiu) { apagou = true; continue; } // every network refused it
    if (la.saiu && !saiu) { ({ saiu } = la); registro = { nome, contas: la.contas, ...(chave && { chave }), ...(servico && { servico }) }; }
    if (la.falta) resta = saindo = true; // it may still be refused
  }
  const anotar = semResposta => { const atual = quieta(); if (atual && (!semResposta || !igual(saiu, atual.envioAnterior.saiu) || !igual(registro, atual.envioAnterior.registro))) orquestrador.evento(id, { tipo: 'varreu', semResposta, saiu, registro }); return !!atual; };
  // The held part of one that is out would go out when she connects that network again, beside the next one. The service forgets the results together with the
  // post, so they are written first.
  if (presos.length && !(saiu ? anotar(true) : quieta())) return {};
  for (const postId of presos) if ((recusa = await tirarDoCaminho({ cliente, postId, signal, oQueFalta: true, quem }))) resta = true; else apagou = true;
  // Taken out just before the Oficina closed: what was written is all that is left of it.
  const antes = quieta()?.envioAnterior; if (!achou && Object.values(antes?.registro?.contas || {}).some(c => c.parada)) ({ saiu, registro } = antes);
  // Not found is not enough while what was sent may still arrive, nor from another account. With more than one lost in a row (`varias`), finding one says nothing of the other.
  const chegando = agora() - (em ?? 0) <= ASSENTA_MS, semResposta = resta || (chegando && !!f.envioAnterior.varias) || !(apagou || saiu || (!chegando && await daMesmaConta({ cliente, chave, contas: deOnde, signal })));
  anotar(semResposta); return { saindo, recusa };
}

// ---- the ones that may arrive late (`tardios`) ----
// The content was sent after one that got no answer. Once that one had its time to arrive, whatever is scheduled with its name and is of no ficha goes away,
// and what is already out is written down. Only the ones of the service of `cliente`. → { saindo, recusa }, as above.
export async function conferirTardios({ store, orquestrador, cliente, id, signal, agora = Date.now }) {
  const vencidos = (store.carregar(id)?.tardios || []).filter(x => servicoDe(x) === servicoDe(cliente) && agora() - x.em > ASSENTA_MS), resolvidos = [], outraConta = []; let saiu = null, registro = null, recusado = null, saindo = false, recusa = null; if (!vencidos.length) return {};
  const anotar = () => {
    const atual = store.carregar(id), sabia = o => atual.tardios?.some(x => x.nome === o.nome && x.em === o.em && servicoDe(x) === servicoDe(cliente) && x.outraConta);
    if (resolvidos.length || outraConta.some(n => !sabia(n)) || (saiu && !igual(registro, atual.envioAnterior?.registro))) orquestrador.evento(id, { tipo: 'conferiu-tardios', servico: cliente.servico, resolvidos, outraConta, saiu, registro, recusado });
  };
  // A post that is being created now may have this same name, and is on no ficha yet (as in `varrerEnvioAnterior`). It is asked again right before anything is
  // deleted or written down (`outro`).
  const enviando = () => store.carregar(id)?.etapa === 'publicando', deFicha = () => new Set(store.listar().filter(f => servicoDe(f.publicacao) === servicoDe(cliente)).flatMap(f => f.publicacao?.postIds || [])), outro = postId => enviando() || deFicha().has(postId);
  for (const { nome, em, contas, chave, servico, antes } of vencidos) {
    if (enviando()) break;
    // From another account, one with this name here is of another send.
    const dela = chave ? await daMesmaConta({ cliente, chave, contas, signal }) : null; if (dela === false) { outraConta.push({ nome, em }); continue; }
    const achados = (await cliente.postsPorExterno(nome, signal)).filter(p => !deFicha().has(p.id)), quem = `envio atrasado (${id})`; let resta = false;
    if (!achados.length && !dela && !(await daMesmaConta({ cliente, chave, contas, signal }))) { outraConta.push({ nome, em }); continue; }
    for (const { id: postId } of achados) {
      const post = await cliente.lerPost(postId, signal); if (!post) continue; if (outro(postId)) { resta = true; break; }
      if (post.status !== 'scheduled') {
        const la = await saidaDe({ cliente, post, postId, signal, agora }); if (!la.saiu) recusado = { nome, chave }; else if (!saiu) { ({ saiu } = la); registro = { nome, contas: la.contas, tardio: true, ...(chave && { chave }), ...(servico && { servico }), ...(antes && { antes }) }; }
        if (la.falta) { resta = saindo = true; continue; }
        if (post.parada?.length) { anotar(); if ((recusa = await tirarDoCaminho({ cliente, postId, signal, oQueFalta: true, quem }))) resta = true; } // written first, as above
        continue;
      }
      if (!soParadas(post) && Date.parse(post.scheduled_at) - agora() <= MARGEM_CANCELAR_MS) { resta = saindo = true; continue; }
      if ((recusa = await tirarDoCaminho({ cliente, postId, signal, quem }))) resta = true;
    }
    if (!resta) resolvidos.push({ nome, em });
  }
  anotar(); return { saindo, recusa };
}

// ---- the other service, or another account ----
// Before an approval goes out by `servico`: a send that was lost in the other one, or in another account of this one, is not found from there, so it is settled first,
// where it went. The approval itself refuses while there is any (`semNoticia`, lib/ficha.mjs). `clienteDe(servico)`: its client, or null, it is not connected. `contas`: the
// networks ticked. One she said yes to is looked for all the same, as long as there is who to ask: the yes only counts when there is not. `sabe`: the ones she says
// yes to with this approval (`marcaDoEnvio`), one more at each question.
// → { aqui } (what the approval has to know of where it goes) or { impede: { erro, codigo, envio } }. With `codigo` PODE_HAVER_OUTRO nobody here can find out until she does
// something, and maybe never: she may be asked if she wants another all the same (`envio` says which one it is). A service that only stumbled is asked again in a while.
export const PODE_HAVER_OUTRO = 'pode-haver-outro', SAI_DUAS_VEZES = 'Se ele sair depois, o post sai duas vezes.';
const comPonto = t => (/[.!?]$/.test(t) ? t : `${t}.`), DAQUI_A_POUCO = 'Tente de novo daqui a pouco.', deNovo = t => (t.endsWith(DAQUI_A_POUCO) ? t : `${comPonto(t)} ${DAQUI_A_POUCO}`);
const soElaResolve = e => e.code === 'COBRANCA' || (e.code === 'CHAVE' && e.motivo !== 'outra_conta');
export async function conferirOutroServico({ store, orquestrador, clienteDe, id, servico, contas = [], sabe = [], signal, agora = Date.now }) {
  const ficha = () => store.carregar(id), daqui = clienteDe(servico), aqui = { servico, chave: daqui?.impressao, contas, sabe }, problemas = {}, saindo = {};
  // A failed send only leaves a mark since the 0.11.0, and until the 0.12.0 it could only be of Post for Me. There is no sign of one, so not
  // being able to look, or a long wait, does not stop her.
  const velho = !ficha().envioAnterior && servico === 'zernio' && clienteDe('postForMe');
  if (velho && (await velho.postsPorExterno(proximoExterno(ficha()), AbortSignal.any([AbortSignal.timeout(10_000), ...(signal ? [signal] : [])])).catch(() => [])).length) orquestrador.evento(id, { tipo: 'achou-sem-marca' });
  // Another key of the same account, or another account? Only asked when the networks do not say it.
  const { envioAnterior } = ficha(), semProva = [...perdidosFora(ficha(), aqui), ...(envioAnterior?.saiu && envioAnterior.registro ? [envioAnterior.registro] : [])].some(x => servicoDe(x) === servicoDe(aqui) && !mesmoLugar(x, aqui));
  if (semProva) try { aqui.visiveis = (await daqui.contas(signal)).map(c => c.id); } catch (e) { return { impede: { erro: e.code === 'CHAVE' ? e.message : deNovo(e.message) } }; }
  for (const s of new Set(perdidosFora(ficha(), aqui).map(servicoDe))) {
    const cliente = s === servicoDe(aqui) ? null : clienteDe(s), args = { store, orquestrador, cliente, id, signal, agora }; if (!cliente) continue;
    try { const a = await varrerEnvioAnterior(args), b = await conferirTardios(args); saindo[s] = a.saindo || b.saindo; problemas[s] = a.recusa ?? b.recusa; } catch (e) { problemas[s] = e; }
  }
  // Found out just now that one is on its way: that is not a doubt any more, and no yes covers it.
  const saiuJa = !!envioQueSaiu(ficha()), noAr = perdidosFora(ficha(), aqui).find(x => saindo[servicoDe(x)]); if (!saiuJa && noAr) return { impede: { erro: `O envio anterior deste post foi pelo ${nomeDoServico(noAr)} e está saindo agora. Espere uns minutos e aprove de novo.` } };
  const [resta] = saiuJa ? [] : semNoticia(ficha(), aqui); if (!resta) return { aqui };
  const s = servicoDe(resta), nome = nomeDoServico(resta), oQue = `O envio anterior deste post foi pelo ${nome}`, problema = problemas[s], impede = erro => ({ impede: { erro } });
  if (agora() - resta.em <= ASSENTA_MS) return impede(`${oQue}, ficou sem resposta e ainda pode chegar lá. Espere uns 3 minutos e aprove de novo, pra ele não sair duas vezes.`);
  if (problema && !soElaResolve(problema)) return impede(`${oQue}, e não deu pra conferir lá agora. ${deNovo(problema instanceof ErroPostForMe ? problema.message : 'Algo deu errado por aqui.')}`);
  const porque = problema ? comPonto(problema.message) : clienteDe(s) ? `A conta do ${nome} ligada aqui é outra.` : `O ${nome} não está ligado aqui.`;
  return { impede: { codigo: PODE_HAVER_OUTRO, envio: marcaDoEnvio(resta), erro: `${oQue}, e não dá pra saber se ele ainda vai sair. ${porque} ${SAI_DUAS_VEZES} Veja antes em ${siteDoServico(resta)} se ele está agendado.` } };
}

// ---- cancelling ----
const naoConfirmou = cliente => new ErroPostForMe('INCERTO', `Não consegui confirmar o cancelamento no ${nomeDoServico(cliente)}. A Oficina vai conferir de novo sozinha.`);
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
      if (la !== null) throw naoConfirmou(cliente);
    }
    // Cancelled before, or now with the answer lost; or it never was in this account, and it goes on scheduled in its own.
    const daqui = await doPost(cliente, publicacao, postId, signal).catch(() => { throw naoConfirmou(cliente); });
    if (!daqui) { if (!algum) anotar(null); throw new Error(`${deOutraConta(publicacao)} Cancele por lá: ${siteDoServico(publicacao)}.`); }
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
// "Voltar pra aprovação" of one without confirmation: only what is certainly not alive goes back, or approving again would post twice.
// One of another account goes back too, because she asked, and the ficha says to look at the network first (`outraConta`).
// Alive a whole day after its hour (`presoDeVez`), it is her choice: `mesmoAssim` goes back too, trying to take it out of the way (`guardados`: it did not leave).
// → { resultados, sumiram, outraConta, guardados }, for the events that come after (publicou, sumiu). Throws when something is still alive (`code` AINDA_GUARDA:
// she may be asked), or nobody answers.
// `parados`, when there are any: held posts (`post.parada`, only Zernio has it), out in some networks, and all they still wait for is one that was disconnected,
// which goes out when she connects it again. Nothing was done to them yet: see `voltarSemConfirmacao`.
export const AINDA_GUARDA = 'ainda-guarda';
// `recusa`: what the service said to deleting it. A bill to settle has nothing to do with the post, and is what she has to know.
function aindaSaindo(publicacao, preso, recusa) {
  const oQue = recusa?.code === 'COBRANCA' ? recusa.message : `O ${nomeDoServico(publicacao)} diz que esse post ainda está saindo.`, onde = 'Confira nas suas redes: se ele saiu, clique em Já saiu.';
  return preso ? Object.assign(new Error(`${oQue} ${onde} ${SAI_DUAS_VEZES}`), { code: AINDA_GUARDA }) : new Error(recusa?.code === 'COBRANCA' ? oQue : `${oQue} ${onde}`);
}
export async function conferirSeSaiu({ store, cliente, id, signal, mesmoAssim = false }) {
  const ficha = store.carregar(id), { publicacao } = ficha, resultados = [], sumiram = [], outraConta = [], guardados = [], parados = [], preso = presoDeVez(ficha);
  for (const postId of postsQueEsperam(publicacao)) {
    const ditos = await cliente.resultados(postId, signal); resultados.push(...ditos);
    const faltam = Object.entries(publicacao.contas).filter(([conta, c]) => c.status === 'esperando' && c.postId === postId && !ditos.some(r => r.conta === conta)).map(([conta]) => conta);
    if (!faltam.length) continue;
    let post = await cliente.lerPost(postId, signal), recusa = null;
    if (post?.status === 'scheduled') { // an hour late and never sent: out of the way
      try { await cliente.cancelar(postId, signal); } catch (e) { if (naoDisse(e) || e.code === 'CHAVE') throw e; recusa = e; }
      post = await cliente.lerPost(postId, signal);
    }
    if (post && post.status !== 'scheduled' && post.parada?.length && faltam.every(conta => post.parada.some(c => c.id === conta))) { parados.push(postId); continue; }
    if (post && !(preso && mesmoAssim)) throw aindaSaindo(publicacao, preso, recusa);
    sumiram.push(postId); if (post) { if (!(await cliente.cancelar(postId, signal).then(() => true, e => e.status === 404))) guardados.push(postId); } else if (!(await doPost(cliente, publicacao, postId, signal))) outraConta.push(postId);
  }
  return { resultados, sumiram, outraConta, guardados, ...(parados.length && { parados }) };
}
// The held ones out of the way. Refused, still there, or with nobody able to say: she is asked, as above, and nothing goes back until then.
async function tirarParados({ store, cliente, id, signal, mesmoAssim, parados }) {
  const ficha = store.carregar(id), preso = presoDeVez(ficha), sumiram = [], guardados = [];
  for (const postId of parados) {
    try { await cliente.cancelar(postId, signal, { oQueFalta: true }); }
    catch (e) {
      const foi = e.status === 404 || (naoDisse(e) && (await cliente.lerPost(postId, signal).catch(() => undefined)) === null); // the answer was lost, and it is gone
      if (!foi && (signal?.aborted || !(preso && mesmoAssim))) throw e.code === 'CHAVE' || signal?.aborted ? e : aindaSaindo(ficha.publicacao, preso, e);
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
  atual = store.carregar(id); // a lap of the clock may have settled it in between, and then it is as it should be
  return atual.etapa === 'agendado' ? orquestrador.evento(id, { tipo: 'sumiu', postIds: foram.sumiram, guardados: foram.guardados }) : atual;
}
