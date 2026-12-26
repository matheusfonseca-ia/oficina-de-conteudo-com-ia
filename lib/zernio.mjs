// Zernio API client (v2), with the same methods and the same answers as lib/postforme.mjs, so whoever recovers a lost send, reschedules or cancels does not
// know which one it talks to. Docs: https://docs.zernio.com
// Upload: POST /media/uploads → PUT uploadUrl (Content-Type only, no Authorization) → POST /media/uploads/<id>/complete → url.
// Post: POST /posts. Without `scheduledFor` nor `publishNow` it is saved as a draft that never goes out; an hour in the past goes out at once.
// Another date: PATCH /posts/<id> with nothing but `scheduledFor`. Results: `platforms[]` of the post itself.
// YouTube is the odd one: the video goes up as private up to 15 minutes early, the destination already reads `published`, and from then on nothing here stops
// it. Until its hour it is "going out": no result, and no cancelling nor another date (`presoNoYoutube`).
import fs from 'node:fs';
import path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { ErroDoServico } from './erro-do-servico.mjs';
import { ehCarrossel, MARGEM_CANCELAR_MS } from './ficha.mjs';
import { comQuemRecusou } from './mensagens-erro.mjs';
import { mesmaData, textoDoErro, TIPOS } from './postforme.mjs';
import { legendaDoPost, NOMES_REDE, tituloDoPost } from './publicar.mjs';

export const baseZernio = () => process.env.OFC_ZERNIO_URL || 'https://api.zernio.com/v2';
export const MARGEM_YOUTUBE_MS = 20 * 60_000; // the 15 minutes, plus the time of a request and of a clock that is a bit off
const TITULO_DE_FOTO = 90, REEL_DO_FACEBOOK_S = 90;
const daqui = plataforma => (plataforma === 'twitter' ? 'x' : plataforma), deLa = plataforma => (plataforma === 'x' ? 'twitter' : plataforma);

// ---- the body ----
// Only what is not the default. TikTok goes as a draft: music can only be picked in the app. It has no title, but the text of a photo post is cut to 90 letters
// and shown as one, so there the title goes as the text and the caption as `description`.
function destino({ id, plataforma }, { carrossel, titulo, legenda, segundos }) {
  const d = { platform: deLa(plataforma), accountId: id };
  if (plataforma === 'tiktok') {
    const rascunho = { draft: true, contentPreviewConfirmed: true, expressConsentGiven: true };
    return carrossel ? { ...d, customContent: titulo.slice(0, TITULO_DE_FOTO).trim(), platformOptions: { ...rascunho, description: legenda } } : { ...d, platformOptions: rascunho };
  }
  if (plataforma === 'youtube') return { ...d, platformOptions: { title: titulo, visibility: 'public', madeForKids: false } };
  if (plataforma === 'facebook' && !carrossel && segundos > 0 && segundos <= REEL_DO_FACEBOOK_S) return { ...d, platformOptions: { contentType: 'reel' } };
  return d;
}
// Pure: the body of POST /posts. `mediaUrls` in the order the slides appear (a video has one). `segundos`: how long the video is; a Facebook Reel has at most
// 90, and without knowing it the video goes to the feed, which takes any.
export function montarCorpoZernio({ ficha, contas, mediaUrls, quando, externalId, segundos }) {
  const carrossel = ehCarrossel(ficha), legenda = legendaDoPost(ficha.postagem), partes = { carrossel, titulo: tituloDoPost(ficha), legenda, segundos };
  return { content: legenda, mediaItems: mediaUrls.map(url => ({ type: carrossel ? 'image' : 'video', url })), platforms: contas.map(c => destino(c, partes)), externalId, ...(quando ? { scheduledFor: quando } : { publishNow: true }) };
}

