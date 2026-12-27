// The boss's tab about the month: a talk of two minutes. How the last month went in four lines and two answers, keep or change; whoever changes
// writes a sentence and gets a short plan to approve. Every screen comes from what the server says (GET /api/estrategia, and the answer of each
// action); the only thing that lives here is which field is open. What was written in it is a draft: it outlives a repaint and the closed window.
import { api } from './api.js';
import { nomeDoMes } from '../lib/mes-da-estrategia.mjs';
import { NO_MESMO_MES, planoDoTexto } from '../lib/plano-do-mes.mjs';
import { camadaDeCima, cuidarDoFoco } from './camadas.js';
import { cliqueSemQuerer, telaQueMuda } from './cliques.js';
import { coresDaSala } from './layout.js';
import { $, avisar, comeco, compacto, esc, esquecer, guardarRascunhos, pintar, plural, preencherRascunho, rascunho, temRascunho } from './util.js';

const maiuscula = t => t[0].toUpperCase() + t.slice(1), comAno = mes => `${nomeDoMes(mes)} de ${mes.slice(0, 4)}`;

// ---- what the last month was ----
// The text of the file is all there is when the person changed it by hand.
const focoDe = ({ plano, texto }) => plano?.foco ?? /^Foco: *(.+)$/m.exec(texto)?.[1] ?? comeco(texto);
const comPonto = t => (/[.!?…]$/.test(t) ? t : `${t}.`);
const QUANDO = { '7d': 'em 7 dias', '48h': 'em 48 horas' }; // the views are the ones of that moment, and the network goes on counting
// Only what the summary has: a number, or a comparison, that nobody measured is not said. `ligado`: a service that posts is connected.
export function linhasDoMes({ resumoDoMes: r, atual }, ligado) {
  const mes = nomeDoMes(r.mes), { melhor, pior } = r;
  return [
    r.postados ? `Em ${mes} você postou ${plural(r.postados, 'vez', 'vezes')}.` : r.prontos && `Em ${mes} ${r.prontos === 1 ? 'ficou pronto 1 conteúdo' : `ficaram prontos ${r.prontos} conteúdos`}.`,
    melhor && `Foi melhor: “${melhor.nome}”, ${melhor.views === 1 ? '1 view' : `${compacto.format(melhor.views).replace(/\s/g, ' ')} views`} ${QUANDO[r.marco]}${melhor.vezes ? `, ${melhor.vezes.toLocaleString('pt-BR')}x o que você costuma ter` : ''}.`,
    pior && `Foi pior: “${pior.nome}”.`,
    !r.temNumeros && (!ligado ? 'Os números aparecem aqui quando você ligar a publicação, em Conexões.' : r.postados && 'Os números aparecem aqui depois que a Análise ler os seus posts.'),
    atual ? `Hoje o foco é: ${comPonto(focoDe(atual))}` : 'Você ainda não tem uma estratégia. As salas seguem o seu perfil.',
  ].filter(Boolean);
}

// ---- the pieces ----
const botao = (acao, texto, mais = '') => `<button type="button" data-chefe="${acao}"${mais}>${texto}</button>`, forte = (acao, texto) => botao(acao, texto, ' class="forte"');
let erro = ''; // what the last click could not do
const pe = botoes => `<div class="pe" data-parte="pe">${erro ? `<div class="erro" role="alert">${esc(erro)}</div>` : ''}${botoes}</div>`, FECHAR = botao('fechar', 'Fechar', ' class="sai"');
const lista = (nome, itens) => (itens.length ? `<div><h4>${nome}</h4><ul>${itens.map(i => `<li>${esc(i)}</li>`).join('')}</ul></div>` : '');
// `pedidos`: the subjects already sent to the Pesquisa, when they can be sent; null while it is only a plan.
export const planoNaTela = ({ foco, mais, menos, assuntos }, pedidos = null) => `<article class="folha plano-do-mes"><h4>Foco</h4><h3>${esc(foco)}</h3>
  <h4>Três assuntos pra começar</h4><ol class="assuntos">${assuntos.map((a, i) => `<li><div class="assunto"><span>${esc(a)}</span>${!pedidos ? '' : botao('pesquisar', pedidos.includes(a) ? 'Pedido feito' : 'Pesquisar isto', ` data-n="${i}" data-foco="assunto-${i}"${pedidos.includes(a) ? ' aria-disabled="true"' : ''}`)}</div></li>`).join('')}</ol>${mais.length || menos.length ? `<div class="mais-e-menos">${lista('Mais disto', mais)}${lista('Menos disto', menos)}</div>` : ''}</article>`;
