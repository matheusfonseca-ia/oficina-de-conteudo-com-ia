// Publishing, on the page: where to post, when, what is scheduled and the links of what is live. New posts go through the service that is on (Zernio, or Post for
// Me); what is said of one that was sent is about the service it went by (`publicacao.servico`).
import { api } from './api.js';
import { motivoDaRede } from '../lib/carrossel.mjs';
import { aindaPede, ehTikTok, noutraConta, soRascunho } from '../lib/calendario.mjs';
import { ehCarrossel, jaNoYoutube, jaSaiu, nomeDoServico, podeCancelar, podeDizerQueNaoPostou, podeMudarData, semConfirmacao, servicoDe, siteDoServico } from '../lib/ficha.mjs';
import { loginAcabou } from '../lib/esperando.mjs';
import { comQuemRecusou } from '../lib/mensagens-erro.mjs';
import { NOMES_REDE } from '../lib/redes.mjs';
import { diaTexto, esc, urlSegura, horaTexto } from './util.js';

const AVISOS_REDE = {
  instagram: 'Pela API o Reels sai sem música, e sem música ele quase não entra na aba de Reels.',
  tiktok: 'Chega como rascunho no app do TikTok: você escolhe a música e publica de lá.',
};
AVISOS_REDE.tiktok_business = AVISOS_REDE.tiktok;
const AVISOS_CARROSSEL = { ...AVISOS_REDE, instagram: 'Pela API o carrossel sai sem música. Se quiser música, baixe os slides e poste pelo aplicativo.' };
// Zernio delivers a carousel to TikTok with its caption (seen in a real account, 26/12/2026) and, by its documentation, a video without it.
const noCelular = (mais = '') => `Chega nas notificações do app do TikTok, como rascunho${mais}: você escolhe a música e publica de lá.`;
const AVISOS_NO_ZERNIO = {
  instagram: 'Por aqui o Reels sai sem música, e sem música ele quase não entra na aba de Reels.',
  tiktok: `${noCelular()} A legenda não vai junto: a Oficina mostra um botão pra copiar.`,
  x: 'O Zernio cobra cada post no X.',
};
const CARROSSEL_NO_ZERNIO = { ...AVISOS_NO_ZERNIO, instagram: 'Por aqui o carrossel sai sem música. Se quiser música, baixe os slides e poste pelo aplicativo.', tiktok: noCelular(', com a legenda') };
export const avisoDaRede = ({ plataforma }, { servico, carrossel }) => (servico === 'zernio' ? (carrossel ? CARROSSEL_NO_ZERNIO : AVISOS_NO_ZERNIO) : carrossel ? AVISOS_CARROSSEL : AVISOS_REDE)[plataforma];
export const linkDoZernio = (texto, classe = '') => `<a${classe && ` class="${classe}"`} href="https://zernio.com" target="_blank" rel="noopener">${texto}</a>`;
// Where to click over there, and what the Instagram asks for.
export const COMO_LIGAR = 'No Zernio, clique em <b>Connections</b> e escolha o Instagram. A sua conta do Instagram precisa ser do tipo Criador ou Empresa. Pra mudar o tipo, abra o app do Instagram em Configurações e procure <b>Tipo de conta</b>.';
export const rotuloConta = c => [NOMES_REDE[c.plataforma] || String(c.plataforma ?? ''), c.usuario].filter(Boolean).join(' · ');
const linkDaConta = (c, texto) => { const u = urlSegura(c.link); return u ? `<a href="${u}" target="_blank" rel="noopener">${esc(texto)}</a>` : esc(texto); };
// ISO → "AAAA-MM-DDTHH:mm" in the hour of the computer, for <input type="datetime-local">
export function paraCampo(iso) {
  const d = new Date(iso); if (!iso || isNaN(d)) return '';
  const z = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}T${z(d.getHours())}:${z(d.getMinutes())}`;
}

// Per ficha, in the page only: the student accounts (loaded once per post waiting for approval) and what is ticked / picked.
const redesDe = new Map(); // id → { carregando } | { servico, dona, contas, redes, pedindo } | { erro, vezes, volta, pedindo }: how many times it failed, when (ms) it asks again and if it is asking now
let deQuem = ''; // of which service and account they are: with another one, none of them counts any more
const escolhas = new Map(); // id → { marcadas: Set|null (null = the networks ticked last time), quando: 'agora'|'agendar'|null (null = not chosen: quandoDe), plano, horario, editado, contra }: `plano` and `contra` are the day planned when it was chosen and when the time was typed
let aoCarregar = () => {};
export const quandoCarregarContas = f => { aoCarregar = f; };
const escolhaDe = id => { let e = escolhas.get(id); if (!e) { e = { marcadas: null, quando: null, plano: null, horario: '', editado: false, contra: null }; escolhas.set(id, e); } return e; };
// One she already posted by hand begins unticked, when the others brought the post back here.
const naMao = (v, conta) => v.publicacao?.contas?.[conta]?.status === 'manual';
// The networks of last time are ticked when the list first opens for this post. After that only she ticks: one that came back later, even one she had ticked, waits for her.
function marcadasDe(v, info) {
  const e = escolhaDe(v.id), cabe = id => info.contas.some(c => c.id === id && !recusaDe(v, c)); if (!info?.contas) return e.marcadas || new Set();
  return e.marcadas = new Set([...e.marcadas ?? info.redes.filter(r => !naMao(v, r))].filter(cabe));
}
// With a day chosen on the calendar it is to be scheduled, also when that hour is already gone (then another one is asked for): "Publicar agora" is only for
// who clicks on it, never what the button becomes while the page is open.
// Without a day, it begins the way she did the last one.
let ultimoJeito = 'agora';
const jeitoDe = v => v.historico?.findLast(h => h.nota === 'aprovado pra publicar')?.em ?? 0;
const quandoDe = v => escolhaDe(v.id).quando ?? (v.dataPlanejada ? 'agendar' : ultimoJeito);
const esquecerHora = e => Object.assign(e, { horario: '', editado: false });
// The networks of one post. A reading that failed asks again by itself, further and further apart, and what is on the screen only changes with an answer.
const ESPERAS = [5_000, 15_000, 30_000, 60_000]; let pedido = null; // several posts waiting for the approval ask once
function pedirContas(id) {
  const eram = deQuem, { vezes = 0 } = redesDe.get(id) || {}, meu = pedido ??= api.get('/api/redes').finally(() => { if (pedido === meu) pedido = null; });
  const guardar = info => { if (deQuem === eram) redesDe.set(id, info); }; // she changed service meanwhile: the answer is about the other one
  meu.then(r => guardar({ servico: r.servico, dona: r.deQuem, contas: r.contas || [], redes: r.redes || [] })).catch(err => { const { contas, ...resto } = redesDe.get(id) || {}; guardar(contas ? { ...resto, contas, pedindo: false } : { erro: err.message, vezes: vezes + 1, volta: Date.now() + ESPERAS[Math.min(vezes, ESPERAS.length - 1)] }); }).finally(() => aoCarregar());
}
export function tentarContas(id) { const { vezes } = redesDe.get(id) || {}; redesDe.set(id, { carregando: true, vezes }); pedirContas(id); aoCarregar(); }
// She may be coming back from the site of Zernio, where the networks are connected: they are read again, and what is on the screen stays until the answer.
export function relerRedes() { for (const [id, info] of redesDe) if (info.servico === 'zernio' && !info.pedindo) { redesDe.set(id, { ...info, pedindo: true }); pedirContas(id); } }
const APROVADO = ['pronto-pra-postar', 'publicando', 'agendado'];
// Every reading of the state: loads the accounts of who got to the approval and forgets the ones of who left it. The time typed for a post, "agora" and the ticks
// served for that approval: back here, it starts again from the day planned and the networks of last time.
export function cuidarDasContas(estado) {
  const ultimo = estado.videos.reduce((a, v) => (jeitoDe(v) > (a ? jeitoDe(a) : 0) && v.publicacao?.pedido ? v : a), null); if (ultimo) ultimoJeito = ultimo.publicacao.pedido.quando ? 'agendar' : 'agora';
  for (const v of estado.videos) if (escolhas.has(v.id) && (APROVADO.includes(v.etapa) || jaSaiu(v))) { esquecerHora(escolhas.get(v.id)); Object.assign(escolhas.get(v.id), { quando: null, marcadas: null }); }
  // "Agora" ticked before the day was chosen, or changed, does not count any more, even if that day comes back.
  for (const v of estado.videos) { const e = escolhas.get(v.id); if (e?.quando === 'agora' && e.plano !== (v.dataPlanejada ?? null)) e.quando = null; }
  // The networks of one service do not exist in the other, nor in another account of it: the list and the ticks begin again. The hour she typed stays.
  const ativo = estado.servicoAtivo ?? null, conta = `${ativo}|${estado.contaDoZernio ?? ''}`, eram = `${conta}|${loginAcabou(estado)}`;
  if (deQuem !== eram) { if (!deQuem.startsWith(`${conta}|`)) for (const e of escolhas.values()) e.marcadas = null; deQuem = eram; redesDe.clear(); pedido = null; }
  for (const [id, info] of [...redesDe]) if (!ativo || (info.servico && info.servico !== ativo) || estado.videos.find(x => x.id === id)?.etapa !== 'aprovacao-pacote') redesDe.delete(id);
  if (ativo) for (const v of estado.videos) if (v.etapa === 'aprovacao-pacote' && !v.erro && !v.trabalhando) {
    const info = redesDe.get(v.id); if (info && !(info.erro && !info.pedindo && Date.now() >= info.volta)) continue;
    redesDe.set(v.id, info ? { ...info, pedindo: true } : { carregando: true }); pedirContas(v.id);
  }
}

// "Onde postar" + "Quando". Ticks and the date are painted after the render (pintarPublicar), so toggling them never
// changes the HTML that the section compares. `osDois`: Post for Me is connected too, and it is not where this one goes.
export function blocoPublicar(v, osDois = false) {
  const info = redesDe.get(v.id), titulo = '<div class="titulo-bloco">Onde postar</div>', carrossel = ehCarrossel(v), trava = carrossel ? ' data-trava' : '', cancelar = `<button data-acao="aprovar"${trava}>Postar na mão</button>`; // the main button is in the bar (barraPublicar)
  if (!info || info.carregando) return `<div class="publicar">${titulo}<div class="etapa">Carregando suas redes…</div><div class="acoes">${cancelar}</div></div>`;
  if (info.erro) return `<div class="publicar">${titulo}<div class="erro">${esc(info.erro)}</div><div class="acoes">${cancelar}</div></div>`;
  const { servico } = info, sai = osDois ? '<div class="etapa explica">Este post sai pelo Zernio. O Post for Me cuida só dos que já foram por ele.</div>' : '';
  if (!info.contas.length && servico === 'zernio') return `<div class="publicar">${titulo}<div class="etapa">Você ainda não ligou nenhuma rede no Zernio. ${COMO_LIGAR} Depois volte aqui: a rede aparece sozinha. ${linkDoZernio('Abrir o Zernio')}</div><div class="etapa">Se preferir, poste na mão.</div></div>`;
  if (!info.contas.length) return `<div class="publicar">${titulo}<div class="etapa">O Post for Me ainda não tem nenhuma rede conectada. Conecte as suas em <a href="https://app.postforme.dev" target="_blank" rel="noopener">app.postforme.dev</a> ou poste na mão.</div></div>`;
  // A network that does not take this carousel is off, with the reason.
  const redes = info.contas.map(c => { const nao = recusaDe(v, c), aviso = nao || (naMao(v, c.id) ? 'Você já postou essa na mão.' : avisoDaRede(c, { servico, carrossel })); return `<label class="rede${nao ? ' desligada' : ''}"><input type="checkbox" data-conta="${esc(c.id)}" data-foco="conta-${esc(c.id)}"${nao ? ' disabled' : ''}><span>${esc(rotuloConta(c))}</span></label>`
    + (aviso ? `<div class="aviso-rede">${esc(aviso)}${c.precisaReligar ? ` ${linkDoZernio('Abrir o Zernio')}` : ''}</div>` : ''); }).join('');
  if (!temRede(v, info)) return `<div class="publicar">${titulo}${sai}${redes}</div>`;
  return `<div class="publicar">${titulo}${sai}${redes}<div class="titulo-bloco">Quando</div>
    <div class="quando"><label><input type="radio" name="quando" data-quando="agora" data-foco="agora">Publicar agora</label><label><input type="radio" name="quando" data-quando="agendar" data-foco="agendar">Agendar</label></div>
    <input type="datetime-local" data-campo="quando" aria-label="Dia e hora da publicação" hidden><div class="aviso-rede" data-passou role="status" hidden>Esse horário já passou. Escolha outro.</div>
    <div class="acoes">${cancelar}</div></div>`;
}
// The networks that take this post; the others are off in the list, with the reason.
const recusaDe = (v, c) => (c.precisaReligar ? `O ${nomesDasRedes([c])} precisa ser ligado de novo no Zernio pra postar.` : ehCarrossel(v) ? motivoDaRede(c.plataforma, v.carrossel?.slides || 0) : null);
const temRede = (v, info) => info.contas.some(c => !recusaDe(v, c));
export const semAsRedes = v => !!redesDe.get(v.id)?.erro;
// The main button of a post that can be published: it publishes or, while a choice is missing, goes to it (levarAoQueFalta).
// `acabou`: the login of the service is over, and asking for the networks again would only say so again.
export function barraPublicar(v, acabou = false) {
  const info = redesDe.get(v.id), trava = ehCarrossel(v) ? ' data-trava' : '';
  if (acabou) return '<button class="forte" data-acao="abrir-conexoes" data-servico="zernio">Entrar de novo no Zernio</button>';
  if (!info || info.carregando) return '<button class="forte" disabled>Carregando suas redes…</button>';
  if (info.erro) return '<button class="forte" data-acao="tentar-contas">Tentar de novo</button>'; // the network failed: that is no reason to post by hand
  return !temRede(v, info) ? `<button class="forte" data-acao="aprovar"${trava}>Postar na mão</button>` : `<button class="forte" data-acao="publicar"${trava}>Publicar</button>`;
}
const noFuturo = hora => new Date(hora).getTime() > Date.now() + 60_000;
// The field with the choice that is missing (a time that has passed is one), or null.
function oQueFalta(el, v) {
  const bloco = el.querySelector('.publicar'), hora = bloco?.querySelector('input[data-campo="quando"]'); if (!hora) return null;
  if (!bloco.querySelector('input[data-conta]:checked')) return bloco.querySelector('input[data-conta]:not(:disabled)');
  return quandoDe(v) === 'agendar' && !noFuturo(hora.value) ? hora : null;
}
export function levarAoQueFalta(el, v) {
  const campo = oQueFalta(el, v); if (!campo) return false;
  campo.focus({ preventScroll: true }); el.querySelector('.publicar').scrollIntoView({ block: 'center' }); campo.scrollIntoView({ block: 'nearest' }); return true;
}
export function pintarPublicar(el, v) {
  const bloco = el.querySelector('.publicar'); if (!bloco || !v) return;
  const e = escolhaDe(v.id), quando = quandoDe(v), marcadas = marcadasDe(v, redesDe.get(v.id));
  for (const cx of bloco.querySelectorAll('input[data-conta]')) cx.checked = !cx.disabled && marcadas.has(cx.dataset.conta);
  for (const r of bloco.querySelectorAll('input[data-quando]')) { r.checked = r.dataset.quando === quando; r.closest('label').classList.toggle('marcada', r.checked); }
  const campo = bloco.querySelector('input[data-campo="quando"]');
  if (campo) {
    campo.hidden = quando !== 'agendar';
    // Another day chosen on the calendar after the time was typed: the typed one is gone, even with the cursor there.
    const velha = e.editado && e.contra !== (v.dataPlanejada ?? null); if (velha) esquecerHora(e);
    if (velha || document.activeElement !== campo) campo.value = e.editado ? e.horario : paraCampo(v.dataPlanejada ?? v.postagem?.horario); // the day chosen on the calendar, also when it is gone: the button asks for another
  }
  const passou = quando === 'agendar' && !!campo?.value && !noFuturo(campo.value), aviso = bloco.querySelector('[data-passou]'); if (aviso) aviso.hidden = !passou;
  const btn = el.querySelector('button[data-acao="publicar"]'), falta = btn && oQueFalta(el, v);
  if (btn) btn.textContent = falta?.dataset.conta ? 'Escolher onde postar' : falta ? (passou ? 'Escolher outro horário' : 'Escolher dia e hora') : quando === 'agendar' ? 'Agendar' : 'Publicar';
  const onde = el.querySelector('[data-pra-onde]'); if (onde) onde.textContent = btn && !falta ? `${quando === 'agendar' ? horaTexto(new Date(campo.value)) : 'agora'} · ${nomesDasRedes([...bloco.querySelectorAll('input[data-conta]:checked')].map(i => redesDe.get(v.id).contas.find(c => c.id === i.dataset.conta)))}` : passou && falta && !falta.dataset.conta ? 'Esse horário já passou.' : '';
}
// "no Instagram (@ana) e no TikTok (@ana)": where it goes, account by account.
export const ondeVai = contas => new Intl.ListFormat('pt-BR').format(contas.map(c => `no ${NOMES_REDE[c.plataforma] || c.plataforma}${c.usuario ? ` (${c.usuario})` : ''}`));
// "YouTube e Instagram". Two accounts of the same network are told apart by whose they are. `antes`: what goes before each name ("no Instagram e no YouTube").
export function nomesDasRedes(contas, antes = '') {
  const nomes = contas.map(c => NOMES_REDE[c.plataforma] || String(c.plataforma ?? ''));
  return new Intl.ListFormat('pt-BR').format(nomes.map((n, i) => antes + (nomes.indexOf(n) !== nomes.lastIndexOf(n) && contas[i].usuario ? `${n} (${contas[i].usuario})` : n)));
}
// "saiu no Instagram", "chegou como rascunho no TikTok": what became of the send that was lost (`envioAnterior.saiu`). The service may not say the networks.
export function comoSaiu({ redes }) {
  const ditas = redes.filter(r => r.plataforma), noAr = ditas.filter(r => !ehTikTok(r));
  return [noAr.length && `saiu ${nomesDasRedes(noAr, 'no ')}`, noAr.length < ditas.length && 'chegou como rascunho no TikTok'].filter(Boolean).join(' e ') || 'saiu mesmo assim';
}
// A tick, "agora"/"agendar" or the time changed.
export function mudouPublicar(campo, el, v) {
  const escolha = escolhaDe(v.id);
  if (campo.dataset.conta) escolha.marcadas = new Set([...el.querySelectorAll('.publicar input[data-conta]:checked')].map(i => i.dataset.conta));
  else if (campo.dataset.quando) Object.assign(escolha, { quando: campo.dataset.quando, plano: v.dataPlanejada ?? null });
  else if (campo.dataset.campo === 'quando') { Object.assign(escolha, { horario: campo.value, editado: true, contra: v.dataPlanejada ?? null }); }
  pintarPublicar(el, v);
}
// What goes with the approval: { servico, deQuem, contas, quando }. The networks are of that service and account, and the server refuses them if another one is on by now. Throws saying what is missing.
export function pedidoDePublicacao(el, id) {
  const marcadas = [...el.querySelectorAll('.publicar input[data-conta]:checked')].map(i => i.dataset.conta);
  const { servico, dona: deQuem, contas: lista = [] } = redesDe.get(id) || {}, contas = lista.filter(c => marcadas.includes(c.id)).map(c => ({ id: c.id, plataforma: c.plataforma, usuario: c.usuario }));
  if (!contas.length) throw new Error('Marque pelo menos uma rede.');
  if (!el.querySelector('.publicar input[data-quando="agendar"]').checked) return { servico, deQuem, contas, quando: null };
  const ms = new Date(el.querySelector('.publicar input[data-campo="quando"]').value).getTime();
  if (!Number.isFinite(ms)) throw new Error('Escolha o dia e a hora.');
  if (!noFuturo(ms)) throw new Error('Escolha um horário daqui pra frente.');
  return { servico, deQuem, contas, quando: new Date(ms).toISOString() };
}

// TikTok goes as a draft (lib/publicar.mjs): "publicado" there means it is in the app's drafts, not live yet.
const naoConseguiu = x => `O ${nomeDoServico(x)} não conseguiu postar`;
export const motivoDaFalha = (erro, publicacao) => comQuemRecusou(String(erro || `${naoConseguiu(publicacao)}.`));
// Why a post is back at the approval: what each network said or, when it did not get to them, what went wrong with the sending.
export function porQueNaoSaiu(v) {
  const { contas = {}, erro } = v.publicacao || {}, falhas = Object.values(contas).filter(c => c.status === 'falhou');
  if (!falhas.length || (erro && !erro.startsWith(naoConseguiu(v.publicacao)))) return erro ? `<div class="erro nao-saiu">${esc(motivoDaFalha(erro))}</div>` : '';
  return `<div class="erro nao-saiu"><b>Não saiu.</b>${falhas.map(c => `<div>${esc(rotuloConta(c))}. ${esc(motivoDaFalha(c.erro, v.publicacao))}</div>`).join('')}</div>`;
}
const FALTA_NO_TIKTOK = 'No app do TikTok, falta você publicar';
// Delivered there: where it is on the phone, what is left to do, and the button for when she did it. `copiar`: with the caption (Prontos has its own, next to it).
const peloZernio = v => servicoDe(v.publicacao) === 'zernio';
const publiquei = id => `<button data-acao="publiquei-no-tiktok" data-conta="${esc(id)}" data-foco="publiquei-${esc(id)}">Já publiquei</button>`;
const entregueNoTikTok = (v, id, copiar = true) => `<div class="entregue"><b>Chegou no seu TikTok, nas notificações do app${ehCarrossel(v) ? ', com a legenda' : ''}.</b> ${ehCarrossel(v) ? 'Abra lá, escolha a música e publique.' : `A legenda não vai junto. ${copiar ? 'Copie aqui, cole lá e publique.' : 'Copie a legenda daqui, cole lá e publique.'}`}<div class="acoes">${copiar ? `<button data-acao="copiar" data-foco="copiar-${esc(id)}">Copiar legenda</button>` : ''}${publiquei(id)}</div></div>`;
const rascunhoNoTikTok = (id, nome) => `${esc(nome)} · chegou como rascunho: no app do TikTok, falta você publicar<div class="acoes">${publiquei(id)}</div>`;
// What became of a post that went out: when, and what is still for her to do. "" when nothing went by a service.
export function quandoFoi(v) {
  const { publicadoEm, contas = {} } = v.publicacao || {}, foram = Object.values(contas).filter(c => ['publicado', 'manual'].includes(c.status)), rascunhos = foram.filter(c => soRascunho(c, v)).length; if (!publicadoEm) return '';
  const quando = `Publicado em ${diaTexto(publicadoEm)} às ${new Date(publicadoEm).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`; const pede = aindaPede(v);
  return !rascunhos ? quando : rascunhos === foram.length ? (pede ? FALTA_NO_TIKTOK : `Enviado pro TikTok em ${diaTexto(publicadoEm)}`) : pede ? `${quando} · ${FALTA_NO_TIKTOK}` : quando;
}
// In Prontos and in the post: said by hand that it went out, and it did not.
export const naoPostei = v => (podeDizerQueNaoPostou(v) ? '<div class="etapa nao-postou">Marcado como postado na mão. Não postou?</div><div class="acoes"><button data-acao="nao-postei">Voltar pra aprovação</button></div>' : '');
export const faltaNoTikTok = v => jaSaiu(v) && aindaPede(v) && Object.values(v.publicacao?.contas || {}).some(c => soRascunho(c, v));
// A network that Zernio holds, with what to do over there. The clock sees by itself that it is back.
const paradaNoZernio = c => { const rede = `o ${nomesDasRedes([c])}`; return `<div class="aviso-rede">${esc(c.parada === 'account_parked' ? `Tire ${rede} da pausa` : `Ligue de novo ${rede}`)} no Zernio, senão este post não sai lá. ${linkDoZernio('Abrir o Zernio')}</div>`; };
const RELIGUE = 'Esperando você ligar a rede de novo', soEsperaReligar = v => { const l = Object.values(v.publicacao?.contas || {}).filter(c => c.status === 'esperando'); return !!l.length && l.every(c => c.parada); };
// One line per network of a publication: where it went, the link when it is live, the error and the way out when it failed.
export function redesDaPublicacao(v) {
  const itens = Object.entries(v.publicacao?.contas || {}).map(([id, c]) => {
    const nome = rotuloConta(c);
    if (soRascunho(c, v)) return `<li>${peloZernio(v) ? `${esc(nome)}${entregueNoTikTok(v, id)}` : rascunhoNoTikTok(id, nome)}</li>`;
    if (c.status === 'publicado') return `<li>${linkDaConta(c, nome)} · no ar</li>`;
    if (c.status === 'manual') return `<li>${esc(nome)} · você postou na mão</li>`;
    if (c.status === 'falhou') return `<li>${esc(nome)} · não deu certo<div class="erro">${esc(motivoDaFalha(c.erro, v.publicacao))}</div>
      <div class="acoes"><button data-acao="tentar-rede" data-conta="${esc(id)}">Tentar de novo</button><button data-acao="postar-na-mao" data-conta="${esc(id)}">Postar na mão</button></div></li>`;
    if (c.parada) return `<li>${esc(nome)} · esperando você${paradaNoZernio(c)}</li>`;
    return semConfirmacao(v) ? `<li>${esc(nome)} · sem confirmação</li>` : `<li>${esc(nome)} · esperando sair${c.quando === undefined ? '' : c.quando ? ` em ${esc(horaTexto(c.quando))}` : ', data por confirmar'}</li>`; // `quando`: only while the networks have different dates (lib/remarcar.mjs)
  });
  return itens.length ? `<ul class="redes-agendadas">${itens.join('')}</ul>` : '';
}
// She gave up on cancelling, and nobody knows yet if the post is still there.
export const conferindoODeixado = v => !!v.publicacao?.desistiu && !v.publicacao.desistiu.visto;
export function quandoSai(v) {
  const { pedido, cancelando, conferirData } = v.publicacao || {}, quando = pedido?.quando;
  if (semConfirmacao(v)) return `${soEsperaReligar(v) ? RELIGUE : 'Sem confirmação'}${quando ? ` · era pra ${horaTexto(quando)}` : ''}`; if (cancelando) return `Cancelando no ${nomeDoServico(v.publicacao)}…`; if (conferindoODeixado(v)) return 'Conferindo o agendamento';
  return quando && new Date(quando) > new Date() ? `Agendado pra ${horaTexto(quando)}${conferirData ? ' · conferindo a data' : ''}` : soEsperaReligar(v) ? RELIGUE : 'Publicando agora…';
}
// `fora`: from here nothing can be done with it (foraDoAlcance). `qual`: more than one service was used, so it says which.
export function agendado(v, { fora = false, qual = false } = {}) {
  const p = v.publicacao; if (!p) return '';
  const saiu = Object.values(p.contas || {}).some(c => c.status === 'publicado'), vem = Date.parse(p.pedido?.quando ?? '') > Date.now();
  // Same rule as the cancel route: only a schedule still more than 2 minutes away (never a "Publicar agora").
  // Nobody said if it went out, and only she can look: the two ways out, each with what it is for.
  // With some network settled, only the others are in question; with one on the air there is no approval to go back to (lib/ficha.mjs, resolverAgendado).
  if (semConfirmacao(v)) {
    const todas = Object.values(p.contas), faltam = todas.filter(c => c.status === 'esperando'), umas = faltam.length < todas.length, voltar = `<button data-acao="nao-saiu">${saiu ? 'Não saiu' : 'Voltar pra aprovação'}</button>`;
    // Only held networks are left: it is known that it did not go out there, and it still may.
    if (soEsperaReligar(v)) return `<div class="etapa"><b>${esc(quandoSai(v))}</b></div>${redesDaPublicacao(v)}<p class="etapa explica">Se você ligar de novo em até 7 dias depois da hora marcada, o post sai sozinho. Se não quer esperar, clique em <b>${saiu ? 'Não saiu' : 'Voltar pra aprovação'}</b>.</p><div class="acoes">${voltar}</div>`;
    return `<div class="etapa"><b>${esc(quandoSai(v))}</b></div>${redesDaPublicacao(v)}<p class="etapa explica">${umas ? `${esc(nomesDasRedes(faltam, 'o ').replace(/^o/, 'O'))} ainda não ${faltam.length > 1 ? 'confirmaram' : 'confirmou'}. Veja lá: se o post está lá,` : `O ${nomeDoServico(p)} não disse se este post saiu. Veja nas suas redes: se ele está lá,`} clique em <b>Já saiu</b>. Se não está, ${saiu ? 'clique em <b>Não saiu</b>: o que já saiu continua no ar, e dá pra tentar de novo só no que falta.' : 'volte pra aprovação e escolha outra data.'}</p>
      <div class="acoes"><button data-acao="ja-saiu">Já saiu</button>${voltar}</div>`;
  }
  return `<div class="etapa"><b>${esc(quandoSai({ publicacao: { ...p, conferirData: null, desistiu: null }, etapa: v.etapa }))}</b></div>${conferindoODeixado(v) ? '<div class="etapa conferindo">Conferindo o agendamento</div>' : ''}${p.conferirData && !p.cancelando ? '<div class="etapa conferindo">Conferindo a data</div>' : ''}${redesDaPublicacao(v)}`
    + (vem && !p.cancelando ? `<p class="etapa explica">Sai ${qual ? `pelo ${nomeDoServico(p)}, ` : ''}sozinho, na hora marcada, mesmo com a Oficina fechada.</p>` : qual ? `<p class="etapa explica">Vai pelo ${nomeDoServico(p)}.</p>` : '')
    + (saiu || fora || v.deOutraConta ? '' : podeCancelar(p) ? `<div class="acoes">${vem && !podeMudarData(v) ? '<button data-acao="mudar-data">Mudar a data</button>' : ''}<button data-acao="cancelar-agendamento">Cancelar agendamento</button></div>` : jaNoYoutube(p) ? `<p class="etapa explica">${esc(jaNoYoutube(p))}</p>` : '');
}
// Links of the posts that are live (a post made by hand has none); a TikTok draft says where it is instead.
export function linksDosPosts(v, { copiar = true } = {}) {
  const foram = Object.entries(v.publicacao?.contas || {}).filter(([, c]) => c.status === 'publicado'), rascunho = c => soRascunho(c, v), links = foram.filter(([, c]) => !rascunho(c) && urlSegura(c.link)).map(([, c]) => linkDaConta(c, rotuloConta(c)));
  return (links.length ? `<div class="links-posts">${links.join(' · ')}</div>` : '') + foram.filter(([, c]) => rascunho(c)).map(([id, c]) => (peloZernio(v) ? entregueNoTikTok(v, id, copiar) : `<div class="entregue">${rascunhoNoTikTok(id, rotuloConta(c))}</div>`)).join('');
}
// A send that was lost somewhere nobody can ask now. The post itself may be going out by another service, and that is another subject (foraDoAlcance). `ligado(servico)`.
export const noSite = x => `<a href="https://${siteDoServico(x)}" target="_blank" rel="noopener">${nomeDoServico(x)}</a>`;
export function envioPerdido(v, ligado) {
  const deOutra = noutraConta(v), x = v.envioAnterior?.semResposta ? v.envioAnterior : v.tardios?.find(t => !t.outraConta && !ligado(servicoDe(t))); if (!x) return deOutra ? `<div class="aviso-sala">Pode haver um envio antigo em outra conta do ${noSite(deOutra)}.</div>` : '';
  return `<div class="aviso-sala">Pode haver um envio antigo no ${noSite(x)}. ${ligado(servicoDe(x)) ? 'A Oficina está conferindo. Antes de postar na mão, veja lá se ele ficou agendado.' : 'Ele não está ligado aqui, então a Oficina não consegue conferir: veja lá se ficou agendado.'}</div>`;
}
// It went by a service that is not on, or by another account of Zernio: what cannot be done with it from here. A refused login is said on top of the room
// (mostrarReparo). The second is the state, or that part of it.
export function foraDoAlcance(v, { servicoAtivo, conexoes = {} }) {
  if (v.deOutraConta) {
    const diz = v.etapa === 'agendado' && semConfirmacao(v) ? 'Este post foi por outra conta do Zernio, então daqui não dá pra saber se ele saiu. Entre naquela conta, ou confira nas suas redes.'
      : ['agendado', 'publicando'].includes(v.etapa) ? 'Este post está em outra conta do Zernio. Ele sai na hora marcada. Pra cancelar ou mudar a data, entre naquela conta.' : 'Este post saiu por outra conta do Zernio. A Análise só lê os números dele depois que você entrar naquela conta.';
    return `<div class="aviso-sala">${diz}<div class="acoes"><button data-acao="abrir-conexoes" data-servico="zernio">Abrir Conexões</button></div></div>`;
  }
  const servico = servicoDe(v.publicacao); if (conexoes[servico] || (!servicoAtivo && servico === 'postForMe' && v.etapa !== 'agendado') || !['agendado', 'aguardando-numeros'].includes(v.etapa)) return '';
  const nome = nomeDoServico({ servico }), falta = v.etapa === 'agendado' ? 'cancelar, mudar a data ou ler os números' : 'ler os números dele';
  return `<div class="aviso-sala">Este post foi pelo ${nome}, que não está ligado aqui. Pra ${falta}, ligue ele de novo.<div class="acoes"><button data-acao="abrir-conexoes" data-servico="${servico}">Ligar o ${nome}</button></div></div>`;
}
// What each network has not told yet (`aindaNao`, in the numbers of a reading): said, because a zero, or nothing, would look like the result. `campos`: [key, name] of all of them.
export const aindaPorVir = (aindaNao, campos) => Object.entries(aindaNao || {}).map(([rede, faltam]) => {
  const nome = NOMES_REDE[rede] || rede; if (faltam.length === campos.length) return `Os números do ${nome} ainda não chegaram.`;
  return `Ainda não chegaram do ${nome}: ${new Intl.ListFormat('pt-BR').format(campos.filter(([k]) => faltam.includes(k)).map(([, texto]) => texto))}.`;
});
