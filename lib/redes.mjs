// The networks: their names, how much text each one takes, and the texts a post sends to them. Pure, with no service in it: each client (lib/postforme.mjs,
// lib/zernio.mjs) and whoever publishes (lib/publicar.mjs) start from here.
export const NOMES_REDE = { instagram: 'Instagram', facebook: 'Facebook', threads: 'Threads', x: 'X', linkedin: 'LinkedIn', tiktok: 'TikTok', tiktok_business: 'TikTok', youtube: 'YouTube', pinterest: 'Pinterest', bluesky: 'Bluesky' };
// Caption limits of each network (the platforms' own limits: the services do not check them).
export const LIMITES_LEGENDA = { instagram: 2200, facebook: 63206, threads: 500, x: 280, linkedin: 3000, tiktok: 4000, tiktok_business: 4000, youtube: 5000, pinterest: 800, bluesky: 300 };
const TIKTOK_VIDEO_NO_ZERNIO = 2200; // the caption of a photo post goes in a field of its own there, with the usual 4,000
const limiteDe = (plataforma, { servico, carrossel }) => (servico === 'zernio' && plataforma === 'tiktok' && !carrossel ? TIKTOK_VIDEO_NO_ZERNIO : LIMITES_LEGENDA[plataforma]);
export const TAMANHO_TITULO = 100;

export function legendaDoPost(postagem) {
  const hashtags = (postagem?.hashtags || []).filter(Boolean);
  return hashtags.length ? `${postagem.legenda}\n\n${hashtags.join(' ')}` : postagem.legenda;
}

// Title of YouTube and TikTok: the one the Postagem wrote with the caption or, without it, the first non-empty line of the caption.
export function tituloDoPost(ficha) {
  const titulo = String(ficha.postagem?.titulo ?? '').replace(/\s+/g, ' ').trim();
  const primeiraLinha = String(ficha.postagem?.legenda ?? '').split(/\r?\n/).map(l => l.trim()).find(Boolean) ?? '';
  return (titulo || primeiraLinha).slice(0, TAMANHO_TITULO).trim();
}

// `como`: { servico, carrossel }.
export function conferirLimites(legenda, contas, como = {}) {
  for (const c of contas) {
    const limite = limiteDe(c.plataforma, como);
    if (limite !== undefined && legenda.length > limite) {
      throw new Error(`A legenda passa do limite do ${NOMES_REDE[c.plataforma] || c.plataforma} (${limite} caracteres). Desmarque essa rede ou peça uma legenda mais curta.`);
    }
  }
}