// ---- the errors ----
const semConexao = () => new ErroDoServico('SEM_CONEXAO', 'Não consegui falar com o Zernio.');
const INSTAVEL = 'O Zernio está instável agora. Tente de novo daqui a pouco.', ESPERE = 'O Zernio pediu pra esperar um pouco. Tente de novo daqui a pouco.';
const SAIU = 'Esse post já saiu.', SAINDO = 'Esse post já está sendo publicado.', NAO_AGENDADO = 'Esse post não está mais agendado no Zernio. Cancele o agendamento e agende de novo.';
const NO_YOUTUBE = 'O YouTube recebe o vídeo uns minutos antes e publica sozinho na hora marcada, então não dá mais pra cancelar nem mudar a data por aqui. Se precisar, mexa nele direto no YouTube.';
// A 401 or a 403 is of the login, unless it says that it is of a network: the connection of one is refused with the same numbers.
const DA_REDE = ['reconnect_required', 'account_reconnect_required', 'account_disconnected'];
const SO_DA_REDE = ['platform_api_error', 'account_not_enabled_for_posting', 'account_read_only', 'creator_account_read_only', 'from_not_allowed']; // refused by it, or never made for posting: connecting again changes nothing
// `motivo` and `detalhes`: what the service itself called it. They never have the token.
function erroDaResposta(status, texto) {
  let dito; try { dito = JSON.parse(texto)?.error; } catch {}
  const motivo = dito?.code, detalhes = dito?.details, rede = detalhes?.platform ? daqui(detalhes.platform) : undefined;
  const erro = (code, mensagem) => Object.assign(new ErroDoServico(code, mensagem, status), { motivo, detalhes });
  if (status >= 500) return erro('RECUSADO', INSTAVEL);
  if (DA_REDE.includes(motivo) || (status === 401 && motivo === 'platform_api_error')) return Object.assign(erro('REDE', rede ? `O ${NOMES_REDE[rede] || rede} precisa ser ligado de novo no Zernio.` : 'Uma das suas redes precisa ser ligada de novo no Zernio.'), rede && { rede });
  if (status === 402 || motivo === 'payment_required') return erro('COBRANCA', 'O Zernio está com uma cobrança pendente. Entre no site dele, acerte por lá e tente de novo.');
  if (status === 401 || (status === 403 && !SO_DA_REDE.includes(motivo))) return erro('CHAVE', 'O Zernio não aceitou o seu login. Entre de novo.');
  if (status === 429) return erro('RECUSADO', ESPERE);
  return erro('RECUSADO', dito?.message ? comQuemRecusou(dito.message) : 'O Zernio recusou o pedido.');
}
const comFrase = (e, message) => Object.assign(e, { message });
// Nobody knows what became of what was asked: no status, so it is never read as a refusal.
const semCerteza = mensagem => new ErroDoServico('INCERTO', mensagem);

// ---- a post, as the rest of the Oficina reads it ----
const pernas = p => (Array.isArray(p.platforms) ? p.platforms : []); // one for each network
const viva = l => !['failed', 'cancelled'].includes(l.status), horaDa = (p, l) => Date.parse(l.scheduledFor ?? p.scheduledFor ?? '');
// When it goes out (ms), or null. A network may have its own hour (held by a limit of posts): the first of those still to go counts.
function horaDoPost(p) {
  const falta = pernas(p).filter(l => l.status === 'pending'), horas = (falta.length ? falta.map(l => horaDa(p, l)) : [Date.parse(p.scheduledFor ?? '')]).filter(Number.isFinite);
  return horas.length ? Math.min(...horas) : null;
}
const aindaVaiAoAr = (p, l, agora) => l.platform === 'youtube' && viva(l) && horaDa(p, l) > agora;
const presoNoYoutube = (p, agora) => ['scheduled', 'publishing', 'published', 'partial'].includes(p.status) && pernas(p).some(l => aindaVaiAoAr(p, l, agora) && (l.status !== 'pending' || horaDa(p, l) - agora <= MARGEM_YOUTUBE_MS));
// 'scheduled' is what may be deleted. A draft never goes out by itself, so it may too, and has no date. Going out, or unknown: 'processing', which nobody touches.
const PARADO = ['draft', 'pending_approval'], ACABOU = ['published', 'partial', 'failed', 'cancelled'];
function statusDe(p, agora) {
  if (PARADO.includes(p.status)) return 'scheduled';
  if (presoNoYoutube(p, agora)) return 'processing';
  if (ACABOU.includes(p.status)) return 'processed';
  return p.status === 'scheduled' && horaDoPost(p) !== null ? 'scheduled' : 'processing';
}
function comoPost(p, agora) {
  const hora = PARADO.includes(p.status) ? null : horaDoPost(p);
  return { id: p.id, status: statusDe(p, agora), scheduled_at: hora === null ? null : new Date(hora).toISOString(), created_at: p.createdAt ?? null, external_id: p.externalId ?? null, caption: p.content ?? '',
    social_accounts: pernas(p).map(l => ({ id: l.accountId, platform: daqui(l.platform), username: l.username ?? null })) };
}

