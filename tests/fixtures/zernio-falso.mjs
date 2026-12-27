// Test fixture: a local stand-in for the Zernio API v2 (docs.zernio.com). Never touches the network. `base` already ends in /v2, like the real one.
// `posts` (as GET /posts/{id} answers them, plus `apagado`), `contas` and `pedidos` ({ metodo, caminho, cabecalhos, corpo }) are there to be read and changed.
// It is as strict as the real one: a field it does not know is a 400 `unknown_field`, a create needs an Idempotency-Key (kept with its answer, 422 when the body
// is another), the same content to the same account within 24 h is a 409 `duplicate_content`, and a post with neither `scheduledFor` nor `publishNow` is a draft.
// Over time (`adiantar(ms)`, `agora()`): a YouTube destination goes up 15 minutes early and already reads `published`; at the hour the others go out too.
// `paginasDe(n)`: shorter pages; `paginaVaziaAntes`: an empty one comes first, with more to read, as the real one may do.
// `falharEm(accountId, erro)`: that network refuses what comes. `tokens`: the ones it takes.
// `falhar(rota, { status, code, message, details, depoisDeGravar, vezes = 1 })`: rota is 'POST /posts', 'GET /posts/:id', 'PUT /arquivo/:id'... Without `status`
// the connection falls; with `depoisDeGravar` it is done first, and only the answer is lost.
// A TikTok sent as a draft, as a real account showed on 26/12/2026: `published` in seconds, with no address and an id that is of the delivery and not of the video (`v_inbox_url~v2.…`,
// `p_inbox_url~v2.…` for photos). By `postId` its row comes `pending`, all null; by that id, only in `meta.missingIds`. `publicarRascunho(id, como)` is what the person does in the
// app. What Zernio tells of it then nobody has seen: 'mesmo' (our post gets the id of the video), 'sem-id' (our post gets the numbers) or 'fora' (a post of the account that is not ours,
// with the caption `legenda`).
// `prefixo`: how the ids of the posts begin, and `contas`, the networks connected. More than one account of the service: `donos` (token → whose it is; without it, everybody is
// the same) and `contas[].dono`; each one only sees its own posts and networks.
// For the tests of sends (zernio-de-envios.mjs): `defeito`, `segurar` / `soltar` (that network has not answered yet; `segurarTudo(conta)`: in every post), `recusarEm(id, conta, texto)`, `chegar`,
// and `travado` in a post, which never goes out by itself.
// `login`: the address people sign in at, and `oauth`, what goes on there (zernio-login-falso.mjs).
import http from 'node:http';
import { createHash } from 'node:crypto';
import { criarLoginFalso } from './zernio-login-falso.mjs';

export const TOKEN_ZERNIO = 'zat_token_de_teste_1', CONTA_ZERNIO = 'usr_1:wsp_1';
const CEDO_DO_YOUTUBE_MS = 15 * 60_000, DIA_MS = 24 * 3600e3;
const conta = (id, platform, username, mais = {}) => ({ id, platform, username, displayName: username, status: 'connected', isActive: true, isEnabled: true, needsReconnection: false, ...mais });
const METRICAS = { tiktok: { views: 1000, likes: 50, comments: 5, shares: 3, saves: 7 }, youtube: { views: 400, likes: 20, comments: 2, shares: null, saves: null }, instagram: { views: 800, likes: 60, comments: 4, shares: 2, saves: 9 } };

