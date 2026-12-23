// From phrases and admired profiles to a list of reels that beat their own profile's average.
// "8,5x a média" = views ÷ median of the profile's latest videos. The median (not the mean) because one hit
// would drag the mean up. Same rule as the Radar de Virais: at least 5 videos, all older than 24 hours.
const DIA_MS = 24 * 3600e3;
const MINIMO = 5;
const MAX_FIXADOS = 3;
const MAX_PERFIS = 5;     // authors found by the search whose average we look up
const AO_MESMO_TEMPO = 4; // Apify's free plan allows 5 runs at once
const MAX_CANDIDATOS = 12;
const DESTAQUE = 1.5;     // a video of an admired profile enters the list only if it beat the average by this much

export function mediana(valores) {
  if (!valores.length) return null;
  const v = [...valores].sort((a, b) => a - b), meio = Math.floor(v.length / 2);
  return v.length % 2 ? v[meio] : (v[meio - 1] + v[meio]) / 2;
}
// Pinned posts are old hits stuck on top: they come out of order. Cut up to 3 from the top until the list is newest first.
export function semFixados(posts) {
  for (let corte = 0; corte <= Math.min(MAX_FIXADOS, posts.length); corte++) {
    const resto = posts.slice(corte);
    if (resto.every((p, i) => !i || p.em <= resto[i - 1].em)) return resto;
  }
  return posts;
}
export function mediaDoPerfil(posts, agora = Date.now()) {
  const maduros = semFixados(posts).filter(p => p.views !== null && agora - p.em >= DIA_MS).map(p => p.views);
  const m = maduros.length >= MINIMO ? mediana(maduros) : null;
  return m > 0 ? m : null;
}
const vezes = (views, media) => (views !== null && media ? Math.round((views / media) * 10) / 10 : null);

// "@eu" or a link of an Instagram profile → "eu". Anything else is not ours to look up.
export function usuarioDoInstagram(ref) {
  const v = String(ref ?? '').trim();
  const u = v.match(/^(?:https?:\/\/)?(?:www\.)?instagram\.com\/([A-Za-z0-9._]{1,30})\/?(?:[?#].*)?$/i)?.[1] || (/^@[A-Za-z0-9._]{1,30}$/.test(v) ? v.slice(1) : null);
  return u && !['p', 'reel', 'reels', 'tv', 'explore', 'stories'].includes(u.toLowerCase()) ? u.toLowerCase() : null;
}

async function emLotes(itens, fn) {
  const fila = [...itens], prontos = new Map();
  await Promise.all(Array.from({ length: Math.min(AO_MESMO_TEMPO, fila.length) }, async () => {
    while (fila.length) { const item = fila.shift(); try { prontos.set(item, await fn(item)); } catch { /* this profile stays without an average */ } }
  }));
  return prontos;
}

// A long caption is cut between words.
const cortar = (s, max) => (s.length <= max ? s : s.slice(0, max).replace(/\s+\S*$/, '') + '…');

function candidato(p, usuario, media) {
  const primeira = p.legenda.split('\n').map(l => l.trim()).find(Boolean) || '';
  return { titulo: cortar(primeira, 120) || `Reel de @${usuario}`, url: `https://www.instagram.com/reel/${p.codigo}/`, plataforma: 'instagram', criador: '@' + usuario,
    perfil: `https://www.instagram.com/${usuario}/`, views: p.views, vezesAMedia: vezes(p.views, media), legenda: p.legenda.replace(/\s+/g, ' ').trim().slice(0, 400) };
}

export async function acharVirais({ apify, frases, pessoas = [], agora = Date.now(), signal }) {
  const buscas = await Promise.allSettled(frases.map(f => apify.buscarReels(f, signal)));
  signal?.throwIfAborted();
  if (buscas.length && buscas.every(b => b.status === 'rejected')) throw buscas[0].reason;
  const achados = [...new Map(buscas.flatMap(b => b.value || []).filter(r => r.views).map(r => [r.codigo, { ...r, usuario: r.usuario.toLowerCase() }])).values()].sort((a, b) => b.views - a.views);

  const admiradas = [...new Set(pessoas.map(usuarioDoInstagram).filter(Boolean))].slice(0, 3);
  const autores = [...new Set(achados.map(r => r.usuario))].filter(u => !admiradas.includes(u)).slice(0, MAX_PERFIS);
  const perfis = await emLotes([...admiradas, ...autores], u => apify.videosDoPerfil(u, signal));
  signal?.throwIfAborted();
  const medias = new Map([...perfis].map(([u, posts]) => [u, mediaDoPerfil(posts, agora)]));

  const lista = achados.map(r => candidato(r, r.usuario, medias.get(r.usuario)));
  for (const u of admiradas) {
    const media = medias.get(u); if (!media) continue;
    lista.push(...perfis.get(u).filter(p => p.views && p.views / media >= DESTAQUE).sort((a, b) => b.views - a.views).slice(0, 2).map(p => candidato(p, u, media)));
  }
  const porAutor = new Map();
  return [...new Map(lista.map(c => [c.url, c])).values()]
    .sort((a, b) => (b.vezesAMedia ?? 0) - (a.vezesAMedia ?? 0) || b.views - a.views)
    .filter(c => { const n = (porAutor.get(c.criador) || 0) + 1; porAutor.set(c.criador, n); return n <= 2; }) // no single profile takes over the list
    .slice(0, MAX_CANDIDATOS);
}
