// The `publicando` stage: build the post body and send it to the service the post was approved for (`publicacao.servico`), Post for Me or Zernio.
// Never posts twice: every send carries external_id "<ficha>:<n>", and before creating anything the runner asks
// the service whether that id already exists (the Oficina may have closed after creating and before saving).
// One left by an approval before this one (the answer was lost, and the owner went back) is deleted first, if it is still scheduled. What may be in the
// other service was settled before the approval (`conferirOutroServico`, lib/envios.mjs).
// `n` is previous tentativas + 1 and is only saved when the send finishes, so a "Tentar de novo" repeats the same id.
import fs from 'node:fs';
import path from 'node:path';
import { mesmaData } from './postforme.mjs';
import { montarCorpoZernio } from './zernio.mjs';
import { clienteDe } from './servicos.mjs';
import { medirVideo } from './video.mjs';
import { conferirLimites, legendaDoPost, TAMANHO_TITULO, tituloDoPost } from './redes.mjs';
import { daMesmaConta } from './remarcar.mjs';
import { ASSENTA_MS, ATRASO_MAXIMO_MS, ehCarrossel, HORA_PASSOU, MARGEM_CANCELAR_MS, nomeDoServico, passouDaHora, podeVoltarPraAprovacao, saiNaHora, servicoDe, soParadas, ultimaPerda } from './ficha.mjs';

export { conferirLimites, legendaDoPost, LIMITES_LEGENDA, NOMES_REDE, tituloDoPost } from './redes.mjs';

const TITULO_DE_FOTO = 90; // TikTok takes a shorter title when the post is made of pictures
const SEM_CONTAS = 'Não tem nenhuma rede esperando pra publicar.';
const SEM_SERVICO = { postForMe: 'Conecte o Post for Me pra publicar daqui (chefe → Conexões).', zernio: 'Entre no Zernio pra publicar daqui (chefe → Conexões).' };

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

