// Publishing through Post for Me, on the page: where to post, when, what is scheduled and the links of what is live.
import { api } from './api.js';
import { motivoDaRede } from '../lib/carrossel.mjs';
import { ehCarrossel, jaSaiu, podeCancelar } from '../lib/ficha.mjs';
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
const contasPFM = new Map(); // id → { carregando } | { contas, redes } | { erro }
const escolhas = new Map(); // id → { marcadas: Set|null (null = the networks ticked last time), quando: 'agora'|'agendar'|null (null = not chosen: quandoDe), plano, horario, editado, contra }: `plano` and `contra` are the day planned when it was chosen and when the time was typed
let aoCarregar = () => {};
export const quandoCarregarContas = f => { aoCarregar = f; };
const escolhaDe = id => { let e = escolhas.get(id); if (!e) { e = { marcadas: null, quando: null, plano: null, horario: '', editado: false, contra: null }; escolhas.set(id, e); } return e; };
const marcadasDe = (id, info) => escolhaDe(id).marcadas || new Set((info?.redes || []).filter(r => (info.contas || []).some(c => c.id === r)));
// With a day chosen on the calendar it is to be scheduled, also when that hour is already gone (then another one is asked for): "Publicar agora" is only for
// who clicks on it, never what the button becomes while the page is open.
const quandoDe = v => escolhaDe(v.id).quando ?? (v.dataPlanejada ? 'agendar' : 'agora');
const esquecerHora = e => Object.assign(e, { horario: '', editado: false });
const APROVADO = ['pronto-pra-postar', 'publicando', 'agendado'];
// Every reading of the state: loads the accounts of who got to the approval and forgets the ones of who left it. The time typed for a post, and "agora", served
// for that approval: back here, it starts again from the day planned.
export function cuidarDasContas(estado) {
  for (const v of estado.videos) if (escolhas.has(v.id) && (APROVADO.includes(v.etapa) || jaSaiu(v))) { esquecerHora(escolhas.get(v.id)); escolhas.get(v.id).quando = null; }
  // "Agora" ticked before the day was chosen, or changed, does not count any more, even if that day comes back.
  for (const v of estado.videos) { const e = escolhas.get(v.id); if (e?.quando === 'agora' && e.plano !== (v.dataPlanejada ?? null)) e.quando = null; }
  const pfm = !!estado.conexoes?.postForMe;
  for (const id of [...contasPFM.keys()]) if (!pfm || estado.videos.find(x => x.id === id)?.etapa !== 'aprovacao-pacote') contasPFM.delete(id);
  if (pfm) for (const v of estado.videos) if (v.etapa === 'aprovacao-pacote' && !v.erro && !v.trabalhando && !contasPFM.has(v.id)) {
    contasPFM.set(v.id, { carregando: true });
    api.get('/api/postforme/contas').then(r => contasPFM.set(v.id, { contas: r.contas || [], redes: r.redes || [] })).catch(err => contasPFM.set(v.id, { erro: err.message })).finally(() => aoCarregar());
  }
}

