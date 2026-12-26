// The window that asks before something big happens to a carousel: approving with something open, telling another story, changing the look.
import { registrarCamada, aoAbrir, aoFechar } from './camadas.js';
import { acabouDeAbrir, cliqueNoFundo, segueNoMesmoPonto, segurarSegundoClique } from './cliques.js';
import { $, esquecer, guardarRascunhos, rascunho } from './util.js';

const DESCANSO = 600; // as the buttons that take turns in the same place (src/posts.js)
let desistir = null, enviando = false;
// `corpo`: HTML already safe. `campo`: { chave, rotulo, exemplo }, a text that may be written; it is still there if he gives up. `enviar(texto)`: the
// window only closes after it works, and says why when it does not; `indo`: what the button says meanwhile. `aoDesistir()`: what the other button does before
// closing (Esc and the background only close): { titulo, texto }, given back, stays in the window with a single button, Fechar; `indoEmbora`: what it says meanwhile.
// `cautela`: `botao`, the strong one, is the way that changes nothing, and has the keyboard (for a window that opened by itself, or when the other way loses something). It also
// `descansa`: for a moment no click nor key answers, because they were on their way to what was there. For every question that opens by itself or after another one. A `data-resposta` in `corpo` closes it too.
// → { ok: true } | { slide } (he wants to see that one first) | { resposta } | null
export function conferir({ titulo, corpo, botao, desiste = 'Voltar', indo = botao, campo = null, enviar = null, aoDesistir = null, indoEmbora = 'Conferindo…', cautela = false, descansa = cautela, quem }) {
  return new Promise(resolve => {
    const el = $('#conferir'), sim = $('#conferir-sim'), nao = $('#conferir-nao'), erro = $('#conferir-erro'), texto = $('#conferir-texto'), k = campo?.chave || '';
    $('#conferir-titulo').textContent = titulo; $('#conferir-corpo').innerHTML = corpo; sim.textContent = botao; nao.textContent = desiste; erro.textContent = ''; sim.disabled = sim.hidden = false;
    const calmo = cautela ? sim : nao, cedo = e => e.timeStamp < ate; let ate = 0; // when it was pressed, not when a busy page got to it
    for (const b of [sim, nao]) b.toggleAttribute('data-neutro', b === calmo);
    const descansar = () => { const meu = ate = performance.now() + DESCANSO; sim.ariaDisabled = nao.ariaDisabled = 'true'; setTimeout(() => { if (ate === meu) sim.ariaDisabled = nao.ariaDisabled = null; }, DESCANSO); };
    acabouDeAbrir(el); if (descansa) descansar();
    $('#conferir-campo').hidden = !campo; texto.dataset.rascunho = k; texto.value = campo ? rascunho(k) : ''; texto.placeholder = campo?.exemplo || ''; $('#conferir-rotulo').textContent = campo?.rotulo || '';
    const fim = valor => { if (enviando) return; el.onsubmit = el.onclick = desistir = null; el.classList.remove('aberta'); aoFechar('conferir'); resolve(valor); };
    desistir = () => fim(null);
    const trabalhar = ocupada => { enviando = sim.disabled = nao.disabled = ocupada; };
    async function deixar() {
      if (enviando) return; if (!aoDesistir) return fim(null);
      trabalhar(true); nao.textContent = indoEmbora; erro.textContent = ''; let fica = null, falhou = null;
      try { fica = await aoDesistir(); } catch (err) { falhou = err; } finally { trabalhar(false); nao.textContent = desiste; }
      if (falhou) erro.textContent = falhou.message; else if (!fica) return fim(null);
      else { $('#conferir-titulo').textContent = fica.titulo; $('#conferir-corpo').textContent = fica.texto; sim.hidden = true; nao.textContent = 'Fechar'; aoDesistir = null; acabouDeAbrir(el); descansar(); }
      nao.focus({ preventScroll: true });
    }
    el.onclick = e => { if (cedo(e)) return e.preventDefault(); const b = e.target.closest('[data-ir-pro-slide]'); const r = e.target.closest('[data-resposta]'); if (b) fim({ slide: b.dataset.irProSlide }); else if (r) fim({ resposta: r.dataset.resposta }); else if (e.target.closest('[data-cancelar]')) deixar(); else if (cliqueNoFundo(e, el) && !segueNoMesmoPonto()) fim(null); }; // the second click of who opened it lands on the back
    el.onsubmit = async e => {
      e.preventDefault(); if (enviando || sim.hidden || cedo(e)) return; trabalhar(true); sim.textContent = indo; erro.textContent = '';
      try { await enviar?.(texto.value.trim()); } catch (err) { erro.textContent = err.message; return; } finally { trabalhar(false); sim.textContent = botao; }
      if (k) esquecer(k); fim({ ok: true });
    };
    el.classList.add('aberta'); $('#conferir .caixa').scrollTop = 0; aoAbrir('conferir', quem); (campo ? texto : calmo).focus({ preventScroll: true }); // never on a link, that an Enter would open
  });
}
export function iniciarConferir() {
  const el = $('#conferir'); guardarRascunhos(el); segurarSegundoClique(el);
  el.addEventListener('keydown', e => { if (e.repeat && e.key === 'Enter' && e.target.matches('button')) e.preventDefault(); });
  registrarCamada({ id: 'conferir', ordem: 65, neutro: '#conferir [data-neutro]', el: () => el, aberta: () => el.classList.contains('aberta'), fechar: () => desistir?.() });
}