// `pending`: the numbers did not arrive yet. The post is there, so it comes, with null in their place: a zero, or no post at all, would be a lie.
function itemDosNumeros(i) {
  const { saves, ...resto } = i.metrics ?? {};
  return { idNaRede: i.platformPostId ?? null, link: i.platformPostUrl ?? null, legenda: i.post?.content ?? '', postadoEm: i.publishedAt ?? null, metricas: i.syncStatus === 'pending' ? null : { ...resto, saved: saves ?? null } };
}
const hash = texto => createHash('sha256').update(texto).digest('hex');

// `acesso({ renovar })` gives the token (lib/zernio-login.mjs), and `conta` says whose it is: "<userId>:<workspaceId>".
export function criarZernio({ acesso, conta, base = baseZernio(), fetch = globalThis.fetch, tempoTesteMs = 15000, tempoChamadaMs = 30_000, agora = Date.now }) {
  const raiz = String(base).replace(/\/+$/, '');
  let atual = null, renovando = null; // the last token given

  // A rejected fetch is "no connection", unless the caller itself stopped it (then the stop goes up as it came).
  const falhaDeRede = (e, signal) => (signal?.aborted && signal.reason?.name !== 'TimeoutError' ? e : semConexao());

  async function pedir(token, metodo, caminho, { corpo, chave, signal }) {
    try {
      const r = await fetch(raiz + caminho, { method: metodo, signal, body: corpo === undefined ? undefined : JSON.stringify(corpo),
        headers: { authorization: `Bearer ${token}`, accept: 'application/json', ...(corpo !== undefined && { 'content-type': 'application/json' }), ...(chave && { 'idempotency-key': chave }) } });
      return { ok: r.ok, status: r.status, texto: await r.text() };
    } catch (e) { throw falhaDeRede(e, signal); }
  }
  // One renewal for everybody who was refused with the same token; who hears it late takes the one that is already there.
  async function outroAcesso(recusado) {
    if (atual !== recusado) return atual;
    return atual = await (renovando ??= acesso({ renovar: true }).finally(() => { renovando = null; }));
  }
  async function api(metodo, caminho, opcoes = {}) {
    const token = atual = await acesso({ renovar: false });
    let r = await pedir(token, metodo, caminho, opcoes), erro = r.ok ? null : erroDaResposta(r.status, r.texto);
    if (erro?.code === 'CHAVE' && r.status === 401) { r = await pedir(await outroAcesso(token), metodo, caminho, opcoes); erro = r.ok ? null : erroDaResposta(r.status, r.texto); }
    if (erro) throw erro;
    try { return JSON.parse(r.texto); } catch { throw semConexao(); } // it said yes and the answer was cut: whatever was asked may be done
  }

  // Each call with its own time, on top of the caller's signal: the reading after a change that got no answer cannot be born expired.
  const comTempo = signal => AbortSignal.any([AbortSignal.timeout(tempoChamadaMs), ...(signal ? [signal] : [])]);
  // Only `post_not_found` says that a post is not there. Any other 404 (of a network, of something in the middle) says nothing, and must not look like it.
  const noPost = (metodo, postId, signal, corpo) => api(metodo, `/posts/${encodeURIComponent(postId)}`, { corpo, signal: comTempo(signal) }).catch(e => { throw e.status === 404 && e.motivo !== 'post_not_found' ? new ErroDoServico('RECUSADO', INSTAVEL) : e; });
  const seExiste = p => p.catch(e => { if (e.status === 404) return null; throw e; });
  // Every page: an empty one is not the end.
  async function todos(caminho, signal) {
    const l = []; let cursor = null;
    do {
      const r = await api('GET', caminho + (cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''), { signal: comTempo(signal) });
      if (!Array.isArray(r?.data)) throw semConexao(); // not an answer of theirs: "there is nothing" would be a lie
      l.push(...r.data); cursor = r.pagination?.hasMore ? r.pagination.nextCursor : null;
    } while (cursor);
    return l;
  }
  const numerosDe = async (consulta, conta, signal) => { const r = await api('GET', `/metrics/posts?${consulta}`, { signal: comTempo(signal) }); return (r?.data || []).filter(i => i.accountId === conta); };

  // The post that made ours be refused as a copy: a creation whose answer was lost, or somebody else's. Ours, but of another day or for other networks, is not
  // what was asked now: whoever publishes looks for it by its name and takes it out first.
  async function jaExistia(recusa, corpo, signal) {
    const id = recusa.detalhes?.existingPostId, nosso = id ? await seExiste(noPost('GET', id, signal)).catch(e => { if (signal?.aborted) throw e; throw semCerteza('O Zernio já tem um post igual a este, e não consegui conferir se é este mesmo. Tente de novo daqui a pouco.'); }) : null;
    if (nosso?.externalId !== corpo.externalId) throw comFrase(recusa, 'O Zernio já recebeu um post igual a este nas últimas 24 horas.');
    const hora = horaDoPost(nosso), contas = l => l.map(x => x.accountId).sort().join();
    const mesmo = contas(pernas(nosso)) === contas(corpo.platforms) && (corpo.scheduledFor ? mesmaData(hora, Date.parse(corpo.scheduledFor)) : hora - agora() <= MARGEM_CANCELAR_MS);
    if (!mesmo) throw semCerteza('O envio anterior deste post ainda está no Zernio. Tente de novo daqui a pouco.');
    return nosso;
  }

  return {
    servico: 'zernio',

    // Whose account it is: it goes on the ficha, to know later if a post was sent from here. Not of the token, which changes every hour.
    impressao: hash(String(conta)).slice(0, 16),

    async testar() { await api('GET', '/accounts?limit=1', { signal: AbortSignal.timeout(tempoTesteMs) }); },

    // `precisaReligar`: Zernio still calls it connected, but the network does not take anything from it.
    async contas(signal) {
      return (await todos('/accounts?status=connected&limit=100', signal)).filter(c => c.isEnabled !== false).map(c => ({ id: c.id, plataforma: daqui(c.platform), usuario: c.username || '', ...(c.needsReconnection && { precisaReligar: true }) }));
    },

    async subir(arquivo, signal) {
      const tipo = TIPOS[path.extname(arquivo).toLowerCase()];
      if (!tipo) throw new ErroDoServico('RECUSADO', 'Esse tipo de arquivo não dá pra mandar pro Zernio.');
      const dados = await fs.openAsBlob(arquivo); // streams from the disk, and keeps its size, which the PUT needs
      const u = await api('POST', '/media/uploads', { corpo: { filename: path.basename(arquivo), contentType: tipo, size: dados.size }, chave: randomUUID(), signal });
      let r;
      try { r = await fetch(u.uploadUrl, { method: 'PUT', headers: { 'content-type': tipo }, body: dados, signal }); } catch (e) { throw falhaDeRede(e, signal); } // the presigned address never gets the token
      if (!r.ok) throw new ErroDoServico('RECUSADO', 'Não consegui mandar o arquivo pro Zernio.', r.status);
      return (await api('POST', `/media/uploads/${encodeURIComponent(u.id)}/complete`, { signal })).url;
    },

    async criarPost(corpo, signal) {
      if (!!corpo.scheduledFor === (corpo.publishNow === true)) throw new ErroDoServico('RECUSADO', 'Faltou dizer quando este post sai. Escolha a hora de novo.', 400); // neither is a draft that never goes out, and both goes out now
      const p = await api('POST', '/posts', { corpo, chave: hash(`${corpo.externalId} ${JSON.stringify(corpo)}`), signal }).catch(e => {
        if (e.motivo === 'duplicate_content') return jaExistia(e, corpo, signal);
        if (e.motivo === 'idempotency_conflict') throw semCerteza('O Zernio ainda está cuidando do envio anterior deste post. Tente de novo daqui a pouco.'); // a 409, but the first one may be done
        throw e;
      });
      return { id: p.id, status: statusDe(p, agora()) };
    },

    // Checked one by one: if the filter is ever ignored, another post must not pass for this one.
    async postsPorExterno(externalId, signal) {
      return (await todos(`/posts?externalId=${encodeURIComponent(externalId)}&limit=100`, signal)).filter(p => p.externalId === externalId).map(p => ({ id: p.id, status: statusDe(p, agora()), external_id: p.externalId }));
    },

    // The post in the shape of Post for Me, or null when it is not there anymore.
    async lerPost(postId, signal) { const p = await seExiste(noPost('GET', postId, signal)); return p && comoPost(p, agora()); },

    // A post that is already gone is a 404: the caller decides what that means. It is read first because, with the video already at YouTube, Zernio says that
    // it was deleted and it goes out all the same.
    async cancelar(postId, signal) {
      if (presoNoYoutube(await noPost('GET', postId, signal), agora())) throw new ErroDoServico('RECUSADO', NO_YOUTUBE, 409);
      await noPost('DELETE', postId, signal).catch(e => { throw e.motivo === 'invalid_resource_state' ? comFrase(e, 'Esse post já saiu, então não dá mais pra cancelar por aqui.') : e; });
    },

    // The date Zernio has for a post (ISO), or null: it is not there anymore, or has none.
    async dataDoPost(postId, signal) { return (await this.lerPost(postId, signal))?.scheduled_at ?? null; },

    // Another date for a scheduled post → { de }, the one it had. Only comes back when the new date is known to be there. Throws with nothing changed or, with
    // `incerto`, without knowing: the change was sent and nobody could say what became of it.
    async remarcar(postId, em, signal) {
      const para = Date.parse(em ?? ''), folga = ms => ms - agora() > MARGEM_CANCELAR_MS, recusar = mensagem => { throw new ErroDoServico('RECUSADO', mensagem); };
      const antes = await noPost('GET', postId, signal).catch(e => { throw e.status === 404 ? comFrase(e, 'Esse post não existe mais no Zernio. Cancele o agendamento e agende de novo.') : e; }), tinha = horaDoPost(antes);
      if (presoNoYoutube(antes, agora())) throw new ErroDoServico('RECUSADO', NO_YOUTUBE, 409);
      if ([...PARADO, 'failed', 'cancelled'].includes(antes.status)) recusar(NAO_AGENDADO);
      if (ACABOU.includes(antes.status)) recusar(SAIU);
      if (statusDe(antes, agora()) !== 'scheduled' || !folga(tinha)) recusar(SAINDO);
      if (!folga(para)) recusar('Escolha um horário daqui pra frente.'); // an hour in the past goes out at once
      const de = new Date(tinha).toISOString(); if (mesmaData(tinha, para)) return { de };
      let resposta = null, semResposta = false;
      try { resposta = await noPost('PATCH', postId, signal, { scheduledFor: new Date(para).toISOString() }); }
      catch (e) { if (e.status < 500) throw e.motivo === 'invalid_resource_state' ? comFrase(e, SAINDO) : e; semResposta = true; } // a clear refusal changed nothing; anything else may have
      const depois = await noPost('GET', postId, signal).catch(() => resposta), ficou = depois && horaDoPost(depois);
      if (ficou && mesmaData(ficou, para)) return { de };
      throw Object.assign(semCerteza(semResposta && ficou && mesmaData(ficou, tinha) ? 'O Zernio não respondeu e a data ainda é a de antes. Tente de novo daqui a pouco.'
        : 'Não consegui confirmar a data nova no Zernio. A Oficina confere sozinha daqui a pouco e mostra a data que ficou valendo.'), { incerto: true });
    },

    // Only the networks that are done. A cancelled one is too (it was disconnected before the hour): nothing will come of it.
    async resultados(postId, signal) {
      const p = await seExiste(noPost('GET', postId, signal)); if (!p) return [];
      return pernas(p).filter(l => ['failed', 'cancelled'].includes(l.status) || (l.status === 'published' && !aindaVaiAoAr(p, l, agora()))).map(l => {
        const ok = l.status === 'published';
        return { postId, conta: l.accountId, ok, idNaRede: (ok && l.platformPostId) || null, link: (ok && l.platformPostUrl) || null, erro: ok ? null : l.status === 'cancelled' ? 'O envio pra esta rede foi cancelado no Zernio.' : textoDoErro(l.error?.message ?? l.error) };
      });
    },

    // Only the item with this exact id, of this account, counts (none = null, the Análise then looks by caption).
    async metricas(conta, idNaRede, signal) {
      const achado = (await numerosDe(`platformPostId=${encodeURIComponent(idNaRede)}&include=post`, conta, signal)).find(i => i.platformPostId != null && String(i.platformPostId) === String(idNaRede));
      return achado ? itemDosNumeros(achado) : null;
    },

    async feed(conta, limite = 20, signal) { return (await numerosDe(`accountId=${encodeURIComponent(conta)}&include=post&limit=${encodeURIComponent(limite)}`, conta, signal)).map(itemDosNumeros); },
  };
}
