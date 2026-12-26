// The two windows of the calendar: "Programar conteúdo", which fills a day with what has no date, an idea of the Pesquisa or something new, and "Mudar data" of
// one content. Both only write down a day: who publishes is the approval.
import { comHora, comoEsta, dataDe, podeMudarData, porDia } from '../lib/calendario.mjs';
import { diaLocal } from '../lib/dia.mjs';
import { ehCarrossel, nomeDoServico, semConfirmacao } from '../lib/ficha.mjs';
import { api } from './api.js';
import { atrasados, avisarMarcado, mudarData, porExtenso } from './calendario.js';
import { aoAbrir, aoFechar, registrarCamada } from './camadas.js';
import { grupo, imagem, selo } from './cartoes.js';
import { cliqueNoFundo, segueNoMesmoPonto, segurarSegundoClique, telaQueMuda } from './cliques.js';
import { abrirSala, aoMudarSala } from './janela.js';
import { coresDaSala } from './layout.js';
import { edicaoNoComputador } from './no-computador.js';
import { perguntarCarrossel } from './novo-carrossel.js';
import { paraCampo } from './publicar.js';
import { $, avisar, comeco, esc, esquecer, guardarRascunhos, horaTexto, pintar, rascunho } from './util.js';

const PRG = '#programar', MUD = '#mudar-data', TEMA = 'programar-tema', aberta = id => $(id).classList.contains('aberta');
const abrir = (id, quem) => { $(id).classList.add('aberta'); aoAbrir(id.slice(1), quem); }, fechar = id => { if (!aberta(id)) return; $(id).classList.remove('aberta'); aoFechar(id.slice(1)); };

