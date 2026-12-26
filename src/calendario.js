// The calendar of the Postagem: the week or the month with everything that is being made, each content on its day. The day is only a plan: what goes out is
// what was approved. A card is dragged with the mouse, or changes by "Mudar data" (src/programar.js, with the window that fills an empty day). Which date,
// state and place each one has is of lib/calendario.mjs; here it is only drawn. No import that needs the page (tests/tela-do-calendario.test.mjs).
import { andar, comHora, comoEsta, dataDe, mesDe, noutraConta, passouDoDia, podeMudarData, porDia, semanaDe } from '../lib/calendario.mjs';
import { diaLocal } from '../lib/dia.mjs';
import { ehCarrossel, envioQueSaiu, nomeDoServico, semConfirmacao } from '../lib/ficha.mjs';
import { api } from './api.js';
import { registrarCamada } from './camadas.js';
import { imagem } from './cartoes.js';
import { abrirSala, aoMudarSala, salaAberta } from './janela.js';
import { comoSaiu, conferindoODeixado } from './publicar.js';
import { $, avisar, comeco, esc, horaTexto, plural, tirarAviso, tirarAvisoDe } from './util.js';

// ---- the names of the days ----
const SEMANA = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'], NO_MES = 3; // how many cards a day shows in the month
const data = dia => { const [a, m, d] = dia.split('-').map(Number); return new Date(a, m - 1, d); }, numero = dia => Number(dia.slice(8)), escrito = (dia, como) => data(dia).toLocaleDateString('pt-BR', como);
export const porExtenso = dia => escrito(dia, { weekday: 'long', day: 'numeric', month: 'long' });
export function nomeDoPeriodo(visao, dia) {
  const inteiro = d => escrito(d, { month: 'long', year: 'numeric' }), semana = semanaDe(dia), [de, ate] = visao === 'semana' ? [semana[0], semana[6]] : [dia, dia];
  return de.slice(0, 7) === ate.slice(0, 7) ? inteiro(de) : `${de.slice(0, 4) === ate.slice(0, 4) ? escrito(de, { month: 'long' }) : inteiro(de)} e ${inteiro(ate)}`;
}

// ---- what is on the screen ---- (as long as the page is open)
let modo = 'posts', visao = 'semana', onde = null; // `onde`: a day of the period; null follows today, also when midnight passes
const mudando = new Set(); // videos whose new date was asked for and not confirmed
let todosSoltos = false; // the ones without a date, beyond the first row too
let arrasto = null, ultimo = ''; // the card in the air, and what was drawn before it: nothing is drawn again under it
let s = null; // the section of the Postagem
export const noCalendario = () => modo === 'calendario';
const agoraNaTela = () => ({ agora: Date.now(), visao, onde, mudando, todosSoltos });
const semanasDe = ({ agora, visao: v = 'semana', onde: o = null }) => { const dia = o ?? diaLocal(new Date(agora)); return v === 'semana' ? [semanaDe(dia)] : mesDe(dia); };

// The ones whose day is gone without going out, or without anybody knowing if they did, the oldest first; `antes`: only the ones of before that day.
export const atrasados = (videos, agora, antes = null) => videos.filter(v => (semConfirmacao(v, agora) || (passouDoDia(v, agora) && !podeMudarData(v, agora))) && (!antes || diaLocal(new Date(dataDe(v).em)) < antes)).sort((a, b) => Date.parse(dataDe(a).em) - Date.parse(dataDe(b).em));

