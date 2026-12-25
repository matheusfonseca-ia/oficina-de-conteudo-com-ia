// Publishing through Post for Me, on the page: where to post, when, what is scheduled and the links of what is live.
import { api } from './api.js';
import { motivoDaRede } from '../lib/carrossel.mjs';
import { ehTikTok, soRascunho } from '../lib/calendario.mjs';
import { ehCarrossel, jaSaiu, podeCancelar, semConfirmacao } from '../lib/ficha.mjs';
import { comQuemRecusou } from '../lib/mensagens-erro.mjs';
import { esc, urlSegura, horaTexto } from './util.js';

// Same names as lib/publicar.mjs (that file imports node:fs, so the page cannot bundle it).
const NOMES_REDE = { instagram: 'Instagram', facebook: 'Facebook', threads: 'Threads', x: 'X', linkedin: 'LinkedIn', tiktok: 'TikTok', tiktok_business: 'TikTok', youtube: 'YouTube', pinterest: 'Pinterest', bluesky: 'Bluesky' };
const AVISOS_REDE = {
  instagram: 'Pela API o Reels sai sem música, e sem música ele quase não entra na aba de Reels.',
  tiktok: 'Chega como rascunho no app do TikTok: você escolhe a música e publica de lá.',
};
AVISOS_REDE.tiktok_business = AVISOS_REDE.tiktok;
const AVISOS_CARROSSEL = { ...AVISOS_REDE, instagram: 'Pela API o carrossel sai sem música. Se quiser música, baixe os slides e poste pelo aplicativo.' };
const rotuloConta = c => [NOMES_REDE[c.plataforma] || String(c.plataforma ?? ''), c.usuario].filter(Boolean).join(' · ');
const linkDaConta = (c, texto) => { const u = urlSegura(c.link); return u ? `<a href="${u}" target="_blank" rel="noopener">${esc(texto)}</a>` : esc(texto); };
// ISO → "AAAA-MM-DDTHH:mm" in the hour of the computer, for <input type="datetime-local">
export function paraCampo(iso) {
  const d = new Date(iso); if (!iso || isNaN(d)) return '';
  const z = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}T${z(d.getHours())}:${z(d.getMinutes())}`;
}

// Per ficha, in the page only: the student accounts (loaded once per post waiting for approval) and what is ticked / picked.
const contasPFM = new Map(); // id → { carregando } | { contas, redes } | { erro, vezes, volta, pedindo }: how many times it failed, when (ms) it asks again and if it is asking now
const escolhas = new Map(); // id → { marcadas: Set|null (null = the networks ticked last time), quando: 'agora'|'agendar'|null (null = not chosen: quandoDe), plano, horario, editado, contra }: `plano` and `contra` are the day planned when it was chosen and when the time was typed
let aoCarregar = () => {};
export const quandoCarregarContas = f => { aoCarregar = f; };
const escolhaDe = id => { let e = escolhas.get(id); if (!e) { e = { marcadas: null, quando: null, plano: null, horario: '', editado: false, contra: null }; escolhas.set(id, e); } return e; };
// One she already posted by hand begins unticked, when the others brought the post back here.
const naMao = (v, conta) => v.publicacao?.contas?.[conta]?.status === 'manual';
const marcadasDe = (v, info) => escolhaDe(v.id).marcadas || new Set((info?.redes || []).filter(r => !naMao(v, r) && (info.contas || []).some(c => c.id === r)));
// With a day chosen on the calendar it is to be scheduled, also when that hour is already gone (then another one is asked for): "Publicar agora" is only for
// who clicks on it, never what the button becomes while the page is open.
const quandoDe = v => escolhaDe(v.id).quando ?? (v.dataPlanejada ? 'agendar' : 'agora');
const esquecerHora = e => Object.assign(e, { horario: '', editado: false });
// The networks of one post. A reading that failed asks again by itself, further and further apart, and what is on the screen only changes with an answer.
const ESPERAS = [5_000, 15_000, 30_000, 60_000]; let pedido = null; // several posts waiting for the approval ask once
function pedirContas(id) {
  const { vezes = 0 } = contasPFM.get(id) || {}; pedido ??= api.get('/api/postforme/contas').finally(() => { pedido = null; });
  pedido.then(r => contasPFM.set(id, { contas: r.contas || [], redes: r.redes || [] })).catch(err => contasPFM.set(id, { erro: err.message, vezes: vezes + 1, volta: Date.now() + ESPERAS[Math.min(vezes, ESPERAS.length - 1)] })).finally(() => aoCarregar());
}
export function tentarContas(id) { const { vezes } = contasPFM.get(id) || {}; contasPFM.set(id, { carregando: true, vezes }); pedirContas(id); aoCarregar(); }
const APROVADO = ['pronto-pra-postar', 'publicando', 'agendado'];
// Every reading of the state: loads the accounts of who got to the approval and forgets the ones of who left it. The time typed for a post, "agora" and the ticks
// served for that approval: back here, it starts again from the day planned and the networks of last time.
export function cuidarDasContas(estado) {
  for (const v of estado.videos) if (escolhas.has(v.id) && (APROVADO.includes(v.etapa) || jaSaiu(v))) { esquecerHora(escolhas.get(v.id)); Object.assign(escolhas.get(v.id), { quando: null, marcadas: null }); }
  // "Agora" ticked before the day was chosen, or changed, does not count any more, even if that day comes back.
  for (const v of estado.videos) { const e = escolhas.get(v.id); if (e?.quando === 'agora' && e.plano !== (v.dataPlanejada ?? null)) e.quando = null; }
  const pfm = !!estado.conexoes?.postForMe;
  for (const id of [...contasPFM.keys()]) if (!pfm || estado.videos.find(x => x.id === id)?.etapa !== 'aprovacao-pacote') contasPFM.delete(id);
  if (pfm) for (const v of estado.videos) if (v.etapa === 'aprovacao-pacote' && !v.erro && !v.trabalhando) {
    const info = contasPFM.get(v.id); if (info && !(info.erro && !info.pedindo && Date.now() >= info.volta)) continue;
    contasPFM.set(v.id, info ? { ...info, pedindo: true } : { carregando: true }); pedirContas(v.id);
  }
}

// "Onde postar" + "Quando". Ticks and the date are painted after the render (pintarPublicar), so toggling them never
// changes the HTML that the section compares.
export function blocoPublicar(v) {
  const info = contasPFM.get(v.id), titulo = '<div class="titulo-bloco">Onde postar</div>', carrossel = ehCarrossel(v), trava = carrossel ? ' data-trava' : '', cancelar = `<button data-acao="aprovar"${trava}>Postar na mão</button>`; // the main button is in the bar (barraPublicar)
  if (!info || info.carregando) return `<div class="publicar">${titulo}<div class="etapa">Carregando suas redes…</div><div class="acoes">${cancelar}</div></div>`;
  if (info.erro) return `<div class="publicar">${titulo}<div class="erro">${esc(info.erro)}</div><div class="acoes">${cancelar}</div></div>`;
  if (!info.contas.length) return `<div class="publicar">${titulo}<div class="etapa">O Post for Me ainda não tem nenhuma rede conectada. Conecte as suas em <a href="https://app.postforme.dev" target="_blank" rel="noopener">app.postforme.dev</a> ou poste na mão.</div></div>`;
  // A network that does not take this carousel is off, with the reason.
  const redes = info.contas.map(c => { const nao = recusaDe(v, c), aviso = nao || (naMao(v, c.id) ? 'Você já postou essa na mão.' : (carrossel ? AVISOS_CARROSSEL : AVISOS_REDE)[c.plataforma]); return `<label class="rede${nao ? ' desligada' : ''}"><input type="checkbox" data-conta="${esc(c.id)}" data-foco="conta-${esc(c.id)}"${nao ? ' disabled' : ''}><span>${esc(rotuloConta(c))}</span></label>`
    + (aviso ? `<div class="aviso-rede">${esc(aviso)}</div>` : ''); }).join('');
  if (!temRede(v, info)) return `<div class="publicar">${titulo}${redes}</div>`;
  return `<div class="publicar">${titulo}${redes}<div class="titulo-bloco">Quando</div>
    <div class="quando"><label><input type="radio" name="quando" data-quando="agora" data-foco="agora">Publicar agora</label><label><input type="radio" name="quando" data-quando="agendar" data-foco="agendar">Agendar</label></div>
    <input type="datetime-local" data-campo="quando" aria-label="Dia e hora da publicação" hidden>
    <div class="acoes">${cancelar}</div></div>`;
}
// The networks that take this post; the others are off in the list, with the reason.
const recusaDe = (v, c) => (ehCarrossel(v) ? motivoDaRede(c.plataforma, v.carrossel?.slides || 0) : null);
const temRede = (v, info) => info.contas.some(c => !recusaDe(v, c));
export const semAsRedes = v => !!contasPFM.get(v.id)?.erro;
// The main button of a post that can be published: it publishes or, while a choice is missing, goes to it (levarAoQueFalta).
export function barraPublicar(v) {
  const info = contasPFM.get(v.id), trava = ehCarrossel(v) ? ' data-trava' : '';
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
  const e = escolhaDe(v.id), quando = quandoDe(v), marcadas = marcadasDe(v, contasPFM.get(v.id));
  for (const cx of bloco.querySelectorAll('input[data-conta]')) cx.checked = !cx.disabled && marcadas.has(cx.dataset.conta);
  for (const r of bloco.querySelectorAll('input[data-quando]')) { r.checked = r.dataset.quando === quando; r.closest('label').classList.toggle('marcada', r.checked); }
  const campo = bloco.querySelector('input[data-campo="quando"]');
  if (campo) {
    campo.hidden = quando !== 'agendar';
    // Another day chosen on the calendar after the time was typed: the typed one is gone, even with the cursor there.
    const velha = e.editado && e.contra !== (v.dataPlanejada ?? null); if (velha) esquecerHora(e);
    if (velha || document.activeElement !== campo) campo.value = e.editado ? e.horario : paraCampo(v.dataPlanejada ?? v.postagem?.horario); // the day chosen on the calendar, also when it is gone: the button asks for another
  }
  const btn = el.querySelector('button[data-acao="publicar"]'), falta = btn && oQueFalta(el, v);
  if (btn) btn.textContent = falta?.dataset.conta ? 'Escolher onde postar' : falta ? 'Escolher dia e hora' : quando === 'agendar' ? 'Agendar' : 'Publicar';
  const onde = el.querySelector('[data-pra-onde]'); if (onde) onde.textContent = btn && !falta ? `${quando === 'agendar' ? horaTexto(new Date(campo.value)) : 'agora'} · ${nomesDasRedes([...bloco.querySelectorAll('input[data-conta]:checked')].map(i => contasPFM.get(v.id).contas.find(c => c.id === i.dataset.conta)))}` : '';
}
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
// What goes with the approval: { contas, quando }. Throws saying what is missing.
export function pedidoDePublicacao(el, id) {
  const marcadas = [...el.querySelectorAll('.publicar input[data-conta]:checked')].map(i => i.dataset.conta);
  const contas = (contasPFM.get(id)?.contas || []).filter(c => marcadas.includes(c.id)).map(c => ({ id: c.id, plataforma: c.plataforma, usuario: c.usuario }));
  if (!contas.length) throw new Error('Marque pelo menos uma rede.');
  if (!el.querySelector('.publicar input[data-quando="agendar"]').checked) return { contas, quando: null };
  const ms = new Date(el.querySelector('.publicar input[data-campo="quando"]').value).getTime();
  if (!Number.isFinite(ms)) throw new Error('Escolha o dia e a hora.');
  if (!noFuturo(ms)) throw new Error('Escolha um horário daqui pra frente.');
  return { contas, quando: new Date(ms).toISOString() };
}

// TikTok goes as a draft (lib/publicar.mjs): "publicado" there means it is in the app's drafts, not live yet.
export const motivoDaFalha = erro => comQuemRecusou(String(erro || 'O Post for Me não conseguiu postar.'));
// Why a post is back at the approval: what each network said or, when it did not get to them, what went wrong with the sending.
export function porQueNaoSaiu(v) {
  const { contas = {}, erro } = v.publicacao || {}, falhas = Object.values(contas).filter(c => c.status === 'falhou');
  if (!falhas.length || (erro && !erro.startsWith('O Post for Me não conseguiu postar'))) return erro ? `<div class="erro nao-saiu">${esc(motivoDaFalha(erro))}</div>` : '';
  return `<div class="erro nao-saiu"><b>Não saiu.</b>${falhas.map(c => `<div>${esc(rotuloConta(c))}. ${esc(motivoDaFalha(c.erro))}</div>`).join('')}</div>`;
}
const NO_RASCUNHO = 'chegou como rascunho no app do TikTok: publique de lá';
// One line per network of a publication: where it went, the link when it is live, the error and the way out when it failed.
export function redesDaPublicacao(v) {
  const itens = Object.entries(v.publicacao?.contas || {}).map(([id, c]) => {
    const nome = rotuloConta(c);
    if (soRascunho(c)) return `<li>${esc(nome)} · ${esc(NO_RASCUNHO)}</li>`;
    if (c.status === 'publicado') return `<li>${linkDaConta(c, nome)} · no ar</li>`;
    if (c.status === 'manual') return `<li>${esc(nome)} · você postou na mão</li>`;
    if (c.status === 'falhou') return `<li>${esc(nome)} · não deu certo<div class="erro">${esc(motivoDaFalha(c.erro))}</div>
      <div class="acoes"><button data-acao="tentar-rede" data-conta="${esc(id)}">Tentar de novo</button><button data-acao="postar-na-mao" data-conta="${esc(id)}">Postar na mão</button></div></li>`;
    return semConfirmacao(v) ? `<li>${esc(nome)} · sem confirmação</li>` : `<li>${esc(nome)} · esperando sair${c.quando === undefined ? '' : c.quando ? ` em ${esc(horaTexto(c.quando))}` : ', data por confirmar'}</li>`; // `quando`: only while the networks have different dates (lib/remarcar.mjs)
  });
  return itens.length ? `<ul class="redes-agendadas">${itens.join('')}</ul>` : '';
}
// She gave up on cancelling, and nobody knows yet if the post is still there.
export const conferindoODeixado = v => !!v.publicacao?.desistiu && !v.publicacao.desistiu.visto;
export function quandoSai(v) {
  const { pedido, cancelando, conferirData } = v.publicacao || {}, quando = pedido?.quando;
  if (semConfirmacao(v)) return `Sem confirmação${quando ? ` · era pra ${horaTexto(quando)}` : ''}`; if (cancelando) return 'Cancelando no Post for Me…'; if (conferindoODeixado(v)) return 'Conferindo o agendamento';
  return quando && new Date(quando) > new Date() ? `Agendado pra ${horaTexto(quando)}${conferirData ? ' · conferindo a data' : ''}` : 'Publicando agora…';
}
export function agendado(v) {
  const p = v.publicacao; if (!p) return '';
  const saiu = Object.values(p.contas || {}).some(c => c.status === 'publicado');
  // Same rule as the cancel route: only a schedule still more than 2 minutes away (never a "Publicar agora").
  // Nobody said if it went out, and only she can look: the two ways out, each with what it is for.
  // With some network settled, only the others are in question; with one on the air there is no approval to go back to (lib/ficha.mjs, resolverAgendado).
  if (semConfirmacao(v)) {
    const todas = Object.values(p.contas), faltam = todas.filter(c => c.status === 'esperando'), umas = faltam.length < todas.length;
    return `<div class="etapa"><b>${esc(quandoSai(v))}</b></div>${redesDaPublicacao(v)}<p class="etapa explica">${umas ? `${esc(nomesDasRedes(faltam, 'o ').replace(/^o/, 'O'))} ainda não ${faltam.length > 1 ? 'confirmaram' : 'confirmou'}. Veja lá: se o post está lá,` : 'O Post for Me não disse se este post saiu. Veja nas suas redes: se ele está lá,'} clique em <b>Já saiu</b>. Se não está, ${saiu ? 'clique em <b>Não saiu</b>: o que já saiu continua no ar, e dá pra tentar de novo só no que falta.' : 'volte pra aprovação e escolha outra data.'}</p>
      <div class="acoes"><button data-acao="ja-saiu">Já saiu</button><button data-acao="nao-saiu">${saiu ? 'Não saiu' : 'Voltar pra aprovação'}</button></div>`;
  }
  return `<div class="etapa"><b>${esc(quandoSai({ publicacao: { ...p, conferirData: null, desistiu: null }, etapa: v.etapa }))}</b></div>${conferindoODeixado(v) ? '<div class="etapa conferindo">Conferindo o agendamento</div>' : ''}${p.conferirData && !p.cancelando ? '<div class="etapa conferindo">Conferindo a data</div>' : ''}${redesDaPublicacao(v)}`
    + (saiu || !podeCancelar(p) ? '' : '<div class="acoes"><button data-acao="cancelar-agendamento">Cancelar agendamento</button></div>');
}
// Links of the posts that are live (a post made by hand has none); a TikTok draft says where it is instead.
export function linksDosPosts(v) {
  const links = Object.values(v.publicacao?.contas || {}).filter(c => c.status === 'publicado' && (soRascunho(c) || urlSegura(c.link)))
    .map(c => (soRascunho(c) ? `${esc(rotuloConta(c))} · ${esc(NO_RASCUNHO)}` : linkDaConta(c, rotuloConta(c))));
  return links.length ? `<div class="links-posts">${links.join(' · ')}</div>` : '';
}
