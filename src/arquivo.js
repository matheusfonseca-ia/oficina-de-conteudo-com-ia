// Choosing a file. The window of the system can stay open for minutes while the state goes on being read and the screen redrawn: an
// <input> drawn with the rest would be replaced, and the file chosen would arrive at nobody. So what is drawn is a button, and the input
// is made on the click, out of everything that is redrawn. What the file is for is decided on the click too, never by what is on the
// screen when it arrives.
import { avisar, esc } from './util.js';

const campos = {};
// `alvo(button)`: what the file is for. `emVez(alvo, button)`: true when something else took the place of the window of the system (the recordings that are on the
// student's computer: src/computador.js). `sumiu(alvo)`: when it arrives, the name of what is not there any more (the file is not sent), or null.
export const campoDeArquivo = (nome, { aceita, varios = false, alvo = () => null, sumiu = () => null, emVez = () => false, enviar }) => { campos[nome] = { aceita, varios, alvo, sumiu, emVez, enviar }; };
export const botaoDeArquivo = (nome, texto, { classe = '', ocupado = false } = {}) => `<button type="button" class="${classe}${ocupado ? ' ocupado' : ''}" data-arquivo="${nome}" data-foco="arquivo-${nome}"${ocupado ? ' aria-disabled="true"' : ''}>${esc(texto)}</button>`;

addEventListener('click', e => {
  const b = e.target.closest?.('[data-arquivo]'); if (!b || b.disabled || b.ariaDisabled === 'true') return;
  if (e.detail > 1) return; // the second click of a hurried hand (the keyboard has 0): one window is enough
  const c = campos[b.dataset.arquivo], alvo = c.alvo(b), input = document.createElement('input'); if (c.emVez(alvo, b)) return;
  Object.assign(input, { type: 'file', accept: c.aceita, multiple: c.varios, hidden: true });
  // It leaves the page only when its own window is over. Where nobody tells that it was closed (older Safari) it stays, hidden and empty: taking
  // it away could lose the file of a window that is still open.
  input.addEventListener('cancel', () => input.remove());
  input.addEventListener('change', () => {
    const arquivos = [...input.files], sumiu = arquivos.length ? c.sumiu(alvo) : null; input.remove(); if (!arquivos.length) return;
    if (sumiu) avisar(`${sumiu} O arquivo não foi enviado.`); else c.enviar(arquivos, alvo);
  });
  document.body.append(input); input.click();
});

// ---- dropping ----
// A file dropped on the page is a recording, unless the screen in front takes something else: each `fn` answers { texto, enviar(files) }, or null.
// `enviar` gives back the ones that are still recordings; without `texto`, the page says the usual.
const recebem = [];
export const receberSoltos = fn => recebem.push(fn);
export const quemRecebe = () => { for (const fn of recebem) { const r = fn(); if (r) return r; } return null; };
