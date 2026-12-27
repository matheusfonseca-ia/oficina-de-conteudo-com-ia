// The networks: their names, how much text each one takes, and the texts a post sends to them. Pure: the client of Zernio
// (lib/zernio.mjs) and whoever publishes (lib/publicar.mjs) start from here.
export const NOMES_REDE = { instagram: 'Instagram', facebook: 'Facebook', threads: 'Threads', x: 'X', linkedin: 'LinkedIn', tiktok: 'TikTok', tiktok_business: 'TikTok', youtube: 'YouTube', pinterest: 'Pinterest', bluesky: 'Bluesky' };
// Caption limits of each network (the platforms' own limits: Zernio does not check them).
export const LIMITES_LEGENDA = { instagram: 2200, facebook: 63206, threads: 500, x: 280, linkedin: 3000, tiktok: 4000, tiktok_business: 4000, youtube: 5000, pinterest: 800, bluesky: 300 };
const VIDEO_NO_TIKTOK = 2200; // by Zernio, where the caption of a photo post goes in a field of its own, with the usual 4,000
const limiteDe = (plataforma, carrossel) => (plataforma === 'tiktok' && !carrossel ? VIDEO_NO_TIKTOK : LIMITES_LEGENDA[plataforma]);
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

export function conferirLimites(legenda, contas, { carrossel = false } = {}) {
  for (const c of contas) {
    const limite = limiteDe(c.plataforma, carrossel);
    if (limite !== undefined && legenda.length > limite) {
      throw new Error(`A legenda passa do limite do ${NOMES_REDE[c.plataforma] || c.plataforma} (${limite} caracteres). Desmarque essa rede ou peça uma legenda mais curta.`);
    }
  }
}