const DO_POST = ['content', 'title', 'mediaItems', 'platforms', 'scheduledFor', 'publishNow', 'isDraft', 'requiresApproval', 'timezone', 'visibility', 'tags', 'hashtags', 'mentions', 'metadata', 'recycling', 'queuedFromProfile', 'queueId', 'profileId', 'externalId'];
const DA_MIDIA = ['type', 'url', 'fileId', 'accountId', 'filename', 'size', 'mimeType', 'width', 'height', 'title', 'altText', 'duration', 'thumbnail', 'subtitles'];
const DO_DESTINO = ['platform', 'accountId', 'customContent', 'customMedia', 'scheduledFor', 'platformOptions'];
const OPCOES = {
  tiktok: ['draft', 'privacyLevel', 'allowComment', 'allowDuet', 'allowStitch', 'commercialContentType', 'brandPartnerPromote', 'isBrandOrganicPost', 'contentPreviewConfirmed', 'expressConsentGiven', 'videoCoverTimestampMs', 'thumbnailUrl', 'photoCoverIndex', 'autoAddMusic', 'musicSoundInfo', 'videoOriginalSoundVolume', 'videoMadeWithAi', 'locationId', 'locationName', 'isAdsOnly', 'description'],
  instagram: ['contentType', 'shareToFeed', 'collaborators', 'firstComment', 'trialParams', 'userTags', 'productTags', 'audioName', 'audioConfiguration', 'muteAudio', 'thumbOffset', 'thumbnailUrl', 'isAiGenerated', 'isPaidPartnership', 'brandedContentSponsors', 'commentsEnabled', 'locationId', 'poll'],
  facebook: ['contentType', 'title', 'firstComment', 'isAiGenerated', 'pageId', 'albumId', 'geoRestriction', 'collaborators', 'draft', 'carouselCards', 'carouselLink', 'textFormatPresetId'],
  youtube: ['title', 'visibility', 'madeForKids', 'firstComment', 'containsSyntheticMedia', 'notifySubscribers', 'categoryId', 'playlistId', 'tags', 'thumbnailUrl', 'defaultLanguage', 'defaultAudioLanguage', 'localizations'],
};
// The first field the real one would not know, or null.
function desconhecido(corpo) {
  const fora = (obj, sabe, onde) => Object.keys(obj).filter(k => !sabe.includes(k)).map(k => onde + k)[0];
  return fora(corpo, DO_POST, '') ?? (corpo.mediaItems || []).map(m => fora(m, DA_MIDIA, 'mediaItems.')).find(Boolean)
    ?? (corpo.platforms || []).map(d => fora(d, DO_DESTINO, 'platforms.') ?? fora(d.platformOptions || {}, OPCOES[d.platform] || [], 'platformOptions.')).find(Boolean) ?? null;
}