// ---- Programar conteúdo ----
let ideias = [], todas = false, ocupado = false, lista = telaQueMuda(); // `todas`: the ideas beyond the first ones too
const PRIMEIRAS = 4, dia = () => $('#programar-quando').value;
export const diaDaGravacao = () => comHora(dia(), null, Date.now()); // when the file is asked for: the window is gone when it arrives
const oQueFaltaNoDia = () => (!dia() ? 'Escolha o dia.' : dia() < diaLocal() ? 'Escolha um dia de hoje em diante.' : '');
const linha = ({ atributo, img = '', tipo = '', nome, sobre }) => `<button type="button" class="pra-programar" ${atributo}>${img ? `<span class="mini">${img}</span>` : tipo && selo(tipo)}<span><b>${esc(comeco(nome))}</b><small>${esc(sobre)}</small></span></button>`;
function pintarLista() {
  const estado = window.ESC.ultimoEstado, { videos } = estado, velhos = atrasados(videos, Date.now()), soltos = porDia(videos).semData.filter(v => !podeMudarData(v)), vista = todas ? ideias : ideias.slice(0, PRIMEIRAS), resto = ideias.length - vista.length;
  const conteudo = (v, mais = '') => linha({ atributo: `data-solto="${esc(v.id)}"`, img: imagem(v), tipo: ehCarrossel(v) ? 'Carrossel' : 'Vídeo', nome: v.tema || v.id, sobre: comoEsta(v, estado).texto + mais });
  const mudou = pintar($('#programar-lista'), grupo('Passaram do dia', velhos.length ? `<p class="o-que-fazer">Escolha o dia e clique no conteúdo.</p>${velhos.map(v => conteudo(v, ` · era pra ${horaTexto(dataDe(v).em)}${semConfirmacao(v) ? ' · abra pra dizer se saiu' : ''}`)).join('')}` : '') + grupo('Sem data', soltos.map(v => conteudo(v)).join(''))
    + grupo('Ideias da Pesquisa', vista.map(i => linha({ atributo: `data-da-ideia="${esc(i.id)}"`, nome: i.titulo, sobre: 'Vira vídeo, e o Roteiro já começa a escrever' })).join('') + (resto ? `<button type="button" class="link" data-todas>Ver as outras ${resto}</button>` : ''))
    + (velhos.length || soltos.length || ideias.length ? '' : '<p class="etapa">Nada esperando uma data. Comece um novo aqui embaixo.</p>'));
  $(`${PRG} [data-arquivo]`).textContent = edicaoNoComputador() ? 'Escolher uma gravação' : 'Mandar uma gravação';
  const falta = oQueFaltaNoDia(); $('#programar-nome-do-dia').textContent = falta ? '' : porExtenso(dia());
  for (const b of document.querySelectorAll(`${PRG} :is([data-solto], [data-da-ideia], [data-novo], [data-arquivo])`)) b.disabled = !!falta || ocupado;
  return mudou;
}
export const atualizarProgramar = () => { if (aberta(PRG) && pintarLista()) lista.mudou(); };
const dizer = texto => { $('#programar-erro').textContent = texto; };
function escrever(sim) { $('#programar-ideia').hidden = !sim; $('#programar-jeitos').hidden = sim; }
export function abrirProgramar(qual) {
  todas = false; lista = telaQueMuda(); $('#programar-quando').min = diaLocal(); $('#programar-quando').value = qual; dizer(''); $('#programar-tema').value = rascunho(TEMA); escrever(!!rascunho(TEMA).trim()); pintarLista(); abrir(PRG); $(`${PRG} .rolar`).scrollTop = 0; $('#programar-titulo').focus({ preventScroll: true });
  api.get('/api/ideias').then(b => { ideias = b.ideias.filter(i => i.status === 'nova' && i.pastaId !== null && i.trabalho !== 'modificar').sort((x, y) => y.criadaEm - x.criadaEm || x.numero - y.numero); pintarLista(); }).catch(e => console.warn('ideias:', e.message)); // the rest of the window does not depend on them
}
export const fecharProgramar = () => fechar(PRG);
// Runs one of the ways of filling the day. The window only closes after it worked. `fn` → what went wrong, or nothing.
async function fazer(fn) {
  if (ocupado) return; ocupado = true; dizer(''); pintarLista();
  try { const erro = await fn(comHora(dia(), null, Date.now())); if (erro) dizer(erro); else if (erro !== false) fecharProgramar(); } catch (e) { dizer(e.message); } finally { ocupado = false; pintarLista(); }
}
// Something that was just made for that day: on the calendar at once.
async function nasceu(v, texto) { await window.ESC.lerEstado(); avisarMarcado(texto, dataDe(v)?.em); }
const JEITOS = {
  ideia: () => { escrever(true); $('#programar-tema').focus(); },
  voltar: () => { escrever(false); $(`${PRG} [data-novo="ideia"]`).focus(); },
  mandar: () => fazer(async em => { const tema = rascunho(TEMA).trim(); if (!tema) { $('#programar-tema').focus(); return 'Escreva a ideia do vídeo.'; } const v = await api.post('/api/ideia', { tema, pularPesquisa: true, dataPlanejada: em }); esquecer(TEMA); await nasceu(v, 'A ideia foi pro Roteiro, marcada pra'); }),
  // `false`: she gave up on the other window, and this one stays.
  carrossel: () => fazer(async em => { let v; const pedido = await perguntarCarrossel({ comTexto: true, sobre: `Marcado pra ${porExtenso(dia())}. O Roteiro escreve, a Edição monta e você aprova tudo no fim.`, enviar: async p => { v = await api.post('/api/carrosseis', { ...p, dataPlanejada: em }); } }); if (!pedido) return false; await nasceu(v, 'O carrossel já está com o Roteiro, marcado pra'); }),
};
const daIdeia = id => fazer(async em => { const v = await api.post(`/api/ideias/${encodeURIComponent(id)}/aprovar`, { dataPlanejada: em }); await nasceu(v, 'A ideia virou vídeo, marcado pra'); });
// One nobody knows if it went out gets no other day before she says it: that is in the post.
const oSolto = id => { const v = window.ESC.ultimoEstado.videos.find(x => x.id === id); return v && semConfirmacao(v) ? abrirSala('postagem', { item: id }) : fazer(() => mudarData(id, comHora(dia(), v, Date.now()))); };

