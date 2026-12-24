// Routes of the carousels (the slides; approving, refusing and publishing are events of the ficha, as in the videos).
// `null` = not mine. An answer is { status, corpo }, { status, arquivo, tipo, digital } or { status, dados, tipo, nome }.
import fs from 'node:fs';
import { lerObjetivoEChamada, lerPedidoDeCarrossel, limitesDoEstilo } from './carrossel.mjs';
import { criarCarrossel, ehCarrossel } from './ficha.mjs';
import { legendaDoPost } from './publicar.mjs';

const NAO_EXISTE = { status: 404, corpo: { erro: 'Esse carrossel não existe mais.' } };
const tituloDe = ({ de, texto }) => (de === 'tema' ? texto : texto.split('\n').find(l => l.trim()).trim().slice(0, 120));

export function criarRotasCarrossel({ store, orquestrador, carrosseis, marca, pular = [] }) {
  const ok = corpo => ({ status: 200, corpo });
  // Everything the final screen needs. The page gets texts and pictures, never the HTML or the SVG of the style.
  function ver(id) {
    const c = carrosseis.exigir(id), estilo = carrosseis.estiloDe(id, c), avisos = carrosseis.avisos(id, c), imagens = new Map((carrosseis.imagens(id, c) || []).map(i => [i.slide.id, i])), r = carrosseis.resumo(id);
    return { id, revisao: c.revisao, objetivo: c.objetivo, chamada: c.chamada, estilo: c.estilo, limites: estilo?.dados.limites || limitesDoEstilo(), recado: c.recado, pendente: carrosseis.pendente(id, c), erro: carrosseis.erroDasImagens(id), desfazer: r.desfazer, legendasVelhas: r.legendasVelhas,
      slides: c.slides.map(s => { const i = imagens.get(s.id); return { id: s.id, tipo: s.tipo, campos: s.campos, foto: s.imagem?.fotoId ?? null, temFoto: !!s.imagem, opcoes: s.opcoes, desenho: !!s.desenho, desenhoTirado: !!c.desenhosTirados[s.id], digital: i?.digital || null, pronta: !!i && carrosseis.pronta(i), avisos: avisos[s.id] || [] }; }) };
  }
  function criar(corpo) {
    let p; try { p = lerPedidoDeCarrossel(corpo); } catch (e) { return { status: 400, corpo: { erro: e.message } }; }
    const tema = tituloDe(p), id = store.novoIdDeTexto(tema); fs.mkdirSync(store.pasta(id), { recursive: true }); carrosseis.criar(id, p);
    if (p.chamada.palavra) marca.guardarPalavra(p.chamada.palavra);
    const ficha = store.salvar(criarCarrossel({ id, tema, pular })); orquestrador.acordar(); return ok(ficha);
  }
  const ACOES = {
    mudar: (id, d) => orquestrador.mudarSlides(id, d), pedir: (id, d) => orquestrador.pedirNosSlides(id, d), desfazer: id => orquestrador.desfazer(id), legendas: id => orquestrador.evento(id, { tipo: 'refazer-legendas' }),
    objetivo: (id, d) => { try { lerObjetivoEChamada(d); } catch (e) { throw Object.assign(e, { status: 400 }); } orquestrador.trocarObjetivo(id, d); }, imagens: id => orquestrador.refazerImagens(id),
  };
  return async (metodo, caminho, lerCorpo) => {
    if (!/^\/api\/carrosseis(\/|$)/.test(caminho)) return null;
    let partes; try { partes = caminho.split('/').slice(3).map(decodeURIComponent); } catch { return NAO_EXISTE; }
    const [id, a, b, ...resto] = partes;
    try {
      if (!id) return metodo === 'POST' && !partes.length ? criar(await lerCorpo()) : null;
      const ficha = store.idValido(id) ? store.carregar(id) : null; if (!ehCarrossel(ficha) || resto.length) return NAO_EXISTE;
      if (metodo === 'GET') {
        if (!a) return ok(ver(id));
        if (a === 'baixar.zip' && !b && carrosseis.pendente(id)) orquestrador.refazerImagens(id); // a picture gone from the disk comes back; the answer now is "espere"
        if (a === 'baixar.zip' && !b) return { status: 200, dados: carrosseis.zip(id, ficha.postagem ? legendaDoPost(ficha.postagem) : ''), tipo: 'application/zip', nome: `${id}.zip` };
        const i = a === 'slides' && b?.endsWith('.png') ? carrosseis.imagem(id, b.slice(0, -4)) : null;
        return i ? { status: 200, arquivo: i.arquivo, tipo: 'image/png', digital: i.digital } : { status: 404, corpo: { erro: 'Essa imagem ainda não está pronta.' } };
      }
      if (metodo !== 'POST' || b || !Object.hasOwn(ACOES, a || '')) return null;
      const dados = await lerCorpo(); await ACOES[a](id, dados); return ok(ver(id));
    } catch (e) { return { status: e.status || 409, corpo: { erro: e.message } }; }
  };
}
