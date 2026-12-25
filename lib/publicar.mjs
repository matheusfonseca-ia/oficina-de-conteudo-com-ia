// The `publicando` stage: build the post body and send it to Post for Me (the student's own key).
// Never posts twice: every send carries external_id "<ficha>:<n>", and before creating anything the runner asks
// Post for Me whether that id already exists (the Oficina may have closed after creating and before saving).
// One left by an approval before this one (the answer was lost, and the owner went back) is deleted first, if it is still scheduled.
// `n` is previous tentativas + 1 and is only saved when the send finishes, so a "Tentar de novo" repeats the same id.
import fs from 'node:fs';
import path from 'node:path';
import { criarPostForMe, mesmaData } from './postforme.mjs';
import { chaveDe } from './conexoes.mjs';
import { ASSENTA_MS, ATRASO_MAXIMO_MS, ehCarrossel, HORA_PASSOU, MARGEM_CANCELAR_MS, passouDaHora, podeVoltarPraAprovacao, saiNaHora, ultimaPerda } from './ficha.mjs';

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

// The exported MP4 the post needs. Also checked by the server before approving, so the student hears it on the spot.
export function conferirVideo(pastaVideo) {
  const mp4 = path.join(pastaVideo, 'edit', 'final.mp4');
  if (!existe(mp4)) throw new Error('Não achei o vídeo exportado (edit/final.mp4). Exporte de novo na sala de Edição.');
  return mp4;
}

// What goes to the networks, in order: the slides of a carousel (each with the picture of the text it has now) or the MP4.
export const conferirMidia = ({ ficha, pastaVideo, carrosseis }) => (ehCarrossel(ficha) ? carrosseis.arquivos(ficha.id) : [conferirVideo(pastaVideo)]);

const foiRecusado = e => e.code === 'CHAVE' || e.status < 500; // a clear answer: what was asked was not done
const comResposta = (e, semResposta) => Object.assign(e, { semResposta }); // what this failure says of the post: see `falhou` in lib/ficha.mjs

// Every post with this name that still exists.
async function comEsteNome({ cliente, nome, signal }) {
  const posts = [];
  try { for (const { id } of (await cliente.postsPorExterno(nome, signal)).filter(p => p.external_id === nome)) { const post = await cliente.lerPost(id, signal); if (post) posts.push({ ...post, id }); } }
  catch (e) { throw comResposta(e, foiRecusado(e) ? undefined : true); }
  return posts;
}
// The posts of a send that was done and never written down → { posts, tirou }: the ones that stay ([] = nothing is alive, so a new one may be created), and
// whether some were taken out. What is on its way, or out, stays, and the results will tell. A scheduled one only stays when it is of this same approval
// (one network sent again, and the Oficina closed halfway) and there is no other: with `envioAnterior`, which every approval has, it is taken out,
// whatever it has. Throws with nothing sent when one is in the way and stays there: two of them alive would be posted twice.
async function dosEnviosAnteriores({ cliente, externalId, ficha, conferir, signal, agora }) {
  // Lost by the version before this one ("Editar de novo"): out, it is another video; still scheduled, it goes away.
  const { nome } = ficha.envioAnterior || {}; if (nome && nome !== externalId) await tirar({ cliente, saem: (await comEsteNome({ cliente, nome, signal })).filter(p => p.status === 'scheduled'), conferir, signal, agora });
  const posts = await comEsteNome({ cliente, nome: externalId, signal });
  const agendados = posts.filter(p => p.status === 'scheduled'), sairam = posts.filter(p => p.status !== 'scheduled');
  // It cannot be taken out anymore, and it goes out at the very hour that was asked for: it is the one.
  const daHora = p => mesmaData(Date.parse(p.scheduled_at ?? ''), Date.parse(ficha.publicacao.pedido?.quando ?? '')) && Date.parse(p.scheduled_at) - agora() <= MARGEM_CANCELAR_MS;
  const ficam = sairam.length ? sairam : agendados.filter(p => !ficha.envioAnterior || daHora(p)).slice(0, 1);
  const tirou = await tirar({ cliente, saem: agendados.filter(p => !ficam.includes(p)), conferir: ficam.length ? () => {} : conferir, signal, agora });
  return { posts: ficam, tirou };
}
// → true when there was something to take out, and it is gone.
async function tirar({ cliente, saem, conferir, signal, agora }) {
  if (!saem.length) return false;
  // Too close to its time, being deleted does not mean that it did not go out (the same margin of cancelling).
  if (saem.some(p => Date.parse(p.scheduled_at ?? '') - agora() <= MARGEM_CANCELAR_MS)) throw comResposta(new Error('O envio anterior deste post está saindo agora no Post for Me. Espere uns minutos e tente de novo.'), true);
  try { conferir(); } catch (e) { throw comResposta(e, true); } // what is going to take its place exists
  for (const { id } of saem) {
    try { await cliente.cancelar(id, signal); }
    catch (e) {
      if (e.status === 404) continue;
      if (signal?.aborted || e.code === 'CHAVE') throw comResposta(e, true);
      throw comResposta(new Error('Não consegui apagar o envio anterior deste post no Post for Me, então não mandei outro, pra ele não sair duas vezes. Tente de novo daqui a pouco.'), true);
    }
  }
  return true;
}

