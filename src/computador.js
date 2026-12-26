// The student's computer, when the editing runs there and the Oficina is somewhere else: linking it (the card of Conexões) and choosing one of the recordings
// that are on it, in the place of a file that would go up. What is said, and how it is drawn, is in src/no-computador.js.
import { api } from './api.js';
import { comoEstaOComputador, esperamGravacao } from '../lib/esperando.mjs';
import { dataDe } from '../lib/calendario.mjs';
import { avisarMarcado, mudarData } from './calendario.js';
import { aoAbrir, aoFechar, cuidarDoFoco, lembrar, registrarCamada } from './camadas.js';
import { cliqueNoFundo, segueNoMesmoPonto, segurarSegundoClique, telaQueMuda } from './cliques.js';
import { conferir } from './conferir.js';
import { aoMudarSala } from './janela.js';
import { abertas, cartaoDoComputador, dependemDele, gravacoesHtml } from './no-computador.js';
import { $, avisar, comeco, copiar, esc, pintar, plural } from './util.js';

const estado = () => window.ESC.ultimoEstado, ler = () => window.ESC.lerEstado(), irLigar = () => dispatchEvent(new CustomEvent('abrir-chefe', { detail: { aba: 'conexoes', servico: 'computador' } }));

// ---- the card of Conexões ----
const VALE_MS = 10 * 60_000; // as long as in lib/computador.mjs
let codigo = null, trocando = false; // the code this page asked for: { codigo, venceEm, ate, valeu } (`ate`: the same moment in the clock of this page); and whether it is for another computer
function desenharCartao() {
  const e = estado(), c = e?.computador; $('#con-computador').hidden = !c; if (!c) return;
  pintar($('#con-computador-corpo'), cartaoDoComputador(e, { codigo, trocando, endereco: location.origin }));
}
// The code is not there any more: a computer came in with it, or it is over (or another page asked for one).
function conferirCodigo(c) {
  if (!codigo?.valeu || c.codigoVenceEm === codigo.venceEm) return;
  if (c.codigoVenceEm !== null || !c.online || Date.now() >= codigo.ate) { codigo.valeu = false; return; }
  codigo = null; trocando = false; if (!$('#con-computador').checkVisibility()) avisar(`Pronto: “${comeco(c.nome, 40)}” está ligado na Oficina.`, 'Ver', () => irLigar());
}
const DO_CARTAO = {
  // Drawn only after a reading that already knows of it: one from before would say that it is over.
  async codigo() { const ate = Date.now() + VALE_MS, novo = await api.post('/api/computador/codigo'); await ler(); codigo = { ...novo, ate, valeu: true }; },
  trocar() { trocando = true; codigo = null; }, deixar() { trocando = false; codigo = null; }, gravacoes: b => abrirGravacoes({ quem: lembrar(b) }),
  async desligar(b) {
    const { computador: c, videos } = estado(), deles = dependemDele(videos), n = deles.length;
    await conferir({ titulo: 'Desligar este computador da Oficina?', quem: lembrar(b), botao: 'Continuar ligado', desiste: 'Desligar da Oficina', indoEmbora: 'Desligando…', cautela: true, async aoDesistir() { await api.post('/api/computador/desligar'); codigo = null; await ler(); return null; },
      corpo: `<p>A Oficina para de mandar vídeos pro computador <b>${esc(c.nome)}</b> na hora. As gravações e o que já foi editado continuam guardados nele.</p>${n ? `<p>${plural(n, 'vídeo ainda precisa', 'vídeos ainda precisam')} dele:</p><ul class="quais-posts">${deles.slice(0, 3).map(v => `<li>“${esc(comeco(v.tema || v.id, 60))}”</li>`).join('')}${n > 3 ? `<li>e mais ${n - 3}</li>` : ''}</ul><p>${n === 1 ? 'Ele fica esperando' : 'Eles ficam esperando'} até você ligar este mesmo computador de novo.</p>` : ''}<p>Pra ligar de novo, você gera outro código.</p>` });
  },
};
async function agirNoCartao(b) {
  const erro = $('#con-computador-erro'); erro.textContent = ''; b.disabled = true;
  try { await DO_CARTAO[b.dataset.pc](b); } catch (e) { erro.textContent = e.message; } finally { b.disabled = false; desenharCartao(); cuidarDoFoco(); }
}

