// The `publicando` stage: build the post body and send it to Post for Me (the student's own key).
// Never posts twice: every send carries external_id "<ficha>:<n>", and before creating anything the runner asks
// Post for Me whether that id already exists (the Oficina may have closed after creating and before saving).
// One that is still scheduled and is not what was approved now (the answer was lost, and the owner went back and changed it) is deleted first.
// `n` is previous tentativas + 1 and is only saved when the send finishes, so a "Tentar de novo" repeats the same id.
import fs from 'node:fs';
import path from 'node:path';
import { contasDoPost, criarPostForMe, mesmaData } from './postforme.mjs';
import { chaveDe } from './conexoes.mjs';
import { ehCarrossel, MARGEM_CANCELAR_MS } from './ficha.mjs';

// Caption limits of each network (the platforms' own limits: Post for Me does not check them).
export const LIMITES_LEGENDA = { instagram: 2200, facebook: 63206, threads: 500, x: 280, linkedin: 3000, tiktok: 4000, tiktok_business: 4000, youtube: 5000, pinterest: 800, bluesky: 300 };
export const NOMES_REDE = { instagram: 'Instagram', facebook: 'Facebook', threads: 'Threads', x: 'X', linkedin: 'LinkedIn', tiktok: 'TikTok', tiktok_business: 'TikTok', youtube: 'YouTube', pinterest: 'Pinterest', bluesky: 'Bluesky' };
const TAMANHO_TITULO = 100;
const TITULO_DE_FOTO = 90; // TikTok takes a shorter title when the post is made of pictures
const SEM_CONTAS = 'Não tem nenhuma rede esperando pra publicar.';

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

export function conferirLimites(legenda, contas) {
  for (const c of contas) {
    const limite = LIMITES_LEGENDA[c.plataforma];
    if (limite !== undefined && legenda.length > limite) {
      throw new Error(`A legenda passa do limite do ${NOMES_REDE[c.plataforma] || c.plataforma} (${limite} caracteres). Desmarque essa rede ou peça uma legenda mais curta.`);
    }
  }
}

// Pure: the body of POST /v1/social-posts. `mediaUrls` in the order the slides appear (a video has one). Only the networks present get a platform_configurations entry.
export function montarCorpo({ ficha, contas, mediaUrl, mediaUrls = [mediaUrl], quando, externalId }) {
  const carrossel = ehCarrossel(ficha), titulo = tituloDoPost(ficha).slice(0, carrossel ? TITULO_DE_FOTO : TAMANHO_TITULO).trim();
  const tem = p => contas.some(c => c.plataforma === p);
  const cfg = {};
  // TikTok goes as a draft: music can only be picked in the app, and a post published by the API has none.
  if (tem('tiktok')) cfg.tiktok = { is_draft: true, auto_add_music: true, title: titulo };
  if (tem('tiktok_business')) cfg.tiktok_business = { is_draft: true, auto_add_music: true, title: titulo };
  // YouTube goes public (a private Short has no numbers for the Análise); `localizations: {}` is required by the API.
  if (tem('youtube')) cfg.youtube = { title: titulo, localizations: {}, privacy_status: 'public', made_for_kids: false };
  if (tem('instagram')) cfg.instagram = carrossel ? { placement: 'timeline' } : { placement: 'reels', share_to_feed: true };
  if (tem('facebook')) cfg.facebook = { placement: carrossel ? 'timeline' : 'reels' };
  return {
    caption: legendaDoPost(ficha.postagem),
    social_accounts: contas.map(c => c.id),
    media: mediaUrls.map(url => ({ url })),
    ...(quando ? { scheduled_at: quando } : {}),
    external_id: externalId,
    ...(Object.keys(cfg).length ? { platform_configurations: cfg } : {}),
  };
}

const existe = arquivo => { try { return fs.statSync(arquivo).isFile(); } catch { return false; } };
// A schedule closer than this goes out now: Post for Me gets no scheduled_at in the past (slow upload, "Tentar de novo" later).
const FOLGA_AGENDAR_MS = 60_000;

// The exported MP4 the post needs. Also checked by the server before approving, so the student hears it on the spot.
export function conferirVideo(pastaVideo) {
  const mp4 = path.join(pastaVideo, 'edit', 'final.mp4');
  if (!existe(mp4)) throw new Error('Não achei o vídeo exportado (edit/final.mp4). Exporte de novo na sala de Edição.');
  return mp4;
}