// What was approved now and what the old posts really took: a network that is not in them did not go out, and one that was unticked since then did.
// `pedido` gets the ones that came from there too (a network that fails is sent again from it) and, from an approval before this one, the date they have.
const SEM_ESTA_REDE = 'O envio anterior já tinha saído sem esta rede.';
async function comOQueSaiu({ cliente, ficha, contas, posts, signal }) {
  const { pedido } = ficha.publicacao, delas = new Map(); // account → { postId, plataforma, usuario }
  for (const p of posts) for (const c of p.social_accounts?.length ? p.social_accounts : contas) if (!delas.has(c.id ?? c)) delas.set(c.id ?? c, { postId: p.id, plataforma: c.platform, usuario: c.username });
  const amais = [...delas].filter(([id]) => !contas.some(c => c.id === id)), semNome = amais.some(([, c]) => !c.plataforma) ? await cliente.contas(signal).catch(e => { throw comResposta(e, true); }) : [];
  const extras = amais.map(([id, c]) => { const { plataforma = null, usuario = '' } = c.plataforma ? c : semNome.find(x => x.id === id) || {}; return { id, plataforma, usuario: usuario || '' }; });
  const marcado = posts.map(p => Date.parse(p.scheduled_at ?? '')).filter(Number.isFinite).sort((a, b) => a - b)[0];
  return { redes: [...contas, ...extras].map(c => ({ ...c, postId: delas.get(c.id)?.postId ?? null })),
    pedido: { ...pedido, contas: [...pedido.contas, ...extras], ...(ficha.envioAnterior && { quando: marcado === undefined ? null : new Date(marcado).toISOString() }) } };
}

// The clicks that let a post out. "Publicar agora" is worth ATRASO_MAXIMO_MS, counted when the sending starts: interrupted, and found again days later (the
// Oficina closed in the middle), it does not go out by itself. Waiting in line with the Oficina open (`abertaEm`, before the click) does not count. A schedule is not judged by this, but by its hour (`passouDaHora`).
const PERMITEM = ['aprovado pra publicar', 'tentar de novo', 'tentar de novo numa rede'];
function foiInterrompido({ publicacao, historico }, comecou, abertaEm) {
  const clique = historico.findLast(h => PERMITEM.includes(h.nota))?.em ?? 0;
  return (!publicacao.pedido?.quando || !!publicacao.publicarAgora) && clique < abertaEm && comecou - clique > ATRASO_MAXIMO_MS;
}

