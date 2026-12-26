// The window of the rooms: a single one, over the scene, that changes what it shows. Each room is a section inside it
// (`criarSecao` in src/cartoes.js) and draws itself when its turn comes. Opening a room brings the camera to it; closing goes back.
import { registrarCamada, aoAbrir, aoFechar, camadaDeCima } from './camadas.js';
import { coresDaSala, NOMES, ORDEM } from './layout.js';
import { loginAcabou } from '../lib/esperando.mjs';
import { copiavel, reparoDoComputador } from './no-computador.js';
import { $, esc, pintar } from './util.js';

let ESC = null, atual = null, contas = {}, faltavam = 0, acabou = false, abertaEm = 0, noFundo = false;
let queEsperam = () => [], soVistas = () => 0;
const ouvintes = [], jeitos = {}, donos = [];
export const salaAberta = () => atual;
// Who may be over the rooms with something not saved: f() takes it out of the way, or answers false and no room opens.
export const antesDeAbrirSala = f => donos.push(f);
export const podeAbrirSala = () => donos.every(f => f());
export const aoMudarSala = f => ouvintes.push(f); // f(room | null), after every opening, change and closing
// How a room puts something on its screen: f({ item, chave }), before it is drawn. `item`: the id of a video or carousel. `chave`:
// what waits without being one (the `chave` of lib/esperando.mjs) or a place of the room ("modelos", "cancelados"). Neither, or one
// it does not know: its list. `sozinho`: nobody asked for that item, it is only the one that waits there. It may answer with a selector: what to
// bring into view when that is far down the list.
export const aoAbrirItem = (sala, f) => { jeitos[sala] = f; };

// Without `item` and without `chave`: the only thing that waits in that room or, with none or several, its list (`chave: 'lista'`
// asks for the list anyway).
export function abrirSala(sala, { item = null, chave = null } = {}) {
  if (!ORDEM.includes(sala) || !podeAbrirSala()) return;
  const sozinho = !item && !chave; if (sozinho) { const la = queEsperam().filter(i => i.sala === sala); if (la.length === 1) ({ item, chave } = la[0]); }
  const alvo = jeitos[sala]?.({ item, chave, sozinho });
  mostrarSala(sala);
  if (alvo) $(`#sec-${sala}`).querySelector(alvo)?.scrollIntoView({ block: 'center' });
}
// Only the window: the room keeps what it had on the screen. Every way into a room ends here, also when it is already open: the
// listeners take away what is over it.
export function mostrarSala(sala) {
  if (!podeAbrirSala()) return;
  const el = $('#sala'), abriu = !atual, trocou = !abriu && atual !== sala, mesma = atual === sala;
  if (!mesma) acabou = false;
  atual = sala; el.dataset.sala = sala; el.style.cssText = coresDaSala(sala);
  $('#sala-nome').textContent = NOMES[sala];
  for (const b of el.querySelectorAll('#sala-topo [data-sala]')) b.hidden = b.dataset.sala === sala;
  for (const s of ORDEM) $(`#sec-${s}`).hidden = s !== sala;
  mostrarReparo();
  if (abriu) { abertaEm = performance.now(); el.classList.add('aberta'); aoAbrir('sala'); }
  ESC.entrar(sala); ouvintes.forEach(f => f(sala));
  faltavam = Math.max(mesma ? faltavam : 0, quantosFaltam()); contar(); // what was solved a moment ago is only taken out by the next reading
  // What had the focus stayed in the other room, or was the shortcut that is hidden now.
  if (trocou && camadaDeCima()?.id === 'sala' && !(el.contains(document.activeElement) && document.activeElement.checkVisibility()))
    [`#sec-${sala} .voltar`, `#sec-${sala} .pasta.aqui`, '#sala-topo [data-sala]:not([hidden])'].map($).find(c => c?.checkVisibility()).focus({ preventScroll: true });
  for (const c of ['#sala-corpo', `#sec-${sala} .lado-detalhe`, `#sec-${sala} .rolagem`].map($)) if (c) c.scrollTop = 0;
  $(`#sec-${sala} .pasta.aqui`)?.scrollIntoView({ block: 'nearest' });
}
export function fecharSala() {
  if (!atual) return false;
  atual = null; $('#sala').classList.remove('aberta'); ESC.visaoGeral();
  ouvintes.forEach(f => f(null)); aoFechar('sala');
  return true;
}

