// Post for Me API client (the student's own key). Docs: https://api.postforme.dev/docs
// Upload: POST /v1/media/create-upload-url → PUT upload_url (Content-Type only, no Authorization) → media_url.
// Another date: PUT /v1/social-posts/<id> takes the whole body again, and WITHOUT scheduled_at it posts instantly.
// Post: POST /v1/social-posts → GET /v1/social-post-results?post_id=… (empty = still processing).
// Numbers: GET /v1/social-account-feeds/<conta>?expand=metrics (needs the account connected with the feeds permission).
// Only the server talks to Post for Me: the page never sees the key.
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { MARGEM_CANCELAR_MS } from './ficha.mjs';
import { ErroDoServico } from './erro-do-servico.mjs';
import { comQuemRecusou } from './mensagens-erro.mjs';

export const basePostForMe = () => process.env.OFC_POSTFORME_URL || 'https://api.postforme.dev';
export const TIPOS = { '.mp4': 'video/mp4', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg' };

export { ErroDoServico as ErroPostForMe }; // the codes are there; 'CHAVE' is a 401 or a 403 here

const semConexao = () => new ErroDoServico('SEM_CONEXAO', 'Não consegui falar com o Post for Me.');
const chaveRecusada = status => new ErroDoServico('CHAVE', 'A chave do Post for Me não funcionou.', status);

const INSTAVEL = 'O Post for Me está instável agora. Tente de novo daqui a pouco.'; // a 5xx: what it says is of its own insides
// A 400 comes as { error: ['...', '...'] }: the list says more than the status does.
function mensagemDeRecusa(texto) {
  let dados; try { dados = JSON.parse(texto); } catch { dados = null; }
  if (Array.isArray(dados?.error)) { const itens = dados.error.map(String).filter(Boolean); if (itens.length) return itens.join('; '); }
  if (typeof dados?.error === 'string' && dados.error) return dados.error;
  if (typeof dados?.message === 'string' && dados.message) return dados.message;
  return 'O Post for Me recusou o pedido.';
}

export const textoDoErro = e => (e == null ? '' : typeof e === 'string' ? e : JSON.stringify(e));

const contasDoPost = p => (Array.isArray(p?.social_accounts) ? p.social_accounts : []).map(c => (typeof c === 'string' ? c : c?.id)); // plain ids or the accounts themselves
// The networks that always get an entry in platform_configurations (montarCorpo, lib/publicar.mjs). A TikTok one without `is_draft` would be posted, with no music.
const CONFIGURADAS = ['tiktok', 'tiktok_business', 'youtube', 'instagram', 'facebook'];
function configurada(rede, cfg) {
  if (!rede) return false; // who knows what it should have
  const dela = cfg?.[rede]; return !CONFIGURADAS.includes(rede) || (!!dela && Object.keys(dela).length > 0 && (!rede.startsWith('tiktok') || dela.is_draft === true));
}
// What a GET says of a post → the body of the PUT, whole, or nothing: what is left out is erased over there. `redes`: account → network, for when the
// GET only has the ids.
function corpoInteiro(p, redes) {
  const contas = contasDoPost(p), cfg = p?.platform_configurations;
  const inteiro = typeof p?.caption === 'string' && contas.length && contas.every(id => typeof id === 'string' && id) && Array.isArray(p.media) && p.media.length && cfg !== undefined && p.external_id !== undefined
    && p.social_accounts.every(c => configurada(c.platform ?? redes[c.id ?? c], cfg));
  if (!inteiro) throw new ErroDoServico('RECUSADO', 'Não consegui ler esse post inteiro no Post for Me, então não mexi nele. Pra mudar o dia, cancele o agendamento e agende de novo.');
  const tinha = ['platform_configurations', 'account_configurations', 'external_id', 'isDraft'].filter(k => p[k] != null).map(k => [k, p[k]]);
  return { caption: p.caption, social_accounts: contas, media: p.media, ...Object.fromEntries(tinha) };
}
const momento = p => Date.parse(p?.scheduled_at ?? '');
export const mesmaData = (a, b) => Math.abs(a - b) < 1000; // in ms: the service may not keep the milliseconds
// `incerto`: nobody knows which date it has now.
const semCerteza = mensagem => Object.assign(new ErroDoServico('INCERTO', mensagem), { incerto: true });

function itemDoFeed(i) {
  return { idNaRede: i.platform_post_id ?? null, link: i.platform_url ?? null, legenda: i.caption ?? '', postadoEm: i.posted_at ?? null, metricas: i.metrics ?? {} };
}

export function criarPostForMe({ chave, base = basePostForMe(), fetch = globalThis.fetch, tempoTesteMs = 15000, tempoChamadaMs = 30_000, agora = Date.now }) {
  const raiz = String(base).replace(/\/+$/, '');
  const cabecalhos = { authorization: `Bearer ${chave}`, accept: 'application/json' };

  // A rejected fetch is "no connection", unless the caller itself stopped it (then the stop goes up as it came).
  function falhaDeRede(e, signal) {
    if (signal?.aborted && signal.reason?.name !== 'TimeoutError') return e;
    return semConexao();
  }

  async function api(metodo, caminho, { corpo, signal } = {}) {
    let r;
    try {
      r = await fetch(raiz + caminho, {
        method: metodo,
        headers: corpo === undefined ? cabecalhos : { ...cabecalhos, 'content-type': 'application/json' },
        body: corpo === undefined ? undefined : JSON.stringify(corpo),
        signal,
      });
    } catch (e) { throw falhaDeRede(e, signal); }
    let texto;
    try { texto = await r.text(); } catch (e) { throw falhaDeRede(e, signal); }
    if (r.status === 401 || r.status === 403) throw chaveRecusada(r.status);
    if (!r.ok) throw new ErroDoServico('RECUSADO', r.status >= 500 ? INSTAVEL : comQuemRecusou(mensagemDeRecusa(texto)), r.status);
    try { return JSON.parse(texto); } catch { return null; }
  }

  const feedDe = async (conta, consulta, signal) =>
    ((await api('GET', `/v1/social-account-feeds/${encodeURIComponent(conta)}?expand=metrics${consulta}`, { signal }))?.data || []).map(itemDoFeed);

  // Each call with its own time, on top of the caller's signal: the reading after a change that got no answer cannot be born expired.
  const comTempo = signal => AbortSignal.any([AbortSignal.timeout(tempoChamadaMs), ...(signal ? [signal] : [])]);
  const enderecoDoPost = id => `/v1/social-posts/${encodeURIComponent(id)}`;

  return {
    servico: 'postForMe',

    // Which key this is, without being the key: it goes on the ficha, to know later if a post was sent from here.
    impressao: createHash('sha256').update(String(chave)).digest('hex').slice(0, 16),

    // Listing one account is free: it is how the key gets checked.
    async testar() { await api('GET', '/v1/social-accounts?status=connected&limit=1', { signal: AbortSignal.timeout(tempoTesteMs) }); },

    async contas(signal) {
      const r = await api('GET', '/v1/social-accounts?status=connected&limit=100', { signal: comTempo(signal) });
      return (r?.data || []).map(c => ({ id: c.id, plataforma: c.platform, usuario: c.username || '' }));
    },

    async subir(arquivo, signal) {
      const tipo = TIPOS[path.extname(arquivo).toLowerCase()];
      if (!tipo) throw new ErroDoServico('RECUSADO', 'Esse tipo de arquivo não dá pra mandar pro Post for Me.');
      const u = await api('POST', '/v1/media/create-upload-url', { corpo: {}, signal });
      let r;
      try {
        // The presigned URL never gets the Post for Me key. The file streams from disk (a Blob keeps its size, which the PUT needs).
        r = await fetch(u.upload_url, { method: 'PUT', headers: { 'content-type': tipo }, body: await fs.openAsBlob(arquivo), signal });
      } catch (e) { throw falhaDeRede(e, signal); }
      if (!r.ok) throw new ErroDoServico('RECUSADO', 'Não consegui mandar o arquivo pro Post for Me.', r.status);
      return u.media_url;
    },

    async criarPost(corpo, signal) {
      const r = await api('POST', '/v1/social-posts', { corpo, signal });
      return { id: r.id, status: r.status };
    },

    // The list is checked item by item (like scripts/postar/agenda.mjs): if the API ever ignores ?external_id=,
    // an old post of the same owner must not pass for this one.
    async postsPorExterno(externalId, signal) {
      const r = await api('GET', `/v1/social-posts?external_id=${encodeURIComponent(externalId)}`, { signal: comTempo(signal) });
      return (r?.data || []).filter(p => p.external_id === externalId).map(p => ({ id: p.id, status: p.status, external_id: p.external_id }));
    },

    // The whole post, as the API gives it, or null when it is not there anymore.
    lerPost: (postId, signal) => api('GET', enderecoDoPost(postId), { signal: comTempo(signal) }).catch(e => { if (e.status === 404) return null; throw e; }),

    // A post that is already gone answers 404 (ErroPostForMe 'RECUSADO', status 404): the caller decides what that means.
    async cancelar(postId, signal) { await api('DELETE', enderecoDoPost(postId), { signal: comTempo(signal) }); },

    // The date Post for Me has for a post (ISO), or null: it is not there anymore, or has none.
    async dataDoPost(postId, signal) {
      const p = await this.lerPost(postId, signal);
      return Number.isFinite(momento(p)) ? new Date(momento(p)).toISOString() : null;
    },

    // Another date for a scheduled post → { de }, the one it had. Only comes back when the new date is known to be there. Throws with nothing
    // changed or, with `incerto`, without knowing: the change was sent and nobody could say what became of it.
    async remarcar(postId, em, signal, redes = {}) {
      const caminho = enderecoDoPost(postId), para = Date.parse(em ?? ''), folga = ms => ms - agora() > MARGEM_CANCELAR_MS;
      const ler = () => api('GET', caminho, { signal: comTempo(signal) });
      const antes = await ler().catch(e => { throw e.status === 404 ? new ErroDoServico('RECUSADO', 'Esse post não existe mais no Post for Me. Cancele o agendamento e agende de novo.', 404) : e; });
      if (antes?.status === 'processed') throw new ErroDoServico('RECUSADO', 'Esse post já saiu.');
      const corpo = corpoInteiro(antes, redes);
      if (antes.status !== 'scheduled' || !folga(momento(antes))) throw new ErroDoServico('RECUSADO', 'Esse post já está sendo publicado.');
      if (!folga(para)) throw new ErroDoServico('RECUSADO', 'Escolha um horário daqui pra frente.');
      const de = new Date(momento(antes)).toISOString(); if (mesmaData(momento(antes), para)) return { de };
      let resposta = null, semResposta = false;
      try { resposta = await api('PUT', caminho, { corpo: { ...corpo, scheduled_at: new Date(para).toISOString() }, signal: comTempo(signal) }); }
      catch (e) { if (e.code === 'CHAVE' || e.status < 500) throw e; semResposta = true; } // a clear refusal changed nothing; anything else may have
      const depois = await ler().catch(() => resposta);
      if (mesmaData(momento(depois), para)) return { de };
      throw semCerteza(semResposta && mesmaData(momento(depois), momento(antes)) ? 'O Post for Me não respondeu e a data ainda é a de antes. Tente de novo daqui a pouco.'
        : 'Não consegui confirmar a data nova no Post for Me. A Oficina confere sozinha daqui a pouco e mostra a data que ficou valendo.');
    },

    async resultados(postId, signal) {
      const r = await api('GET', `/v1/social-post-results?post_id=${encodeURIComponent(postId)}&limit=100`, { signal: comTempo(signal) });
      // Checked one by one, like the others: a result of another post says nothing of this one.
      return (r?.data || []).filter(x => !x.post_id || x.post_id === postId).map(x => ({
        postId, conta: x.social_account_id, ok: x.success === true,
        idNaRede: x.platform_data?.id ?? null, link: x.platform_data?.url ?? null,
        erro: x.success === true ? null : textoDoErro(x.error),
      }));
    },

    // What the clock asks at every lap. Post for Me does not say when a network is held.
    async comoFoi(postId, signal) { return { resultados: await this.resultados(postId, signal), paradas: [] }; },

    // Same check as postsPorExterno: only the item with this exact id counts (none = null, the Análise then looks by caption).
    async metricas(conta, idNaRede, signal) {
      return (await feedDe(conta, `&platform_post_id=${encodeURIComponent(idNaRede)}`, signal)).find(i => i.idNaRede != null && String(i.idNaRede) === String(idNaRede)) ?? null;
    },

    // The numbers by our own post. Here only the id of the network finds them.
    metricasDoPost: async () => null,

    feed: (conta, limite = 20, signal) => feedDe(conta, `&limit=${encodeURIComponent(limite)}`, signal),
  };
}