// ---- Mudar data ----
let deQuem = null; // the id of the content
const amanha = () => { const h = new Date(); return diaLocal(new Date(h.getFullYear(), h.getMonth(), h.getDate() + 1)); };
export function abrirMudarData(v) {
  const quando = dataDe(v), agendado = quando?.de === 'agendado'; deQuem = v.id;
  $('#mudar-data-titulo').textContent = quando ? 'Mudar data' : 'Marcar data'; $('#mudar-data-nome').textContent = comeco(v.tema || v.id); $('#mudar-data-erro').textContent = '';
  // One whose day is gone, or that has none, begins on tomorrow, at the hour it has.
  $('#mudar-data-quando').value = paraCampo(quando && new Date(quando.em) > new Date() ? quando.em : comHora(amanha(), v, Date.now()));
  $('#mudar-data-explica').textContent = agendado ? `Este post já está agendado: a data muda no ${nomeDoServico(v.publicacao)} também. Pra tirar a data, cancele o agendamento primeiro.` : 'O dia é só um plano: nada sai sem você aprovar.';
  $('#mudar-data-tirar').hidden = quando?.de !== 'plano'; esperando(false); abrir(MUD); $('#mudar-data-quando').focus();
}
function esperando(sim) { for (const b of document.querySelectorAll(`${MUD} button:not([data-cancelar])`)) b.disabled = sim; $(`${MUD} .forte`).textContent = sim ? 'Mudando…' : 'Salvar'; }
async function salvarData(em) {
  const id = deQuem; esperando(true); $('#mudar-data-erro').textContent = '';
  const erro = await mudarData(id, em), aqui = aberta(MUD) && deQuem === id; if (aqui) esperando(false); // by now the window may be of another one
  if (!erro) { if (aqui) fechar(MUD); } else if (aqui) { $('#mudar-data-erro').textContent = erro; $('#mudar-data-quando').focus(); } else avisar(erro); // it was closed while the service answered
}

export function iniciarProgramar() {
  const prg = $(PRG), mud = $(MUD); for (const el of [prg, mud]) { el.style.cssText = coresDaSala('postagem'); segurarSegundoClique(el); } guardarRascunhos(prg);
  registrarCamada({ id: 'programar', ordem: 60, neutro: '#programar-titulo', el: () => prg, aberta: () => aberta(PRG), fechar: fecharProgramar }); registrarCamada({ id: 'mudar-data', ordem: 60, el: () => mud, aberta: () => aberta(MUD), fechar: () => fechar(MUD) });
  aoMudarSala(() => { fecharProgramar(); fechar(MUD); }); // going to another place, by a notice
  prg.addEventListener('click', e => {
    if (cliqueNoFundo(e, prg) && !segueNoMesmoPonto()) return fecharProgramar(); // nor the second click of who opened it
    const b = e.target.closest('button'); if (!b || b.disabled) return; const d = b.dataset;
    if (d.fechar !== undefined) fecharProgramar(); else if (d.novo) JEITOS[d.novo](); else if (d.todas !== undefined) { todas = true; pintarLista(); }
    else if (lista.cedo()) return; else if (d.solto) oSolto(d.solto); else if (d.daIdeia) daIdeia(d.daIdeia);
  });
  prg.addEventListener('input', () => { dizer(oQueFaltaNoDia()); pintarLista(); });
  $('#programar-ideia').addEventListener('submit', e => { e.preventDefault(); JEITOS.mandar(); });
  mud.addEventListener('click', e => { if ((cliqueNoFundo(e, mud) && !segueNoMesmoPonto()) || e.target.closest('[data-cancelar]')) fechar(MUD); else if (e.target.closest('#mudar-data-tirar')) salvarData(null); });
  mud.querySelector('form').addEventListener('submit', e => { e.preventDefault(); const quando = new Date($('#mudar-data-quando').value); if (isNaN(quando)) { $('#mudar-data-erro').textContent = 'Escolha o dia e a hora.'; $('#mudar-data-quando').focus(); } else salvarData(quando.toISOString()); });
}