// ---- the drawing ----
const largo = () => matchMedia('(min-width: 900px)').matches; // the same width as in src/shell.html
const DESENHO = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2.5 3.5h11v10h-11zM2.5 6.7h11M5.5 1.8v3M10.5 1.8v3"/></svg>'; // in the month there is no room for the words: a small calendar, on the card under the mouse
function cartao(v, { estado, agora, visao: vista, mudando: indo = new Set(), aMais = false }) {
  const quando = dataDe(v), { cor, texto, nota } = comoEsta(v, { ...estado, agora }), vai = indo.has(v.id), muda = !vai && !semMudar(v, agora), nome = comeco(v.tema || v.id), img = imagem(v), id = esc(v.id), pede = quando ? 'Mudar data' : 'Marcar data';
  const recados = vai ? [['', 'Mudando…']] : [v.publicacao?.cancelando ? [' longo', `Cancelando no ${nomeDoServico(v.publicacao)}…`] : conferindoODeixado(v) ? [' longo', 'Conferindo o agendamento'] : v.publicacao?.conferirData ? ['', 'Conferindo a data'] : passouDoDia(v, agora) ? [' passou', 'Passou do dia'] : quando?.de === 'sugestao' ? ['', 'Dia sugerido'] : null, nota && ['', nota], v.envioAnterior?.saiu ? [envioQueSaiu(v) ? ' longo' : ' longo passou', `O envio anterior ${esc(comoSaiu(v.envioAnterior.saiu))}`] : v.envioAnterior?.semResposta ? [' longo', `Pode haver um envio antigo no ${nomeDoServico(v.envioAnterior)}`] : noutraConta(v) && [' longo', `Pode haver um envio antigo em outra conta do ${nomeDoServico(noutraConta(v))}`]].filter(Boolean);
  return `<article class="cartao-do-dia${aMais ? ' a-mais' : ''}${vai ? ' indo' : ''}" data-id="${id}" data-estado="${cor}"${muda ? ' data-move' : ''}><button class="abre" data-acao="ver-video" data-video="${id}" data-foco="cartao-${id}" title="${esc(nome)}">`
    + `<span class="de-cima">${img ? `<span class="mini">${img}</span>` : ''}<span class="quando-e-que">${quando ? `<b class="hora">${escritaDaHora(quando.em)}</b>` : ''}<span class="tipo">${ehCarrossel(v) ? 'Carrossel' : 'Vídeo'}</span></span></span>`
    + `<b class="nome">${esc(nome)}</b><span class="como-esta"><span class="estado">${texto}</span>${vista === 'mes' && quando ? `<span class="hora-no-mes">${escritaDaHora(quando.em)}</span>` : ''}</span>${recados.map(([classe, r]) => `<span class="recado-do-dia${classe}">${r}</span>`).join('')}</button>`
    + `${muda ? `<button class="mudar" data-mudar-data="${id}" data-foco="mudar-${id}" aria-label="${pede}: ${esc(nome)}"${vista === 'mes' && quando ? ` title="${pede}">${DESENHO}<span>${pede}</span>` : `>${pede}`}</button>` : ''}</article>`;
}
const escritaDaHora = em => new Date(em).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
// The empty part of a day is a button. In the month the keyboard goes by the button on top, which asks for the day too: here it would be up to 35 stops.
function celula(dia, lista, o) {
  const hoje = diaLocal(new Date(o.agora)), mes = o.visao === 'mes', passou = dia < hoje, mais = mes ? lista.length - NO_MES : 0;
  const classes = ['dia', passou && 'passado', dia === hoje && 'hoje', mes && dia.slice(0, 7) !== o.mes && 'fora', lista.length && 'tem'].filter(Boolean).join(' '), nome = porExtenso(dia);
  return `<div class="${classes}" data-dia="${dia}" role="group" aria-label="${nome}${dia === hoje ? ', hoje' : ''}"><div class="nome-do-dia"><span class="numero">${numero(dia)}</span><span class="por-extenso">${dia === hoje ? 'Hoje, ' : ''}${nome}</span></div>`
    + lista.map((v, i) => cartao(v, { ...o, aMais: mes && i >= NO_MES })).join('') + (mais > 0 ? `<button class="mais" data-mais="${dia}" data-foco="mais-${dia}" aria-label="Mais ${mais} em ${nome}">mais ${mais}</button>` : '')
    + (passou ? '' : `<button class="no-vazio" data-programar="${dia}" data-foco="dia-${dia}"${mes ? ' tabindex="-1"' : ''} aria-label="Programar conteúdo: ${nome}"><span>+ Programar</span></button>`) + '</div>';
}
const seta = (qual, texto, rotulo) => `<button class="redondo" data-cal="${qual}" data-foco="cal-${qual}" aria-label="${rotulo}" title="${rotulo}">${texto}</button>`;
// `o`: { agora, visao, onde, mudando }.
export function telaDoCalendario(estado, o) {
  o = { visao: 'semana', onde: null, ...o, estado }; const { videos } = estado, { dias, semData } = porDia(videos), semanas = semanasDe(o), hoje = diaLocal(new Date(o.agora)), dia = o.onde ?? hoje, mes = o.visao === 'mes', vazio = !dias.size && !semData.length, programar = classe => `<button${classe} data-programar="" data-foco="${classe ? 'cal' : 'cal-de-cima'}-programar">Programar conteúdo</button>`;
  const barra = `<div class="cal-barra" data-parte="barra"><div class="ir-e-vir">${seta('antes', '‹', mes ? 'Mês anterior' : 'Semana anterior')}<button data-cal="hoje" data-foco="cal-hoje">Hoje</button>${seta('depois', '›', mes ? 'Próximo mês' : 'Próxima semana')}</div><h3 class="periodo" aria-live="polite">${nomeDoPeriodo(o.visao, dia)}</h3>`
    + `<span class="escolher-visao"><select data-cal-visao data-foco="cal-visao" aria-label="Ver por semana ou por mês">${[['semana', 'Semanal'], ['mes', 'Mensal']].map(([k, nome]) => `<option value="${k}"${k === o.visao ? ' selected' : ''}>${nome}</option>`).join('')}</select></span>${programar(vazio ? '' : ' class="forte"')}</div>`;
  // Out of the view on Sunday, they would be forgotten. In the month, from the 1st: the list of the narrow screen has no days of other months.
  const { length: velhos } = atrasados(videos, o.agora, mes ? `${dia.slice(0, 7)}-01` : semanas[0][0]), atraso = `<div class="atrasados" data-parte="atrasados">${velhos ? `<span>${plural(velhos, 'conteúdo passou do dia', 'conteúdos passaram do dia')}</span><button class="link" data-atrasados data-foco="cal-atrasados" aria-label="Remarcar o que passou do dia">Remarcar</button>` : ''}</div>`;
  const nomes = semanas[0].map((d, i) => `<span class="${mes ? '' : d === hoje ? 'hoje' : d < hoje ? 'passado' : ''}">${SEMANA[i]}${mes ? '' : ` ${numero(d)}`}</span>`).join('');
  const grade = `<div class="rolagem" data-parte="dias"><div class="nomes-dos-dias" aria-hidden="true">${nomes}</div><div class="semanas${mes ? ' mes' : ''}">${semanas.map(l => `<div class="semana">${l.map(d => celula(d, dias.get(d) || [], { ...o, mes: dia.slice(0, 7) })).join('')}</div>`).join('')}</div>`
    + `${vazio ? `<div class="vazio-de-tudo"><h3>Veja a sua semana inteira aqui</h3><p>Dê um dia pra cada conteúdo e saiba, numa olhada, o que sai, o que falta e que dia está vazio.</p>${programar(' class="forte"')}</div>` : ''}</div>`;
  const soltos = semData.length ? `<div class="soltos${o.todosSoltos ? ' todos' : ''}">${semData.map(v => cartao(v, o)).join('')}<button class="mais-soltos" data-soltos data-foco="cal-soltos" aria-expanded="${!!o.todosSoltos}" hidden></button></div>` : '';
  return `<div class="calendario">${barra}${atraso}${grade}<div class="sem-data" data-parte="sem-data" data-sem-data><div class="sobre-sem-data">${semData.length ? `<h3>Sem data (${semData.length})</h3>` : ''}<p>${semData.length ? '<span class="de-arrastar">Arraste pra um dia, ou clique em Marcar data. </span>' : ''}${videos.some(v => ['publicando', 'agendado'].includes(v.etapa)) ? 'O dia é só um plano, menos no que está <b>Agendado</b>: esse sai sozinho, na hora marcada.' : 'O dia é só um plano: nada sai sem você aprovar.'}</p></div>${soltos}</div></div>`;
}
export const htmlDoCalendario = estado => (arrasto ? ultimo : ultimo = telaDoCalendario(estado, agoraNaTela()));