const escritaAMao = texto => `<article class="folha plano-do-mes escrita-a-mao">${esc(texto.trim())}</article>`;
// A month before, in the reading window: the same card, one for each plan of that month.
export const mesNaTela = texto => `<div class="do-chefe-lido da-sala" style="${coresDaSala('cerebro')}">${texto.split(NO_MESMO_MES).map(t => { const p = planoDoTexto(t); return p ? planoNaTela(p) : escritaAMao(t); }).join('<p>Depois, no mesmo mês:</p>')}</div>`;
const CAMPOS = {
  pedir: { chave: 'estrategia-pedir', pergunta: 'O que você quer mudar?', dica: 'Ex.: quero dar mais ênfase em vendas pelo WhatsApp', manda: 'Montar o plano', vazio: 'Escreva o que você quer mudar.' },
  ajustar: { chave: 'estrategia-ajustar', pergunta: 'O que você quer diferente neste plano?', dica: 'Ex.: fala mais de preço e menos de bastidor', manda: 'Pedir ajuste', vazio: 'Escreva o que você quer diferente.' },
};
const oCampo = qual => `<label class="o-que-mudar">${CAMPOS[qual].pergunta}<textarea rows="3" data-rascunho="${CAMPOS[qual].chave}" placeholder="${CAMPOS[qual].dica}"></textarea></label>`;
const peDoCampo = qual => pe(botao('cancelar', 'Cancelar') + forte(qual, CAMPOS[qual].manda));

// ---- the screens ----
let dados = null, campo = null, ligado = false; // `campo`: 'pedir', 'ajustar' or null
const resumo = d => `<div class="do-mes">${linhasDoMes(d, ligado).map(l => `<p>${esc(l)}</p>`).join('')}</div>`;
const escolha = (acao, nome, sobre) => botao(acao, `<b>${nome}</b><small>${sobre}</small>`);
const convite = d => `<h2>Vamos alinhar ${nomeDoMes(d.convite)}?</h2>${resumo(d)}${campo === 'pedir' ? oCampo('pedir') + peDoCampo('pedir')
  : `<div class="escolhas-do-mes">${d.atual ? escolha('manter', 'Manter a estratégia', 'Está bom assim. As salas continuam como estão.') : escolha('manter', 'Seguir o meu perfil', 'Está bom assim. As salas continuam pelo seu perfil.')}${escolha('mudar', d.atual ? 'Mudar a estratégia' : 'Montar uma estratégia', 'Você diz o que quer, e o chefe monta um plano curto.')}</div>${erro ? `<div class="erro" role="alert">${esc(erro)}</div>` : ''}${botao('adiar', 'Agora não', ' class="link"')}`}`;
function deAgora(d) {
  const { atual, antigas } = d, mudando = campo === 'pedir', corpo = !atual ? `<p class="dica">${antigas.length ? 'Você não tem uma estratégia agora' : 'Você ainda não tem uma estratégia'}. As salas seguem o seu perfil. Se quiser, diga pro chefe do que falar mais, e ele monta um plano curto pra você aprovar.</p>`
    : `<p class="dica">Vale desde ${comAno(atual.mes)}. É o que a Pesquisa, o Roteiro e a Postagem seguem.</p>${atual.plano ? planoNaTela(atual.plano, jaPedidos()) : escritaAMao(atual.texto)}`;
  const meses = antigas.length && !mudando ? `<h4 class="titulo-campo">Meses anteriores</h4><div class="meses">${antigas.map(m => botao('ler', maiuscula(comAno(m)), ` data-de="${m}"`)).join('')}</div>` : '';
  return `<h2>${atual ? 'A sua estratégia de agora' : 'A sua estratégia'}</h2>${corpo}${mudando ? oCampo('pedir') : ''}${meses}${atual && !mudando ? botao('so-perfil', 'Voltar a seguir só o meu perfil', ' class="link"') : ''}${mudando ? peDoCampo('pedir') : pe(FECHAR + forte('mudar', atual ? 'Mudar a estratégia' : 'Montar uma estratégia'))}`;
}
const pediu = ({ texto, ajuste }) => `<p class="dica">Você pediu: “${esc(comeco(ajuste ?? texto))}”</p>`;
// Of an adjustment, what comes back is the plan of before: `data-volta` tells this button from the one that throws that plan away (src/cliques.js).
const largar = p => (p.plano ? botao('desistir', 'Ficar com o plano de antes', ' data-volta="1"') : botao('desistir', 'Desistir'));
const pensando = ({ pedido: p }) => `<div class="chefe-pensando"><h2>${p.ajuste ? 'O chefe está mudando o plano…' : 'O chefe está montando o plano…'}</h2>${pediu(p)}<div class="barra sem-conta"><b></b></div><p>Pode fechar esta janela e fazer outra coisa. Quando o plano ficar pronto, ele aparece em <b>Esperando você</b>.</p></div>${pe(FECHAR + largar(p))}`;
// What was asked for is in the field, whole: trying again sends what is there now.
const qualDoErro = p => (p.ajuste === null ? 'pedir' : 'ajustar');
const falhou = ({ pedido: p }) => `<h2>${p.ajuste ? 'O plano não mudou' : 'O plano não saiu'}</h2><div class="erro">${esc(p.erro)}</div>${oCampo(qualDoErro(p))}${pe(FECHAR + largar(p) + forte('tentar', 'Tentar de novo'))}`;
const plano = ({ mes, pedido: p }) => `<h2>Plano de ${nomeDoMes(mes)}</h2><p class="dica">Veja se é isso que você quer. Só passa a valer quando você aprovar.</p>${planoNaTela(p.plano)}${campo === 'ajustar' ? oCampo('ajustar') + peDoCampo('ajustar') : pe(FECHAR + botao('desistir', 'Desistir') + botao('abrir-ajuste', 'Pedir ajuste') + forte('aprovar', 'Aprovar o plano'))}`;
const tela = d => (d.pedido ? { fila: pensando, erro: falhou, pronto: plano }[d.pedido.estado](d) : d.convite ? convite(d) : deAgora(d));

