// Everything that moves on the scene for the eyes only: the light of the rooms, the parties and the card that crosses it. It hangs on ESC.aoTick
// (src/main.js) and on what the state says (aplicarEstado, src/painel.js). Who asked the system for less motion sees the rooms on and nothing
// running; a computer that cannot keep up (src/ritmo.js) gets fewer of them.
import { camadaDeCima } from './camadas.js';
import { criarBrilho } from './brilho.js';
import { criarFesta } from './festa.js';
import { criarRitmo } from './ritmo.js';

export function criarEfeitos(ESC, renderer, { claro = false } = {}) {
  const reduz = matchMedia('(prefers-reduced-motion: reduce)'), ritmo = criarRitmo(), brilho = criarBrilho(ESC, renderer, { claro }), festa = criarFesta(ESC, { claro: () => claro });
  let acesas = null, forcado = null;
  const calmo = () => reduz.matches, leve = () => forcado ?? ritmo.leve, noPalco = () => document.body.classList.contains('palco');
  const pode = () => !calmo() && !noPalco() && !camadaDeCima();
  ESC.aoTick((agora, dt) => {
    ritmo.quadro(performance.now()); brilho.tick(agora, dt, { calmo: calmo(), leve: leve(), acesas }); festa.tick(agora, { pode: pode(), leve: leve() });
    // The monitors of who is working, some 20 times a second: nobody sees more than that in there.
    for (const s of Object.values(ESC.salas)) s.tela.animar(agora, { vivo: !!s.trabalhando || !!acesas, parado: calmo() || leve() });
  });
  return {
    calmo, leve, pode, tema(novo) { claro = novo; brilho.tema(novo); },
    acender(salas) { acesas = salas; }, // src/abertura.js
    festejar(f) { if (pode()) festa.festejar(f); },
    forcarLeve(sim) { forcado = sim; }, // for the tests: true, false or null (what the computer says)
    estado: () => ({ calmo: calmo(), leve: leve(), fps: ritmo.fps, brilho: brilho.estado(), festa: festa.estado() }),
  };
}