// What keeps a room from working and only the student can put right: said whole on top of it, whatever is open there, with the button for it
// (src/painel.js answers both).
const REPARO = { postagem: 'publicar nem agendar por aqui', analise: 'ler os números dos seus posts' };
export function reparoDa(sala, e) {
  if (sala === 'edicao' && e?.checagem?.ok === false) return { titulo: 'Falta uma coisa pra Edição funcionar', texto: e.checagem.mensagem, botao: '<button type="button" class="forte" data-acao="checar" data-foco="reparo">Conferir de novo</button>' };
  // `leve`: a notice, and not something that stops the room. On a server with the editing on her computer nobody edits here.
  const aviso = sala === 'edicao' && !e?.computador && e?.checagem?.aviso;
  if (aviso) return { leve: true, titulo: 'O motor de edição é de outra versão', texto: 'A edição continua funcionando, com o motor de antes. Quando nenhum vídeo estiver sendo editado, cole este comando no Terminal:', comando: aviso.split('\n').slice(1).join('\n').trim(), botao: '<button type="button" data-acao="checar" data-foco="reparo">Conferir de novo</button>' };
  if (sala === 'edicao') return reparoDoComputador(e);
  const servico = REPARO[sala] && praReconectar(e), botao = texto => `<button type="button" class="forte" data-acao="conectar" data-servico="${servico}" data-foco="reparo">${texto}</button>`;
  if (servico === 'zernio') return { titulo: 'Entre de novo no Zernio', texto: `O seu login no Zernio acabou. Até você entrar de novo, não dá pra ${REPARO[sala]}. O que já está agendado sai na hora marcada, e o resto espera por você.`, botao: botao('Entrar de novo') };
  if (servico) return { titulo: 'Reconecte o Post for Me', texto: `O Post for Me não aceitou mais a sua chave. Até você colar a chave de novo, não dá pra ${e.conexoes.zernio ? 'mexer nos posts que já foram por ele nem ler os números deles' : REPARO[sala]}.`, botao: botao('Reconectar') };
  return null;
}
// The service that refuses the login, when something needs it, or null. Post for Me next to Zernio is only for the posts that already went by it.
export const praReconectar = e => (loginAcabou(e) ? 'zernio' : e?.conexoes?.postForMe && e.avisos?.postForMe === 'reconectar' && (!e.conexoes.zernio || e.videos.some(v => v.religar === 'postForMe')) ? 'postForMe' : null);
export function mostrarReparo() {
  const el = $('#sala-reparo'), dela = reparoDa(atual, ESC.ultimoEstado), tinhaFoco = el.contains(document.activeElement); el.hidden = !dela; el.classList.toggle('leve', !!dela?.leve);
  const mudou = pintar($('#sala-reparo-texto'), dela ? `<h3>${esc(dela.titulo)}</h3><p>${esc(dela.texto).replace(/https:\/\/[^\s)]*[^\s).,]/g, u => `<a href="${u}" target="_blank" rel="noopener">${u}</a>`)}</p>${dela.comando ? copiavel(dela.comando, 'o comando') : ''}` : '');
  if (dela) pintar($('#sala-reparo-botao'), dela.botao);
  if (mudou || !dela) $('#sala-reparo-ainda').textContent = '';
  if (!dela && tinhaFoco && atual) $('#sala-topo [data-sala]:not([hidden])').focus({ preventScroll: true });
}

// How much waits in each room, at every reading of the state. The last one solved with the window open: it stays there and says
// what the room does now. What was only seen (a new idea) is out of the count of the room but still waits for a decision.
const quantosFaltam = () => (contas[atual] || 0) + soVistas(atual);
export function contarSalas(novas) {
  contas = novas;
  if (atual) { const agora = quantosFaltam(); if (agora) acabou = false; else if (faltavam) acabou = true; faltavam = agora; }
  contar();
}
function contar() {
  for (const b of document.querySelectorAll('#sala-topo [data-sala]')) { const n = contas[b.dataset.sala] || 0, el = b.querySelector('.conta'); el.textContent = n; el.hidden = !n; }
  const sala = ESC.ultimoEstado?.salas.find(s => s.chave === atual), texto = sala?.texto;
  $('#sala-agora').hidden = !acabou || !texto; $('#sala-agora').textContent = acabou && texto ? `Nada mais espera você aqui. ${sala.estado === 'ocioso' ? 'Quando algo precisar de você, aparece em Esperando você, na coluna da direita' : texto.replace(/[.…]+$/, '')}.` : '';
}

// `esperando()`: the items of lib/esperando.mjs, for who opens a room without saying what for. `vistas(sala)`: how many things were
// seen for the first time in this visit to the room and are still undecided.
export function iniciarJanela(cena, { esperando = () => [], vistas = () => 0 } = {}) {
  ESC = cena; queEsperam = esperando; soVistas = vistas;
  const el = $('#sala');
  $('#sala-atalhos').innerHTML = ORDEM.map(s => `<button type="button" class="da-sala" data-sala="${s}" style="${coresDaSala(s)}"><i></i>${esc(NOMES[s])}<span class="conta" hidden></span></button>`).join('');
  $('#sala-fechar').addEventListener('click', fecharSala);
  el.addEventListener('pointerdown', e => { noFundo = e.target === el; });
  el.addEventListener('click', e => {
    // Outside the box closes it, but not the second click of who opened the room with two, nor a selection that ended out there.
    if (e.target === el) { if (noFundo && performance.now() - abertaEm > 500) fecharSala(); return; }
    const b = e.target.closest('#sala-topo [data-sala], [data-abrir]'); if (!b) return;
    if (b.dataset.abrir) abrirSala(b.dataset.abrir, { item: b.dataset.item || null, chave: b.dataset.chave || null }); else abrirSala(b.dataset.sala);
  });
  registrarCamada({ id: 'sala', ordem: 30, neutro: '.sala-caixa', el: () => el, aberta: () => !!atual, fechar: fecharSala });
}
