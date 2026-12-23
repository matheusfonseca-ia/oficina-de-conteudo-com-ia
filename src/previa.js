// The preview of an edited video: watch it here, ask for a change or approve. The player lives apart from the rest, so a new
// reading of the state never stops what is playing.
import { agir } from './acoes.js';
import { $, esc, guardarRascunhos, pintar } from './util.js';

let aberto = null, tocando = null; // the video on screen; "<id>-<when>" of the preview in the player

// The button of the cards. Without a preview (it failed), the way to try again.
export const botaoDaPrevia = (v, classe = '') => (v.previaEm ? `<button class="forte ${classe}" data-acao="previa">Assistir a prévia</button>`
  : `<div class="etapa">Não consegui montar a prévia.</div><button class="${classe}" data-acao="montar-previa">Tentar montar de novo</button>`);

function dados(v) {
  return `${v.notaEdicao ? `<div class="grupo">Recado da Edição</div><div class="etapa">${esc(v.notaEdicao)}</div>` : ''}
    <div class="grupo">Quer mudar algo?</div><textarea data-campo="revisao" data-rascunho="revisao-${esc(v.id)}" placeholder="Ex.: legenda maior, tira a música" aria-label="O que mudar no vídeo"></textarea>
    <div class="acoes"><button data-acao="revisar">Pedir ajuste</button><button class="forte" data-acao="aprovar">Aprovar e exportar</button></div>
    <div class="etapa explica">Esta é uma prévia mais leve. Aprovar gera o vídeo final, na qualidade que você escolheu.</div>`;
}
function tocar(v) {
  const chave = `${v.id}-${v.previaEm}`; if (chave === tocando) return;
  tocando = chave; const el = $('#previa-video');
  el.innerHTML = `<video controls playsinline preload="auto" src="/api/videos/${encodeURIComponent(v.id)}/previa.mp4?v=${v.previaEm}"></video>`;
  el.querySelector('video').addEventListener('error', () => { el.innerHTML = '<div class="sem-video">O navegador não conseguiu tocar esta prévia.</div>'; });
}
// Approved, or sent back with a change: there is nothing to watch any more and the window closes by itself.
export function atualizarPrevia(estado) {
  if (!aberto) return;
  const v = estado.videos.find(x => x.id === aberto);
  if (!v?.previaEm || v.trabalhando) return void fecharPrevia();
  $('#previa-titulo').textContent = v.tema || v.id; $('#previa-dados').dataset.id = v.id; pintar($('#previa-dados'), dados(v)); tocar(v);
}
export function abrirPrevia(id) {
  aberto = id; $('#previa').classList.add('aberta'); atualizarPrevia(window.ESC.ultimoEstado);
  $('#previa-fechar').focus({ preventScroll: true });
}
export function fecharPrevia() {
  if (!aberto) return false;
  aberto = null; tocando = null; $('#previa').classList.remove('aberta'); $('#previa-video').querySelector('video')?.pause(); $('#previa-video').innerHTML = ''; pintar($('#previa-dados'), '');
  return true;
}
export function iniciarPrevia() {
  $('#previa-fechar').addEventListener('click', fecharPrevia);
  guardarRascunhos($('#previa'));
  $('#previa').addEventListener('click', e => {
    if (e.target === e.currentTarget) return void fecharPrevia();
    const b = e.target.closest('[data-acao]'); if (b && !b.disabled) agir(b);
  });
  // Before the scene's own Esc (which would also move the camera).
  addEventListener('keydown', e => { if (e.key === 'Escape' && fecharPrevia()) e.stopImmediatePropagation(); }, true);
}