// Every post with this name that still exists in the service.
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
  const { nome } = ficha.envioAnterior || {}; if (nome && nome !== externalId && servicoDe(ficha.envioAnterior) === servicoDe(cliente)) await tirar({ cliente, saem: (await comEsteNome({ cliente, nome, signal })).filter(p => p.status === 'scheduled'), conferir, signal, agora });
  const posts = await comEsteNome({ cliente, nome: externalId, signal });
  const agendados = posts.filter(p => p.status === 'scheduled'), sairam = posts.filter(p => p.status !== 'scheduled');
  // It cannot be taken out anymore, and it goes out at the very hour that was asked for: it is the one. (One whose networks are all held still can.)
  const daHora = p => !soParadas(p) && mesmaData(Date.parse(p.scheduled_at ?? ''), Date.parse(ficha.publicacao.pedido?.quando ?? '')) && Date.parse(p.scheduled_at) - agora() <= MARGEM_CANCELAR_MS;
  const ficam = sairam.length ? sairam : agendados.filter(p => !ficha.envioAnterior || daHora(p)).slice(0, 1);
  const tirou = await tirar({ cliente, saem: agendados.filter(p => !ficam.includes(p)), conferir: ficam.length ? () => {} : conferir, signal, agora });
  return { posts: ficam, tirou };
}
// → true when there was something to take out, and it is gone.
async function tirar({ cliente, saem, conferir, signal, agora }) {
  if (!saem.length) return false;
  // Too close to its time, being deleted does not mean that it did not go out (the same margin of cancelling). With every network held nothing is going out.
  if (saem.some(p => !soParadas(p) && Date.parse(p.scheduled_at ?? '') - agora() <= MARGEM_CANCELAR_MS)) throw comResposta(new Error(`O envio anterior deste post está saindo agora no ${nomeDoServico(cliente)}. Espere uns minutos e tente de novo.`), true);
  try { conferir(); } catch (e) { throw comResposta(e, true); } // what is going to take its place exists
  for (const { id } of saem) {
    try { await cliente.cancelar(id, signal); }
    catch (e) {
      if (e.status === 404) continue;
      if (signal?.aborted || ['CHAVE', 'COBRANCA'].includes(e.code)) throw comResposta(e, true);
      throw comResposta(new Error(`Não consegui apagar o envio anterior deste post no ${nomeDoServico(cliente)}, então não mandei outro, pra ele não sair duas vezes. Tente de novo daqui a pouco.`), true);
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
const PERMITEM = ['aprovado pra publicar', 'tentar de novo', 'tentar de novo numa rede'], cliqueDe = ({ historico }) => historico.findLast(h => PERMITEM.includes(h.nota))?.em ?? 0;
function foiInterrompido(ficha, comecou, abertaEm) {
  const { publicacao } = ficha, clique = cliqueDe(ficha);
  return (!publicacao.pedido?.quando || !!publicacao.publicarAgora) && clique < abertaEm && comecou - clique > ATRASO_MAXIMO_MS;
}

const ESPERE = 'O envio anterior ficou sem resposta. Espere uns 3 minutos antes de tentar de novo, pra não sair duas vezes.';

// Returns the new `publicacao` record; the orchestrator hands it to the ficha as `concluiu { publicacao }`. `aoCriar({ chave, servico })`
// writes on the ficha that a creation is leaving, and only after that it leaves.
// Without an answer she is left wondering if it went: it says so when it is known that it did not (nothing left, now or before), and when it is not. Then the next try has to
// wait (ASSENTA_MS), and that is said now, not after she clicks.
export async function rodarPublicacao(tudo) {
  try { return await enviar(tudo); } catch (e) {
    const { ficha } = tudo, nome = nomeDoServico(ficha.publicacao), semRede = e?.code === 'SEM_CONEXAO', naoFoi = e?.semResposta === false || (!e?.perdido && ficha.publicacao?.criando === null && !ultimaPerda(ficha) && !ficha.envioAnterior?.semResposta);
    if (semRede && naoFoi) e.message = `Não consegui falar com o ${nome}, e o post não foi. Confira a internet e tente de novo.`;
    else if (e?.code === 'INCERTO') e.message = e.message.replace(/Tente de novo daqui a pouco\.$/, 'Espere uns 3 minutos e clique em Tentar de novo.');
    else if (semRede || (e?.perdido && ficha.publicacao)) e.message = `${semRede ? 'Não consegui falar com o' : 'Faltou a resposta do'} ${nome}, e ainda não dá pra saber se o post foi. Espere uns 3 minutos${semRede ? ', confira a internet' : ''} e clique em Tentar de novo: antes de mandar outro, a Oficina procura ele por lá.`;
    throw e;
  }
}
async function enviar({ pastaVideo, ficha, carrosseis, config, signal, deps = {}, agora = null, abertaEm = Infinity, aoCriar = () => {} }) {
  const antiga = ficha.publicacao, comecou = agora ?? Date.now();
  if (!antiga) throw new Error('Faltou o registro da publicação. Aprove o post de novo.');
  // The networks of this post belong to the service it was approved for, whichever one is on now.
  const servico = servicoDe(antiga), cliente = deps.cliente ?? clienteDe(config.dados, servico), carrossel = ehCarrossel(ficha);
  // Closed in the middle of this very send by a version that did not write when a creation leaves (`criando`): it may have been created. Whoever cannot look for it does
  // not know (`semSaber`). `eraDe`: the account it was approved for or, once something was sent, the one it was sent from.
  const clique = cliqueDe(ficha), semMarca = antiga.criando === undefined && clique < abertaEm, eraDe = antiga.perdido?.chave ?? antiga.chave, deOnde = { chave: eraDe ?? cliente?.impressao, ...(antiga.servico && { servico }) };
  const semSaber = e => Object.assign(comResposta(e, true), semMarca && !antiga.perdido && { perdido: { em: clique, ...deOnde } }), duvida = e => (semMarca ? semSaber(e) : e);
  if (!cliente) throw duvida(new Error(SEM_SERVICO[servico]));

  const pendentes = new Set(antiga.pendentes || []);
  const contas = (antiga.pedido?.contas || []).filter(c => pendentes.has(c.id));
  if (!contas.length) throw new Error(SEM_CONTAS);
  // She signed in to another account since then. It knows nothing of these networks, nor of what may have been sent: not finding it there says nothing.
  if (eraDe && eraDe !== cliente.impressao && !(await daMesmaConta({ cliente, contas: contas.map(c => c.id), signal }).catch(e => { throw duvida(e); }))) throw duvida(new Error(`Este post foi aprovado por outra conta do ${nomeDoServico(cliente)}. ${podeVoltarPraAprovacao(antiga) ? 'Volte pra aprovação e escolha onde postar por esta, ou entre naquela de novo.' : 'Entre naquela de novo e tente outra vez.'}`));
  conferirLimites(legendaDoPost(ficha.postagem), contas, { servico, carrossel });

  const n = (antiga.tentativas || 0) + 1;
  const externalId = `${ficha.id}:${n}`;
  const relogio = () => agora ?? Date.now();
  const { posts, tirou } = await dosEnviosAnteriores({ cliente, externalId, ficha, conferir: () => conferirMidia({ ficha, pastaVideo, carrosseis }), signal, agora: relogio }).catch(e => { throw duvida(e); });
  let redes, pedidoDeAgora = antiga.pedido;
  // Nothing is alive over there by now (what was in the way is gone), so `false`. A network of a post that is out in others has no approval to go back to.
  const parar = (porque, volte) => { throw comResposta(new Error(`${porque} ${podeVoltarPraAprovacao(antiga) ? volte : 'Se tentar de novo, vai publicar agora.'}`), false); };
  const conferirHora = () => { if (passouDaHora(antiga, agora ?? Date.now()) && !antiga.publicarAgora) parar(HORA_PASSOU, 'Volte pra aprovação e escolha outra.'); };

  if (posts.length) ({ redes, pedido: pedidoDeAgora } = await comOQueSaiu({ cliente, ficha, contas, posts, signal }));
  else try {
    if (foiInterrompido(ficha, comecou, abertaEm)) parar('Este envio foi interrompido.', 'Volte pra aprovação e aprove de novo.');
    conferirHora();
    // A creation that got no answer may still arrive, and there is no second one until it had its time: scheduled for days ahead too, because the clock only takes a late one
    // out with the Oficina open. Found and taken out just now, it is not coming.
    const perda = tirou ? null : ultimaPerda(ficha); if (perda && relogio() - perda.em < ASSENTA_MS) throw comResposta(new Error(ESPERE), true);
    const mediaUrls = []; let segundos;
    try {
      const arquivos = conferirMidia({ ficha, pastaVideo, carrosseis });
      // Zernio has to be told that a video is a Reel, and a Reel of Facebook is short: without knowing how long this one is, it goes to the feed.
      if (servico === 'zernio' && !carrossel && contas.some(c => c.plataforma === 'facebook')) segundos = await (deps.medir ?? medirVideo)(arquivos[0], { signal }).then(m => m.duracao, () => undefined);
      for (const arquivo of arquivos) mediaUrls.push(await cliente.subir(arquivo, signal));
    } catch (e) { throw comResposta(e, false); }
    // The clock is read again after the upload (it can take minutes); `agora` is only for tests.
    conferirHora(); const quando = saiNaHora(antiga, agora ?? Date.now()) ? null : antiga.pedido.quando;
    const saida = { chave: cliente.impressao, ...(antiga.servico && { servico }) };
    try { aoCriar(saida); } catch (e) { throw comResposta(e, false); }
    try { const { id } = await cliente.criarPost(servico === 'zernio' ? montarCorpoZernio({ ficha, contas, mediaUrls, quando, externalId, segundos }) : montarCorpo({ ficha, contas, mediaUrls, quando, externalId }), signal); if (!id) throw new Error(`O ${nomeDoServico(cliente)} não confirmou o envio. Tente de novo.`); redes = contas.map(c => ({ ...c, postId: id })); }
    catch (e) { if (foiRecusado(e)) throw comResposta(e, false); throw Object.assign(comResposta(e, true), { perdido: saida }); }
  } catch (e) { throw Object.assign(e, { achou: tirou }); }

  const novas = { ...antiga.contas };
  for (const { id, plataforma, usuario, postId } of redes) novas[id] = { ...(antiga.contas?.[id] || { plataforma, usuario, idNaRede: null, link: null }), status: postId ? 'esperando' : 'falhou', postId, erro: postId ? null : SEM_ESTA_REDE };
  return { ...antiga, chave: cliente.impressao, pedido: pedidoDeAgora, tentativas: n, postIds: [...new Set([...(antiga.postIds || []), ...redes.map(r => r.postId).filter(Boolean)])], contas: novas, pendentes: [], erro: null };
}
