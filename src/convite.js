// The invitation to click: what the button of each badge says and, until the first room opens, a balloon that points to one of them
// while its outline pulses (src/contorno.js). Afterwards, only the badge of the first thing that waits pulses.
import { api } from './api.js';
import { camadaDeCima } from './camadas.js';
import { aoMudarSala } from './janela.js';

// One room calls at a time: the one of the first thing that waits (as in the column) or, with nothing, where everything starts.
export const salaDoConvite = itens => itens[0]?.sala ?? 'pesquisa';
// `semPrograma`: a program is missing, and the window says how to install it.
export function textoDaPlaca(sala, itens, semPrograma = false) {
  const i = itens.find(x => x.sala === sala);
  return { texto: `${i ? i.falta : semPrograma ? 'Como instalar' : 'Abrir'} ›`, cheio: !!i || semPrograma };
}

const MEIA = 110, FOLGA = 58; // half of the balloon and the room it needs over or under the badge
export function iniciarConvite(ESC) {
  const hud = document.getElementById('hud'), el = document.createElement('button');
  el.type = 'button'; el.id = 'convite'; el.hidden = true; el.innerHTML = '<span>Clique numa sala pra entrar</span>'; hud.append(el);
  let sala = null, abriu = false, peloGuia = false, onde = '';
  // It is gone when the room closes: the focus goes back to the card it pointed to.
  el.addEventListener('click', () => { ESC.placas[sala].querySelector('.b-abrir').focus({ preventScroll: true }); ESC.clicarNaPlaca(sala); });
  aoMudarSala(s => {
    if (!s || peloGuia) return;
    abriu = true; mover();
    if (ESC.ultimoEstado?.inicio?.convite) api.post('/api/convite').catch(e => console.warn('convite:', e.message)); // it failed: the next room tries again
  });
  // Nothing calls during the first visit, under a window or with the cards hidden (L).
  const cabe = () => !!sala && !abriu && !camadaDeCima() && !/\b(palco|limpo|carregando)\b/.test(document.body.className);
  function mover() {
    const chama = cabe(), placa = chama ? ESC.caixaDaPlaca(sala) : null, mostra = !!placa?.aVista;
    ESC.convidar(chama ? sala : null); el.hidden = !mostra; // looking around, it leaves and comes back with the card
    if (!mostra) return;
    // Next to the badge, on the side that is free: over the ones above their rooms, under the ones beside them.
    const { x, y, w, h, noAlto, direita } = placa, acima = noAlto ? y > FOLGA : y + h > innerHeight - FOLGA;
    // Down there, the zoom buttons are on the right.
    const meio = x + w / 2, cx = Math.max(MEIA + 8, Math.min(direita - MEIA - (acima ? 0 : 66), meio)), seta = Math.max(24 - MEIA, Math.min(MEIA - 24, meio - cx)), novo = `${cx.toFixed(1)} ${(acima ? y : y + h).toFixed(1)} ${acima}`;
    if (novo === onde) return; onde = novo;
    el.classList.toggle('acima', acima); el.style.setProperty('--seta', `${seta.toFixed(1)}px`);
    el.style.transform = `translate(${cx}px,${acima ? y : y + h}px) translate(-50%,${acima ? '-100%' : '0'})`;
  }
  ESC.aoTick(mover);
  return {
    // Every reading of the state. `inicio.guia`: who arrives now sees the guide first.
    desenhar(estado, itens) {
      const pendente = !abriu && !!estado.inicio?.convite;
      sala = pendente && estado.inicio.onboarding && estado.inicio.guia ? salaDoConvite(itens) : null;
      for (const [k, p] of Object.entries(ESC.placas)) p.classList.toggle('chama', !pendente && itens[0]?.sala === k);
    },
    // The room the guide opens at its end was not opened by a click on the office: the invitation still has something to say.
    semContar(abrir) { peloGuia = true; try { abrir(); } finally { peloGuia = false; } },
  };
}