// ---- the recordings ----
let pedido = null, ocupado = null, lista = telaQueMuda(), vistas = '', escolherDestino = null, verVideo = null, aoUsar = null; // `pedido`: what the window was opened for
const J = '#gravacoes', aberta = () => $(J).classList.contains('aberta'), dizer = texto => { $('#gravacoes-erro').textContent = texto; };
function desenharGravacoes() {
  const e = estado(), c = e.computador; if (!c) return fecharGravacoes(); // the editing went back to the server
  const v = pedido.para && e.videos.find(x => x.id === pedido.para), agora = JSON.stringify(c.gravacoes.map(g => g.id)); if (agora !== vistas) lista.mudou(); vistas = agora;
  pintar($('#gravacoes-corpo'), gravacoesHtml(c, { soltou: pedido.soltou, para: v ? v.tema || v.id : null, ocupado, videos: e.videos }));
}
// `para`: the video that waits for it. `em`: the day it was asked for, on the calendar. `soltou`: the files dropped on the page. `aoUsar`: when one was chosen.
export function abrirGravacoes({ para = null, em = null, soltou = [], quem, usou = null } = {}) {
  const ja = aberta(); if (ja && soltou.length) pedido.soltou = soltou; else { pedido = { para, em, soltou }; aoUsar = usou; } // dropped on this window, it is still about the same video
  lista = telaQueMuda(); vistas = JSON.stringify(estado().computador.gravacoes.map(g => g.id)); dizer(''); desenharGravacoes();
  $(J).classList.add('aberta'); $('#gravacoes .rolar').scrollTop = 0; if (!ja) aoAbrir('gravacoes', quem); $('#gravacoes-titulo').focus({ preventScroll: true }); // a second Enter there chooses nothing
}
export function fecharGravacoes() { if (!aberta()) return; $(J).classList.remove('aberta'); aoFechar('gravacoes'); }
// "Desfazer": the script goes back to wait for the right one; a video that was made of the recording has nothing to go back to, and is cancelled.
async function devolver(f, destino) {
  const base = `/api/videos/${encodeURIComponent(f.id)}`; try { await (destino ? api.post(`${base}/tirar-gravacao`, { gravacao: f.brutoNoComputador.id }) : api.post(`${base}/evento`, { tipo: 'cancelou-edicao' })); await ler(); avisar(destino ? `“${comeco(f.tema || f.id, 60)}” voltou a esperar a gravação.` : 'Pronto. A gravação voltou pra lista.'); } catch (e) { avisar(e.message); }
}
async function usar(id) {
  const e = estado(), g = e.computador?.gravacoes.find(x => x.id === id), { em } = pedido; let destino = pedido.para; if (!g || ocupado) return; dizer('');
  if (!destino) { const esperam = esperamGravacao(e.videos); if (esperam.length) { destino = await escolherDestino({ name: g.nome }, esperam, { descansa: true }); if (destino === undefined) return; } }
  ocupado = id; desenharGravacoes(); const antes = new Set(e.videos.map(v => v.id));
  // The answer may be lost on the way back, with the recording already used: then the video that has it is this one.
  const feito = () => estado().videos.find(v => v.brutoNoComputador?.id === id && (destino ? v.id === destino : !antes.has(v.id)));
  try {
    let f; try { f = destino ? await api.post(`/api/videos/${encodeURIComponent(destino)}/usar-gravacao`, { gravacao: id }) : await api.post('/api/videos/de-gravacao', { gravacao: id, ...(em && { dataPlanejada: em }) }); } catch (err) { await ler(); f = feito(); if (!f) throw err; }
    await ler(); const usou = aoUsar; fecharGravacoes(); usou?.();
    if (em) { const erro = destino && await mudarData(destino, em); if (erro) avisar(erro); else if (!destino) avisarMarcado('A gravação foi pra Edição, marcada pra', dataDe(f)?.em, () => devolver(f, null)); }
    else avisar(`“${comeco(f.tema || f.id, 60)}” foi pra Edição.${comoEstaOComputador(estado().computador ?? {}) === 'pronto' ? '' : ' O vídeo começa sozinho quando o seu computador puder trabalhar.'}`, [['Desfazer', () => devolver(f, destino)], ['Ver', () => verVideo(f.id)]]);
  } catch (err) { dizer(err.message); } finally { ocupado = null; if (aberta()) desenharGravacoes(); }
}

