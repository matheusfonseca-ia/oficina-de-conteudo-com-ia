// A renderer that needs no HyperFrames: real fingerprints, tiny pictures. `defeito(slide)`: what the measuring would say. `esperar`: ms, or a function.
import fs from 'node:fs';
import path from 'node:path';
import { digital } from '../../lib/pagina-de-slides.mjs';
import { fazerPNG } from './png.mjs';

export const ESTILO_PRONTO = path.join(import.meta.dirname, 'estilo-de-carrossel');
const PONTO = fazerPNG(4, 5, () => [120, 40, 40]);
export function renderFalso({ defeito = () => [], esperar = 0 } = {}) {
  const r = async ({ estilo, slides, fixos, posicoes, total, pastaSaida, signal }) => {
    if (r.erro) throw new Error(r.erro);
    if (r.esperar) await new Promise((ok, falha) => { const t = setTimeout(ok, r.esperar); signal?.addEventListener('abort', () => { clearTimeout(t); falha(signal.reason); }, { once: true }); });
    signal?.throwIfAborted(); fs.mkdirSync(pastaSaida, { recursive: true });
    return slides.map((s, i) => { const d = digital(s, { estilo, fixos, posicao: posicoes[i], total }), defeitos = defeito(s); fs.writeFileSync(path.join(pastaSaida, `${d}.png`), PONTO); fs.writeFileSync(path.join(pastaSaida, `${d}.json`), JSON.stringify({ defeitos })); return { id: s.id, digital: d, defeitos }; });
  };
  return Object.assign(r, { esperar });
}
