// The clock: every few minutes it (a) asks each service (Post for Me, Zernio) about the posts that were just sent or scheduled,
// (b) moves a ficha from `aguardando-numeros` to the Análise when its 48h / 7d mark passes, and
// (c) asks for the weekly summary on the first lap of a new week.
// It talks to the orchestrator only through `ocupado(id)` and `evento(id, ev)`; the ficha rules stay in ficha.mjs.
// No internet or a refused key is not an error: the lap is skipped for that service and, for a refused key, a notice is raised. The other one goes on. Each send
// is only asked about in the service it went by, with a client made for this lap: she may sign in to another account between two of them.
import fs from 'node:fs';
import path from 'node:path';
import { ErroDoServico } from './erro-do-servico.mjs';
import { loginAcabado } from './conexoes.mjs';
import { clienteDe } from './servicos.mjs';
import { diaLocal } from './dia.mjs';
import { acertarData, postsQueEsperam } from './remarcar.mjs';
import { conferirDesistencia, conferirTardios, sumidos, terminarCancelamento, varrerEnvioAnterior } from './envios.mjs';
import { ASSENTA_MS, horaDoEnvio, servicoDe } from './ficha.mjs';
import { manterLogin } from './zernio-login.mjs';

export const PRAZOS = () => ({ h48: Number(process.env.OFC_PRAZO_48H_MS) || 48 * 3600e3, d7: Number(process.env.OFC_PRAZO_7D_MS) || 7 * 24 * 3600e3 });
export const INTERVALO = () => Number(process.env.OFC_RELOGIO_MS) || 10 * 60e3;

// A request that hangs must not freeze the clock for good (only one lap runs at a time): the client reads a timeout as "no connection".
const TEMPO_CHAMADA_MS = 30_000;
// Between two laps, how often the clock looks if something had its time to settle (`aVencer`).
const CONFERIR_MS = 20_000;
// This long after its hour without a word, the clock asks if the post still exists.
const SUMIU_MS = 15 * 60_000;

const SERVICOS = ['postForMe', 'zernio'];

// What got no answer and may still arrive at a service → { em, servico }, with the moment (ms) of each: after ASSENTA_MS it is worth asking, and a lap may be ten
// minutes away. A late creation is to be found before it goes out.
const aVencer = f => [...(f.tardios || []).filter(x => !x.outraConta), f.envioAnterior?.semResposta && f.envioAnterior, f.etapa === 'agendado' && f.publicacao?.desistiu && { em: f.publicacao.desistiu.em, servico: f.publicacao.servico }].filter(x => x?.em).map(x => ({ em: x.em, servico: servicoDe(x) }));

// Which reading is due. After a long closed Oficina both marks may be overdue: only the 7d one is read (the 48h one says nothing by then).
export function marcoDevido(ficha, agoraMs, prazos) {
  if (ficha?.etapa !== 'aguardando-numeros') return null;
  if (agoraMs < (ficha.analise?.tentarEm ?? 0)) return null; // the numbers had not arrived, and it was tried a moment ago
  const publicadoMs = Date.parse(ficha.publicacao?.publicadoEm ?? '');
  if (Number.isNaN(publicadoMs)) return null;
  const decorrido = agoraMs - publicadoMs;
  const leituras = ficha.analise?.leituras || [];
  const tem = marco => leituras.some(l => l.marco === marco);
  if (decorrido >= prazos.d7 && !tem('7d')) return '7d';
  if (decorrido >= prazos.h48 && !tem('48h')) return '48h';
  return null;
}

// Monday of the week of `data`, 'AAAA-MM-DD', in the computer's local time.
function segundaDe(data) {
  const d = new Date(data);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() - ((d.getDay() + 6) % 7));
}
export const segundaDaSemana = data => diaLocal(segundaDe(data));

