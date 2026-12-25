// Routes of the carousels (the slides; approving, refusing and publishing are events of the ficha, as in the videos).
// `null` = not mine. An answer is { status, corpo }, { status, arquivo, tipo, digital } or { status, dados, tipo, nome }.
import path from 'node:path';
import { genteDaHistoria, historiaNaTela } from './apuracao.mjs';
import { todosOsFatos } from './paginas-da-historia.mjs';
import { tarefaAgora } from './tarefa.mjs';
import { RecusaDeImagem } from './baixar-imagem.mjs';
import { ehDaWeb, lerObjetivoEChamada, lerPedidoDeCarrossel, lerVisual, limitesDoEstilo, limitesDoSlide, podeContarOutra, visualDe } from './carrossel.mjs';
import { Recusa } from './estilista.mjs';
import { ehCarrossel, lerData, porQueNaoVira } from './ficha.mjs';
import { materialDoVideo } from './material-do-video.mjs';
import { legendaDoPost } from './publicar.mjs';

const TIPO_DA_IMAGEM = { '.jpg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp' };
const NAO_EXISTE = { status: 404, corpo: { erro: 'Esse carrossel não existe mais.' } };
// The facts as the page may show them: plain text, and only an address that opens a page.
const deOndeVeio = f => todosOsFatos(f).filter(x => typeof x?.fato === 'string' && /^https?:\/\//i.test(x.link)).map(({ fato, link, pagina }) => ({ fato, link, pagina: String(pagina ?? '') }));
// The first `max` characters as they are seen: an emoji made of several is one.
function inicio(t, max) { let r = '', n = 0; for (const { segment } of new Intl.Segmenter('pt').segment(t)) { if (n++ >= max) break; r += segment; } return r; }
const primeiraLinha = t => inicio(t.split('\n').find(l => l.trim()).trim(), 120), tituloDe = ({ de, texto }) => (de === 'tema' ? texto : primeiraLinha(texto));

// `exportadoEm(id)`: when the MP4 of a video was made, or null.
export function criarRotasCarrossel({ store, orquestrador, carrosseis, exportadoEm, pular = [] }) {
  const ok = corpo => ({ status: 200, corpo });
  // Everything the final screen needs. The page gets texts and pictures, never the HTML or the SVG of the style. An image from the internet is its
  // reference (what `foto` and `opcoes` hold, and `imagens/:ref` opens), the page it came from and the title of that page, which is anybody's text.
  function ver(id) {
    const c = carrosseis.exigir(id), estilo = carrosseis.estiloDe(id, c), avisos = carrosseis.avisos(id, c), imagens = new Map((carrosseis.imagens(id, c) || []).map(i => [i.slide.id, i])), r = carrosseis.resumo(id), fatos = carrosseis.fatos(id);
    const limites = estilo?.dados.limites || limitesDoEstilo(), daWeb = Object.fromEntries(Object.keys(c.daWeb || {}).filter(ref => carrosseis.daWeb(id, ref, c)).map(ref => [ref, { pagina: c.daWeb[ref].pagina, titulo: c.daWeb[ref].titulo }]));
    return { id, revisao: c.revisao, visual: visualDe(c), objetivo: c.objetivo, chamada: c.chamada, historia: historiaNaTela(fatos), gente: genteDaHistoria(fatos, carrosseis.paginas(id)), fatos: deOndeVeio(fatos), podeContarOutra: podeContarOutra(c), estilo: c.estilo, limites, daWeb, tarefa: tarefaAgora(c.tarefa, c.slides), recado: c.recado, ditos: c.ditos || {}, recadoDoEstilo: !!c.recadoDoEstilo, pendente: carrosseis.pendente(id, c), erro: carrosseis.erroDasImagens(id), desfazer: r.desfazer, legendasVelhas: r.legendasVelhas,
      slides: c.slides.map(s => { const i = imagens.get(s.id); return { id: s.id, tipo: s.tipo, campos: s.campos, limites: limitesDoSlide(s, limites), foto: s.imagem?.fotoId ?? null, temFoto: !!s.imagem, enquadramento: s.ajustes.enquadramento, segunda: s.segunda ? { foto: s.segunda.fotoId, enquadramento: s.ajustes.enquadramentoDaSegunda } : null, opcoes: s.opcoes.filter(o => !ehDaWeb(o) || daWeb[o]), fotoSua: s.fotoSua ?? null, desenho: !!s.desenho, desenhoTirado: !!c.desenhosTirados[s.id], digital: i?.digital || null, pronta: !!i && carrosseis.pronta(i), avisos: avisos[s.id] || [] }; }) };
  }
  // A finished video: its text is copied now, and the card has the name of the subject, or of the video.
  function doVideo({ videoId, assunto, ...p }) {
    const v = store.carregar(videoId); if (!v) throw new Recusa('Esse vídeo não existe mais.', 404);
    const motivo = porQueNaoVira(v, exportadoEm(videoId)); if (motivo) throw new Recusa(motivo);
    const m = materialDoVideo({ pastaVideo: store.pasta(videoId), ficha: v }); if (!m) throw new Recusa('Não achei a fala deste vídeo.');
    return { ...p, texto: m.texto, tema: assunto ? primeiraLinha(assunto) : v.tema || videoId, doVideo: { videoId, assunto, material: m.de, minimo: m.minimo } };
  }
  function criar(corpo) {
    let p, dataPlanejada; try { p = lerPedidoDeCarrossel(corpo); dataPlanejada = lerData(corpo.dataPlanejada ?? null); } catch (e) { return { status: 400, corpo: { erro: e.message } }; }
    const ficha = carrosseis.novo({ ...(p.de === 'video' ? doVideo(p) : { ...p, tema: tituloDe(p) }), pular, dataPlanejada }); orquestrador.acordar(); return ok(ficha);
  }
  // A body that is no good is the page's mistake, not the carousel's.
  const conferir = ler => { try { return ler(); } catch (e) { throw Object.assign(e, { status: 400 }); } };
  const ACOES = {
    mudar: (id, d) => orquestrador.mudarSlides(id, d), pedir: (id, d) => orquestrador.pedirNosSlides(id, d), desfazer: id => orquestrador.desfazer(id), legendas: id => orquestrador.evento(id, { tipo: 'refazer-legendas' }),
    objetivo: (id, d) => { conferir(() => lerObjetivoEChamada(d)); orquestrador.trocarObjetivo(id, d); }, imagens: id => orquestrador.refazerImagens(id),
    link: (id, d) => orquestrador.usarLink(id, d), buscar: (id, d) => orquestrador.buscarNoSlide(id, d), visual: (id, d) => orquestrador.trocarVisual(id, conferir(() => lerVisual(d.visual ?? ''))), historia: (id, d) => orquestrador.contarOutra(id, d),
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
        if (a === 'imagens') { const w = b ? carrosseis.daWeb(id, b) || carrosseis.copia(id, b) : null; return w ? { status: 200, arquivo: carrosseis.pasta(id, 'imagens', w.arquivo), tipo: TIPO_DA_IMAGEM[path.extname(w.arquivo)] } : { status: 404, corpo: { erro: 'Essa imagem não existe mais.' } }; }
        const i = a === 'slides' && b?.endsWith('.png') ? carrosseis.imagem(id, b.slice(0, -4)) : null;
        return i ? { status: 200, arquivo: i.arquivo, tipo: 'image/png', digital: i.digital } : { status: 404, corpo: { erro: 'Essa imagem ainda não está pronta.' } };
      }
      if (metodo !== 'POST' || b || !Object.hasOwn(ACOES, a || '')) return null;
      const dados = await lerCorpo(); await ACOES[a](id, dados); return ok(ver(id));
    } catch (e) { return { status: e instanceof RecusaDeImagem ? 400 : e.status || 409, corpo: { erro: e.message } }; }
  };
}