// The ones without a date take one row: "mais N" stands for who does not fit in it and opens the others. How many fit is only known on the screen, so
// it is painted after each drawing. The narrow window has them one under the other, at the end of the list, and shows them all.
export function umaFila(el) {
  const caixa = el.querySelector('.soltos'); if (!caixa?.clientWidth) return; const botao = caixa.lastElementChild, cartoes = [...caixa.children].slice(0, -1), VAO = 8;
  for (const c of cartoes) c.classList.remove('sobra'); botao.hidden = true; if (!largo()) return;
  const larguras = cartoes.map(c => c.getBoundingClientRect().width + VAO), somar = n => larguras.slice(0, n).reduce((a, b) => a + b, 0) - VAO, cabe = caixa.clientWidth; if (somar(cartoes.length) <= cabe) return;
  botao.hidden = false; if (todosSoltos) { botao.textContent = 'mostrar menos'; return; }
  let n = cartoes.length - 1; botao.textContent = `mais ${n}`; const doBotao = botao.getBoundingClientRect().width + VAO; while (n > 1 && somar(n) + doBotao > cabe) n--;
  cartoes.forEach((c, i) => c.classList.toggle('sobra', i >= n)); botao.textContent = `mais ${cartoes.length - n}`; botao.setAttribute('aria-label', `Mais ${cartoes.length - n} sem data`);
}