// "Onde postar" + "Quando". Ticks and the date are painted after the render (pintarPublicar), so toggling them never
// changes the HTML that the section compares.
export function blocoPublicar(v) {
  const info = contasPFM.get(v.id), titulo = '<div class="titulo-bloco">Onde postar</div>', carrossel = ehCarrossel(v), trava = carrossel ? ' data-trava' : '', cancelar = `<button data-acao="aprovar"${trava}>Postar na mão</button>`; // the main button is in the bar (barraPublicar)
  if (!info || info.carregando) return `<div class="publicar">${titulo}<div class="etapa">Carregando suas redes…</div><div class="acoes">${cancelar}</div></div>`;
  if (info.erro) return `<div class="publicar">${titulo}<div class="erro">${esc(info.erro)}</div></div>`;
  if (!info.contas.length) return `<div class="publicar">${titulo}<div class="etapa">O Post for Me ainda não tem nenhuma rede conectada. Conecte as suas em <a href="https://app.postforme.dev" target="_blank" rel="noopener">app.postforme.dev</a> ou poste na mão.</div></div>`;
  // A network that does not take this carousel is off, with the reason.
  const redes = info.contas.map(c => { const nao = recusaDe(v, c), aviso = nao || (carrossel ? AVISOS_CARROSSEL : AVISOS_REDE)[c.plataforma]; return `<label class="rede${nao ? ' desligada' : ''}"><input type="checkbox" data-conta="${esc(c.id)}" data-foco="conta-${esc(c.id)}"${nao ? ' disabled' : ''}><span>${esc(rotuloConta(c))}</span></label>`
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
// The main button of a post that can be published: it publishes or, while a choice is missing, goes to it (levarAoQueFalta).
export function barraPublicar(v) {
  const info = contasPFM.get(v.id), trava = ehCarrossel(v) ? ' data-trava' : '';
  if (!info || info.carregando) return '<button class="forte" disabled>Carregando suas redes…</button>';
  return info.erro || !temRede(v, info) ? `<button class="forte" data-acao="aprovar"${trava}>Postar na mão</button>` : `<button class="forte" data-acao="publicar"${trava}>Publicar</button>`;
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
  const e = escolhaDe(v.id), quando = quandoDe(v), marcadas = marcadasDe(v.id, contasPFM.get(v.id));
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
const RASCUNHO = new Set(['tiktok', 'tiktok_business']);
const NO_RASCUNHO = 'chegou como rascunho no app do TikTok: publique de lá';
// One line per network of a publication: where it went, the link when it is live, the error and the way out when it failed.
export function redesDaPublicacao(v) {
  const itens = Object.entries(v.publicacao?.contas || {}).map(([id, c]) => {
    const nome = rotuloConta(c);
    if (c.status === 'publicado' && RASCUNHO.has(c.plataforma)) return `<li>${esc(nome)} · ${esc(NO_RASCUNHO)}</li>`;
    if (c.status === 'publicado') return `<li>${linkDaConta(c, nome)} · no ar</li>`;
    if (c.status === 'manual') return `<li>${esc(nome)} · você postou na mão</li>`;
    if (c.status === 'falhou') return `<li>${esc(nome)} · não deu certo<div class="erro">${esc(c.erro || 'O Post for Me não conseguiu postar.')}</div>
      <div class="acoes"><button data-acao="tentar-rede" data-conta="${esc(id)}">Tentar de novo</button><button data-acao="postar-na-mao" data-conta="${esc(id)}">Postar na mão</button></div></li>`;
    return `<li>${esc(nome)} · esperando sair${c.quando === undefined ? '' : c.quando ? ` em ${esc(horaTexto(c.quando))}` : ', data por confirmar'}</li>`; // `quando`: only while the networks have different dates (lib/remarcar.mjs)
  });
  return itens.length ? `<ul class="redes-agendadas">${itens.join('')}</ul>` : '';
}
export const quandoSai = p => (p?.pedido?.quando && new Date(p.pedido.quando) > new Date() ? `Agendado pra ${horaTexto(p.pedido.quando)}` : 'Publicando agora…');
export function agendado(v) {
  const p = v.publicacao; if (!p) return '';
  const saiu = Object.values(p.contas || {}).some(c => c.status === 'publicado');
  // Same rule as the cancel route: only a schedule still more than 2 minutes away (never a "Publicar agora").
  return `<div class="etapa"><b>${esc(quandoSai(p))}</b></div>${redesDaPublicacao(v)}`
    + (saiu || !podeCancelar(p) ? '' : '<div class="acoes"><button data-acao="cancelar-agendamento">Cancelar agendamento</button></div>');
}
// Links of the posts that are live (a post made by hand has none); a TikTok draft says where it is instead.
export function linksDosPosts(v) {
  const links = Object.values(v.publicacao?.contas || {}).filter(c => c.status === 'publicado' && (RASCUNHO.has(c.plataforma) || urlSegura(c.link)))
    .map(c => (RASCUNHO.has(c.plataforma) ? `${esc(rotuloConta(c))} · ${esc(NO_RASCUNHO)}` : linkDaConta(c, rotuloConta(c))));
  return links.length ? `<div class="links-posts">${links.join(' · ')}</div>` : '';
}