// Right before a recording goes up. The mode may have changed with the window of the system open, or the page may not have heard of it yet: it asks, and with no answer
// nothing leaves (it throws). → whether it may go; when it may not, she reads where to put it.
const LIMITE_MS = 10_000;
export async function estaNoComputador() {
  const e = await api.estado(AbortSignal.timeout(LIMITE_MS)).catch(e => { if (e.name !== 'TimeoutError') throw e; });
  if (!e?.videos) throw new Error('A Oficina demorou pra responder, e o arquivo não foi enviado. Tente de novo.'); // half an answer is not a "no"
  return !!e.computador;
}
export async function podeSubir(arquivos, { para = null, em = null } = {}) {
  if (!await estaNoComputador()) return true;
  await ler(); if (!estado()?.computador) throw new Error('Não consegui falar com a Oficina. Tente de novo.'); abrirGravacoes({ para, em, soltou: arquivos }); return false;
}

// Every reading of the state.
export function atualizarComputador(e) { if (e.computador) conferirCodigo(e.computador); desenharCartao(); if (aberta()) { desenharGravacoes(); cuidarDoFoco(); } }
// Conexões opened again. `dela`: she came for this card, by something that asks for the computer to be opened or updated; changing for another one is not what she is doing.
export function mostrarComputador(dela) { if (dela || !codigo?.valeu) { if (trocando) codigo = null; trocando = false; } desenharCartao(); if (dela) $('#cerebro .caixa').scrollTop = 0; }

// `caminhos`: { escolherDestino, verVideo }, of who knows them.
export function iniciarComputador(caminhos) {
  ({ escolherDestino, verVideo } = caminhos); const j = $(J), c = $('#con-computador'); for (const el of [j, c]) { segurarSegundoClique(el); el.addEventListener('toggle', e => { const d = e.target.dataset?.dobra; if (d) abertas[e.target.open ? 'add' : 'delete'](d); }, true); }
  c.addEventListener('click', e => { const b = e.target.closest('[data-pc]'); if (b) agirNoCartao(b); });
  j.addEventListener('click', e => {
    if (cliqueNoFundo(e, j) && !segueNoMesmoPonto()) return fecharGravacoes();
    const b = e.target.closest('button'); if (!b || b.disabled) return;
    if (b.dataset.fechar !== undefined) fecharGravacoes(); else if (b.dataset.usar !== undefined && !lista.cedo()) usar(b.dataset.usar);
  });
  // In any of the places that say it: a room, this window, the card.
  addEventListener('click', async e => {
    const b = e.target.closest?.('[data-no-computador], [data-copiar]'); if (!b) return;
    if (b.dataset.copiar === undefined) { fecharGravacoes(); return void irLigar(); }
    const erro = b.closest('.conexao')?.querySelector('.erro'); try { await copiar(b.dataset.copiar); b.textContent = 'Copiado!'; setTimeout(() => { if (b.isConnected) b.textContent = 'Copiar'; }, 1600); } catch (err) { if (erro) erro.textContent = err.message; else avisar(err.message); }
  });
  aoMudarSala(fecharGravacoes); // going to a room, by a notice
  registrarCamada({ id: 'gravacoes', ordem: 60, neutro: '#gravacoes-titulo', el: () => j, aberta, fechar: fecharGravacoes });
}
