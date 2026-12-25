// The window that asks before something big happens to a carousel: approving with something open, telling another story, changing the look.
import { registrarCamada, aoAbrir, aoFechar } from './camadas.js';
import { segueNoMesmoPonto, segurarSegundoClique } from './cliques.js';
import { $, esquecer, guardarRascunhos, rascunho } from './util.js';

let desistir = null, enviando = false, noFundo = false; // `noFundo`: the click began out of the box (a selection of text that ends there does not close it)
// `corpo`: HTML already safe. `campo`: { chave, rotulo, exemplo }, a text that may be written; it is still there if he gives up. `enviar(texto)`: the
// window only closes after it works, and says why when it does not. → { ok: true } | { slide } (he wants to see that one first) | null
export function conferir({ titulo, corpo, botao, desiste = 'Voltar', campo = null, enviar = null, quem }) {
  return new Promise(resolve => {
    const el = $('#conferir'), sim = $('#conferir-sim'), erro = $('#conferir-erro'), texto = $('#conferir-texto'), k = campo?.chave || '';
    $('#conferir-titulo').textContent = titulo; $('#conferir-corpo').innerHTML = corpo; sim.textContent = botao; $('#conferir-nao').textContent = desiste; erro.textContent = ''; sim.disabled = false;
    $('#conferir-campo').hidden = !campo; texto.dataset.rascunho = k; texto.value = campo ? rascunho(k) : ''; texto.placeholder = campo?.exemplo || ''; $('#conferir-rotulo').textContent = campo?.rotulo || '';
    const fim = valor => { if (enviando) return; el.onsubmit = el.onclick = desistir = null; el.classList.remove('aberta'); aoFechar('conferir'); resolve(valor); };
    desistir = () => fim(null);
    el.onclick = e => { const b = e.target.closest('[data-ir-pro-slide]'); if (b) fim({ slide: b.dataset.irProSlide }); else if ((e.target === el && noFundo && !segueNoMesmoPonto()) || e.target.closest('[data-cancelar]')) fim(null); }; // the second click of who opened it lands on the back
    el.onsubmit = async e => {
      e.preventDefault(); if (enviando) return; enviando = sim.disabled = true; erro.textContent = '';
      try { await enviar?.(texto.value.trim()); } catch (err) { erro.textContent = err.message; return; } finally { enviando = sim.disabled = false; }
      if (k) esquecer(k); fim({ ok: true });
    };
    el.classList.add('aberta'); $('#conferir .caixa').scrollTop = 0; aoAbrir('conferir', quem); (campo ? texto : $('#conferir-nao')).focus({ preventScroll: true }); // never on a link, that an Enter would open
  });
}
export function iniciarConferir() {
  const el = $('#conferir'); guardarRascunhos(el); segurarSegundoClique(el);
  el.addEventListener('pointerdown', e => { noFundo = e.target === el; });
  el.addEventListener('keydown', e => { if (e.repeat && e.key === 'Enter' && e.target.matches('button')) e.preventDefault(); });
  registrarCamada({ id: 'conferir', ordem: 65, neutro: '#conferir-nao', el: () => el, aberta: () => el.classList.contains('aberta'), fechar: () => desistir?.() });
}