// What goes to the networks, in order: the slides of a carousel (each with the picture of the text it has now) or the MP4.
export const conferirMidia = ({ ficha, pastaVideo, carrosseis }) => (ehCarrossel(ficha) ? carrosseis.arquivos(ficha.id) : [conferirVideo(pastaVideo)]);

// The post of a send that was done and never written down → its id, to be reused, or null: there is none, or there was and it is gone now. Throws with
// nothing sent when the old one is in the way and cannot be taken out: two of them alive would be posted twice.
async function doEnvioAnterior({ cliente, externalId, contas, legenda, quando, conferir, signal, agora }) {
  const id = (await cliente.postsPorExterno(externalId, signal)).find(p => p.external_id === externalId)?.id, post = id ? await cliente.lerPost(id, signal) : null;
  if (!post) return null;
  if (post.status !== 'scheduled') return id; // on its way, or out: the results will tell
  const marcado = Date.parse(post.scheduled_at ?? ''), ids = l => [...l].sort().join();
  if (post.caption === legenda && ids(contasDoPost(post)) === ids(contas.map(c => c.id)) && mesmaData(marcado, Date.parse(quando ?? ''))) return id;
  // Too close to its time, being deleted does not mean that it did not go out (the same margin of cancelling).
  if (marcado - agora() <= MARGEM_CANCELAR_MS) throw new Error('O envio anterior deste post está saindo agora no Post for Me. Espere uns minutos e tente de novo.');
  conferir(); // what is going to take its place exists
  try { await cliente.cancelar(id, signal); }
  catch (e) {
    if (e.status === 404) return null;
    if (signal?.aborted || e.code === 'CHAVE') throw e;
    throw new Error('Não consegui apagar o envio anterior deste post no Post for Me, então não mandei outro, pra ele não sair duas vezes. Tente de novo daqui a pouco.');
  }
  return null;
}

// Returns the new `publicacao` record; the orchestrator hands it to the ficha as `concluiu { publicacao }`.
export async function rodarPublicacao({ pastaVideo, ficha, carrosseis, config, signal, deps = {}, agora = null }) {
  const antiga = ficha.publicacao;
  if (!antiga) throw new Error('Faltou o registro da publicação. Aprove o post de novo.');
  let cliente = deps.cliente;
  if (!cliente) {
    const chave = chaveDe(config.dados, 'postForMe');
    if (!chave) throw new Error('Conecte o Post for Me pra publicar daqui (chefe → Conexões).');
    cliente = criarPostForMe({ chave });
  }

  const pendentes = new Set(antiga.pendentes || []);
  const contas = (antiga.pedido?.contas || []).filter(c => pendentes.has(c.id));
  if (!contas.length) throw new Error(SEM_CONTAS);
  const legenda = legendaDoPost(ficha.postagem), pedido = antiga.pedido?.quando ?? null; conferirLimites(legenda, contas);

  const n = (antiga.tentativas || 0) + 1;
  const externalId = `${ficha.id}:${n}`;
  let postId = await doEnvioAnterior({ cliente, externalId, contas, legenda, quando: pedido, conferir: () => conferirMidia({ ficha, pastaVideo, carrosseis }), signal, agora: () => agora ?? Date.now() });

  if (!postId) {
    const mediaUrls = [];
    for (const arquivo of conferirMidia({ ficha, pastaVideo, carrosseis })) mediaUrls.push(await cliente.subir(arquivo, signal));
    // The clock is read after the upload (it can take minutes); `agora` is only for tests.
    const quando = pedido && Date.parse(pedido) - (agora ?? Date.now()) > FOLGA_AGENDAR_MS ? pedido : null;
    postId = (await cliente.criarPost(montarCorpo({ ficha, contas, mediaUrls, quando, externalId }), signal)).id;
  }

  const novas = { ...antiga.contas };
  for (const c of contas) novas[c.id] = { ...(antiga.contas?.[c.id] || { plataforma: c.plataforma, usuario: c.usuario, idNaRede: null, link: null }), status: 'esperando', postId, erro: null };
  return { ...antiga, tentativas: n, postIds: [...new Set([...(antiga.postIds || []), postId])], contas: novas, pendentes: [], erro: null };
}