// ---- the subjects sent to the Pesquisa ----
// The request leaves the bank when the ideas arrive, so who remembers it is this browser: a page loaded again does not ask, and pay, twice.
const PEDIDOS = 'ofc-assuntos-pedidos'; let pedidos = null;
const jaPedidos = () => (pedidos ??= (() => { try { return JSON.parse(localStorage.getItem(PEDIDOS)) || []; } catch { return []; } })());
function marcarPedido(assunto) { pedidos = [...jaPedidos(), assunto].filter(a => dados.atual.plano.assuntos.includes(a)); try { localStorage.setItem(PEDIDOS, JSON.stringify(pedidos)); } catch {} }

// ---- reading and drawing ----
let sair = () => {}, lerTexto = () => {}, irPraPesquisa = () => {}; // from src/formularios.js
export const vendoEstrategia = () => $('#cerebro').classList.contains('aberta') && !$('#estrategia').hidden;
const mudouSozinha = telaQueMuda();
// Drawn as soon as something is known, so the button that was clicked, or what took its place, keeps the keyboard.
function desenhar() { if (dados.pedido?.estado === 'erro') devolver(qualDoErro(dados.pedido)); const mudou = pintar($('#estrategia'), tela(dados)); cuidarDoFoco(); return mudou; }
// The answers may arrive out of order: an older question never undoes what a newer one said.
let perguntas = 0, respondida = 0;
async function perguntar(fn) { const n = ++perguntas, d = await fn(); if (n > respondida) { respondida = n; dados = d; if (d.atual) d.atual.plano ??= planoDoTexto(d.atual.texto); } }
const reler = () => perguntar(() => api.get('/api/estrategia'));
// Before the tab shows up. A field left empty is closed again, and one with something written is as it was.
export async function lerEstrategia() {
  await reler(); erro = ''; ligado = !!window.ESC.ultimoEstado?.conexoes?.zernio;
  if (campo && !rascunho(CAMPOS[campo].chave).trim()) campo = null;
  desenhar();
}
// Every reading of the state: the tab only asks again when `rev` says that something changed.
export function atualizarEstrategia({ estrategia, conexoes }) {
  if (!vendoEstrategia()) return;
  ligado = !!conexoes?.zernio; const mostrar = () => { if (vendoEstrategia() && desenhar()) mudouSozinha.mudou(); };
  if (dados.rev === estrategia.rev) mostrar(); else reler().then(mostrar, e => console.warn('estratégia:', e.message));
}