// The week before `agora` (Monday 00:00 inclusive to the next Monday exclusive), if it still has no summary and has a reading
// that can be summarized (a "post não encontrado" does not count).
export function semanaParaResumir({ agora, ultimaSemana, leituras }) {
  const estaSegunda = segundaDe(agora);
  const inicio = new Date(estaSegunda.getFullYear(), estaSegunda.getMonth(), estaSegunda.getDate() - 7);
  const semana = diaLocal(inicio);
  if (semana === ultimaSemana) return null;
  const de = inicio.getTime(), ate = estaSegunda.getTime();
  // A "post não encontrado" reading has nothing to summarize (escreverResumo ignores it and would throw every lap).
  const dentro = (leituras || []).some(l => { const em = Date.parse(l?.em ?? ''); return !l?.naoAchou && !Number.isNaN(em) && em >= de && em < ate; });
  return dentro ? semana : null;
}

function ultimaSemanaResumida(cerebroDir) {
  try {
    const s = JSON.parse(fs.readFileSync(path.join(cerebroDir, 'resumos', 'ultimo.json'), 'utf8'))?.semana;
    return typeof s === 'string' ? s : null;
  } catch { return null; }
}

export function criarRelogio({ store, orquestrador, config, cerebroDir, cliente, resumir, agora = () => new Date(), intervaloMs = INTERVALO(), conferirMs = CONFERIR_MS, prazos = PRAZOS() }) {
  const novoCliente = servico => (cliente ? cliente(servico) : clienteDe(config.dados, servico)), estado = { postForMe: null, zernio: null };
  // She signed in to another account in the middle: the login is good, and the next lap has the right client.
  const recusada = e => e instanceof ErroDoServico && e.code === 'CHAVE', avisar = (servico, e) => { if (e.motivo !== 'outra_conta') estado[servico] = 'reconectar'; };
  let emVolta = false, timer = null, entreVoltas = null, controle = null;
  const agoraMs = () => new Date(agora()).getTime(), varrendo = new Map(), ctrlDasVarreduras = new AbortController(); // fichaId → the search for a send without an answer

  // One ficha that goes wrong never costs the others: the lap only ends when the key is refused or there is no connection, and that is asked apart (one
  // post may be forbidden, or the only one that never answers).
  async function tratar(e, ficha, sinal, c) {
    if (sinal.aborted) throw e;
    if (['CHAVE', 'SEM_CONEXAO'].includes(e.code)) await c.testar();
    console.error(`relógio (${ficha.id}):`, e.message);
  }

  async function conferirPosts(c, sinal) {
    for (const f of store.listar()) {
      if (sinal.aborted) return;
      if (f.etapa !== 'agendado' || servicoDe(f.publicacao) !== servicoDe(c) || orquestrador.ocupado(f.id)) continue;
      try {
        const reservado = fn => orquestrador.reservar(f.id, s => fn({ store, orquestrador, cliente: c, id: f.id, signal: AbortSignal.any([sinal, s]), agora: agoraMs }));
        if (f.publicacao?.cancelando && (await reservado(terminarCancelamento)).etapa !== 'agendado') continue;
        if (store.carregar(f.id).publicacao.desistiu && (await reservado(conferirDesistencia)).etapa !== 'agendado') continue;
        // A change of date that ended without an answer: which one is it now?
        if (f.publicacao?.conferirData) try { await orquestrador.reservar(f.id, s => acertarData({ store, orquestrador, cliente: c, id: f.id, signal: AbortSignal.any([sinal, s]), agora: agoraMs() })); }
        catch (e) { if (!(e instanceof ErroDoServico) || e.code !== 'RECUSADO') throw e; console.error(`relógio (${f.id}):`, e.message); } // it may be out already: the results still count
        const postIds = postsQueEsperam(f.publicacao);
        const resultados = [], paradas = [];
        for (const postId of postIds) {
          const tempo = AbortSignal.any([sinal, AbortSignal.timeout(TEMPO_CHAMADA_MS)]), foi = await c.comoFoi(postId, tempo);
          resultados.push(...foi.resultados); paradas.push({ postId, paradas: foi.paradas });
        }
        // Held networks (only Zernio has them): written only when it changed.
        const esperam = Object.entries(f.publicacao.contas).filter(([, x]) => x.status === 'esperando');
        for (const p of paradas) if (esperam.some(([id, x]) => x.postId === p.postId && x.parada !== p.paradas.find(y => y.id === id)?.motivo)) orquestrador.evento(f.id, { tipo: 'viu-paradas', ...p });
        const atual = resultados.length ? orquestrador.evento(f.id, { tipo: 'publicou', resultados }) : store.carregar(f.id);
        // Gone (deleted on the panel, or by a cancelling whose answer was lost): nothing will ever come of it.
        if (atual.etapa !== 'agendado' || horaDoEnvio(atual) === null || agoraMs() - horaDoEnvio(atual) <= SUMIU_MS) continue;
        const foram = await sumidos({ store, cliente: c, id: f.id, signal: sinal }); if (foram.length) orquestrador.evento(f.id, { tipo: 'sumiu', postIds: foram });
      } catch (e) { await tratar(e, f, sinal, c); }
    }
  }

  // One search at a time for each ficha; whoever asks in the middle gets the one going on.
  function procurarEnvio(c, id) {
    if (!varrendo.has(id)) varrendo.set(id, varrerEnvioAnterior({ store, orquestrador, cliente: c, id, signal: ctrlDasVarreduras.signal, agora: agoraMs }).finally(() => varrendo.delete(id)));
    return varrendo.get(id);
  }
  async function varrerUm(c, f, sinal) {
    if (f.envioAnterior?.semResposta && servicoDe(f.envioAnterior) === servicoDe(c)) await procurarEnvio(c, f.id);
    if (f.tardios) await conferirTardios({ store, orquestrador, cliente: c, id: f.id, signal: sinal, agora: agoraMs });
  }
  async function varrerTodos(c, sinal) {
    for (const f of store.listar()) {
      if (sinal.aborted) return;
      try { await varrerUm(c, f, sinal); } catch (e) { await tratar(e, f, sinal, c); }
    }
  }
  // Between two laps: each thing that had its time to settle is asked about once. If nobody answers, the next lap goes on with it.
  const perguntados = new Set(); let conferindo = null;
  async function conferirVencidos() {
    const sinal = ctrlDasVarreduras.signal, agora = agoraMs(), novos = f => aVencer(f).filter(x => agora - x.em > ASSENTA_MS).map(x => ({ ...x, k: `${f.id}|${x.servico}|${x.em}` })).filter(x => !perguntados.has(x.k));
    const lista = store.listar().filter(f => novos(f).length && !orquestrador.ocupado(f.id)); if (!lista.length) return;
    for (const servico of SERVICOS) {
      const dele = f => novos(f).filter(x => x.servico === servico), c = lista.some(f => dele(f).length) ? novoCliente(servico) : null; if (!c) continue;
      for (const { id } of lista) {
        const f = store.carregar(id), vencidos = f ? dele(f) : []; if (!vencidos.length || orquestrador.ocupado(id)) continue; // the other service may have settled it
        if (sinal.aborted) return; for (const { k } of vencidos) perguntados.add(k);
        try { await varrerUm(c, f, sinal); if (f.etapa === 'agendado' && f.publicacao?.desistiu && servicoDe(f.publicacao) === servico && !orquestrador.ocupado(id)) await orquestrador.reservar(id, s => conferirDesistencia({ store, orquestrador, cliente: c, id, signal: AbortSignal.any([sinal, s]), agora: agoraMs })); }
        catch (e) { if (!sinal.aborted) console.error(`relógio (${id}):`, e.message); }
      }
    }
  }

  // `andaram`: the services that answered in this lap. The numbers of a post of the other one wait.
  function lerMarcos(sinal, andaram) {
    const agora = agoraMs();
    for (const f of store.listar()) {
      if (sinal.aborted) return;
      if (f.etapa !== 'aguardando-numeros' || !andaram.includes(servicoDe(f.publicacao)) || orquestrador.ocupado(f.id)) continue;
      const marco = marcoDevido(f, agora, prazos);
      if (!marco) continue;
      try { orquestrador.evento(f.id, { tipo: 'ler-numeros', marco }); } catch (e) { console.error(`relógio (${f.id}):`, e.message); }
    }
  }

  async function resumoDaSemana(sinal) {
    if (typeof resumir !== 'function' || sinal.aborted) return;
    const leituras = store.listar().flatMap(f => f.analise?.leituras || []);
    const semana = semanaParaResumir({ agora: new Date(agora()), ultimaSemana: ultimaSemanaResumida(cerebroDir), leituras });
    if (!semana) return;
    try { await resumir(semana, sinal); } catch (e) { if (!sinal.aborted) console.error('resumo da semana:', e?.message || e); }
  }

  async function umaVolta(sinal) {
    let andaram = SERVICOS.map(novoCliente).filter(Boolean);
    // Each part in every service that is still answering.
    const emCada = async fn => { for (const c of [...andaram]) try { await fn(c, sinal); } catch (e) {
      if (sinal.aborted) return;
      if (recusada(e)) avisar(servicoDe(c), e); else if (!(e instanceof ErroDoServico && e.code === 'SEM_CONEXAO')) throw e; // no internet: try again next lap, quietly
      andaram = andaram.filter(x => x !== c);
    } };
    await emCada(varrerTodos); // first of all, also on opening: what arrived late has to leave before it goes out
    await emCada(conferirPosts);
    if (andaram.some(c => servicoDe(c) === 'zernio')) await emCada(c => (servicoDe(c) === 'zernio' ? manterLogin(config.dados, agoraMs()) : null));
    if (sinal.aborted || !andaram.length) return;
    const servicos = andaram.map(servicoDe); lerMarcos(sinal, servicos);
    await resumoDaSemana(sinal);
    // A notice only goes away with an answer: a lap that had nothing to ask says nothing of the login.
    for (const c of andaram) if (!sinal.aborted && estado[servicoDe(c)]) try { await c.testar(); estado[servicoDe(c)] = null; } catch { /* it stays */ }
  }

  // Never rejects; a call made while another lap is running is ignored.
  async function volta() {
    if (emVolta) return;
    emVolta = true;
    const ctrl = new AbortController();
    controle = ctrl;
    try { await umaVolta(ctrl.signal); }
    catch (e) { if (!ctrl.signal.aborted) console.error('relógio:', e?.message || e); }
    finally { emVolta = false; if (controle === ctrl) controle = null; }
  }

  return {
    iniciar() {
      if (timer) clearInterval(timer);
      volta();
      timer = setInterval(volta, intervaloMs);
      timer.unref?.();
      if (entreVoltas) clearInterval(entreVoltas);
      entreVoltas = setInterval(() => { if (!emVolta) conferindo ??= conferirVencidos().catch(e => console.error('relógio:', e.message)).finally(() => { conferindo = null; }); }, conferirMs); entreVoltas.unref?.();
    },
    parar() {
      if (timer) clearInterval(timer);
      timer = null; clearInterval(entreVoltas);
      for (const ctrl of [controle, ctrlDasVarreduras]) ctrl?.abort(new Error('A Oficina foi fechada.'));
    },
    volta,
    // Right after a click, in the background. Whatever goes wrong is tried again by the next lap; only a refused key is said now.
    varrer(id) {
      const f = ctrlDasVarreduras.signal.aborted ? null : store.carregar(id), servico = servicoDe(f?.envioAnterior), c = f && novoCliente(servico); if (!c) return;
      procurarEnvio(c, id).catch(e => { if (ctrlDasVarreduras.signal.aborted) return; if (recusada(e)) avisar(servico, e); else if (e.code !== 'SEM_CONEXAO') console.error(`envio anterior (${id}):`, e.message); });
    },
    ocioso: async () => { await conferindo; while (varrendo.size) await Promise.allSettled([...varrendo.values()]); },
    avisos: () => ({ ...estado, ...(loginAcabado(config.dados) && { zernio: 'reconectar' }) }),
    // The Análise room found out the key is refused (it postponed a reading): raise the same notice a lap would.
    // A lap in which that service answers clears it.
    sinalizarChaveRecusada(servico = 'postForMe') { estado[servico] = 'reconectar'; },
    // She signed in again: the page stops asking for it now, and not only after the next lap.
    entrouDeNovo(servico) { estado[servico] = null; },
  };
}