// ---- going around ----
// Where "Programar conteúdo" opens: the first empty day in view, from today on.
export function diaPraProgramar({ videos }, o = agoraNaTela()) {
  const hoje = diaLocal(new Date(o.agora)), { dias } = porDia(videos), mes = (o.onde ?? hoje).slice(0, 7), vista = semanasDe(o).flat().filter(d => d >= hoje && (o.visao !== 'mes' || d.slice(0, 7) === mes));
  return vista.find(d => !dias.has(d)) ?? vista[0] ?? hoje;
}
// Another period begins from the top. `mostrar`: the day to bring into view; without one, today, when the month on the screen is this one.
export function irParaDia(dia, mostrar = null) {
  onde = dia; s.desenhar(); for (const d of semanasDe(agoraNaTela()).flat()) tirarAvisoDe(`dia-${d}`); const rola = s.el.querySelector('.calendario .rolagem'), hoje = diaLocal(); if (!rola) return;
  rola.scrollTop = $('#sala-corpo').scrollTop = 0; mostrar ??= visao === 'mes' && (dia ?? hoje).slice(0, 7) === hoje.slice(0, 7) ? hoje : null;
  if (mostrar) s.el.querySelector(`[data-dia="${mostrar}"]`).scrollIntoView({ block: 'nearest' });
}
export function mudarModo(novo) {
  desistir(); modo = novo; for (const b of $('#sala-modos').children) b.setAttribute('aria-pressed', b.dataset.modo === modo);
  if (noCalendario()) irParaDia(onde); else s.desenhar();
}

