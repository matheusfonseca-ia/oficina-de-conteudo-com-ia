// The ficha: one video's (or carousel's) journey through the five rooms. Pure — no node:* imports,
// because the page (src/) bundles it too.
import { comOpcoes, escolhidaDaPostagem, juntarOpcoes, opcoesDaPostagem } from './postagem.mjs';
import { motivoDaRede } from './carrossel.mjs';
import { QUANTOS_ANGULOS, roteirosDe } from './angulos.mjs';
import { comAngulo } from './comeco.mjs';
import { diaLocal } from './dia.mjs';
import { NOMES_REDE } from './redes.mjs';

export const ETAPAS = {
  'pesquisa':            { sala: 'pesquisa', tipo: 'trabalho', texto: 'Buscando referências' },
  'escolha-referencia':  { sala: 'pesquisa', tipo: 'espera',   texto: 'Escolha uma referência' },
  'roteiro':             { sala: 'roteiro',  tipo: 'trabalho', texto: 'Escrevendo o roteiro' },
  'aprovacao-roteiro':   { sala: 'roteiro',  tipo: 'espera',   texto: 'Aprove o roteiro' },
  'aguardando-gravacao': { sala: 'gravacao', tipo: 'espera',   texto: 'Esperando você gravar' },
  'bruto-recebido':      { sala: 'edicao',   tipo: 'trabalho', texto: 'Preparando a edição' },
  'escolhas-edicao':     { sala: 'edicao',   tipo: 'espera',   texto: 'Escolha formato e estilo' },
  'editando':            { sala: 'edicao',   tipo: 'trabalho', texto: 'Editando o vídeo' },
  'aprovacao-video':     { sala: 'edicao',   tipo: 'espera',   texto: 'Assista e aprove' },
  'esperando-estilo':    { sala: 'edicao',   tipo: 'espera',   texto: 'Crie o seu estilo de carrossel' },
  'montando-carrossel':  { sala: 'edicao',   tipo: 'trabalho', texto: 'Montando os slides' },
  'exportando':          { sala: 'edicao',   tipo: 'trabalho', texto: 'Exportando o MP4' },
  'postagem':            { sala: 'postagem', tipo: 'trabalho', texto: 'Escrevendo a legenda' },
  'aprovacao-pacote':    { sala: 'postagem', tipo: 'espera',   texto: 'Aprove o post' },
  'pronto-pra-postar':   { sala: 'postagem', tipo: 'espera',   texto: 'Pronto pra postar' },
  'publicando':          { sala: 'postagem', tipo: 'trabalho', texto: 'Enviando pro Zernio' },
  'agendado':            { sala: 'postagem', tipo: 'espera',   texto: 'Agendado no Zernio' },
  'aguardando-numeros':  { sala: 'analise',  tipo: 'espera',   texto: 'Esperando os números' },
  'analise':            { sala: 'analise',  tipo: 'trabalho', texto: 'Lendo os números' },
  'concluido':           { sala: 'fim',      tipo: 'fim',      texto: 'Concluído' },
  // Outside SEQUENCIA: only the owner's "Cancelar a edição" leads here, and `canceladoDe` says where to come back to.
  'cancelado':           { sala: 'fim',      tipo: 'fim',      texto: 'Edição cancelada' },
};
export const SEQUENCIA = ['pesquisa', 'escolha-referencia', 'roteiro', 'aprovacao-roteiro', 'aguardando-gravacao',
  'bruto-recebido', 'escolhas-edicao', 'editando', 'aprovacao-video', 'exportando', 'postagem',
  'aprovacao-pacote', 'pronto-pra-postar', 'publicando', 'agendado', 'aguardando-numeros', 'analise', 'concluido'];
// A carousel goes through the same rooms with its own steps, and stops only once, at the end.
export const SEQUENCIA_CARROSSEL = ['roteiro', 'esperando-estilo', 'montando-carrossel', 'postagem', 'aprovacao-pacote', 'pronto-pra-postar',
  'publicando', 'agendado', 'aguardando-numeros', 'analise', 'concluido'];
export const ehCarrossel = f => f?.tipo === 'carrossel'; // without the field it is a video
export const sequenciaDe = f => (ehCarrossel(f) ? SEQUENCIA_CARROSSEL : SEQUENCIA);
// Etapas que só se alcançam por evento (publicar, relógio): proxima() nunca entra nelas.
export const ETAPAS_POR_EVENTO = ['publicando', 'agendado', 'aguardando-numeros', 'analise'];
export const SALAS_PULAVEIS = ['pesquisa', 'roteiro', 'postagem', 'analise'];
// Quem já gravou não passa por Pesquisa nem Roteiro.
export const SALAS_ANTES_DA_GRAVACAO = ['pesquisa', 'roteiro'];

// From here on there is an edited video to look at (and an editing style worth keeping).
export const jaEditado = f => !ehCarrossel(f) && SEQUENCIA.indexOf(f.etapa) >= SEQUENCIA.indexOf('aprovacao-video');

// In Prontos: exported, or with the MP4 there (`exportadoEm`) while a newer version is made.
export const videoPronto = (f, exportadoEm) => !ehCarrossel(f) && (!!exportadoEm || SEQUENCIA.indexOf(f.etapa) > SEQUENCIA.indexOf('exportando'));
// Why this one cannot become a carousel now, or null. While it is exported, the MP4 is there before what is said in it.
export function porQueNaoVira(f, exportadoEm) {
  if (ehCarrossel(f)) return 'Isso já é um carrossel. Escolha um vídeo pronto.';
  if (f.etapa === 'exportando') return 'Espere a exportação deste vídeo terminar.';
  return videoPronto(f, exportadoEm) ? null : 'Este vídeo ainda não foi exportado.';
}

// The recording of her computer that went to the wrong script: until the style is chosen nothing was edited, and the script goes back to wait for the right one.
export const podeTirarGravacao = f => !!f.brutoNoComputador && ['bruto-recebido', 'escolhas-edicao'].includes(f.etapa) && f.historico.some(h => h.etapa === 'aguardando-gravacao');

// "Editar de novo", for a video that already has an edit. Two ways, each with the reason when it is not possible now:
// `ajuste` goes on from the same project (one change); `refazer` goes back to the recording, to choose another format or style.
export function comoEditarDeNovo(f) {
  const semEdicao = 'Este vídeo ainda não foi editado.', trabalhando = 'Espere a sala terminar o que está fazendo neste vídeo.';
  if (!jaEditado(f)) return { ajuste: semEdicao, refazer: semEdicao };
  if (f.semProjeto) return { ajuste: 'A edição deste vídeo continuou na versão mais nova. Peça a mudança por lá.', refazer: null };
  if (f.etapa === 'aprovacao-video') return { ajuste: 'Este vídeo ainda está esperando você aprovar: peça a mudança por lá.', refazer: null };
  if (f.etapa === 'exportando') return { ajuste: trabalhando, refazer: trabalhando };
  if (f.etapa === 'agendado') return { ajuste: 'Este post está agendado. Cancele o agendamento ou espere ele sair.', refazer: null };
  if (aindaMarcado(f)) return { ajuste: f.nota, refazer: null };
  return { ajuste: ['publicando', 'analise'].includes(f.etapa) || (f.etapa === 'postagem' && !f.erro) ? trabalhando : null, refazer: null };
}
const VERSAO = / \(versão (\d+)\)$/;
// "Meu vídeo" → "Meu vídeo (versão 2)", looking at the names already in use.
export function nomeDaVersao(tema, usados = []) {
  const base = String(tema || 'Vídeo').replace(VERSAO, ''), das = usados.filter(t => String(t || '').replace(VERSAO, '') === base).map(t => Number(VERSAO.exec(t)?.[1] || 1));
  return `${base} (versão ${Math.max(1, ...das) + 1})`;
}
// One change on a finished video: what exists is put away as a video of its own (`guardada`: same post, same numbers) and this
// one goes back to the Edição with the request. The captions come along, so nobody has to choose them again.
export function separarVersao(f, { idDaGuardada, tema, texto, agora = Date.now() }) {
  const pedido = String(texto || '').trim(), motivo = comoEditarDeNovo(f).ajuste;
  if (motivo) throw new Error(motivo);
  if (!pedido) throw new Error('Escreva o que mudar.');
  const guardada = structuredClone(f), nova = structuredClone(f);
  delete guardada.ideiaId; delete guardada.irmaoDe; delete guardada.irmaoNumero; delete guardada.refazerOpcao;
  delete nova.refazerOpcao;
  // A send that was lost. It went out: that is of the version put away, and this one starts clean. Nobody knows yet: it goes on being looked for by its old
  // name. In both cases this version gets a name of its own at the service, or the old post would pass for it and it would never be sent.
  const perdido = f.envioAnterior, outroNome = !!perdido && !perdido.nome && !!(perdido.saiu || perdido.semResposta);
  if (perdido?.saiu) { guardada.envioAnterior = { semResposta: false, saiu: perdido.saiu, ...deOnde({ ...(perdido.registro ?? perdido), chave: null }) }; delete nova.envioAnterior; } else delete guardada.envioAnterior;
  if (outroNome && !perdido.saiu) nova.envioAnterior.nome = proximoExterno(f);
  delete guardada.tardios;
  delete guardada.antesDePostado; delete nova.antesDePostado; delete nova.nota;
  // semProjeto: the recording and the project stayed in the folder of `versaoDe`.
  // Published and still waiting for the numbers: the Análise goes on reading them there.
  // The day planned goes with the one that still has to go out.
  Object.assign(guardada, { id: idDaGuardada, versaoDe: f.id, semProjeto: true, revisao: null, erro: null, dataPlanejada: null, etapa: f.etapa === 'aguardando-numeros' ? f.etapa : 'concluido', atualizadaEm: agora });
  guardada.edicao = { sessao: null };
  guardada.historico.push({ em: agora, etapa: guardada.etapa, nota: 'versão guardada' });
  Object.assign(nova, { tema, etapa: 'editando', revisao: pedido, erro: null, analise: null, publicacao: null, atualizadaEm: agora,
    // Never reuses the external_id of the post that already exists (see publicar).
    tentativasPublicacao: (f.publicacao?.tentativas ?? f.tentativasPublicacao ?? 0) + (outroNome ? 1 : 0) });
  nova.historico.push({ em: agora, etapa: 'editando', nota: 'editar de novo' });
  return { guardada, nova };
}
// The same recording from the start, as a new video. The day planned comes along only from one that was not approved yet, which is cancelled in its
// favour (serve.mjs): any other still goes out on its own day.
export function fichaRefeita(f, { id, tema, agora = Date.now() }) {
  const nova = criarFicha({ id, porta: 'bruto', tema, bruto: f.bruto, pular: f.pular, agora, dataPlanejada: f.etapa === 'aprovacao-video' ? f.dataPlanejada : null, noComputador: f.brutoNoComputador && { ...f.brutoNoComputador, de: f.semProjeto ? f.versaoDe : f.id } });
  return Object.assign(nova, { versaoDe: f.id, roteiro: f.roteiro ?? null, angulo: f.angulo ?? null, roteiros: f.roteiros ?? [], referencia: f.referencia ?? null, postagem: structuredClone(f.postagem ?? null) });
}
// The suggested time of a caption that came from an older version: same weekday and hour, from now on.
const daquiPraFrente = (iso, agora) => { let t = Date.parse(iso); if (!Number.isFinite(t)) return iso; while (t <= agora) t += 7 * 86_400_000; return new Date(t).toISOString(); };

