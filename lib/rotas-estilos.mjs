// Routes of the editing styles and of their gallery that only read or write JSON (the upload and the pictures live in
// serve.mjs). `null` = not mine. `ocupado(id)`: why nobody can choose for this video now, or null. `seguir(id, estilo)`: the
// choices are written, the Edição goes on.
import { Recusa } from './estilista.mjs';
import { ehCarrossel } from './ficha.mjs';

export function criarRotasEstilos({ estilista, galeria, store, ocupado, seguir }) {
  const ok = corpo => ({ status: 200, corpo });
  const esperaEscolha = f => f.etapa === 'escolhas-edicao' && !f.erro && !ehCarrossel(f);
  // One video that does not take the style never stops the others: some may already be on their way.
  function usarNaGaleria({ cartao, videos }) {
    if (videos !== 'todos' && !(Array.isArray(videos) && videos.length && videos.every(v => typeof v === 'string'))) throw new Recusa('Diga em qual vídeo usar o estilo.', 400);
    const usar = galeria.preparar(cartao), aplicados = [], pulados = [];
    for (const id of videos === 'todos' ? store.listar().filter(esperaEscolha).map(f => f.id) : new Set(videos)) {
      const f = store.carregar(id), pular = motivo => pulados.push({ id, tema: f?.tema ?? null, motivo });
      if (!f) { pular('Esse vídeo não existe mais.'); continue; }
      const nao = esperaEscolha(f) ? ocupado(id) : 'Esse vídeo não está esperando a escolha do estilo.'; if (nao) { pular(nao); continue; }
      try { usar(f, estilo => seguir(id, estilo)); aplicados.push(id); }
      catch (e) { if (!(e instanceof Recusa)) console.error(`galeria ${id}:`, e.message); pular(e instanceof Recusa ? e.message : 'Não consegui usar o estilo neste vídeo. Tente de novo.'); }
    }
    return { aplicados, pulados };
  }
  async function daGaleria(metodo, acao, lerCorpo, busca) {
    if (metodo === 'GET' && !acao) {
      const video = busca?.get('video') || null; if (video && !store.carregar(video)) throw new Recusa('Vídeo não encontrado.', 404);
      const cartoes = galeria.listar(video); return ok({ rev: galeria.rev, cartoes });
    }
    if (metodo === 'POST' && acao === 'usar') return ok(usarNaGaleria(await lerCorpo()));
    if (metodo === 'POST' && acao === 'esconder') { galeria.esconder((await lerCorpo()).cartao); return ok({ ok: true }); }
    return null;
  }
  async function atender(metodo, [recurso, a, b, c, ...resto], lerCorpo, busca) {
    if (recurso === 'galeria' && !b) return daGaleria(metodo, a, lerCorpo, busca);
    if (recurso !== 'estilos' || resto.length) return null;
    if (metodo === 'GET') return a ? null : ok(estilista.estado());
    if (metodo === 'DELETE') { if (!a || b) return null; estilista.excluir(a); return ok({ ok: true }); }
    if (metodo !== 'POST') return null;
    if (a === 'link' && !b) { const d = await lerCorpo(); return ok(estilista.aprenderDoLink({ link: d.link, nome: d.nome })); }
    if (a === 'pedidos' && b && c === 'tentar') return ok(estilista.tentar(b));
    if (a === 'pedidos' && b && c === 'dispensar') { await estilista.dispensar(b); return ok({ ok: true }); }
    if (a && b === 'modificar' && !c) { const d = await lerCorpo(); return ok(estilista.modificar(a, { nome: d.nome, regras: d.regras })); }
    return null;
  }
  return async (metodo, caminho, lerCorpo, busca) => {
    if (!caminho.startsWith('/api/')) return null;
    let partes; try { partes = caminho.slice(5).split('/').map(decodeURIComponent); } catch { return null; }
    try { return await atender(metodo, partes, lerCorpo, busca); }
    catch (e) { return { status: e.status || 409, corpo: { erro: e.message } }; }
  };
}