export async function criarZernioFalso({ prefixo = 'post_', contas = [conta('acc_tt', 'tiktok', '@teste'), conta('acc_yt', 'youtube', 'Teste'), conta('acc_ig', 'instagram', '@teste')] } = {}) {
  const posts = [], pedidos = [], falhas = [], recusas = new Map(), chaves = new Map(), arquivos = new Map(), tokens = new Set([TOKEN_ZERNIO]);
  const fora = [], donos = new Map(), seguras = new Set(), atrasadas = []; // `seguras` and `recusas` also take "post conta"
  let adiantado = 0, de = null, base, porPagina = 100;
  const agora = () => Date.now() + adiantado, iso = ms => new Date(ms).toISOString(), vivos = () => posts.filter(p => !p.apagado);

  function sair(p, l) {
    const error = recusas.get(`${p.id} ${l.accountId}`) ?? recusas.get(l.accountId) ?? null;
    Object.assign(l, error ? { status: 'failed', error } : { status: 'published', error: null, publishedAt: iso(agora()), platformPostId: `rede_${l.accountId}_${p.id}`, platformPostUrl: `https://exemplo.com/${l.accountId}/${p.id}` });
    if (!error && l.platform === 'tiktok' && l.platformOptions?.draft) Object.assign(l, { platformPostId: `${p.mediaItems[0]?.type === 'image' ? 'p' : 'v'}_inbox_url~v2.${7390000000000000000n + BigInt(posts.indexOf(p))}`, platformPostUrl: null, noRascunho: true });
  }
  // What happened by itself until now.
  function andar() {
    for (const p of vivos()) {
      if (p.travado || !(['scheduled', 'publishing'].includes(p.status) || p.esperaRede)) continue;
      for (const l of p.platforms) if (['pending', 'uploading'].includes(l.status) && !l.hold && Date.parse(l.scheduledFor ?? p.scheduledFor) - agora() <= (l.platform === 'youtube' ? CEDO_DO_YOUTUBE_MS : 0)) { if (seguras.has(`${p.id} ${l.accountId}`) || seguras.has(l.accountId)) { l.status = 'uploading'; p.status = 'publishing'; } else sair(p, l); }
      const como = p.platforms.map(l => l.status), acabou = s => ['published', 'failed'].includes(s); if (!como.some(acabou) || p.platforms.some(l => !acabou(l.status) && !l.hold)) continue; p.esperaRede = !como.every(acabou); // a held network leaves the post `partial`, and still goes out later
      p.status = como.every(s => s === 'published') ? 'published' : como.every(s => s === 'failed') ? 'failed' : 'partial';
    }
  }
  const doConteudo = (corpo, d) => JSON.stringify([d.accountId, d.customContent ?? corpo.content, (corpo.mediaItems || []).map(m => m.url)]);
  function criar(corpo) {
    const id = `${prefixo}${posts.length + 1}`, rascunho = corpo.isDraft || (!corpo.publishNow && !corpo.scheduledFor);
    const p = { id, dono: de, status: rascunho ? 'draft' : 'scheduled', content: corpo.content ?? null, externalId: corpo.externalId ?? null, scheduledFor: rascunho ? null : corpo.publishNow ? iso(agora()) : iso(Date.parse(corpo.scheduledFor)), mediaItems: corpo.mediaItems || [], createdAt: iso(agora()), updatedAt: iso(agora()),
      platforms: (corpo.platforms || []).map((d, i) => ({ id: `${id}_${i}`, platform: d.platform, accountId: d.accountId, username: contas.find(c => c.id === d.accountId)?.username ?? null, status: 'pending', scheduledFor: null, publishedAt: null, platformPostId: null, platformPostUrl: null, customContent: d.customContent ?? null, error: null, platformOptions: d.platformOptions })) };
    posts.push(p); return p;
  }

  const falso = { posts, contas, pedidos, tokens, agora, vivos,
    falhar(rota, falha = {}) { falhas.push({ rota, vezes: 1, ...falha }); }, consertar() { falhas.length = 0; }, falharEm(accountId, error) { recusas.set(accountId, error); },
    adiantar(ms) { adiantado += ms; }, mudarPost(id, campos) { Object.assign(posts.find(p => p.id === id), campos); }, paginasDe(n) { porPagina = n; }, paginaVaziaAntes: false,
    publicarRascunho(id, como = 'mesmo', { legenda, em = agora(), tipo } = {}) { const p = posts.find(x => x.id === id); for (const l of p.platforms) if (l.noRascunho) {
      if (como === 'fora') { fora.push({ dono: p.dono, postId: null, externalPostId: `ext_${fora.length + 1}`, accountId: l.accountId, platform: l.platform, platformPostId: `739${fora.length + 1}`, platformPostUrl: `https://www.tiktok.com/@teste/video/739${fora.length + 1}`, publishedAt: iso(em), syncStatus: 'synced', metrics: METRICAS.tiktok, content: legenda ?? p.content, tipo: tipo ?? p.mediaItems[0]?.type ?? null }); continue; }
      l.noRascunho = false; l.publishedAt = iso(em); if (como === 'mesmo') l.platformPostId = `rede_${l.accountId}_${id}`; } },
    // The requests of one route, as 'METODO caminho' without the query, or all of them.
    donos, defeito: null, segurarTudo(conta) { seguras.add(conta); }, segurar(id, conta) { seguras.add(`${id} ${conta}`); }, soltar(id, conta) { seguras.delete(`${id} ${conta}`); }, recusarEm(id, conta, message) { recusas.set(`${id} ${conta}`, { message }); },
    chegar() { for (const [corpo, quem] of atrasadas.splice(0)) { de = quem; criar(corpo); } },
    feitos: rota => pedidos.filter(p => !rota || rotaDe(p.metodo, p.caminho) === rota) };
  const oauth = criarLoginFalso({ tokens, origem: () => falso.login });
  const rotaDe = (metodo, caminho) => `${metodo} ${caminho.split('?')[0].replace(/^\/v2/, '').replace(/^\/(posts|arquivo)\/[^/]+/, '/$1/:id').replace(/^\/media\/uploads\/[^/]+/, '/media/uploads/:id')}`;

  // → [status, corpo]
  function responder({ metodo, url, corpo, cabecalhos }) {
    const erro = (status, code, message = code, details) => [status, { error: { code, type: 'invalid_request_error', message, param: null, issues: [], requestId: 'req_1', retryable: status >= 500 || status === 429, docUrl: `https://docs.zernio.com/v2/errors#${code}`, ...(details && { details }) } }];
    const noLogin = url.pathname.startsWith('/v2') ? null : oauth.responder({ metodo, caminho: url.pathname, corpo }); if (noLogin) return noLogin;
    const rota = rotaDe(metodo, url.pathname), q = url.searchParams, id = decodeURIComponent(url.pathname.split('/').at(rota.endsWith('/complete') ? -2 : -1));
    if (rota === 'PUT /arquivo/:id') { arquivos.set(id, true); return [200, {}]; } // the presigned address takes no credentials
    const token = (cabecalhos.authorization || '').replace(/^Bearer /, ''); if (!tokens.has(token)) return erro(401, 'invalid_credentials', 'The access token expired.');
    de = donos.get(token) ?? null; const dela = x => (x.dono ?? null) === de;
    let dados = {}; if (corpo) try { dados = JSON.parse(corpo); } catch { return erro(400, 'invalid_json_body'); }
    const paginar = (lista, limite) => { if (falso.paginaVaziaAntes && !q.get('cursor')) return [200, { data: [], pagination: { nextCursor: '0', hasMore: true } }]; const de = Number(q.get('cursor') ?? 0), n = Math.min(limite, porPagina), ate = de + n; return [200, { data: lista.slice(de, ate), pagination: { nextCursor: ate < lista.length ? String(ate) : null, hasMore: ate < lista.length } }]; };
    const limite = Number(q.get('limit')) || 50;

    if (rota === 'GET /auth/verify') return oauth.verificar(cabecalhos);
    if (rota === 'GET /accounts') return paginar(contas.filter(c => dela(c) && (!q.get('status') || c.status === q.get('status'))), limite);
    if (rota === 'POST /media/uploads') {
      if (!cabecalhos['idempotency-key']) return erro(400, 'missing_required_field');
      const novo = `up_${arquivos.size + 1}`; arquivos.set(novo, false);
      return [201, { id: novo, uploadUrl: `${base.replace('/v2', '')}/arquivo/${novo}?assinatura=x`, url: `https://media.exemplo.com/temp/${novo}`, expiresIn: 3600 }];
    }
    if (rota === 'POST /media/uploads/:id/complete') return arquivos.get(id) ? [200, { id, url: `https://media.exemplo.com/${id}`, status: 'completed' }] : erro(404, 'invalid_field_value', 'The file is not there yet.');
    if (rota === 'POST /posts') {
      const chave = cabecalhos['idempotency-key']; if (!chave) return erro(400, 'missing_required_field');
      const marca = createHash('sha256').update(corpo).digest('hex'), antes = chaves.get(chave);
      if (antes) return antes.marca === marca ? antes.resposta : erro(422, 'idempotency_key_reused');
      const campo = desconhecido(dados); if (campo) return erro(400, 'unknown_field', `Unknown field: ${campo}`);
      if (!dados.platforms?.length) return erro(400, 'missing_required_field');
      for (const d of dados.platforms) {
        if (!contas.some(c => c.id === d.accountId && dela(c))) return erro(404, 'account_not_found');
        const igual = vivos().find(p => p.status !== 'draft' && agora() - Date.parse(p.createdAt) < DIA_MS && p.platforms.some(l => l.accountId === d.accountId && !['failed', 'cancelled'].includes(l.status) && doConteudo({ content: p.content, mediaItems: p.mediaItems }, { accountId: l.accountId, customContent: l.customContent ?? undefined }) === doConteudo(dados, d)));
        if (igual) return erro(409, 'duplicate_content', 'This exact content is already scheduled, publishing, or posted.', { accountId: d.accountId, platform: d.platform, existingPostId: igual.id });
      }
      const p = criar(dados), resposta = [Date.parse(p.scheduledFor) <= agora() ? 202 : 201, structuredClone(p)]; chaves.set(chave, { marca, resposta }); return resposta;
    }
    if (rota === 'GET /posts') return paginar(vivos().filter(p => dela(p) && (!q.get('externalId') || p.externalId === q.get('externalId'))), limite);
    if (rota.endsWith(' /posts/:id')) {
      const p = vivos().find(x => x.id === id && dela(x)); if (!p) return erro(404, 'post_not_found', 'Post not found');
      if (metodo === 'GET') return [200, p];
      if (metodo === 'DELETE') { if (p.status === 'published') return erro(400, 'invalid_resource_state', 'A published post cannot be deleted.'); p.apagado = true; return [200, { id, deleted: true }]; }
      if (metodo === 'PATCH') {
        const campo = desconhecido(dados); if (campo) return erro(400, 'unknown_field', `Unknown field: ${campo}`);
        if (['published', 'publishing', 'pending_approval'].includes(p.status)) return erro(400, 'invalid_resource_state', 'The post cannot be changed.');
        if (dados.scheduledFor) p.scheduledFor = iso(Date.parse(dados.scheduledFor)); return [200, p];
      }
    }
    if (rota === 'GET /metrics/posts') {
      const NADA = { views: null, likes: null, comments: null, shares: null, saves: null }, comPost = (linha, content, tipo) => ({ ...linha, ...(q.get('include') === 'post' && { post: { content, mediaType: tipo ?? null, mediaItems: tipo ? [{ type: tipo, url: null, thumbnail: null }] : [] } }) });
      const linhas = [...fora.filter(dela).map(({ dono, content, tipo, ...x }) => comPost(x, content, tipo)), ...vivos().filter(dela).flatMap(p => p.platforms.filter(l => l.status === 'published').map(l => { const espera = l.noRascunho || p.syncStatus === 'pending'; return comPost({ postId: p.id, externalPostId: null, accountId: l.accountId, platform: l.platform, platformPostId: l.noRascunho ? null : l.platformPostId, platformPostUrl: l.platformPostUrl, publishedAt: l.noRascunho ? null : l.publishedAt, syncStatus: espera ? 'pending' : p.syncStatus ?? 'synced', metrics: espera ? NADA : METRICAS[l.platform] }, p.content, p.mediaItems[0]?.type); })).reverse()];
      const acham = linhas.filter(l => (!q.get('postId') || l.postId === q.get('postId')) && (!q.get('platformPostId') || l.platformPostId === q.get('platformPostId')) && (!q.get('accountId') || l.accountId === q.get('accountId'))), [status, corpo] = paginar(acham, limite), pediu = q.get('platformPostId') ?? q.get('postId');
      return [status, { ...corpo, meta: { entity: 'post', granularity: 'total', fromDate: null, toDate: null, missingIds: pediu && !acham.length ? [pediu] : [], stale: false, staleSince: null } }];
    }
    return erro(404, 'endpoint_not_found');
  }

  const server = http.createServer((req, res) => {
    let corpo = '';
    req.on('data', c => { corpo += c; });
    req.on('end', () => {
      pedidos.push({ metodo: req.method, caminho: req.url, cabecalhos: req.headers, corpo });
      const i = falhas.findIndex(f => f.rota === rotaDe(req.method, req.url)), f = falhas[i];
      if (f && --f.vezes <= 0) falhas.splice(i, 1);
      andar();
      const quebra = falso.defeito?.({ metodo: req.method, caminho: req.url, corpo }), cair = () => req.socket.destroy();
      if (quebra === 'cai') return void cair();
      if (quebra === 'demora') return void atrasadas.push([JSON.parse(corpo), donos.get((req.headers.authorization || '').replace(/^Bearer /, '')) ?? null]);
      if (quebra === 'chega-depois') { atrasadas.push([JSON.parse(corpo), donos.get((req.headers.authorization || '').replace(/^Bearer /, '')) ?? null]); return void cair(); }
      if (quebra?.status) { res.writeHead(quebra.status, { 'content-type': 'application/json' }); return res.end(JSON.stringify({ error: { code: quebra.code ?? 'internal_error', message: quebra.corpo?.message ?? quebra.corpo?.error?.[0] ?? 'nope' } })); }
      const [status, obj] = f && !f.depoisDeGravar ? [f.status, null] : responder({ metodo: req.method, url: new URL(req.url, 'http://x'), corpo, cabecalhos: req.headers });
      falso.aoAcabar?.(`${req.method} ${req.url}`);
      if ((f && !f.status) || quebra === 'faz-e-cai') return void cair();
      res.writeHead(f?.status ?? status, { 'content-type': 'application/json' });
      res.end(f ? f.texto ?? JSON.stringify({ error: { code: f.code ?? 'internal_error', message: f.message ?? f.code ?? 'internal error', details: f.details } }) : obj === '' ? '' : JSON.stringify(obj));
    });
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}/v2`;
  return Object.assign(falso, { base, login: base.replace('/v2', ''), oauth, fechar: () => new Promise(r => { server.close(r); server.closeAllConnections?.(); }) });
}