export const salaDaEtapa = etapa => ETAPAS[etapa]?.sala || 'fim';

// Fichas written before 0.6.0, when there was a Capa room between the Edição and the Postagem: a video parked there goes on
// to the Postagem (or straight back to the post approval, if it was only redoing the cover). Read-time only: the next save keeps it.
export function atualizarFicha(f) {
  if (f?.etapa !== 'capa') return f;
  const etapa = f.capa?.refazendo ? 'aprovacao-pacote' : proxima('exportando', f.pular || []);
  return { ...f, etapa, revisao: null, erro: null, historico: [...(f.historico || []), { em: f.atualizadaEm, etapa, nota: 'sala de capa removida' }] };
}
export const emTrabalho = f => ETAPAS[f.etapa]?.tipo === 'trabalho' && !f.erro;

// ---- where a send went ----
// Every record that has the `chave` of a send (the fingerprint of its account) also says `servico: 'zernio'`: `publicacao`, `perdido`, `envioAnterior`, `tardios` and
// `registro`. One without it was not sent from here to Zernio (lib/servico-antigo.mjs), and then nobody asks Zernio about it: "it is not there" would be read as "it did
// not go out". `por` ({ nome, site }) says who has it.
// One of the service of before that could not be marked when the Oficina opened: nothing is sent, nor approved, until it is.
export const NAO_ATUALIZOU = 'A Oficina não conseguiu atualizar este post pra versão nova. Feche a Oficina, abra de novo e tente outra vez.';
export const SERVICO = 'zernio', doZernio = x => x?.servico === SERVICO;
export const nomeDoServico = x => x?.por?.nome ?? 'Zernio';
export const siteDoServico = x => x?.por?.site ?? 'zernio.com';
const deOnde = ({ chave, servico, por }) => ({ ...(chave && { chave }), ...(servico && { servico }), ...(por && { por }) });
// In Prontos without anybody here knowing what became of it: it was still on its way in what the Oficina does not use anymore. `nota` says so.
export const semAcompanhar = f => f.etapa === 'concluido' && !!f.nota && Object.values(f.publicacao?.contas || {}).some(c => ['esperando', 'enviando'].includes(c.status));
// Its hour is still to come over there. `publicacao.talvez`: maybe, nobody knows if it is scheduled.
export const aindaMarcado = (f, agora = Date.now()) => semAcompanhar(f) && falta(f.publicacao, agora) > 0;
const semMaisNumeros = x => `A Oficina não lê mais os números deste post, porque ele saiu pelo ${nomeDoServico(x)}.`;
// Whether a send (`x`: any of those records) went by the account of `aqui`: { chave, contas, visiveis }, with its fingerprint, the networks ticked now and, when it had
// to be asked, every network it has. The networks of the same account are the same. Without the `chave` of one of them nothing can be compared: every creation without
// an answer has it.
const idsDe = contas => (Array.isArray(contas) ? contas.map(c => c.id ?? c) : Object.keys(contas || {}));
export function mesmoLugar(x, { chave, contas, visiveis = [] }) {
  if (!doZernio(x)) return false; const dele = idsDe(x.contas), daqui = [...idsDe(contas), ...visiveis];
  return !chave || !x.chave || x.chave === chave || dele.some(id => daqui.includes(id));
}
// The sends without an answer that went by another account, or not by Zernio: a new one, sent from `aqui`, would not find them, and it would go out twice. One that is known to be out (`saiu`) has its own question. `semNoticia`: only the ones she was not asked about, because she may want another all the same (`arriscou`).
export const perdidosFora = (f, aqui) => [...(f.envioAnterior?.semResposta ? [f.envioAnterior] : []), ...(f.tardios || [])].filter(x => !x.saiu && !mesmoLugar(x, aqui));
// Which send it is, as it goes to the page with the question and comes back with her yes (`aqui.sabe`): a yes is never of another one.
export const marcaDoEnvio = x => [nomeDoServico(x), x.nome ?? '', x.em].join(' ');
export const semNoticia = (f, aqui) => perdidosFora(f, aqui).filter(x => !x.arriscou && !aqui.sabe?.includes(marcaDoEnvio(x)));
// Every network of a post is held: nothing of it is going out, even with its hour gone, and it goes when they are connected again.
export const soParadas = post => !!post.parada?.length && post.social_accounts.every(c => post.parada.some(p => p.id === (c.id ?? c)));

// A failed send can go back to the post approval only if nothing was created at the service yet: approving again
// rebuilds `publicacao` from scratch, so a live post (or one already out) would be forgotten and posted twice.
// Read by `aplicar` and by the page.
export function podeVoltarPraAprovacao(publicacao) {
  if (publicacao?.postIds?.length) return false;
  return !Object.values(publicacao?.contas || {}).some(c => c.postId || c.status === 'publicado'); // one posted by hand goes along to the next approval
}

// A schedule can only be cancelled while its time is more than this away: a "Publicar agora", or a time that
// has come, is already on its way to the networks. Read by the cancel route and by the page.
export const MARGEM_CANCELAR_MS = 2 * 60_000;
// Zernio sends the video to YouTube up to 15 minutes early, and from then on nobody stops it: that, plus the time of a request and of a clock that is a bit off.
export const MARGEM_YOUTUBE_MS = 20 * 60_000;
export const NO_YOUTUBE = 'O YouTube recebe o vídeo uns minutos antes e publica sozinho na hora marcada, então não dá mais pra cancelar nem mudar a data por aqui. Se precisar, mexa nele direto no YouTube.';
const falta = (publicacao, agora) => Date.parse(publicacao?.pedido?.quando ?? '') - agora;
const subiuPraOYoutube = publicacao => !!publicacao && Object.values(publicacao.contas || {}).some(c => c.plataforma === 'youtube' && c.status === 'esperando');
export const podeCancelar = (publicacao, agora = Date.now()) => falta(publicacao, agora) > (subiuPraOYoutube(publicacao) ? MARGEM_YOUTUBE_MS : MARGEM_CANCELAR_MS);
// Why not, when `podeCancelar` says no: it is YouTube that already has it, or null (it is going out).
export const jaNoYoutube = (publicacao, agora = Date.now()) => (subiuPraOYoutube(publicacao) && falta(publicacao, agora) > MARGEM_CANCELAR_MS ? NO_YOUTUBE : null);

// The hour of a schedule, when the send gets to it. Closer than FOLGA_AGENDAR_MS, or up to ATRASO_MAXIMO_MS late (a slow upload), it goes out at once:
// Zernio gets no date in the past. Later than that (the Oficina opened again days later), nothing goes out without being asked again. Read by
// lib/publicar.mjs and by the page, which asks before.
export const ATRASO_MAXIMO_MS = 10 * 60_000;
const FOLGA_AGENDAR_MS = 60_000, horaPedida = publicacao => Date.parse(publicacao?.pedido?.quando ?? '');
export const saiNaHora = (publicacao, agora = Date.now()) => !(horaPedida(publicacao) - agora > FOLGA_AGENDAR_MS); // also without a date
export const passouDaHora = (publicacao, agora = Date.now()) => agora - horaPedida(publicacao) > ATRASO_MAXIMO_MS;
export const HORA_PASSOU = 'A hora marcada já passou.';

// ---- the day of each content ----
// `dataPlanejada` is only a plan, and nothing goes out because of it: a scheduled post has the date Zernio has in `publicacao.pedido.quando`.
export const jaSaiu = f => ['aguardando-numeros', 'analise', 'concluido'].includes(f.etapa);
// When a scheduled post was to go out: its date or, sent after it (or without one), when it was sent. null: nobody knows.
export function horaDoEnvio(f) {
  const quando = Date.parse(f.publicacao?.pedido?.quando ?? ''), h = Math.max(Number.isFinite(quando) ? quando : -Infinity, f.historico?.findLast(x => x.nota === 'enviado')?.em ?? -Infinity);
  return Number.isFinite(h) ? h : null;
}
// "Sem confirmação": an hour later Zernio still says nothing of some network. The student may know better (`ja-saiu`), or go back (serve.mjs, nao-saiu).
const SEM_CONFIRMACAO_MS = 60 * 60_000;
export const semConfirmacao = (f, agora = Date.now()) => f.etapa === 'agendado' && Object.values(f.publicacao?.contas || {}).some(c => c.status === 'esperando') && horaDoEnvio(f) !== null && agora - horaDoEnvio(f) > SEM_CONFIRMACAO_MS;
// This long after its hour with Zernio still holding it, she may go back all the same, knowing that it may go out later (serve.mjs, nao-saiu).
const PRESO_MS = 24 * 60 * 60_000;
export const presoDeVez = (f, agora = Date.now()) => semConfirmacao(f, agora) && agora - horaDoEnvio(f) > PRESO_MS;
// Later than that notice, from Prontos: said by hand, with nothing sent from here, she may still say that it did not go out.
export const podeDizerQueNaoPostou = f => f.etapa === 'concluido' && !f.publicacao && f.historico.at(-1)?.nota === 'postado';
// TikTok gets a draft (lib/publicar.mjs): "publicado" there is in the app, where she still has to publish it.
export const ehTikTok = c => ['tiktok', 'tiktok_business'].includes(c.plataforma);
export const podeDesfazerPostado = f => f.etapa === 'concluido' && !!f.antesDePostado && f.historico.at(-1)?.nota === 'postado';
// The last send of this content that was not written down is looked for by this name (lib/publicar.mjs, lib/envios.mjs).
export const proximoExterno = f => `${f.id}:${(f.publicacao?.tentativas ?? f.tentativasPublicacao ?? 0) + 1}`;
// What is said of a network whose post nobody will hear of anymore. `x`: the record of that send.
export const sumiu = x => `Esse agendamento não existe mais no ${nomeDoServico(x)}.`, outraConta = x => `Esse agendamento é de outra conta do ${nomeDoServico(x)}.`, guardado = x => `O ${nomeDoServico(x)} ainda guarda esse post, e não diz se ele saiu.`,
  semServico = x => `O ${nomeDoServico(x)} não está ligado aqui, então não dá pra saber se esse post saiu.`;