// ---- changing the day ----
const oVideo = id => window.ESC.ultimoEstado.videos.find(v => v.id === id);
// Its date belongs to the account it went by.
const semMudar = (v, agora) => (v.deOutraConta && ['agendado', 'publicando'].includes(v.etapa) ? 'Este post está em outra conta do Zernio. Entre nela pra mudar a data.' : podeMudarData(v, agora));
const oQueImpede = v => (!v || v.etapa === 'cancelado' ? 'Esse conteúdo não está mais no calendário.' : mudando.has(v.id) ? 'A data desse conteúdo ainda está mudando. Espere um pouco e tente de novo.' : semMudar(v));
// Says when it was put and, with that day out of the view (or in another room by now), takes her there. `desfazer`: what the button does, if it can be undone.
export function avisarMarcado(texto, em, desfazer = null) {
  if (!em) return avisar(texto.replace(/,? marcad[oa] pra$/, ', sem data.')); // it did not keep the day
  const dia = diaLocal(new Date(em)), aVista = salaAberta() === 'postagem' && noCalendario() && semanasDe(agoraNaTela()).flat().includes(dia);
  const ver = () => { if (!noCalendario()) mudarModo('calendario'); abrirSala('postagem', { chave: 'lista' }); irParaDia(dia, dia); };
  avisar(`${texto} ${horaTexto(em)}.`, [...(aVista ? [] : [['Ver no calendário', ver]]), ...(desfazer ? [['Desfazer', desfazer]] : [])], null, `dia-${dia}`, !aVista && salaAberta() === 'postagem' && noCalendario()); // the card has just left the screen: the notice is all there is of it
}
// `em`: ISO or null (no date). → what went wrong, or null. Until it is confirmed the card stays where it was. `voltando`: it is the undoing of another change,
// by the same way (a scheduled post changes at its service again).
export async function mudarData(id, em, voltando = false) {
  const era = oVideo(id), nao = oQueImpede(era); if (nao) return nao;
  const nome = comeco(era.tema || id); let erro = null; mudando.add(id); s.desenhar();
  try { await api.post(`/api/videos/${encodeURIComponent(id)}/data`, { em, ...(voltando && { desfazer: true }) }); } catch (e) { erro = e; }
  // Also after an error: the date may have changed and only the answer was lost.
  await window.ESC.lerEstado(); mudando.delete(id); s.desenhar();
  const v = oVideo(id), ficou = v && dataDe(v);
  const foi = em ? ficou?.em === em : !!era.dataPlanejada && !!v && !v.dataPlanejada && ['sugestao', undefined].includes(ficou?.de);
  if (erro && !foi) return erro.message;
  const tinha = dataDe(era), desfazer = voltando ? null : () => mudarData(id, ['plano', 'agendado'].includes(tinha?.de) ? tinha.em : null, true).then(e => { if (e) avisar(e); });
  if (em) avisarMarcado(`“${nome}” ${voltando ? 'voltou' : 'está marcado'} pra`, ficou?.em ?? em, desfazer); else avisar(ficou ? `Sem a sua data, vale o dia sugerido: ${horaTexto(ficou.em)}.` : `“${nome}” ficou sem data.`, desfazer && 'Desfazer', desfazer);
  return null;
}

