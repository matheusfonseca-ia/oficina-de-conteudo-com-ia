// Test fixture: a local stand-in for the Post for Me API. Never touches the network.
// modo: 'ok' (every network posts fine), 'falha-youtube' (spc_yt fails with "Video too short"),
//       'processando' (no results yet), 'sem-feed' (the feed has nothing),
//       'filtro-ignorado' (GET /v1/social-posts ignores ?external_id=, the results ignore ?post_id= and the feed ignores ?platform_post_id=:
//       everything comes back, newest first in the feed — the client has to filter by itself).
// Over time: a post scheduled ahead is 'scheduled' and has no results; when its hour comes each network answers, and a deleted post never does. An old
// post goes on answering, with every network it had, for as long as it exists. `falso.adiantar(ms)`: the clock of the service goes ahead.
// `falso.segurar(id, conta)` / `soltar`: that network has not answered yet / answers. `falso.falharEm(id, conta, texto)`: it refused the post.
// `defeito` may also give 'chega-depois' to a creation: no answer, and it only gets there with `falso.chegar()`; and 'demora': the same, with the connection still open.
// `falso.dobras`: every time, looked at after each request, that one account of one ficha was in two living posts (a network that refused does not count).
// `chamadas` records every request (metodo, caminho with query, comAutorizacao, cabecalhos, corpo) so tests
// can assert what was NOT called. `publicadosNaHora` lists the posts that a creation or a change WITHOUT scheduled_at put on the air at once, as the
// real one does. GET of one post brings `social_accounts` as objects; PUT replaces the whole body (what does not come is lost).
// `falso.defeito = ({ metodo, caminho, corpo }) => ...` breaks a request: 'cai' (nothing is done and there is no answer), 'faz-e-cai' (it is done and the
// answer is lost), { status, corpo } (that answer, and nothing is done); undefined = works.
// `falso.vivos()`: the posts that exist now ({ id, status, ...body }), without the deleted ones.
// `falso.mudarPost(id, campos)`: what happened to a post over there, by itself or on the panel (`status`, `scheduled_at`).
// DELETE of an unknown or already deleted post id answers 404. `posts` holds the body of every POST /v1/social-posts (post n is "sp_<n>").
import http from 'node:http';

export const CHAVE_PFM = 'pfm_chave_de_teste_123';
// The same account with another key (she made a new one), and the key of another account: it has its own networks and knows nothing of the first one's posts.
export const CHAVE_RENOVADA = 'pfm_chave_de_teste_456', CHAVE_DE_OUTRA_CONTA = 'pfm_outra_conta_789';
const DONOS = { [`Bearer ${CHAVE_PFM}`]: 'a', [`Bearer ${CHAVE_RENOVADA}`]: 'a', [`Bearer ${CHAVE_DE_OUTRA_CONTA}`]: 'b' };
const CONTAS_DA_OUTRA = [{ id: 'spc_b_tt', platform: 'tiktok', username: '@outra', status: 'connected' }];

const CONTAS = [
  { id: 'spc_tt', platform: 'tiktok', username: '@teste', status: 'connected' },
  { id: 'spc_yt', platform: 'youtube', username: 'Teste', status: 'connected' },
  { id: 'spc_ig', platform: 'instagram', username: '@teste', status: 'connected' },
];
const METRICAS = {
  tiktok: { view_count: 1000, like_count: 50, comment_count: 5, share_count: 3 },
  youtube: { views: 400, likes: 20, comments: 2, shares: 1 },
  instagram: { views: 800, likes: 60, comments: 4, shares: 2, saved: 9 },
};

