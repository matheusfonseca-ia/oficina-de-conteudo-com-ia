// Routes of the carousel styles, the brand and the photos. `null` = not mine. An answer is { status, corpo } or { status, arquivo, tipo }.
// `receberArquivo(pasta)`: puts the upload in a temporary file there → { arquivo, nome }, or null when the sending dropped.
import fs from 'node:fs';
import path from 'node:path';
import { TIPOS } from './carrossel.mjs';
import { FONTES } from './pagina-de-slides.mjs';
import { enxerga } from './motores.mjs';

const MIME = { '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.ttf': 'font/ttf', '.otf': 'font/otf', '.woff2': 'font/woff2' };
const SOBRE_O_ESTILO = { modificar: (d, id, c) => d.modificar(id, c.texto), aprovar: (d, id) => d.aprovar(id), recusar: (d, id) => d.recusar(id), desenhar: (d, id) => d.mandarDesenhar(id), tentar: (d, id) => d.tentar(id), padrao: (d, id) => d.tornarPadrao(id) };

export function criarRotasDeEstilosDeCarrossel({ desenhista, marca, fotos }) {
  const ok = corpo => ({ status: 200, corpo });
  const mandar = arquivo => (arquivo && fs.existsSync(arquivo) ? { status: 200, arquivo, tipo: MIME[path.extname(arquivo)] || 'application/octet-stream' } : { status: 404, corpo: { erro: 'Esse arquivo não existe mais.' } });
  // Whatever goes wrong with the file, the temporary one does not stay behind.
  async function guardar(receberArquivo, pasta, fn) {
    fs.mkdirSync(pasta, { recursive: true });
    const r = await receberArquivo(pasta); if (!r) return { status: 400, corpo: { erro: 'O envio caiu no meio. Tente de novo.' } };
    try { return ok(fn(r.arquivo, r.nome)); } catch (e) { throw Object.assign(e, { status: e.status || 400 }); } finally { fs.rmSync(r.arquivo, { force: true }); }
  }
  // Which look comes marked in the window that asks for a carousel: the last one used and, before the first, the one that does not have to wait for a style.
  const comVisual = m => ({ ...m, ultimoVisual: m.ultimoVisual || (desenhista.padrao() ? 'estilo' : 'tweet') });
  async function daMarca(metodo, [a, ...resto], lerCorpo, receberArquivo) {
    if (resto.length) return null;
    if (!a) return metodo === 'GET' ? ok(marca.ler()) : metodo === 'POST' ? ok(marca.salvar(await lerCorpo())) : null;
    if (a === 'logo') return metodo === 'GET' ? mandar(marca.arqLogo()) : metodo === 'POST' ? guardar(receberArquivo, marca.dir, f => marca.guardarLogo(f)) : metodo === 'DELETE' ? ok(marca.tirarLogo()) : null;
    if (a === 'foto') return metodo === 'GET' ? mandar(marca.arqFoto()) : metodo === 'POST' ? guardar(receberArquivo, marca.dir, f => marca.guardarFoto(f)) : metodo === 'DELETE' ? ok(marca.tirarFoto()) : null;
    return a === 'fonte' && metodo === 'POST' ? guardar(receberArquivo, marca.dir, f => marca.guardarFonte(f)) : null;
  }
  async function dasFotos(metodo, [id, acao, ...resto], lerCorpo, receberArquivo) {
    if (resto.length) return null;
    if (!id) return metodo === 'GET' ? ok(fotos.lista()) : metodo === 'POST' ? guardar(receberArquivo, fotos.dir, (f, nome) => fotos.guardar(f, nome)) : null;
    if (metodo === 'GET' && !acao) return mandar(fotos.arquivo(id));
    if (!fotos.foto(id)) return { status: 404, corpo: { erro: 'Essa foto não existe mais.' } };
    if (metodo === 'DELETE' && !acao) { fotos.excluir(id); return ok({ ok: true }); }
    if (metodo === 'POST' && acao === 'descricao') return ok(fotos.descrever(id, (await lerCorpo()).texto));
    return metodo === 'POST' && acao === 'tentar' ? ok(fotos.tentar(id)) : null;
  }
  async function dosEstilos(metodo, [id, a, b, ...resto], lerCorpo, receberArquivo) {
    if (resto.length) return null;
    if (!id) {
      if (metodo === 'POST') return ok(desenhista.criar(await lerCorpo()));
      const e = desenhista.estado();
      return metodo === 'GET' ? ok({ ...e, rev: `${e.rev}|${marca.rev}|${fotos.rev}`, marca: comVisual(marca.ler()), fontes: FONTES.map(({ id: i, nome }) => ({ id: i, nome })), fotos: fotos.lista(), descrevendo: fotos.descrevendo, enxerga: enxerga(fotos.config) }) : null;
    }
    // The prints of a style that starts from a reference. The upload waits outside the style's folder: the style may be gone when it ends.
    if (a === 'prints') {
      if (metodo === 'POST' && !b) return guardar(receberArquivo, desenhista.banco.dir, f => desenhista.guardarPrint(id, f));
      const n = /^[1-9]\d{0,3}$/.test(b || '') && Number(b); if (!n) return null;
      return metodo === 'GET' ? mandar(desenhista.print(id, n)?.arquivo) : metodo === 'DELETE' ? ok(desenhista.tirarPrint(id, n)) : null;
    }
    if (metodo === 'GET') {
      const tipo = /^([a-z]+)\.png$/.exec(b || '')?.[1]; if (!tipo || !Object.hasOwn(TIPOS, tipo) || !/^\d+$/.test(a)) return null;
      const v = desenhista.versao(id, a); return mandar(v && path.join(v.pasta, 'exemplos', `${tipo}.png`));
    }
    if (metodo === 'DELETE' && !a) { await desenhista.excluir(id); return ok({ ok: true }); }
    if (metodo !== 'POST' || b || !Object.hasOwn(SOBRE_O_ESTILO, a || '')) return null;
    return ok((await SOBRE_O_ESTILO[a](desenhista, id, a === 'modificar' ? await lerCorpo() : null)) || { ok: true });
  }
  return async (metodo, caminho, lerCorpo, receberArquivo) => {
    if (!caminho.startsWith('/api/')) return null;
    let partes; try { partes = caminho.slice(5).split('/').map(decodeURIComponent); } catch { return null; }
    const [recurso, ...resto] = partes;
    try {
      if (recurso === 'estilos-de-carrossel') return await dosEstilos(metodo, resto, lerCorpo, receberArquivo);
      if (recurso === 'marca') { const r = await daMarca(metodo, resto, lerCorpo, receberArquivo); return r?.status === 200 && r.corpo ? ok(comVisual(r.corpo)) : r; }
      if (recurso === 'fotos') return await dasFotos(metodo, resto, lerCorpo, receberArquivo);
      if (recurso === 'fontes' && metodo === 'GET' && resto.length === 1) return mandar(resto[0] === 'minha' ? marca.arqFonte() : FONTES.find(f => f.id === resto[0])?.arquivo);
      return null;
    } catch (e) { return { status: e.status || (recurso === 'marca' || recurso === 'fotos' ? 400 : 409), corpo: { erro: e.message } }; }
  };
}
