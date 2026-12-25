// Routes of the strategy of the month. serve.mjs calls this for the paths it does not know; `null` = not mine. The rules live in Estrategista.
// Every action answers with what the tab draws, so the page does not wait for the next lap.
import { estrategiaDoMes } from './estrategia.mjs';

export function criarRotasEstrategia({ estrategista, cerebroDir }) {
  const ACOES = { manter: () => estrategista.manter(), 'so-perfil': () => estrategista.seguirSoOPerfil(), adiar: () => estrategista.adiar(), pedir: d => estrategista.pedir(d.texto), ajustar: d => estrategista.ajustar(d.texto), aprovar: d => estrategista.aprovar(d.id), desistir: d => estrategista.desistir(d.id) };
  return async (metodo, caminho, lerCorpo) => {
    const m = /^\/api\/estrategia(?:\/([a-z0-9-]+))?$/.exec(caminho); if (!m) return null;
    const ok = corpo => ({ status: 200, corpo }), qual = m[1];
    try {
      if (metodo === 'GET' && !qual) return ok(estrategista.estado());
      if (metodo === 'GET' && /^\d{4}-\d{2}$/.test(qual)) { const texto = estrategiaDoMes(cerebroDir, qual); return texto === null ? { status: 404, corpo: { erro: 'Não achei a estratégia desse mês.' } } : ok({ mes: qual, texto }); }
      if (metodo !== 'POST' || !Object.hasOwn(ACOES, qual ?? '')) return null;
      ACOES[qual](await lerCorpo()); return ok(estrategista.estado());
    } catch (e) { return { status: e.status || 500, corpo: { erro: e.message } }; }
  };
}