// ---- dragging, with the mouse ----
const COMECA = 6, BORDA = 44; // px: less than the first is a click that trembled; closer than the second to the edge, the month rolls
let desistir = () => {}; // gives up the card in the air, whatever else is going on
function ligarArrasto(el) {
  // From the press to the release of one pointer; the others (a finger on the screen) are not heard meanwhile. Only the id of the content: until the
  // card is in the air the state goes on being drawn, and the element that was pressed may be another one by then. `largou`: given up, still pressed.
  let gesto = null, engolir = false;
  const tirarMarca = () => el.querySelector('.alvo')?.classList.remove('alvo');
  function limpar() {
    if (arrasto) { clearInterval(arrasto.rolar); arrasto.rola.scrollTop -= arrasto.rolou; } arrasto = null; // where she was, and not where the drag took it
    el.classList.remove('arrastando'); tirarMarca();
    for (const f of document.querySelectorAll('.fantasma')) f.remove(); for (const c of el.querySelectorAll('.levado')) c.classList.remove('levado');
  }
  // What is under the mouse: a day, the place without a date, or neither. `recusa`: why it does not go there; without one, it is where it already is.
  function embaixo(x, y) {
    const sob = document.elementFromPoint(x, y), dia = sob?.closest('#sec-postagem [data-dia]'), fora = sob?.closest('#sec-postagem [data-sem-data]'); if (!dia && !fora) return {};
    const v = oVideo(arrasto.id), nao = oQueImpede(v), quando = v && dataDe(v), d = dia?.dataset.dia; if (nao) return { recusa: nao };
    if (dia) return d < diaLocal() ? { recusa: 'Escolha um dia de hoje em diante.' } : quando && d === diaLocal(new Date(quando.em)) ? {} : { onde: dia, em: comHora(d, v, Date.now()) };
    return quando?.de === 'plano' ? { onde: fora, em: null } : { recusa: quando?.de === 'agendado' ? 'Pra tirar a data, cancele o agendamento primeiro.' : quando?.de === 'sugestao' ? 'Esse dia é só uma sugestão. Escolha outro ou deixe assim.' : undefined };
  }
  function mover(x, y) {
    Object.assign(arrasto, { x, y }); arrasto.fantasma.style.transform = `translate(${x - arrasto.dx}px, ${y - arrasto.dy}px) rotate(1.5deg)`;
    const alvo = embaixo(x, y).onde; if (!alvo?.classList.contains('alvo')) { tirarMarca(); alvo?.classList.add('alvo'); }
  }
  function comecar() {
    const c = el.querySelector(`.cartao-do-dia[data-move][data-id="${CSS.escape(gesto.id)}"]`); if (!c?.checkVisibility()) { gesto = null; return; } // it left, or cannot change any more
    try { el.setPointerCapture(gesto.pointerId); } catch { gesto = null; return; } // that pointer is over
    const caixa = c.getBoundingClientRect(), fantasma = c.cloneNode(true); tirarAviso(); fantasma.classList.add('fantasma'); fantasma.inert = true; fantasma.style.width = `${caixa.width}px`;
    // What scrolls is the days or, in the narrow window, the whole room, under the bar that stays on top.
    const dias = el.querySelector('.calendario .rolagem'), estreita = !largo(), rola = estreita ? $('#sala-corpo') : dias, barra = el.querySelector('.cal-barra');
    const rolar = setInterval(() => {
      const r = rola.getBoundingClientRect(), topo = estreita ? barra.getBoundingClientRect().bottom : r.top, { x, y } = arrasto, passo = x < r.left || x > r.right ? 0 : y > topo && y < topo + BORDA ? -9 : y < r.bottom && y > r.bottom - BORDA ? 9 : 0; if (!passo) return;
      const era = rola.scrollTop; rola.scrollTop += passo; arrasto.rolou += rola.scrollTop - era; mover(x, y);
    }, 16);
    arrasto = { id: gesto.id, fantasma, rolar, rola, rolou: 0, dx: Math.min(gesto.x - caixa.left, caixa.width), dy: gesto.y - caixa.top }; $('#sala').append(fantasma); c.classList.add('levado'); el.classList.add('arrastando');
  }
  desistir = () => { if (gesto) gesto.largou = true; if (!arrasto) return; limpar(); s.desenhar(); };
  const meu = e => e.pointerId === gesto?.pointerId;
  el.addEventListener('pointerdown', e => {
    if (gesto && !meu(e)) return; if (arrasto) desistir(); limpar(); gesto = null;
    const c = e.target.closest('.cartao-do-dia[data-move]'); if (c && !e.button && e.pointerType !== 'touch' && !e.target.closest('.mudar')) gesto = { id: c.dataset.id, pointerId: e.pointerId, x: e.clientX, y: e.clientY, largou: false };
  });
  // On the window: it may be let go anywhere.
  addEventListener('pointermove', e => {
    if (!meu(e)) return; if (!e.buttons) { desistir(); gesto = null; return; } // it was let go where nobody tells
    if (!arrasto && !gesto.largou && Math.hypot(e.clientX - gesto.x, e.clientY - gesto.y) >= COMECA) comecar();
    if (arrasto) mover(e.clientX, e.clientY);
  });
  addEventListener('pointerup', e => {
    if (!meu(e)) return; const { largou, id } = gesto; gesto = null;
    if (arrasto || largou) { engolir = true; setTimeout(() => { engolir = false; }); } // the click that comes with it opens nothing
    if (!arrasto) return;
    const { onde: alvo, em, recusa } = embaixo(e.clientX, e.clientY); limpar();
    if (alvo) mudarData(id, em).then(erro => { if (erro) avisar(erro); }); else { s.desenhar(); if (recusa) avisar(recusa); }
  });
  const acabou = e => { if (meu(e)) { desistir(); gesto = null; } }; addEventListener('pointercancel', acabou); el.addEventListener('lostpointercapture', acabou); // after a release there is nothing left to give up
  aoMudarSala(() => desistir());
  // Before src/cliques.js: the click of a drag is no click at all, nor is the tap of a finger while the mouse holds a card (the keyboard has no pointer).
  addEventListener('click', e => { if (engolir || (gesto && e.pointerId > 0 && !meu(e))) { e.preventDefault(); e.stopImmediatePropagation(); } }, true);
  el.addEventListener('dragstart', e => { if (e.target.closest('.calendario')) e.preventDefault(); }); // the picture, by the browser
  // Esc gives up the drag, and only that.
  registrarCamada({ id: 'arrasto', ordem: 31, neutro: '.sala-caixa', el: () => $('#sala'), aberta: () => !!arrasto, fechar: () => desistir() });
}

