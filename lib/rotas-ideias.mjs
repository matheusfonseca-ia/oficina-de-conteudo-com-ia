// Routes of the idea bank, the folders, the model scripts, the first visit and the light or dark mode. serve.mjs calls this for the
// paths it does not know; `null` = not mine. The rules live in Pesquisador and BancoDeIdeias.
import { gravarSom, gravarTema, marcarAberturaVista, marcarGuiaVisto, marcarNovidadeVista, marcarSalaAberta } from './inicio.mjs';

export const FORA_DAS_PASTAS = 'estilo'; // the "folder" of the scripts born from a model (pastaId null)

export function criarRotasIdeias({ pesquisador, banco, config }) {
  const ok = corpo => ({ status: 200, corpo });
  const ACOES_DA_IDEIA = {
    aprovar: (id, d) => pesquisador.aprovar(id, { tipo: d.tipo, objetivo: d.objetivo, chamada: d.chamada, visual: d.visual, dataPlanejada: d.dataPlanejada }),
    modificar: (id, d) => pesquisador.modificar(id, d.texto),
    recusar: id => pesquisador.recusar(id),
    recuperar: id => pesquisador.recuperar(id),
    roteiro: id => pesquisador.pedirRoteiro(id),
    angulos: id => pesquisador.pedirAngulos(id),
  };
  async function atender(metodo, partes, lerCorpo) {
    const [recurso, id, acao] = partes, n = partes.length;
    if (metodo === 'GET') return recurso === 'ideias' && n === 1 ? ok(pesquisador.estado()) : null;
    if (metodo === 'DELETE') { if (recurso !== 'modelos' || n !== 2) return null; pesquisador.tirarModelo(id); return ok({ ok: true }); }
    if (metodo !== 'POST') return null;
    if (recurso === 'guia' && n === 1) { marcarGuiaVisto(config.dados); return ok({ ok: true }); }
    if (recurso === 'novidade' && n === 1) { marcarNovidadeVista(config.dados); return ok({ ok: true }); }
    if (recurso === 'convite' && n === 1) { marcarSalaAberta(config.dados); return ok({ ok: true }); }
    if (recurso === 'abertura' && n === 1) { marcarAberturaVista(config.dados); return ok({ ok: true }); }
    if (recurso === 'som' && n === 1) { gravarSom(config.dados, (await lerCorpo()).som); return ok({ ok: true }); }
    if (recurso === 'tema' && n === 1) { gravarTema(config.dados, (await lerCorpo()).tema); return ok({ ok: true }); }
    if (recurso === 'pesquisas') {
      if (n === 1) { const d = await lerCorpo(); return ok(pesquisador.pesquisar({ texto: d.texto, pastaId: typeof d.pastaId === 'string' ? d.pastaId : null })); }
      if (n === 3 && acao === 'tentar') return ok(pesquisador.tentar(id));
      if (n === 3 && acao === 'dispensar') { pesquisador.dispensar(id); return ok({ ok: true }); }
    }
    if (recurso === 'ideias' && n === 3 && Object.hasOwn(ACOES_DA_IDEIA, acao)) return ok(ACOES_DA_IDEIA[acao](id, await lerCorpo()));
    if (recurso === 'pastas') {
      if (n === 1) return ok({ pastas: banco.salvarPastas((await lerCorpo()).pastas) });
      if (n === 2 && id === 'sugerir') return ok(await pesquisador.sugerirPastas());
      const pastaId = id === FORA_DAS_PASTAS ? null : id;
      if (n === 3 && acao === 'roteiros') return ok({ pedidos: pesquisador.pedirRoteiros(pastaId) });
      if (n === 3 && acao === 'vistas') { banco.marcarVistas(pastaId); return ok({ ok: true }); }
    }
    if (recurso === 'modelos' && n === 3 && acao === 'gerar') return ok(pesquisador.gerarNoEstilo(id, (await lerCorpo()).texto));
    return null;
  }
  return async (metodo, caminho, lerCorpo) => {
    if (!caminho.startsWith('/api/')) return null;
    let partes; try { partes = caminho.slice(5).split('/').map(decodeURIComponent); } catch { return null; }
    try { return await atender(metodo, partes, lerCorpo); }
    catch (e) { return { status: e.status || 409, corpo: { erro: e.message } }; }
  };
}