export async function iniciarPostForMeFalso({ modo = 'ok' } = {}) {
  const chamadas = [];
  const posts = [];
  const apagados = new Set(), publicadosNaHora = [], situacao = new Map(); // situacao: id → a status other than the one the date gives
  const seguras = new Set(), falhas = new Map(), dobras = [], criados = new Map(), donos = [], atrasadas = []; let adiantado = 0; // the keys are "post conta"
  let base;
  const idDoPost = i => `sp_${i + 1}`;
  const daFrente = dados => !!dados.scheduled_at && Date.parse(dados.scheduled_at) > Date.now() + adiantado;
  const statusDe = (id, dados) => situacao.get(id) ?? (daFrente(dados) ? 'scheduled' : 'processing');
  const recusou = (id, conta) => falhas.get(`${id} ${conta}`) ?? (modo === 'falha-youtube' && conta === 'spc_yt' ? 'Video too short' : null);
  // What each network said of a post until now.
  const resultadosDe = (id, dados) => (apagados.has(id) || modo === 'processando' || statusDe(id, dados) === 'scheduled' ? [] : (dados.social_accounts || []).filter(conta => !seguras.has(`${id} ${conta}`)).map(conta => {
    const error = recusou(id, conta), r = { id: `res_${conta}_${id}`, post_id: id, social_account_id: conta };
    return error ? { ...r, success: false, error, platform_data: null } : { ...r, success: true, error: null, platform_data: { id: `rede_${conta}_${id}`, url: `https://exemplo.com/${conta}/${id}` } };
  }));
  function contarDobras(depoisDe) {
    const por = new Map();
    posts.forEach((dados, i) => { const id = idDoPost(i); if (!apagados.has(id) && dados.external_id) for (const c of dados.social_accounts || []) if (!recusou(id, c) || daFrente(dados)) { const k = `${dados.external_id.replace(/:\d+$/, '')} ${c}`; por.set(k, [...(por.get(k) || []), id]); } });
    for (const [k, ids] of por) if (ids.length > 1) dobras.push(`${k}: ${ids.join(' e ')} depois de ${depoisDe}`);
  }
  const inteiro = (id, dados) => ({ external_id: null, platform_configurations: null, account_configurations: [], ...dados, id, status: statusDe(id, dados), scheduled_at: dados.scheduled_at ?? null,
    social_accounts: (dados.social_accounts || []).map(c => { const { platform = 'x', username = '' } = CONTAS.find(x => x.id === c) || {}; return { id: c, platform, username, status: 'connected' }; }), created_at: criados.get(id), updated_at: criados.get(id) });
  function criar(dados, dono) {
    posts.push(dados); donos.push(dono); const id = idDoPost(posts.length - 1); criados.set(id, new Date(Date.now() + adiantado).toISOString()); if (!dados.scheduled_at) publicadosNaHora.push(id); return id;
  }
  const falso = { recusou, chegar() { for (const [dados, dono] of atrasadas.splice(0)) criar(dados, dono); }, chamadas, posts, publicadosNaHora, dobras, defeito: null, adiantar(ms) { adiantado += ms; }, segurar(id, conta) { seguras.add(`${id} ${conta}`); }, soltar(id, conta) { seguras.delete(`${id} ${conta}`); }, falharEm(id, conta, texto) { falhas.set(`${id} ${conta}`, texto); }, apagar(id) { apagados.add(id); },
    vivos: () => posts.map((dados, i) => ({ ...dados, id: idDoPost(i), status: statusDe(idDoPost(i), dados) })).filter(p => !apagados.has(p.id)), mudarPost(id, { status, ...campos }) { Object.assign(posts[posts.findIndex((_, i) => idDoPost(i) === id)], campos); if (status) situacao.set(id, status); } };
  const server = http.createServer((req, res) => {
    let corpo = '';
    req.on('data', c => { corpo += c; });
    req.on('end', () => {
      chamadas.push({ metodo: req.method, caminho: req.url, comAutorizacao: req.headers.authorization !== undefined, cabecalhos: req.headers, corpo });
      const quebra = falso.defeito?.({ metodo: req.method, caminho: req.url, corpo });
      if (quebra === 'cai') return void req.socket.destroy();
      const dono = DONOS[req.headers.authorization], dela = i => donos[i] === dono;
      if (quebra === 'demora') return void atrasadas.push([JSON.parse(corpo), dono]); // the connection stays open, with no answer
      if (quebra === 'chega-depois') { atrasadas.push([JSON.parse(corpo), dono]); return void req.socket.destroy(); }
      const json = (status, obj) => { if (quebra === 'faz-e-cai') return void req.socket.destroy(); res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(obj)); };
      if (quebra?.status) return json(quebra.status, quebra.corpo ?? {});
      const url = new URL(req.url, 'http://x');
      const p = url.pathname;
      queueMicrotask(() => contarDobras(`${req.method} ${req.url}`)); // the handling below is done in one go
      // The presigned upload URL takes no credentials, like the real one.
      if (req.method === 'PUT' && p.startsWith('/upload/')) { res.writeHead(200); return res.end(); }
      if (!dono) return json(401, { message: 'Unauthorized' });

      if (req.method === 'GET' && p === '/v1/social-accounts') {
        const limite = Number(url.searchParams.get('limit')) || 100;
        const todas = dono === 'a' ? CONTAS : CONTAS_DA_OUTRA, data = todas.slice(0, limite);
        return json(200, { data, meta: { total: todas.length, offset: 0, limit: limite } });
      }
      if (req.method === 'POST' && p === '/v1/media/create-upload-url') {
        const n = chamadas.filter(c => c.metodo === 'POST' && c.caminho === '/v1/media/create-upload-url').length;
        return json(200, { upload_url: `${base}/upload/${n}`, media_url: `${base}/media/${n}` });
      }
      if (req.method === 'POST' && p === '/v1/social-posts') {
        let dados; try { dados = JSON.parse(corpo); } catch { return json(400, { error: ['invalid json'] }); }
        return json(200, { id: criar(dados, dono), status: dados.scheduled_at ? 'scheduled' : 'processing' });
      }
      if (req.method === 'GET' && p === '/v1/social-posts') {
        const externo = url.searchParams.get('external_id');
        const data = posts.map((dados, i) => ({ dados, id: idDoPost(i), i }))
          .filter(x => dela(x.i) && !apagados.has(x.id) && (modo === 'filtro-ignorado' || x.dados.external_id === externo))
          .map(x => ({ id: x.id, status: statusDe(x.id, x.dados), external_id: x.dados.external_id ?? null }));
        return json(200, { data, meta: { total: data.length } });
      }
      const mpost = p.match(/^\/v1\/social-posts\/([^/]+)$/);
      if (['GET', 'PUT'].includes(req.method) && mpost) {
        const i = posts.findIndex((_, k) => idDoPost(k) === mpost[1]); if (i < 0 || !dela(i) || apagados.has(mpost[1])) return json(404, { message: 'Post not found' });
        if (req.method === 'PUT') {
          let dados; try { dados = JSON.parse(corpo); } catch { return json(400, { error: ['invalid json'] }); }
          const contas = dados.social_accounts;
          if (typeof dados.caption !== 'string' || !Array.isArray(contas) || !contas.length || contas.some(c => typeof c !== 'string')) return json(400, { error: ['caption and social_accounts are required'] });
          posts[i] = dados; if (!dados.scheduled_at) publicadosNaHora.push(mpost[1]); // the dangerous one: no date, posted instantly
        }
        return json(200, inteiro(mpost[1], posts[i]));
      }
      if (req.method === 'DELETE' && mpost) {
        // Like the real API: only a live post can be deleted; an unknown or already deleted one answers 404.
        const vivo = posts.some((_, i) => idDoPost(i) === mpost[1] && dela(i)) && !apagados.has(mpost[1]);
        if (!vivo) return json(404, { message: 'Post not found' });
        apagados.add(mpost[1]); return json(200, { success: true });
      }
      if (req.method === 'GET' && p === '/v1/social-post-results') {
        const idPost = url.searchParams.get('post_id');
        const data = posts.flatMap((dados, k) => (!dela(k) ? [] : idDoPost(k) === idPost || modo === 'filtro-ignorado' ? resultadosDe(idDoPost(k), dados) : []));
        return json(200, { data, meta: { total: data.length } });
      }
      const mfeed = p.match(/^\/v1\/social-account-feeds\/([^/]+)$/);
      if (req.method === 'GET' && mfeed) {
        const conta = decodeURIComponent(mfeed[1]);
        const dono = CONTAS.find(c => c.id === conta);
        if (!dono) return json(404, { message: 'Account not found' });
        if (modo === 'sem-feed') return json(200, { data: [], meta: { total: 0 } });
        let itens = posts.map((dados, i) => ({ dados, id: idDoPost(i) }))
          .filter(x => !apagados.has(x.id) && (x.dados.social_accounts || []).includes(conta))
          .reverse()
          .map(x => ({ platform_post_id: `rede_${conta}_${x.id}`, platform_url: `https://exemplo.com/${conta}/${x.id}`, caption: x.dados.caption ?? '', posted_at: new Date().toISOString(), metrics: { ...METRICAS[dono.platform] } }));
        const idRede = url.searchParams.get('platform_post_id');
        if (idRede && modo !== 'filtro-ignorado') itens = itens.filter(x => x.platform_post_id === idRede);
        const limite = Number(url.searchParams.get('limit'));
        if (limite) itens = itens.slice(0, limite);
        return json(200, { data: itens, meta: { total: itens.length } });
      }
      json(404, { message: 'Not found' });
    });
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}`;
  return Object.assign(falso, { base, fechar: () => new Promise(r => { server.close(r); server.closeAllConnections?.(); }) });
}