// A send that got no answer went out after all, and the content is still here to be posted: { em, redes }, or null. It counts as posted until she says which
// it is: `ja-saiu`, or `publicar-mesmo-assim` (`mesmoAssim`: the name of the send she knows about). `nome` and `registro.antes`: it was of the version
// before this one ("Editar de novo"), so this one did not go out. `registro`: what a post that went out has on the ficha, for `ja-saiu`.
const esperaPostar = f => ['aprovacao-pacote', 'pronto-pra-postar'].includes(f.etapa), destaVersao = e => !!e?.saiu && !e.nome && !e.registro?.antes, jaDisse = e => !!e.mesmoAssim && e.mesmoAssim === e.registro?.nome;
export const envioQueSaiu = f => (esperaPostar(f) && destaVersao(f.envioAnterior) && !jaDisse(f.envioAnterior) ? f.envioAnterior.saiu : null);
const vezDo = nome => Number(nome.split(':').at(-1));
// A creation without an answer may still arrive for this long: two minutes, plus the reading that comes between writing the hour down and sending.
export const ASSENTA_MS = 2 * 60_000 + 30_000;
// The last creation of this version that got no answer, while nobody knows what became of it → { em, ... } or null. One that went back to the approval
// is told from a mark without a creation by the account it left from (`chave`).
export function ultimaPerda(f) {
  const l = [f.publicacao?.perdido, f.envioAnterior?.chave && f.envioAnterior.semResposta && !f.envioAnterior.nome ? f.envioAnterior : null].filter(Boolean);
  return l.sort((a, b) => b.em - a.em)[0] ?? null;
}
const perda = (f, dela) => ({ ...dela, contas: f.publicacao.pendentes, ...(ultimaPerda(f) && { varias: true }) }); // another one before it may still arrive too
// Approved to post by hand: until "Já postei" it can still go back and change. A video that skipped the Postagem has no caption to approve.
export const podeVoltarEMudar = f => f.etapa === 'pronto-pra-postar' && (ehCarrossel(f) || (!!f.postagem && !f.pular.includes('postagem')));
// Why the date cannot change now, or null. Read by `aplicar`, by the route and by the page.
export function podeMudarData(f, agora = Date.now()) {
  if (semAcompanhar(f)) return f.nota;
  const saiu = 'Esse post já saiu.', saindo = 'Esse post já está sendo publicado.';
  if (jaSaiu(f)) return saiu;
  if (f.etapa === 'publicando') return saindo;
  if (envioQueSaiu(f)) return 'O envio anterior deste post já saiu.';
  if (f.etapa !== 'agendado') return null;
  if (Object.values(f.publicacao?.contas || {}).some(c => c.status === 'publicado')) return saiu;
  if (f.publicacao?.cancelando) return 'O cancelamento deste agendamento ainda está sendo conferido. Espere um pouco.';
  return podeCancelar(f.publicacao, agora) ? null : jaNoYoutube(f.publicacao, agora) ?? saindo;
}
// A date as the page sends it: a moment with its time zone (a bare day would be read as the one of London), from today on. null: no date.
// `desfazer`: the day it had before, which may be gone.
const MOMENTO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}\S*(?:Z|[+-]\d{2}:\d{2})$/;
export function lerData(em, agora = Date.now(), desfazer = false) {
  if (em === null) return null;
  const ms = typeof em === 'string' && MOMENTO.test(em) ? Date.parse(em) : NaN;
  if (!Number.isFinite(ms)) throw new Error('Escolha o dia e a hora.');
  if (!desfazer && diaLocal(new Date(ms)) < diaLocal(new Date(agora))) throw new Error('Escolha um dia de hoje em diante.');
  return new Date(ms).toISOString();
}

const TEXTOS_CARROSSEL = { 'roteiro': 'Escrevendo o texto dos slides', 'aprovacao-pacote': 'Veja os slides e aprove', 'cancelado': 'Carrossel recusado' };
// `esperandoComputador` and `modoDesligado` (its recording is on the computer, and the editing there was turned off here): set by the server, never saved.
const textoDoComputador = f => (!f.esperandoComputador ? null : f.modoDesligado ? 'Esperando a edição no seu computador ser ligada de novo' : 'Esperando o seu computador');
export const textoDaEtapa = f => textoDoComputador(f) || (ehCarrossel(f) && TEXTOS_CARROSSEL[f.etapa]) || (largado(f) ? 'Vídeo cancelado' : ETAPAS[f.etapa].texto);

// "Não quero mais este vídeo": from the Roteiro, whatever it is doing with it. `largado`: it is in Cancelados and never got to be edited.
const daSalaRoteiro = etapa => ['roteiro', 'gravacao'].includes(salaDaEtapa(etapa));
export const podeLargar = f => !ehCarrossel(f) && daSalaRoteiro(f.etapa);
export const largado = f => f.etapa === 'cancelado' && !ehCarrossel(f) && daSalaRoteiro(f.canceladoDe);

// What the room shows while waiting: the Análise wait says which reading comes next.
export function textoDaEspera(f, agora = Date.now()) {
  if (f.naFila) return 'Na fila: começa quando a sala terminar o trabalho de agora'; // set by the server, never saved
  if (f.etapa !== 'aguardando-numeros') return textoDaEtapa(f);
  return f.analise?.leituras?.some(l => l.marco === '48h') ? 'Esperando 7 dias' : 'Esperando 48 horas';
}

// From `etapa`, the next etapa whose room is not skipped. The 'gravacao' wait only exists
// on the ideia door; ETAPAS_POR_EVENTO (publicando…analise) are reached only by events.
function proxima(etapa, pular, sequencia = SEQUENCIA) {
  let i = sequencia.indexOf(etapa) + 1;
  while (i < sequencia.length && (pular.includes(salaDaEtapa(sequencia[i])) || ETAPAS_POR_EVENTO.includes(sequencia[i]))) i++;
  return sequencia[Math.min(i, sequencia.length - 1)];
}
function primeira(porta, pular) {
  if (porta === 'bruto') return 'bruto-recebido';
  return pular.includes('pesquisa') ? proxima('escolha-referencia', pular) : 'pesquisa';
}

// `noComputador`: the recording is on the student's computer, and never comes here (lib/computador.mjs): { id, nome, tamanho, duracao }, with the name it has there, and
// `de`, the video whose folder has it, when it already was in one. `bruto` is the name of the file in the folder of the video, as always. The field only exists on those.
export function criarFicha({ id, porta, tema = null, bruto = null, pular = [], agora = Date.now(), dataPlanejada = null, noComputador = null }) {
  if (!['ideia', 'bruto'].includes(porta)) throw new Error('Porta de entrada desconhecida');
  const pedidas = porta === 'bruto' ? [...pular, ...SALAS_ANTES_DA_GRAVACAO] : pular;
  const p = [...new Set(pedidas.filter(s => SALAS_PULAVEIS.includes(s)))];
  const etapa = primeira(porta, p);
  return { versao: 1, id, porta, tema, etapa, pular: p, bruto, ...(noComputador && { brutoNoComputador: noComputador }), revisao: null,
    dataPlanejada, pesquisa: null, referencia: null, roteiro: null, angulo: null, roteiros: [],
    edicao: { sessao: null }, postagem: null, publicacao: null, tentativasPublicacao: 0, analise: null, erro: null,
    criadaEm: agora, atualizadaEm: agora, historico: [{ em: agora, etapa, nota: 'criada' }] };
}

// The Postagem was skipped, but there is a day: the video waits for it, ready to be posted by hand, without a caption.
const esperaODia = f => !ehCarrossel(f) && !!f.dataPlanejada && f.pular.includes('postagem') && SEQUENCIA.indexOf(f.etapa) < SEQUENCIA.indexOf('pronto-pra-postar');
const seguinte = f => { const etapa = proxima(f.etapa, f.pular, sequenciaDe(f)); return etapa === 'concluido' && esperaODia(f) ? 'pronto-pra-postar' : etapa; };

// The slides live in the folder of the content (lib/carrosseis.mjs); `carrossel` here is only their summary. `videoId`: the finished video it came from.
export function criarCarrossel({ id, tema, ideiaId = null, videoId = null, referencia = null, pular = [], agora = Date.now(), dataPlanejada = null }) {
  return { versao: 1, tipo: 'carrossel', id, porta: 'carrossel', tema, etapa: 'roteiro', dataPlanejada, pular: pular.includes('analise') ? ['analise'] : [], revisao: null, referencia, ideiaId, videoId,
    carrossel: null, pedidoNosSlides: null, buscaDeImagem: null, trocaDeVisual: null, outraHistoria: null, edicao: { sessao: null }, postagem: null, publicacao: null, tentativasPublicacao: 0, analise: null, erro: null,
    criadaEm: agora, atualizadaEm: agora, historico: [{ em: agora, etapa: 'roteiro', nota: 'criado' }] };
}
// "Desfazer": on the final screen, or when the work it asked for stopped halfway.
// Stopped by an error before the approval. Some errors come back every time (a text longer than the AI reads), so there has to be a way out.
export const podeDescartar = f => ehCarrossel(f) && !!f.erro && ['roteiro', 'montando-carrossel', 'postagem'].includes(f.etapa);
export const podeDesfazer = f => ehCarrossel(f) && !!f.carrossel?.desfazer && (f.etapa === 'aprovacao-pacote' || podeDescartar(f));