// ---- the clicks ----
let janelas = null; // { programar(dia), mudarData(video) }: src/programar.js
const IR = { antes: () => irParaDia(andar(onde ?? diaLocal(), visao, -1)), depois: () => irParaDia(andar(onde ?? diaLocal(), visao, 1)), hoje: () => irParaDia(null) };
export function cliqueNoCalendario(d) { // during a drag it can only be the keyboard: what was asked now is what counts
  desistir(); if (d.cal) IR[d.cal]();
  else if (d.programar !== undefined) janelas.programar(d.programar || diaPraProgramar(window.ESC.ultimoEstado));
  else if (d.atrasados !== undefined) janelas.programar(diaPraProgramar(window.ESC.ultimoEstado));
  else if (d.mudarData) janelas.mudarData(oVideo(d.mudarData));
  else if (d.soltos !== undefined) { todosSoltos = !todosSoltos; s.desenhar(); }
  else if (d.mais) { visao = 'semana'; irParaDia(d.mais); s.el.querySelector(`[data-dia="${d.mais}"] button`).focus({ preventScroll: true }); }
}
export function iniciarCalendario(secao, abrem) {
  s = secao; janelas = abrem; ligarArrasto(s.el);
  $('#sala-modos').addEventListener('click', e => { const b = e.target.closest('button'); if (b && b.dataset.modo !== modo) mudarModo(b.dataset.modo); });
  aoMudarSala(sala => { $('#sala-modos').hidden = sala !== 'postagem'; });
  s.el.addEventListener('change', e => { if (e.target.dataset.calVisao !== undefined) { desistir(); visao = e.target.value; irParaDia(onde); } });
  new ResizeObserver(() => { if (noCalendario()) umaFila(s.el); }).observe(s.el);
  const vendo = s.vendo; s.vendo = id => !noCalendario() && vendo(id); // on the calendar no post is open
}
