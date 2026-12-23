// Apify client (the student's own token, optional). Only two actors, both for Instagram:
//   data-slayer/instagram-search-reels               reels by phrase, with views
//   instagram-scraper/instagram-profile-posts-scraper latest videos of a profile (to know its average)
// POST /v2/actors/<user~name>/run-sync-get-dataset-items runs one and answers with its items (up to 300 s).
// Every run has a spending cap (maxTotalChargeUsd): a runaway actor cannot eat the student's monthly credit.
export const baseApify = () => process.env.OFC_APIFY_URL || 'https://api.apify.com';
export const REELS_POR_BUSCA = 12;
export const VIDEOS_POR_PERFIL = 12;

const BUSCA = { ator: 'data-slayer~instagram-search-reels', tetoUsd: 0.1, segundos: 120 };
const PERFIL = { ator: 'instagram-scraper~instagram-profile-posts-scraper', tetoUsd: 0.06, segundos: 120 };
const FOLGA_MS = 20_000; // the answer takes a moment after the run's own limit

const MENSAGENS = {
  CHAVE: 'O Apify recusou o seu token.',
  CREDITO: 'Os créditos do Apify deste mês acabaram.',
  SEM_CONEXAO: 'Não consegui falar com o Apify.',
  FALHOU: 'O Apify não conseguiu fazer a busca.',
};
export class ErroApify extends Error { constructor(code) { super(MENSAGENS[code]); this.name = 'ErroApify'; this.code = code; } }
const codigoDe = status => (status === 401 || status === 403 ? 'CHAVE' : status === 402 ? 'CREDITO' : 'FALHOU');

const numero = v => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : null);
const texto = v => (typeof v === 'string' ? v : '');
// Dates come as ISO text or as seconds, depending on the actor.
function data(...valores) {
  for (const v of valores) {
    const ms = typeof v === 'number' ? v * (v < 1e12 ? 1000 : 1) : Date.parse(texto(v));
    if (Number.isFinite(ms) && ms > 0) return ms;
  }
  return null;
}
const CODIGO = /^[A-Za-z0-9_-]{5,40}$/;
const USUARIO = /^[A-Za-z0-9._]{1,30}$/;

// One shape for both actors. null = not a video we can use.
export function lerReel(x) {
  const codigo = texto(x?.code), usuario = texto(x?.user?.username), em = data(x?.taken_at_date, x?.taken_at);
  if (!CODIGO.test(codigo) || !USUARIO.test(usuario) || em === null) return null;
  const views = x.like_and_view_counts_disabled === true ? null : numero(x.play_count) ?? numero(x.ig_play_count);
  return { codigo, usuario, em, views, legenda: texto(x.caption?.text ?? x.caption) };
}
export function lerPostDoPerfil(x) {
  const codigo = texto(x?.shortcode), em = data(x?.taken_at);
  if (!CODIGO.test(codigo) || em === null || x.is_ad === true || x.is_video !== true) return null;
  return { codigo, usuario: texto(x.owner?.username), em, views: numero(x.play_count), legenda: texto(x.caption?.text ?? x.caption) };
}

export function criarApify({ chave, base = baseApify(), fetch = globalThis.fetch, tempoTesteMs = 15000 }) {
  const headers = { authorization: `Bearer ${chave}`, 'content-type': 'application/json' }; // never in the URL
  async function pedir(caminho, opcoes, signal, tempoMs) {
    const limite = AbortSignal.timeout(tempoMs);
    let r;
    try { r = await fetch(base + caminho, { ...opcoes, headers, signal: signal ? AbortSignal.any([signal, limite]) : limite }); }
    catch (e) { if (signal?.aborted) throw e; throw new ErroApify('SEM_CONEXAO'); }
    if (!r.ok) throw new ErroApify(codigoDe(r.status));
    try { return await r.json(); } catch (e) { if (signal?.aborted) throw e; throw new ErroApify('FALHOU'); }
  }
  async function rodar({ ator, tetoUsd, segundos }, entrada, signal) {
    const itens = await pedir(`/v2/actors/${ator}/run-sync-get-dataset-items?timeout=${segundos}&maxTotalChargeUsd=${tetoUsd}`,
      { method: 'POST', body: JSON.stringify(entrada) }, signal, segundos * 1000 + FOLGA_MS);
    if (!Array.isArray(itens)) throw new ErroApify('FALHOU');
    return itens;
  }
  return {
    // Reading the account is free: it is how the token gets checked.
    testar: () => pedir('/v2/users/me', { method: 'GET' }, null, tempoTesteMs),
    buscarReels: async (frase, signal) => (await rodar(BUSCA, { query: frase, maxResults: REELS_POR_BUSCA }, signal)).map(lerReel).filter(Boolean),
    videosDoPerfil: async (usuario, signal) => (await rodar(PERFIL, { instagramUsernames: [usuario], postsPerProfile: VIDEOS_POR_PERFIL, onlyVideo: true }, signal)).map(lerPostDoPerfil).filter(Boolean),
  };
}