// The bank's words for a reference → the ficha's (what the Roteiro reads).
export const referenciaDaIdeia = i => (i.referencia ? { ...i.referencia, porQueFuncionou: i.porQueDeuCerto || '', gancho: '' } : null);

// An approved idea of the bank (lib/pesquisador.mjs) becomes a video. The search is already done; how far the ficha
// starts depends on the script: none yet → the Roteiro writes it; written with the idea → the owner approves it;
// born from a model ("Gerar mais nesse estilo") → it was the script that got approved, so it only waits for the recording.
export function fichaDaIdeia({ id, ideia, pular = [], agora = Date.now(), dataPlanejada = null }) {
  const f = criarFicha({ id, porta: 'ideia', tema: ideia.titulo, pular: [...pular, 'pesquisa'], agora, dataPlanejada });
  f.pular = f.pular.filter(s => s !== 'pesquisa' || pular.includes('pesquisa')); // it was not skipped: it happened before
  Object.assign(f, { ideiaId: ideia.id, abertura: ideia.abertura || null, referencia: referenciaDaIdeia(ideia) });
  const roteiros = roteirosDe(ideia);
  if (roteiros.length && f.etapa === 'roteiro') {
    receberRoteiros(f, roteiros);
    // The other angles were already asked for (and are being paid for) with the idea: the video goes on writing them, as if asked there.
    if (ideia.trabalho === 'angulos') return Object.assign(f, { maisAngulos: true, angulosDe: 'aprovacao-roteiro', historico: [{ em: agora, etapa: 'roteiro', nota: 'mais ângulos' }] });
    f.etapa = ideia.origem === 'estilo' ? 'aguardando-gravacao' : 'aprovacao-roteiro';
    f.historico = [{ em: agora, etapa: 'roteiro', nota: 'roteiro escrito com a ideia' }, { em: agora, etapa: f.etapa, nota: 'criada' }];
  }
  return f;
}

// ---- the angles (lib/angulos.mjs) ----
// `roteiros` has every script of the video and `roteiro` the one to record, with its `angulo`. While there are several and nobody chose, `roteiro` is
// null. A ficha from before 0.10.0 only has `roteiro`; its angle, null, is also a name: undefined is who did not say which one.
const SEM_ESCOLHA = 'Escolha qual roteiro você vai gravar.';
const oRoteiro = (f, angulo) => {
  const lista = roteirosDe(f); if (angulo === undefined && lista.length > 1) throw new Error(SEM_ESCOLHA);
  const r = angulo === undefined ? lista[0] : lista.find(x => x.angulo === angulo); if (!r) throw new Error('Esse roteiro não existe mais.');
  return r;
};
const escolher = (f, { angulo, roteiro }) => Object.assign(f, { angulo, roteiro });
// What the room wrote. A script never changes place in the list, so the one already chosen is found again even with a new text or its angle found out.
function receberRoteiros(f, roteiros) {
  const antes = roteirosDe(f), i = f.roteiro && (antes.length > 1 || f.angulosDe === 'aguardando-gravacao') ? antes.findIndex(r => r.angulo === (f.angulo ?? null)) : -1;
  f.roteiros = roteiros; escolher(f, roteiros.length === 1 ? roteiros[0] : roteiros[i] ?? { angulo: null, roteiro: null });
}
const semPedidoDeRoteiro = f => { delete f.refazerAngulo; delete f.maisAngulos; delete f.angulosDe; };
const ANTES_DE_GRAVAR = SEQUENCIA.slice(0, SEQUENCIA.indexOf('aguardando-gravacao'));
const jaEscolheu = f => !!f.roteiro && !ANTES_DE_GRAVAR.includes(f.etapa);
// The scripts that were not chosen; none while there is still a choice to make.
export const outrosAngulos = f => (jaEscolheu(f) ? roteirosDe(f).filter(r => r.angulo !== (f.angulo ?? null)) : []);
// "Gravar também": another video with one of those, already approved. `irmaoNumero` is its place in the list, which never changes (the angle may be found out later).
export function fichaIrma(f, { id, angulo, pular = [], agora = Date.now() }) {
  if (!jaEscolheu(f)) throw new Error('Escolha primeiro qual roteiro você vai gravar neste vídeo.');
  if (angulo === (f.angulo ?? null)) throw new Error('Esse já é o roteiro deste vídeo.');
  const r = outrosAngulos(f).find(x => x.angulo === angulo); if (!r) throw new Error('Esse roteiro não existe mais.');
  const nova = criarFicha({ id, porta: 'ideia', tema: comAngulo(f.tema || 'Vídeo', angulo), pular, agora });
  return Object.assign(escolher(nova, r), { roteiros: [r], referencia: f.referencia ?? null, abertura: null, irmaoDe: f.id, irmaoNumero: roteirosDe(f).findIndex(x => x.angulo === angulo),
    etapa: 'aguardando-gravacao', historico: [{ em: agora, etapa: 'aguardando-gravacao', nota: 'gravar também' }] });
}

// The video already made with that script, by this one or by any version of it: a version has the same scripts in the same places, and `versaoDe` says
// which ficha, always there before, it came from.
export function acharIrmao(fichas, f, angulo) {
  const numero = roteirosDe(f).findIndex(r => r.angulo === angulo); if (numero < 0) return null;
  const por = new Map(fichas.map(x => [x.id, x])), primeira = id => { while (por.has(por.get(id)?.versaoDe)) id = por.get(id).versaoDe; return id; };
  return fichas.find(x => x.irmaoDe && x.etapa !== 'cancelado' && x.irmaoNumero === numero && primeira(x.irmaoDe) === primeira(f.id)) ?? null;
}

const ESPERA_APROVACAO = { 'aprovacao-roteiro': 'roteiro', 'aprovacao-video': 'editando', 'aprovacao-pacote': 'postagem' };
// Onde "Pedir ajuste" leva: as aprovações e, na escolha de referência, uma busca nova.
const REFAZER = { ...ESPERA_APROVACAO, 'escolha-referencia': 'pesquisa' };

// The caption list, checking that the post is still open and the caption exists (`recusada` false: and that it was not refused).
function legendas(f, i, recusada = null) {
  if (f.etapa !== 'aprovacao-pacote') throw new Error('Este post não está esperando aprovação.');
  const lista = opcoesDaPostagem(f.postagem);
  if (!Number.isInteger(i) || !lista[i]) throw new Error('Essa legenda não existe mais.');
  if (recusada === false && lista[i].recusada) throw new Error('Essa legenda foi recusada. Recupere ela primeiro.');
  return lista;
}
const marcar = (lista, i, recusada) => lista.map((o, k) => (k === i ? { ...o, recusada } : o));
function receberLegendas(f, { opcoes, ...resto }) {
  const r = juntarOpcoes(f.postagem, opcoes, f.refazerOpcao);
  // One caption rewritten: the suggested time is still the one of the whole post.
  const base = Number.isInteger(f.refazerOpcao) && f.postagem ? f.postagem : { ...f.postagem, ...resto };
  return comOpcoes(base, r.opcoes, r.escolhida);
}

