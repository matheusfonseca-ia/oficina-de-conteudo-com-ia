// The invitation to click: what the button of each badge says and, until the first room opens, a balloon that points to one of them
// while its outline pulses (src/contorno.js). Afterwards, only the badge of the first thing that waits pulses.
import { api } from './api.js';
import { camadaDeCima } from './camadas.js';
import { aoMudarSala } from './janela.js';

// One room calls at a time: the one of the first thing that waits (as in the column) or, with nothing, where everything starts. The boss is not a
// room: the balloon says "sala".
export const salaDoConvite = itens => itens.find(i => i.sala !== 'chefe')?.sala ?? 'pesquisa';
// The boss's button keeps its name: it is filled when he waits, and it is the one that calls when nothing else does.
export function botaoDoChefe(itens) { const i = itens.find(x => x.sala === 'chefe'); return { espera: !!i, chama: !!i && itens[0] === i, rotulo: `Falar com o chefe${i ? `: ${i.nome}` : ''}` }; }
// `semPrograma`: a program is missing, and the window says how to install it.
export function textoDaPlaca(sala, itens, semPrograma = false) {
  const i = itens.find(x => x.sala === sala);
  return { texto: `${i ? i.falta : semPrograma ? 'Como instalar' : 'Abrir'} ›`, cheio: !!i || semPrograma };
}

// Half of the balloon and the room it needs over or under the badge. In a narrow window (the same width as in src/shell.html) the cards are
// close together, and it has two lines, not to cover the one beside.
const medidas = () => (innerWidth < 900 ? { MEIA: 66, FOLGA: 78 } : { MEIA: 110, FOLGA: 58 });
export function iniciarConvite(ESC) {
  const hud = document.getElementById('hud'), chefe = hud.querySelector('.do-chefe'), el = document.createElement('button');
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
  // As near the middle of its card as the screen and the cards beside it, at that height, let it be.
  function livreDasOutras(meio, topo, alto, MEIA, [de, ate]) {
    for (const k of Object.keys(ESC.placas)) {
      const o = k !== sala && ESC.caixaDaPlaca(k); if (!o?.aVista || o.y > topo + alto || o.y + o.h < topo) continue;
      if (o.x + o.w / 2 > meio) ate = Math.min(ate, o.x - MEIA - 6); else de = Math.max(de, o.x + o.w + MEIA + 6);
    }
    return Math.max(de, Math.min(ate, meio));
  }
  function mover() {
    const chama = cabe(), placa = chama ? ESC.caixaDaPlaca(sala) : null, mostra = !!placa?.aVista;
    ESC.convidar(chama ? sala : null); el.hidden = !mostra; // looking around, it leaves and comes back with the card
    if (!mostra) return;
    // Next to the badge, on the side that is free: over the ones above their rooms, under the ones beside them.
    const { MEIA, FOLGA } = medidas(), { x, y, w, h, noAlto, direita } = placa, acima = noAlto ? y > FOLGA : y + h > innerHeight - FOLGA;
    // Down there, the zoom buttons are on the right.
    const meio = x + w / 2, cx = livreDasOutras(meio, acima ? y - FOLGA : y + h, FOLGA, MEIA, [MEIA + 8, direita - MEIA - (acima ? 0 : 66)]), seta = Math.max(24 - MEIA, Math.min(MEIA - 24, meio - cx)), novo = `${cx.toFixed(1)} ${(acima ? y : y + h).toFixed(1)} ${acima}`;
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
      const { espera, chama, rotulo } = botaoDoChefe(itens); chefe.classList.toggle('espera', espera); chefe.classList.toggle('chama', !pendente && chama); chefe.setAttribute('aria-label', rotulo);
    },
    // The room the guide opens at its end was not opened by a click on the office: the invitation still has something to say.
    semContar(abrir) { peloGuia = true; try { abrir(); } finally { peloGuia = false; } },
  };
}