// ---- what the buttons do ----
const mandar = async (acao, corpo) => { await perguntar(() => api.post(`/api/estrategia/${acao}`, corpo)); };
// What was asked for goes back to its field, unless something newer is written there: until the plan is approved, no text of hers is lost.
function devolver(qual) { const { texto, ajuste } = dados.pedido, { chave } = CAMPOS[qual]; if (!temRascunho(chave)) preencherRascunho(chave, qual === 'pedir' ? texto : ajuste); }
async function mandarCampo(qual) {
  const { chave, vazio } = CAMPOS[qual], texto = rascunho(chave).trim(); if (!texto) { erro = vazio; desenhar(); $('#estrategia textarea').focus(); return; }
  await mandar(qual, { texto }); esquecer(chave); campo = null;
}
// The talk is over: the window closes and the column, already without the invitation, has the keyboard when nothing else took it.
async function acabou(acao, recado) {
  await mandar(acao); campo = null; await window.ESC.lerEstado(); sair(); avisar(typeof recado === 'function' ? recado() : recado);
  if (document.activeElement === document.body && !camadaDeCima()) { const coluna = $('#painel'); if (coluna.tabIndex < 0) coluna.tabIndex = -1; coluna.focus({ preventScroll: true }); }
}
// Under a long plan: the question and all of the field, over the bar with the button.
const abrirCampo = qual => { campo = qual; desenhar(); $('#estrategia textarea').focus(); $('#estrategia .o-que-mudar').scrollIntoView({ block: 'nearest' }); };
const doComeco = () => { desenhar(); $('#cerebro .caixa').scrollTop = 0; }; // another thing altogether is on the screen
const FAZ = {
  fechar: () => sair(),
  manter: () => acabou('manter', dados.atual ? 'Combinado. A estratégia continua a mesma.' : 'Combinado. As salas continuam pelo seu perfil.'),
  adiar: () => acabou('adiar', () => `Combinado. Eu pergunto de novo ${dados.perguntaDeNovo}.`),
  mudar: () => abrirCampo('pedir'), 'abrir-ajuste': () => abrirCampo('ajustar'),
  cancelar() { const volta = campo === 'ajustar' ? 'abrir-ajuste' : 'mudar'; campo = null; desenhar(); $(`#estrategia [data-chefe="${volta}"]`).focus(); },
  pedir: () => mandarCampo('pedir'), ajustar: () => mandarCampo('ajustar'),
  tentar: () => mandarCampo(qualDoErro(dados.pedido)),
  async aprovar() { await mandar('aprovar', { id: dados.pedido.id }); for (const c of Object.values(CAMPOS)) esquecer(c.chave); doComeco(); avisar('Plano aprovado. As salas já usam no próximo trabalho.'); },
  async 'so-perfil'() {
    if (!confirm('Voltar a seguir só o seu perfil?\n\nAs salas deixam de usar esta estratégia. Ela fica guardada em Meses anteriores.')) return;
    await mandar('so-perfil'); doComeco(); avisar('Combinado. As salas voltam a seguir só o seu perfil.');
  },
  desistir() { const p = dados.pedido; if (p.estado === 'pronto' && !confirm('Desistir deste plano?\n\nEle é apagado, e tudo continua como estava.')) return; devolver(p.estado === 'pronto' ? 'pedir' : qualDoErro(p)); return mandar('desistir', { id: p.id }); },
  async pesquisar({ n }) { const texto = dados.atual.plano.assuntos[n]; if (jaPedidos().includes(texto)) return; await api.post('/api/pesquisas', { texto }); marcarPedido(texto); avisar('A Pesquisa vai procurar ideias sobre isto.', 'Ver', () => irPraPesquisa()); },
  // The button gets the focus back when the reading window closes.
  async ler({ de }, b) { const { texto } = await api.get(`/api/estrategia/${de}`); b.disabled = false; lerTexto(`Estratégia de ${comAno(de)}`, mesNaTela(texto), b); },
};
let fazendo = false; // one at a time: what is on the screen is about to be another thing
async function clicar(b) {
  if (fazendo || b.ariaDisabled === 'true' || cliqueSemQuerer(b) || (b.dataset.chefe !== 'fechar' && mudouSozinha.cedo())) return;
  fazendo = true; b.disabled = true; erro = '';
  try { await FAZ[b.dataset.chefe](b.dataset, b); } catch (e) { erro = e.message; await reler().catch(() => {}); mudouSozinha.mudou(); } // the plan may be another one now: nobody read it yet
  finally { fazendo = false; b.disabled = false; }
  if (vendoEstrategia()) desenhar(); window.ESC.lerEstado();
}
// `caminhos`: closing the window, the reading window and the way to the Pesquisa (src/formularios.js).
export function iniciarEstrategia(caminhos) {
  ({ sair, lerTexto, irPraPesquisa } = caminhos);
  const el = $('#estrategia'); guardarRascunhos(el);
  el.addEventListener('input', () => { if (erro) { erro = ''; desenhar(); } }); // only the bar is drawn again (data-parte): the field, and an accent halfway, stay
  el.addEventListener('keydown', e => { if (e.repeat && e.key === 'Enter' && e.target.matches('button')) e.preventDefault(); }); // Enter held down presses once, and not what takes its place
  el.addEventListener('click', e => { const b = e.target.closest('[data-chefe]'); if (b) clicar(b); });
}