const ESPERE = 'O envio anterior ficou sem resposta. Espere uns 3 minutos antes de tentar de novo, pra não sair duas vezes.';
const PERTO_MS = 15 * 60_000; // the clock may take a lap to find a late one: with less than this ahead, it goes out first

// Returns the new `publicacao` record; the orchestrator hands it to the ficha as `concluiu { publicacao }`.
export async function rodarPublicacao({ pastaVideo, ficha, carrosseis, config, signal, deps = {}, agora = null, abertaEm = Infinity }) {
  const antiga = ficha.publicacao, comecou = agora ?? Date.now();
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
  conferirLimites(legendaDoPost(ficha.postagem), contas);

  const n = (antiga.tentativas || 0) + 1;
  const externalId = `${ficha.id}:${n}`;
  const relogio = () => agora ?? Date.now();
  const { posts, tirou } = await dosEnviosAnteriores({ cliente, externalId, ficha, conferir: () => conferirMidia({ ficha, pastaVideo, carrosseis }), signal, agora: relogio });
  let redes, pedidoDeAgora = antiga.pedido;
  // Nothing is alive over there by now (what was in the way is gone), so `false`. A network of a post that is out in others has no approval to go back to.
  const parar = (porque, volte) => { throw comResposta(new Error(`${porque} ${podeVoltarPraAprovacao(antiga) ? volte : 'Se tentar de novo, vai publicar agora.'}`), false); };
  const conferirHora = () => { if (passouDaHora(antiga, agora ?? Date.now()) && !antiga.publicarAgora) parar(HORA_PASSOU, 'Volte pra aprovação e escolha outra.'); };

  if (posts.length) ({ redes, pedido: pedidoDeAgora } = await comOQueSaiu({ cliente, ficha, contas, posts, signal }));
  else try {
    if (foiInterrompido(ficha, comecou, abertaEm)) parar('Este envio foi interrompido.', 'Volte pra aprovação e aprove de novo.');
    conferirHora();
    // A creation that got no answer may still arrive. One that goes out at once cannot be deleted in time, nor this one, so they never go one after the other. Found and taken out just now, it is not coming.
    const perda = tirou ? null : ultimaPerda(ficha); if (perda && relogio() - perda.em < ASSENTA_MS && (perda.naHora || saiNaHora(antiga, relogio()))) throw comResposta(new Error(ESPERE), true);
    const mediaUrls = [];
    try { for (const arquivo of conferirMidia({ ficha, pastaVideo, carrosseis })) mediaUrls.push(await cliente.subir(arquivo, signal)); }
    catch (e) { throw comResposta(e, false); }
    // The clock is read again after the upload (it can take minutes); `agora` is only for tests.
    conferirHora(); const quando = saiNaHora(antiga, agora ?? Date.now()) ? null : antiga.pedido.quando;
    try { const { id } = await cliente.criarPost(montarCorpo({ ficha, contas, mediaUrls, quando, externalId }), signal); if (!id) throw new Error('O Post for Me não confirmou o envio. Tente de novo.'); redes = contas.map(c => ({ ...c, postId: id })); }
    catch (e) { if (foiRecusado(e)) throw comResposta(e, false); throw Object.assign(comResposta(e, true), { perdido: { naHora: !quando || Date.parse(quando) - relogio() < PERTO_MS, chave: cliente.impressao } }); }
  } catch (e) { throw Object.assign(e, { achou: tirou }); }

  const novas = { ...antiga.contas };
  for (const { id, plataforma, usuario, postId } of redes) novas[id] = { ...(antiga.contas?.[id] || { plataforma, usuario, idNaRede: null, link: null }), status: postId ? 'esperando' : 'falhou', postId, erro: postId ? null : SEM_ESTA_REDE };
  return { ...antiga, chave: cliente.impressao, pedido: pedidoDeAgora, tentativas: n, postIds: [...new Set([...(antiga.postIds || []), ...redes.map(r => r.postId).filter(Boolean)])], contas: novas, pendentes: [], erro: null };
}
