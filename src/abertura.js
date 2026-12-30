// The welcome: before the first question, the rooms light up one after the other. Once, on the first visit, some five seconds, and any click or
// key goes on. It does not say the name of the product.
import { api } from './api.js';
import { NOMES, ORDEM } from './layout.js';

export const TEMPOS = { primeira: 700, cada: 700, pronta: 4300, fim: 5800 }; // ms
// What is on at `t` ms, and what is written. Pure.
export function cenaDaAbertura(t) {
  const quantas = Math.max(0, Math.min(ORDEM.length, Math.floor((t - TEMPOS.primeira) / TEMPOS.cada) + 1)), pronta = t >= TEMPOS.pronta;
  return { acesas: ORDEM.slice(0, quantas), titulo: pronta ? 'Sua equipe está pronta' : 'Sua equipe está chegando', sub: pronta ? 'Cinco agentes pra cuidar do seu conteúdo' : quantas ? `${NOMES[ORDEM[quantas - 1]]} chegou` : '', fim: t >= TEMPOS.fim };
}
const primeiraVez = e => !e.inicio.onboarding && !e.inicio.guia && !e.inicio.abertura && !e.cerebro.preenchido;
// Resolves when it is over; at once for who does not see it: who has been here before, or asked for less motion.
export function abertura(ESC, estado) {
  if (!primeiraVez(estado) || ESC.efeitos.calmo()) return Promise.resolve(false);
  api.post('/api/abertura').catch(e => console.warn('abertura:', e.message)); // from the start: closed in the middle, it does not come back
  const el = document.createElement('div'); el.id = 'abertura'; el.innerHTML = '<b></b><span></span><small>Clique ou aperte uma tecla pra pular</small>'; document.body.append(el);
  const [titulo, sub] = el.children, mostrar = (k, sim) => { const s = ESC.salas[k]; s.decor.visible = s.estacao.visible = s.robo.visible = sim; ESC.posar(k, sim ? 'wave' : null); };
  document.body.classList.add('palco', 'abertura'); ESC.travar(true); ESC.enquadrar(); ORDEM.forEach(k => mostrar(k, false)); ESC.efeitos.acender([]);
  return new Promise(pronto => {
    let desde = null, acabou = false, antes = 0;
    const sair = () => {
      if (acabou) return; acabou = true; removeEventListener('keydown', tecla, true); removeEventListener('click', clique, true);
      ORDEM.forEach(k => { mostrar(k, true); ESC.posar(k, null); }); ESC.efeitos.acender(null); el.remove(); document.body.classList.remove('abertura'); pronto(true);
    };
    const tecla = e => { if (e.repeat || e.metaKey || e.ctrlKey || e.altKey || ['Shift', 'Control', 'Alt', 'Meta'].includes(e.key)) return; e.preventDefault(); e.stopImmediatePropagation(); sair(); };
    const clique = e => { e.preventDefault(); e.stopImmediatePropagation(); sair(); };
    addEventListener('keydown', tecla, true); addEventListener('click', clique, true);
    const passo = agora => {
      if (acabou) return; desde ??= agora; const c = cenaDaAbertura(agora - desde);
      if (c.acesas.length !== antes) { for (const k of c.acesas.slice(antes)) mostrar(k, true); antes = c.acesas.length; ESC.efeitos.acender(c.acesas); }
      if (titulo.textContent !== c.titulo) titulo.textContent = c.titulo; if (sub.textContent !== c.sub) sub.textContent = c.sub;
      if (c.fim) sair(); else requestAnimationFrame(passo);
    };
    requestAnimationFrame(passo);
  });
}