const SO_DO_CARROSSEL = ['estilo-aprovado', 'virou-tweet', 'pedir-nos-slides', 'buscar-imagem', 'trocou-objetivo', 'trocou-visual', 'outra-historia', 'refazer-legendas', 'mudou-slides', 'desfez', 'recusou-carrossel'];
export function aplicar(ficha, ev, agora = Date.now()) {
  if (!ehCarrossel(ficha)) {
    if (SO_DO_CARROSSEL.includes(ev.tipo)) throw new Error('Isso só existe num carrossel.');
    return andar(ficha, ev, agora);
  }
  try { return andar(ficha, ev, agora); }
  catch (e) { throw new Error(e.message.replace(/(Est|Ess|est|ess)e vídeo/, '$1e carrossel')); } // the messages were written for videos
}
function andar(ficha, ev, agora) {
  const f = structuredClone(ficha);
  const naAprovacao = () => { if (f.etapa !== 'aprovacao-pacote') throw new Error('Este carrossel não está na tela de aprovação.'); };
  const ir = (etapa, nota) => { f.etapa = etapa; f.historico.push({ em: agora, etapa, nota }); };
  const meta = ETAPAS[f.etapa];
  // Back to the approval without having gone out: the date of the schedule stays as the plan.
  const ficaOPlano = () => { f.dataPlanejada = f.publicacao?.pedido?.quando ?? f.dataPlanejada ?? null; };
  // Em agendado: com todas as redes resolvidas (nenhuma esperando), a ficha segue.
  // `hora`: when it was posted, for the ones that only the student knows about.
  const resolverAgendado = (hora = agora) => {
    const contas = Object.values(f.publicacao.contas);
    if (contas.some(c => ['esperando', 'enviando'].includes(c.status))) return;
    delete f.publicacao.cancelando; delete f.publicacao.desistiu;
    if (contas.some(c => c.status === 'publicado')) {
      f.publicacao.publicadoEm = f.publicacao.publicadoEm || new Date(agora).toISOString();
      f.analise = f.analise || { proxima: null, leituras: [] }; f.dataPlanejada = null; // fulfilled: another version of this one has no day yet
      ir(f.pular.includes('analise') ? 'concluido' : 'aguardando-numeros', 'publicado');
    } else if (contas.every(c => c.status === 'manual')) {
      f.dataPlanejada = null; f.etapa = 'concluido'; f.historico.push({ em: hora, etapa: 'concluido', nota: 'postado' });
    } else {
      const falharam = contas.filter(c => c.status === 'falhou'), erros = falharam.map(c => c.erro).filter(Boolean), todas = oQue => falharam.every(c => c.erro === oQue(f.publicacao));
      f.publicacao.erro = todas(sumiu) ? `${sumiu(f.publicacao)} Escolha outra data.` : [outraConta, guardado, semServico].some(todas) ? `${erros[0]} Confira na rede antes de aprovar de novo.` : `O ${nomeDoServico(f.publicacao)} não conseguiu postar: ` + (erros.length ? erros.join('; ') : 'sem detalhe');
      ficaOPlano(); ir('aprovacao-pacote', 'publicação falhou');
    }
  };
  switch (ev.tipo) {
    case 'concluiu': {
      if (meta.tipo !== 'trabalho') throw new Error('Esta etapa não é de trabalho');
      const d = ev.dados || {};
      if (f.etapa === 'publicando') {
        if (!d.publicacao) throw new Error('Faltou o registro da publicação.');
        // Sent, after one without an answer: that one may still arrive, and the clock looks for it once more (lib/envios.mjs).
        const abertos = [f.publicacao.perdido, f.envioAnterior?.semResposta ? f.envioAnterior : null].filter(Boolean).map(({ nome = `${f.id}:${d.publicacao.tentativas}`, em, contas = [], arriscou, ...x }, i, l) => ({ nome, em, contas, ...deOnde(x), ...(arriscou && { arriscou }), ...(l[i].nome && { antes: true }) }));
        if (abertos.length) f.tardios = [...new Map([...(f.tardios || []), ...abertos.sort((a, b) => a.em - b.em)].map(x => [`${nomeDoServico(x)} ${x.nome} ${x.arriscou || x.outraConta ? x.chave : ''}`, x])).values()];
        const tarde = f.envioAnterior?.registro?.tardio && f.envioAnterior; // found out while this one was being sent
        f.publicacao = d.publicacao; f.erro = null; delete f.envioAnterior; if (tarde) f.envioAnterior = { semResposta: false, saiu: tarde.saiu, registro: tarde.registro }; for (const k of ['perdido', 'semResposta', 'publicarAgora', 'noutraConta', 'criando']) delete f.publicacao[k];
        ir('agendado', 'enviado');
        break;
      }
      if (f.etapa === 'analise') {
        f.analise = f.analise || { proxima: null, leituras: [] };
        f.erro = null;
        // The numbers are not there yet: another try in a while. `semNumerosDesde` says since when, because it does not wait forever (lib/runner-analise.mjs).
        if (d.tentarEm) Object.assign(f.analise, { semNumerosDesde: f.analise.semNumerosDesde ?? agora, tentarEm: d.tentarEm });
        if (d.adiar) { f.analise.proxima = null; ir('aguardando-numeros', 'leitura adiada'); break; }
        if (!d.leitura) throw new Error('Faltou a leitura dos números.');
        f.analise.leituras.push(d.leitura);
        f.analise.proxima = null; delete f.analise.semNumerosDesde; delete f.analise.tentarEm;
        ir(d.leitura.marco === '48h' && (!d.leitura.naoAchou || d.leitura.semNumeros) ? 'aguardando-numeros' : 'concluido', 'leitura ' + d.leitura.marco);
        break;
      }
      if (d.sessao) f.edicao.sessao = d.sessao;
      if (d.postagem) f.postagem = d.postagem.opcoes ? receberLegendas(f, d.postagem) : d.postagem;
      delete f.refazerOpcao;
      if (d.pesquisa) f.pesquisa = d.pesquisa;
      if (d.roteiros) receberRoteiros(f, d.roteiros);
      semPedidoDeRoteiro(f);
      if (d.carrossel) f.carrossel = d.carrossel;
      f.revisao = null; f.erro = null;
      if (ehCarrossel(f) && ['roteiro', 'montando-carrossel'].includes(f.etapa)) {
        if (!d.carrossel) throw new Error('Faltou o resumo dos slides.');
        if (f.etapa === 'roteiro') {
          const { outraHistoria } = f; f.trocaDeVisual = f.outraHistoria = null;
          if (d.semMudar) { ir('aprovacao-pacote', 'ficou como estava'); break; } // no other story: the carousel on the screen is still the one
          if (outraHistoria) f.postagem = null; // the captions were of the story before
          ir(d.semEstilo ? 'esperando-estilo' : 'montando-carrossel', 'concluiu');
          break;
        }
        f.pedidoNosSlides = f.buscaDeImagem = null;
        ir(opcoesDaPostagem(f.postagem).length ? 'aprovacao-pacote' : 'postagem', 'concluiu');
        break;
      }
      // Another version of a video that already had its caption: straight to the approval of the post, nothing to write.
      if (f.etapa === 'exportando' && f.postagem?.legenda && !f.pular.includes('postagem')) {
        f.postagem.horario = daquiPraFrente(f.postagem.horario, agora);
        ir('aprovacao-pacote', 'concluiu, com a legenda que já existia');
        break;
      }
      ir(seguinte(f), 'concluiu');
      break;
    }
    // Right before the request that creates the post, and on the disk before it leaves: `chave` and `servico` as in `perdido`. It goes away with the answer. null: none is
    // leaving; a ficha from a version that did not write it has none at all, and nobody knows.
    case 'criando':
      if (f.etapa !== 'publicando') throw new Error('Este vídeo não está sendo publicado.');
      f.publicacao.criando = { em: agora, ...deOnde(ev) };
      break;
    // Found when the sending goes on again: the Oficina stopped before the answer. It is a creation without an answer, like the others.
    case 'parou-criando': {
      const { criando } = f.publicacao; f.publicacao.perdido = perda(f, criando); Object.assign(f.publicacao, { criando: null, semResposta: true });
      break;
    }
    // `semResposta`, from a send (lib/publicar.mjs): true, there may be a post of it over there; false, there is none; undefined, this failure does not say.
    // `perdido` ({ chave, servico, em }): the creation itself got no answer. For a while after it, "there is none" only means that it has not arrived.
    case 'falhou':
      // The creation left and nothing is said of its answer: what went wrong came after it (the ficha could not be saved), so there may be a post over there, that nobody wrote down.
      if (f.etapa === 'publicando' && f.publicacao.criando && ev.semResposta === undefined && !ev.perdido) ev = { ...ev, perdido: f.publicacao.criando, semResposta: true };
      if (f.etapa === 'publicando') f.publicacao.criando = null;
      if (f.etapa === 'publicando' && ev.perdido) f.publicacao.perdido = perda(f, { ...ev.perdido, em: ev.perdido.em ?? agora });
      // `achou`: what was lost had arrived, and was taken out.
      if (f.etapa === 'publicando' && ev.achou) { if (!ev.perdido) delete f.publicacao.perdido; if (f.envioAnterior) f.envioAnterior.semResposta = false; }
      if (f.etapa === 'publicando' && ev.semResposta !== undefined) f.publicacao.semResposta = ev.semResposta || agora - (ultimaPerda(f)?.em ?? 0) < ASSENTA_MS;
      f.erro = { sala: meta.sala, mensagem: String(ev.mensagem || 'Algo deu errado.'), em: agora, ...(ev.onde && { onde: ev.onde }) }; // `onde`: the student's computer, when it was there
      f.historico.push({ em: agora, etapa: f.etapa, nota: 'falhou' });
      break;
    // `agora`, here and in `republicar`: "Vai publicar agora." was confirmed. Only for a network of a post that is already out in others; the first send
    // goes back to the approval for another hour.
    case 'tentar-de-novo':
      if (ev.agora && f.etapa === 'publicando' && !podeVoltarPraAprovacao(f.publicacao)) f.publicacao.publicarAgora = true;
      if (f.etapa === 'publicando') f.publicacao.criando ??= null; // how the last try ended is written, unless the ficha could not be saved then: the mark stays
      f.erro = null; f.historico.push({ em: agora, etapa: f.etapa, nota: 'tentar de novo' });
      break;
    case 'escolheu-referencia': {
      if (f.etapa !== 'escolha-referencia') throw new Error('Este vídeo não está escolhendo referência');
      const i = ev.indice;
      if (i === null) f.referencia = null;
      else {
        const r = Number.isInteger(i) ? f.pesquisa?.referencias?.[i] : undefined;
        if (!r) throw new Error('Essa referência não existe');
        f.referencia = r;
      }
      ir(seguinte(f), f.referencia ? 'referência escolhida' : 'sem referência');
      break;
    }
    case 'aprovou': {
      if (!ESPERA_APROVACAO[f.etapa]) throw new Error('Este vídeo não está esperando aprovação');
      if (f.etapa === 'aprovacao-roteiro') escolher(f, oRoteiro(f, ev.angulo));
      if (f.etapa === 'aprovacao-pacote' && f.postagem) {
        if (Number.isInteger(ev.opcao)) f.postagem = comOpcoes(f.postagem, legendas(f, ev.opcao, false), ev.opcao);
        if (escolhidaDaPostagem(f.postagem) < 0) throw new Error('Escolha uma legenda antes de aprovar.');
      }
      if (f.etapa === 'aprovacao-pacote' && ev.publicar) {
        const { contas, quando = null } = ev.publicar;
        const pedidas = Array.isArray(contas) ? contas.filter(c => c && typeof c.id === 'string' && c.id) : [];
        if (!pedidas.length) throw new Error('Marque pelo menos uma rede.');
        const naoRecebe = ehCarrossel(f) && pedidas.map(c => motivoDaRede(c.plataforma, f.carrossel?.slides ?? 0)).find(Boolean);
        if (naoRecebe) throw new Error(naoRecebe);
        const quandoMs = quando === null ? null : Date.parse(quando);
        if (quandoMs !== null && !(quandoMs > agora + 60_000)) throw new Error('Escolha um horário daqui pra frente.');
        // One that arrived late is out, under another name: this one would be the second, and nobody asked for it. (The one with the name of this send is found, and stays.)
        // Out by another account, or not by Zernio, it is not found from here at all.
        const velho = f.envioAnterior, aqui = ev.publicar, { chave } = aqui; if (envioQueSaiu(f) && (velho.registro?.tardio || !mesmoLugar(velho.registro ?? {}, aqui))) throw new Error('O envio anterior deste post já saiu. Veja o aviso no alto antes de publicar outro.');
        const [solto] = semNoticia(f, aqui); if (solto) throw new Error(`Ainda não dá pra saber se o envio anterior deste post, pelo ${nomeDoServico(solto)}, vai sair. Espere uns minutos e aprove de novo.`);
        for (const x of [f.envioAnterior, ...(f.tardios || [])]) if (x && aqui.sabe?.includes(marcaDoEnvio(x))) x.arriscou = true; // written only with the approval that goes: refused, nothing of her yes stays
        let tentativas = f.publicacao?.tentativas ?? f.tentativasPublicacao ?? 0;
        // She knows, and wants another: it gets a name of its own, or the one that is out would pass for it.
        if (velho?.saiu && jaDisse(velho)) { tentativas = Math.max(tentativas, vezDo(velho.registro.nome)); if (velho.registro.tardio) for (const k of ['saiu', 'registro', 'mesmoAssim']) delete velho[k]; else delete f.envioAnterior; }
        // Always a new approval: whatever is still scheduled over there with this name is from before, marked or not (an older version, "Editar de novo").
        f.envioAnterior ??= { semResposta: false };
        const noutraConta = !!chave && !!f.envioAnterior.semResposta && doZernio(f.envioAnterior) && !mesmoLugar(f.envioAnterior, aqui); // she said yes to it: what this account answers says nothing of that one
        const unicas = [...new Map(pedidas.map(c => [c.id, c])).values()];
        const naMao = Object.entries(f.publicacao?.contas || {}).filter(([id, c]) => c.status === 'manual' && !unicas.some(u => u.id === id)); // already posted by hand, and not asked for again
        f.publicacao = {
          pedido: { contas: unicas.map(c => ({ id: c.id, plataforma: c.plataforma, usuario: c.usuario })), quando: quandoMs === null ? null : new Date(quandoMs).toISOString() },
          // O contador sobrevive a nova aprovação e a cancelamento: o external_id do envio nunca repete.
          tentativas, postIds: [], servico: SERVICO, ...(chave && { chave }), ...(noutraConta && { noutraConta: chave }), criando: null, // the ids of the networks above only exist in that account
          contas: { ...Object.fromEntries(naMao.map(([id, c]) => [id, { ...c, postId: null }])), ...Object.fromEntries(unicas.map(c => [c.id, { plataforma: c.plataforma, usuario: c.usuario, status: 'enviando', postId: null, idNaRede: null, link: null, erro: null }])) },
          pendentes: unicas.map(c => c.id), publicadoEm: null, erro: null,
        };
        ir('publicando', 'aprovado pra publicar');
        break;
      }
      if (f.etapa === 'aprovacao-pacote') { f.tentativasPublicacao = f.publicacao?.tentativas ?? f.tentativasPublicacao ?? 0; f.publicacao = null; }
      ir(seguinte(f), 'aprovado');
      break;
    }
    case 'revisar':
      if (!REFAZER[f.etapa]) throw new Error('Este vídeo não está esperando aprovação');
      f.revisao = String(ev.texto || '').trim() || null;
      // Only that script is written again. Without a text the room would write all of them from zero.
      if (f.etapa === 'aprovacao-roteiro') { f.refazerAngulo = oRoteiro(f, ev.angulo).angulo; if (!f.revisao) throw new Error('Escreva o que mudar.'); }
      // "Modificar" on one caption: only that one is written again. Without a number, three new ones come after these.
      delete f.refazerOpcao;
      if (f.etapa === 'aprovacao-pacote' && Number.isInteger(ev.opcao)) { legendas(f, ev.opcao, false); f.refazerOpcao = ev.opcao; }
      ir(REFAZER[f.etapa], 'revisar');
      break;
    case 'trocou-angulo':
      if (f.etapa !== 'aguardando-gravacao') throw new Error('Só dá pra trocar de roteiro antes de mandar a gravação.');
      escolher(f, oRoteiro(f, ev.angulo)); f.historico.push({ em: agora, etapa: f.etapa, nota: 'trocou o ângulo' });
      break;
    // The room completes the three. What there was stays on the ficha all the time, and `angulosDe` is where giving up goes back to.
    case 'mais-angulos': {
      if (!['aprovacao-roteiro', 'aguardando-gravacao'].includes(f.etapa)) throw new Error('Só dá pra pedir outros ângulos antes de mandar a gravação.');
      const { length } = roteirosDe(f); if (!length) throw new Error('Este vídeo não tem roteiro.'); if (length >= QUANTOS_ANGULOS) throw new Error('Este vídeo já tem os três roteiros.');
      Object.assign(f, { maisAngulos: true, angulosDe: f.etapa, revisao: null });
      ir('roteiro', 'mais ângulos');
      break;
    }
    // Also out of an adjustment that failed. A first writing has nothing to go back to.
    case 'desistiu-dos-angulos': {
      const ajuste = f.erro && f.revisao && roteirosDe(f).length; if (f.etapa !== 'roteiro' || !(f.maisAngulos || ajuste)) throw new Error('Este vídeo não tem um pedido de roteiro pra desistir.');
      const etapa = f.angulosDe ?? 'aprovacao-roteiro'; semPedidoDeRoteiro(f); f.erro = f.revisao = null;
      ir(etapa, 'ficou com o que tinha');
      break;
    }
    // The post's captions, while the post waits for the approval. Nothing is deleted: a refused one can come back.
    case 'escolheu-legenda': f.postagem = comOpcoes(f.postagem, legendas(f, ev.opcao, false), ev.opcao); break;
    case 'recusou-legenda': f.postagem = comOpcoes(f.postagem, marcar(legendas(f, ev.opcao), ev.opcao, true)); break;
    case 'recuperou-legenda': f.postagem = comOpcoes(f.postagem, marcar(legendas(f, ev.opcao), ev.opcao, false), ev.opcao); break;
    // ---- only on a carousel ----
    case 'estilo-aprovado':
      if (f.etapa !== 'esperando-estilo') throw new Error('Este carrossel não está esperando o estilo.');
      ir('montando-carrossel', 'estilo aprovado');
      break;
    // Who does not want to make a style now: the text is written again, as a Tweet, which waits for none.
    case 'virou-tweet':
      if (f.etapa !== 'esperando-estilo') throw new Error('Este carrossel não está esperando o estilo.');
      f.carrossel = null;
      ir('roteiro', 'virou Tweet');
      break;
    // A change asked in writing: the text goes through the Roteiro again and comes back here with the same captions.
    case 'pedir-nos-slides': {
      naAprovacao();
      const texto = String(ev.texto || '').trim();
      if (!texto) throw new Error('Escreva o que mudar nos slides.');
      f.pedidoNosSlides = { texto, slides: Array.isArray(ev.slides) && ev.slides.length ? ev.slides.map(String) : null };
      ir('roteiro', 'pedido nos slides');
      break;
    }
    // "Buscar outra": the text stays as it is, so it goes straight to the assembling, which looks for one image and comes back here.
    case 'buscar-imagem': {
      naAprovacao();
      const texto = String(ev.texto || '').trim();
      if (!texto) throw new Error('Escreva o que você quer ver na imagem.');
      f.buscaDeImagem = { slide: String(ev.slide), texto };
      ir('montando-carrossel', 'buscar outra imagem');
      break;
    }
    case 'trocou-objetivo': naAprovacao(); f.postagem = null; f.pedidoNosSlides = null; ir('roteiro', 'objetivo trocado'); break;
    // The same carousel in the other look: text, art and captions are written again, starting from what is on the screen.
    case 'trocou-visual': naAprovacao(); f.postagem = null; f.trocaDeVisual = ev.visual; ir('roteiro', 'visual trocado'); break;
    // The captions stay until another story is found. `em`: which request this is, so that a research already done for it is not paid again.
    case 'outra-historia': naAprovacao(); f.outraHistoria = { dica: String(ev.dica ?? '').trim(), em: agora }; ir('roteiro', 'outra história'); break;
    case 'refazer-legendas':
      naAprovacao();
      f.postagem = comOpcoes(f.postagem, opcoesDaPostagem(f.postagem).map(o => ({ ...o, recusada: true })));
      delete f.refazerOpcao;
      ir('postagem', 'refazer as legendas');
      break;
    case 'mudou-slides': naAprovacao(); f.carrossel = ev.carrossel; break;
    case 'desfez':
      if (!podeDesfazer(f)) throw new Error('Não tem o que desfazer neste carrossel.');
      Object.assign(f, { carrossel: ev.carrossel, postagem: ev.postagem ?? null, pedidoNosSlides: null, buscaDeImagem: null, trocaDeVisual: null, outraHistoria: null, erro: null, revisao: null });
      delete f.refazerOpcao;
      if (f.etapa !== 'aprovacao-pacote') ir('aprovacao-pacote', 'desfeito');
      else f.historico.push({ em: agora, etapa: f.etapa, nota: 'desfeito' });
      break;
    // `erroDeAntes`: it comes back stopped, as it was, and not paying for another try by itself.
    case 'recusou-carrossel': if (podeDescartar(f)) f.erroDeAntes = f.erro; else naAprovacao(); f.canceladoDe = f.etapa; f.erro = null; ir('cancelado', 'carrossel recusado'); break;
    // The lesson a reading suggests: approved, it goes to the Cérebro (lib/orquestrador.mjs writes it); refused, it is only marked.
    case 'decidiu-aprendizado': {
      const l = f.analise?.leituras?.find(x => x.marco === ev.marco);
      if (!l || l.decisao === undefined) throw new Error('Esse relatório não tem aprendizado pra decidir.');
      if (l.decisao === 'aprovado') throw new Error('Esse aprendizado já foi aprovado.');
      if (!['aprovar', 'recusar', 'recuperar'].includes(ev.decisao)) throw new Error('Decisão desconhecida.');
      if (ev.decisao === 'aprovar') {
        const t = String(ev.texto ?? l.aprendizado ?? '').replace(/\s+/g, ' ').trim();
        if (!t) throw new Error('Escreva o aprendizado.');
        l.aprendizado = t;
      }
      l.decisao = { aprovar: 'aprovado', recusar: 'recusado', recuperar: null }[ev.decisao];
      break;
    }
    case 'bruto':
      if (f.etapa !== 'aguardando-gravacao') throw new Error('Este vídeo não está esperando gravação');
      f.bruto = ev.arquivo; if (ev.noComputador) f.brutoNoComputador = ev.noComputador; ir('bruto-recebido', 'bruto recebido');
      break;
    case 'tirou-gravacao':
      // From a page that was left behind: what it takes away has to be what it showed.
      if (f.etapa === 'aguardando-gravacao') throw new Error('Essa gravação já foi tirada. O vídeo está esperando outra.'); if (f.etapa === 'cancelado') throw new Error('Este vídeo está em Cancelados.');
      if (ev.gravacao && f.brutoNoComputador && ev.gravacao !== f.brutoNoComputador.id) throw new Error('Este vídeo já está com outra gravação.');
      if (!podeTirarGravacao(f)) throw new Error(['bruto-recebido', 'escolhas-edicao'].includes(f.etapa) ? 'Este vídeo foi feito desta gravação. Pra usar outra, cancele ele.' : 'A edição deste vídeo já começou. Pra usar outra gravação, cancele a edição.');
      f.bruto = null; delete f.brutoNoComputador; f.erro = null; ir('aguardando-gravacao', 'gravação devolvida');
      break;
    // Nothing is deleted: the video leaves the room and can come back to the same step (the same way a reopened Oficina continues it).
    case 'cancelou-edicao':
      if (meta?.sala !== 'edicao' && !podeLargar(f)) throw new Error(`Este vídeo não está ${ehCarrossel(f) ? '' : 'no Roteiro nem '}na Edição.`);
      if (podeLargar(f) && f.erro) f.erroDeAntes = f.erro; // it comes back stopped, as it was
      f.canceladoDe = f.etapa; f.erro = null;
      ir('cancelado', largado({ ...f, etapa: 'cancelado' }) ? 'vídeo cancelado' : 'edição cancelada');
      break;
    case 'voltar-pra-edicao': {
      if (f.etapa !== 'cancelado') throw new Error('Este vídeo não foi cancelado.');
      const etapa = f.canceladoDe, nota = largado(f) ? 'voltou pro roteiro' : 'voltou pra edição'; delete f.canceladoDe; if (f.erroDeAntes) { f.erro = f.erroDeAntes; delete f.erroDeAntes; }
      ir(etapa, nota);
      break;
    }
    case 'escolhas-prontas':
      if (f.etapa !== 'escolhas-edicao') throw new Error('Este vídeo não está nas escolhas da edição');
      // A saved style chose for the owner (lib/estilista.mjs); choosing on the panel forgets it.
      if (ev.estilo?.id) f.estiloUsado = { id: ev.estilo.id, nome: ev.estilo.nome }; else delete f.estiloUsado;
      ir('editando', ev.estilo?.id ? 'estilo salvo' : 'escolhas prontas');
      break;
    case 'postado': {
      if (f.etapa !== 'pronto-pra-postar') throw new Error('Este vídeo ainda não está pronto pra postar');
      // Said up to a day after the hour marked, it was posted then; it stays on that day of the calendar.
      const hora = Date.parse(f.dataPlanejada ?? ''), em = agora >= hora && agora - hora <= 24 * 60 * 60_000 ? hora : agora;
      f.antesDePostado = { dataPlanejada: f.dataPlanejada ?? null }; f.dataPlanejada = null;
      f.etapa = seguinte(f); f.historico.push({ em, etapa: f.etapa, nota: 'postado' });
      break;
    }
    // As if it had never been said: the line of the history goes too, because the calendar and the month count it.
    case 'desfazer-postado':
      if (!podeDesfazerPostado(f)) throw new Error('Não dá mais pra desfazer.');
      f.historico.pop(); f.etapa = 'pronto-pra-postar'; f.dataPlanejada = f.antesDePostado.dataPlanejada; delete f.antesDePostado;
      break;
    case 'nao-postei':
      if (!podeDizerQueNaoPostou(f)) throw new Error('Este post não foi marcado como postado na mão.');
      f.historico.pop(); f.etapa = 'pronto-pra-postar'; f.dataPlanejada = f.antesDePostado?.dataPlanejada ?? null; delete f.antesDePostado; // the 0.11.0 may not have kept the day
      if (podeVoltarEMudar(f)) ir('aprovacao-pacote', 'voltou pra aprovação');
      break;
    // Only she knows when she published the draft, before the numbers show it. `nao`: she takes it back.
    case 'publicou-no-tiktok': {
      const c = f.publicacao?.contas?.[ev.conta]; if (c?.status !== 'publicado' || !ehTikTok(c)) throw new Error('Esse post não está como rascunho no TikTok.');
      if (ev.nao) delete c.publicou; else c.publicou = true;
      break;
    }
    case 'publicou': {
      if (f.etapa !== 'agendado') throw new Error('Este vídeo não está agendado');
      for (const r of ev.resultados || []) {
        const c = f.publicacao?.contas?.[r.conta];
        if (!c || c.status !== 'esperando') continue; // resultado repetido ou atrasado não desfaz o que já foi resolvido
        if (r.postId && r.postId !== c.postId) continue; // an old post goes on answering: this network is in another one now
        delete c.quando; delete c.parada;
        if (r.ok) Object.assign(c, { status: 'publicado', idNaRede: r.idNaRede ?? null, link: r.link ?? null, erro: null });
        else Object.assign(c, { status: 'falhou', erro: r.erro ? String(r.erro) : 'Não deu certo.' });
      }
      resolverAgendado();
      break;
    }
    // Which networks of a post are held over there (`paradas`: { id, motivo }), as it was read now: they go out when she connects them again, and only then.
    case 'viu-paradas':
      if (f.etapa !== 'agendado') throw new Error('Este vídeo não está agendado');
      for (const [id, c] of Object.entries(f.publicacao.contas)) if (c.status === 'esperando' && c.postId === ev.postId) { const p = ev.paradas.find(x => x.id === id); if (p) c.parada = p.motivo; else delete c.parada; }
      break;
    // "Já saiu": she saw it on the network, and the service never said so.
    case 'ja-saiu': {
      const { envioAnterior: e } = f;
      // The lost send that went out: from here on it is a post like the others, with what each network said. One that never answered, long after its hour, is
      // what she says; before that, the clock goes on asking.
      if (esperaPostar(f)) {
        if (!destaVersao(e)) throw new Error(`O ${nomeDoServico(e?.registro ?? e)} respondeu agora que o envio anterior não saiu. Confira nas suas redes.`);
        const { nome } = e.registro, contas = Object.fromEntries(Object.entries(e.registro.contas).map(([id, c]) => [id, c.parada && !e.semResposta ? { ...c, status: 'falhou', erro: sumiu(e.registro), parada: undefined } : c])), // held: it was taken out (lib/envios.mjs)
          naMao = Object.entries(f.publicacao?.contas || {}).filter(([id, c]) => c.status === 'manual' && !contas[id]);
        f.publicacao = { pedido: { contas: Object.entries(contas).map(([id, { plataforma, usuario }]) => ({ id, plataforma, usuario })), quando: e.saiu.em }, tentativas: Math.max(f.publicacao?.tentativas ?? f.tentativasPublicacao ?? 0, vezDo(nome)),
          postIds: [...new Set(Object.values(contas).map(c => c.postId))], contas: { ...Object.fromEntries(naMao), ...contas }, pendentes: [], publicadoEm: Object.values(contas).some(c => c.status === 'publicado') ? e.saiu.em : null, erro: null, ...deOnde(e.registro) };
        // Nobody will ever say more of one that is not at Zernio: her word settles what was missing, and there are no numbers to wait for.
        if (!doZernio(e.registro)) { for (const c of Object.values(f.publicacao.contas)) if (c.status === 'esperando') c.status = 'manual'; f.publicacao.publicadoEm = e.saiu.em; f.nota = semMaisNumeros(e.registro); f.dataPlanejada = null; ir('concluido', 'já saiu'); break; }
        delete f.envioAnterior; ir('agendado', 'já saiu');
        if (!semConfirmacao(f, agora)) { resolverAgendado(); break; }
      }
      if (!semConfirmacao(f, agora)) throw new Error('Esse post ainda pode sair sozinho. Espere mais um pouco.');
      // A held one is not out: it goes when she connects that network again, so saying that it is there would leave a second one on its way.
      const esperam = Object.values(f.publicacao.contas).filter(c => c.status === 'esperando'), [presa] = esperam; if (esperam.every(c => c.parada)) throw new Error(`Esse post ainda não saiu: o ${NOMES_REDE[presa.plataforma] || presa.plataforma} está desligado no ${nomeDoServico(f.publicacao)}. Ligue de novo por lá e ele sai sozinho, ou clique em Não saiu.`);
      const hora = horaDoEnvio(f); for (const c of esperam) if (!c.parada) { Object.assign(c, { status: 'manual', erro: null }); delete c.quando; }
      resolverAgendado(hora);
      break;
    }
    // The question was answered: what comes next is a normal approval, and what is approved is sent. Nothing goes out here.
    case 'publicar-mesmo-assim':
      if (!esperaPostar(f)) throw new Error('Este post não está esperando aprovação.');
      if (f.etapa === 'pronto-pra-postar' && !podeVoltarEMudar(f)) throw new Error('Você pulou a legenda deste vídeo.');
      if (destaVersao(f.envioAnterior)) f.envioAnterior.mesmoAssim = f.envioAnterior.registro.nome;
      if (f.etapa !== 'aprovacao-pacote') ir('aprovacao-pacote', 'publicar mesmo assim');
      break;
    // These posts are not at the service anymore, and nothing says that they went out. `outraConta`: the ones that belong to another account of it.
    // `guardados`: they are still there, and she wants to go back all the same. `desligado`: Zernio is not connected, and so does she.
    case 'sumiu':
      if (f.etapa !== 'agendado') throw new Error('Este vídeo não está agendado');
      for (const c of Object.values(f.publicacao.contas)) if (c.status === 'esperando' && ev.postIds.includes(c.postId)) { Object.assign(c, { status: 'falhou', erro: (ev.desligado ? semServico : ev.outraConta?.includes(c.postId) ? outraConta : ev.guardados?.includes(c.postId) ? guardado : sumiu)(f.publicacao) }); delete c.quando; delete c.parada; }
      delete f.publicacao.desistiu; resolverAgendado();
      break;
    // The cancelling was asked for and nobody knows if it was done (ms), or it is settled (null). The clock finishes it (lib/envios.mjs).
    case 'cancelando':
      if (f.etapa !== 'agendado') throw new Error('Este vídeo não está agendado');
      if (ev.em) { f.publicacao.cancelando = ev.em; delete f.publicacao.desistiu; } else delete f.publicacao.cancelando;
      break;
    // "Deixar como está", after a cancelling without an answer: from here on nothing deletes it. What was asked may still arrive over there, so for a while the
    // clock looks if the post goes on existing. `em`: when she gave up, or null (settled); `visto`: it was there the last time.
    case 'desistiu-de-cancelar':
      if (f.etapa !== 'agendado') throw new Error('Este vídeo não está agendado');
      delete f.publicacao.cancelando; if (ev.em) f.publicacao.desistiu = { em: ev.em, visto: !!ev.visto }; else delete f.publicacao.desistiu;
      break;
    // What became of the send without an answer: `semResposta`, still not known; `saiu`: { em, redes }, it went out (or is going) all the same.
    case 'varreu':
      if (!f.envioAnterior) throw new Error('Este vídeo não tem um envio anterior.');
      f.envioAnterior.semResposta = ev.semResposta; if (ev.saiu) Object.assign(f.envioAnterior, { saiu: ev.saiu, registro: ev.registro }); else if (!f.envioAnterior.registro?.tardio) { delete f.envioAnterior.saiu; delete f.envioAnterior.registro; }
      break;
    // The late ones (`tardios`) that were looked for: `resolvidos` ({ nome, em }) are over; `outraConta` (the same), nobody can know from this account.
    // `saiu` and `registro`: one of them is out. `recusado` ({ nome, chave }): the one that was going did not go, after all.
    case 'conferiu-tardios': {
      if (ev.saiu) f.envioAnterior = { semResposta: false, ...f.envioAnterior, saiu: ev.saiu, registro: ev.registro };
      else if (ev.recusado && f.envioAnterior?.registro?.nome === ev.recusado.nome && f.envioAnterior.registro.chave === ev.recusado.chave && doZernio(f.envioAnterior.registro)) { for (const k of ['saiu', 'registro', 'mesmoAssim']) delete f.envioAnterior[k]; if (!f.envioAnterior.semResposta) delete f.envioAnterior; }
      const um = (l, x) => doZernio(x) && l.some(r => r.nome === x.nome && r.em === x.em);
      f.tardios = (f.tardios || []).filter(x => !um(ev.resolvidos, x)).map(x => (um(ev.outraConta, x) ? { ...x, outraConta: true } : x));
      if (!f.tardios.length) delete f.tardios;
      break;
    }
    case 'republicar': {
      if (!['agendado', 'aguardando-numeros'].includes(f.etapa)) throw new Error('Este vídeo não tem post pra refazer');
      const c = f.publicacao?.contas?.[ev.conta];
      if (c?.status !== 'falhou') throw new Error('Essa rede não falhou.');
      c.status = 'enviando'; c.erro = null;
      f.publicacao.pendentes = [ev.conta]; f.publicacao.criando = null; if (ev.agora) f.publicacao.publicarAgora = true;
      ir('publicando', 'tentar de novo numa rede');
      break;
    }
    case 'postar-na-mao': {
      if (!['agendado', 'aguardando-numeros'].includes(f.etapa) && !(f.etapa === 'concluido' && f.publicacao?.por)) throw new Error('Este vídeo não tem post pra marcar');
      const c = f.publicacao?.contas?.[ev.conta];
      if (c?.status !== 'falhou') throw new Error('Essa rede não falhou.');
      c.status = 'manual'; c.erro = null;
      f.historico.push({ em: agora, etapa: f.etapa, nota: 'postado na mão' });
      if (f.etapa === 'agendado') resolverAgendado();
      break;
    }
    case 'cancelou-agendamento': {
      if (f.etapa !== 'agendado') throw new Error('Este vídeo não está agendado');
      if (Object.values(f.publicacao?.contas || {}).some(c => c.status === 'publicado')) throw new Error('Esse post já saiu em alguma rede e não dá mais pra cancelar.');
      f.tentativasPublicacao = f.publicacao?.tentativas ?? f.tentativasPublicacao ?? 0;
      ficaOPlano(); f.publicacao = null;
      ir('aprovacao-pacote', 'agendamento cancelado');
      break;
    }
    // A send that keeps failing the same way (e.g. the service refused the post): back to the post approval.
    // `publicacao` stays with its `tentativas`, so the next send repeats the same external_id and never makes a second post.
    case 'voltar-pra-aprovacao': {
      if (podeVoltarEMudar(f)) { ir('aprovacao-pacote', 'voltou pra aprovação'); break; }
      if (f.etapa === 'pronto-pra-postar') throw new Error('Você pulou a legenda deste vídeo.');
      if (f.etapa !== 'publicando' || !f.erro) throw new Error('Esse vídeo não está com erro no envio.');
      // A "Tentar de novo" on one network while another is out or waiting on a live post: approving again would post there twice.
      if (!podeVoltarPraAprovacao(f.publicacao)) throw new Error(`Esse post já foi criado no ${nomeDoServico(f.publicacao)} e não dá pra voltar pra aprovação.`);
      // The next approval is another one: what this send may have left at the service is replaced (lib/publicar.mjs). On the ficha, and not in
      // `publicacao`, which an approval by hand erases; it goes away when a send is done.
      // `em`: when the creation got no answer or, without one, when the sending failed. What got no answer may still arrive, so not finding it only
      // settles the matter a while later. `contas`, `chave` and `servico`: from where it was sent. What this account says of its own says nothing of one that was
      // lost in another, or not at Zernio (`noutro`).
      const { perdido, semResposta, servico, noutraConta, pendentes } = f.publicacao, antes = f.envioAnterior, noutro = !!antes?.em && (!!noutraConta || !doZernio(antes)), deAgora = perdido ?? (antes?.em && !(noutro && semResposta) ? null : { ...(!noutro && antes), em: f.erro.em, contas: pendentes, ...deOnde({ servico, chave: noutraConta }) });
      if (deAgora && antes?.semResposta && (noutro || (perdido && antes.nome))) f.tardios = [...(f.tardios || []), { nome: antes.nome ?? proximoExterno(f), em: antes.em, contas: antes.contas ?? [], ...deOnde(antes), ...(antes.arriscou && { arriscou: true }), ...(antes.nome && { antes: true }) }]; // of the version before, or not from this account
      f.envioAnterior = { ...(deAgora ?? antes), semResposta: (deAgora || !noutro ? semResposta : null) ?? antes?.semResposta ?? false, ...(antes?.registro?.tardio && { saiu: antes.saiu, registro: antes.registro }) };
      ficaOPlano(); f.publicacao = { ...f.publicacao, erro: f.erro.mensagem.replace(/Volte pra aprovação e (.)/, (_, letra) => letra.toUpperCase()) }; // she is there now
      f.erro = null;
      ir('aprovacao-pacote', 'voltou pra aprovação');
      break;
    }
    // The day of the content, at any step and with the room working: no step, and nothing in the history, which other parts count.
    case 'mudou-data': {
      const motivo = podeMudarData(f, agora) || (f.etapa === 'agendado' && 'Cancele o agendamento primeiro.'); if (motivo) throw new Error(motivo); // a scheduled one changes at Zernio first (lib/remarcar.mjs)
      f.dataPlanejada = lerData(ev.em, agora, ev.desfazer);
      break;
    }
    // The date Zernio has. No clock here: it is a fact, even if the minute to change it is gone. `conferir` (ms of the last send, or null): it may
    // have another one, and the clock asks. `datas` (post → ISO, or null for nobody knows): only while the networks have different ones.
    case 'remarcou':
      if (f.etapa !== 'agendado') throw new Error('Este vídeo não está agendado');
      f.publicacao.pedido.quando = ev.em; if (ev.conferir) f.publicacao.conferirData = ev.conferir; else delete f.publicacao.conferirData;
      for (const c of Object.values(f.publicacao.contas)) if (ev.datas && c.postId in ev.datas) c.quando = ev.datas[c.postId]; else delete c.quando;
      break;
    case 'ler-numeros':
      if (f.etapa !== 'aguardando-numeros') throw new Error('Este vídeo não está esperando os números');
      if (!['48h', '7d'].includes(ev.marco)) throw new Error('Leitura desconhecida');
      f.analise = f.analise || { proxima: null, leituras: [] };
      f.analise.proxima = ev.marco;
      ir('analise', 'ler ' + ev.marco);
      break;
    case 'pular': {
      if (ehCarrossel(f) && ev.sala !== 'analise') throw new Error(ev.sala === 'postagem' ? 'A Postagem tem a única aprovação do carrossel e não pode ser pulada.' : 'Essa sala não pode ser pulada num carrossel.');
      if (!SALAS_PULAVEIS.includes(ev.sala)) throw new Error('A sala de edição não pode ser pulada');
      if (ev.sala === 'roteiro' && meta.sala === 'roteiro' && roteirosDe(f).length > 1) throw new Error(SEM_ESCOLHA); // it would wait for the recording with no script
      if (!f.pular.includes(ev.sala)) f.pular.push(ev.sala);
      if (meta.sala === ev.sala) { f.erro = null; semPedidoDeRoteiro(f); ir(seguinte(f), 'sala pulada'); }
      break;
    }
    default: throw new Error('Evento desconhecido: ' + ev.tipo);
  }
  f.atualizadaEm = agora;
  return f;
}
