// Routes of the editing styles that only read or write JSON (the upload and the picture live in serve.mjs). `null` = not mine.
export function criarRotasEstilos({ estilista }) {
  const ok = corpo => ({ status: 200, corpo });
  async function atender(metodo, [recurso, a, b, c, ...resto], lerCorpo) {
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
  return async (metodo, caminho, lerCorpo) => {
    if (!caminho.startsWith('/api/')) return null;
    let partes; try { partes = caminho.slice(5).split('/').map(decodeURIComponent); } catch { return null; }
    try { return await atender(metodo, partes, lerCorpo); }
    catch (e) { return { status: e.status || 409, corpo: { erro: e.message } }; }
  };
}
