// "Modo claro" / "Modo escuro", next to "Dúvidas". The page already comes in the mode that was chosen (serve.mjs); here it only changes:
// a class on the body for the page (the two lists of colours in src/shell.html) and ESC.tema for the scene. Nothing is redrawn, so what
// is open, playing or being typed stays as it is.
import { api } from './api.js';
import { $, avisar } from './util.js';

export function iniciarTema(ESC) {
  let guardando = Promise.resolve(); // one at a time: the last click is the one that stays
  $('#ver-tema').addEventListener('click', () => {
    const claro = !document.body.classList.contains('claro');
    document.body.classList.add('trocando'); ESC.tema(claro); void document.body.offsetWidth; document.body.classList.remove('trocando');
    guardando = guardando.then(() => api.post('/api/tema', { tema: claro ? 'claro' : 'escuro' })).catch(() => avisar('Não consegui guardar o modo. Ele volta como estava quando você abrir de novo.'));
  });
}
