// The preview of an edited video: watch it here, ask for a change or approve. The player lives apart from the rest, so a new
// reading of the state never stops what is playing.
import { agir } from './acoes.js';
import { registrarCamada, aoAbrir, aoFechar, cuidarDoFoco } from './camadas.js';
import { vaiEsperar } from './no-computador.js';
import { $, comeco, esc, guardarRascunhos, pintar } from './util.js';

let aberto = null, tocando = null; // the video on screen; "<id>-<when>" of the preview in the player

function dados(v) {
  const espera = vaiEsperar(v, window.ESC.ultimoEstado);
  return `${v.notaEdicao ? `<div class="grupo">Recado da Edição</div><div class="etapa">${esc(v.notaEdicao)}</div>` : ''}
    <div class="grupo">Modificar</div><textarea data-campo="revisao" data-rascunho="revisao-${esc(v.id)}" placeholder="Ex.: legenda maior, tira a música" aria-label="O que mudar no vídeo"></textarea>
    <div class="acoes"><button data-acao="revisar">Pedir a mudança</button><button class="forte" data-acao="aprovar">Aprovar e exportar</button></div>
    <div class="etapa explica">Esta é uma prévia mais leve. Aprovar gera o vídeo final, na qualidade que você escolheu.${espera && ` ${espera}`}</div>`;
}
function tocar(v) {
  const chave = `${v.id}-${v.previaEm}`; if (chave === tocando) return;
  tocando = chave; const el = $('#previa-video');
  el.innerHTML = `<video controls playsinline preload="auto" src="/api/videos/${encodeURIComponent(v.id)}/previa.mp4?v=${v.previaEm}"></video>`;
  const video = el.querySelector('video'); video.addEventListener('error', () => { if (video.isConnected) el.innerHTML = '<div class="sem-video">O navegador não conseguiu tocar esta prévia.</div>'; });
}
// Approved, or sent back with a change: there is nothing to watch any more and the window closes by itself.
export function atualizarPrevia(estado) {
  if (!aberto) return;
  const v = estado.videos.find(x => x.id === aberto);
  if (!v?.previaEm || v.trabalhando) return void fecharPrevia();
  $('#previa-titulo').textContent = comeco(v.tema || v.id); pintar($('#previa-dados'), `<div data-id="${esc(v.id)}">${dados(v)}</div>`); tocar(v); cuidarDoFoco();
}
export function abrirPrevia(id) {
  aberto = id; $('#previa').classList.add('aberta'); aoAbrir('previa'); atualizarPrevia(window.ESC.ultimoEstado);
}
export function fecharPrevia() {
  if (!aberto) return false;
  aberto = null; tocando = null; $('#previa').classList.remove('aberta'); $('#previa-video').querySelector('video')?.pause(); $('#previa-video').innerHTML = ''; pintar($('#previa-dados'), '');
  aoFechar('previa');
  return true;
}
export function iniciarPrevia() {
  $('#previa-fechar').addEventListener('click', fecharPrevia);
  guardarRascunhos($('#previa'));
  $('#previa').addEventListener('click', e => {
    if (e.target === e.currentTarget) return void fecharPrevia();
    const b = e.target.closest('[data-acao]'); if (b && !b.disabled) agir(b);
  });
  registrarCamada({ id: 'previa', ordem: 60, neutro: '#previa-fechar', el: () => $('#previa'), aberta: () => !!aberto, fechar: fecharPrevia });
}
