// The slides of each carousel, in <dados>/videos/<id>/carrossel/: carrossel.json, antes.json (what "Desfazer" brings back),
// origem.txt, texto-escrito.json (only until the second reading ends), apuracao.json (the real story of a Tweet and its facts), paginas.json (the text of the pages they came from), estilos/ (its own copy of the style), imagens/ and
// slides/<fingerprint>.png|.json. The ficha keeps only the summary.
// A change made by hand never calls the Claude: it is saved at once and the pictures are made again right after.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { linhaDaHistoria } from './apuracao.mjs';
import { LARGURA_NO_PAR, LARGURA_SOZINHA, vaiEmPar, vaiSozinha } from './arte-do-tweet.mjs';
import { RecusaDeImagem } from './baixar-imagem.mjs';
import { acrescentar, ARQUIVO_DE_IMAGEM, carrosselEmTexto, ehDaWeb, faltaTexto, juntarOpcoesDeImagem, limparCampos, limparEnquadramento, limparSlide, MAX_OPCOES_DE_IMAGEM, mover, naoCabe, subirSegunda, tipoDe, tirar, visualDe } from './carrossel.mjs';
import { ESTILO_DO_TWEET } from './desenho-do-tweet.mjs';
import { SEM_CONFERIR_LEGENDAS } from './conferir-legendas.mjs';
import { avisosDaFonte } from './conferir-nas-paginas.mjs';
import { chaveDaPagina } from './ler-pagina.mjs';
import { linksDe } from './paginas-da-historia.mjs';
import { Recusa } from './estilista.mjs';
import { ExecutionLimiter } from './execution.mjs';
import { criarCarrossel } from './ficha.mjs';
import { frasesDe } from './frase-por-frase.mjs';
import { gravarInteiro, lerInteiro, renomear } from './gravar.mjs';
import { mensagemAmigavel } from './mensagens-erro.mjs';
import { avisoDosNumeros, numerosNovos, semOsQueSairam } from './numeros-do-tweet.mjs';
import { oQueUsou } from './ja-usado.mjs';
import { acertarRecados, capaComImagem, chegouImagem, comoEstao, faltaResposta, juntarRecado, recadoNoOutroVisual, recadoQueFica, saiuDasOpcoes, semRespostaNoTexto, tirarRecados, trocarRecados } from './recados.mjs';
import { digital, lerEstilo } from './pagina-de-slides.mjs';
import { renderizar as renderizarSlides } from './render-slides.mjs';
import { imagemDificil } from './testar-estilo.mjs';
import { lerTarefa, tarefaAgora } from './tarefa.mjs';
import { semNegrito } from './tweet.mjs';
import { fazerZip } from './zip.mjs';

const sha = x => crypto.createHash('sha1').update(x).digest('hex').slice(0, 12);
// Every image a carousel still uses, by its reference: in a slide, among its options, or waiting for the art to choose.
const emUso = c => new Set([...Object.values(c.candidatas || {}).flat(), ...c.slides.flatMap(s => [s.imagem?.fotoId, s.segunda?.fotoId, ...s.opcoes])].filter(Boolean));
const textoDe = s => Object.values(s.campos).flat().join('\n');
// Before the Roteiro writes anything.
const semNada = () => ({ slides: [], desenhosTirados: {}, daWeb: {}, candidatas: {}, vistos: [], legendasDe: null, recado: null, recadoDoEstilo: false, paraArte: [], mudados: null, semFonte: {}, naoAchei: {}, conferencia: null, tarefa: null, virada: null, jeito: null, convertido: '', digitados: [], numerosDoPedido: [], deAntes: {}, feito: [], medicao: { chamadas: 0, ms: 0 } });
// The options of a slide whose image is changing, when it is not the student himself who picks them. The photos of his that were there (`antes`) come
// first: the file of one that is no longer in his collection only stays while some slide uses it. Then what the slide shows (`mostra`), and `resto`.
export function opcoesComAsFotos({ mostra = [], antes = [], resto = [] }) {
  const fotos = [...new Set([...mostra, ...antes].filter(ref => ref && !ehDaWeb(ref)))], ficam = juntarOpcoesDeImagem(...fotos, ...mostra, ...resto), vistas = [...new Set(mostra)].filter(ref => ficam.includes(ref));
  return { opcoes: [...vistas, ...ficam.filter(ref => !vistas.includes(ref))], fora: fotos.filter(ref => !ficam.includes(ref)) };
}
// `fora`: photos of the student that did not fit in the options of slide `s`. One that is still somewhere in the carousel is not lost.
export function avisarDasFotos(c, s, fora) {
  const ainda = new Set(c.slides.flatMap(x => [...fotosEm(x), ...(x === s ? [] : x.opcoes)])), n = new Set(fora.filter(ref => !ainda.has(ref))).size; if (!n) return;
  juntarRecado(c, saiuDasOpcoes(n, c.slides.indexOf(s) + 1, MAX_OPCOES_DE_IMAGEM));
}
// Whether a line of `anteriores` is this story: the ones kept before had no name.
const ehEssa = (h, f) => !!f?.historia && (h === f.historia || h === linhaDaHistoria(f));
const fotosEm = s => [s.imagem, s.segunda].filter(i => i?.fotoId && !ehDaWeb(i.fotoId)).map(i => i.fotoId);
// A photo of the student that is on a slide is about to leave it: its copy is written down, or, out of the collection, it could not come back.
export function lembrarCopias(c, s) { for (const i of [s.imagem, s.segunda]) if (i?.fotoId && !ehDaWeb(i.fotoId)) (c.deAntes ||= {})[i.fotoId] = i; }
const DE_LADO = 'antes-de-lado.json', PAGINAS = 'paginas.json', POR_PROVAR = 'por-provar.json', ESCRITO = 'texto-escrito.json';
const ESPERE = 'Espere a imagem nova dos slides ficar pronta.';

export class Carrosseis {
  constructor({ store, desenhista, fotos, marca, cerebroDir, limite = new ExecutionLimiter(1), renderizar = renderizarSlides }) {
    Object.assign(this, { store, desenhista, fotos, marca, cerebroDir, limite, renderizar });
    this.fazendo = new Map(); this.erros = new Map(); this.estilos = new Map(); this.chegando = new Map(); this.ctrl = new AbortController();
  }
  pasta(id, ...resto) { return path.join(this.store.pasta(id), 'carrossel', ...resto); }

  // ---- reading and writing ----
  json(id, nome) { const t = this.store.idValido(id) ? lerInteiro(this.pasta(id, nome)) : null; return t === null ? null : JSON.parse(t); }
  ler(id) { return this.json(id, 'carrossel.json'); }
  exigir(id) { const c = this.ler(id); if (!c) throw new Recusa('Esse carrossel não existe mais.', 404); return c; }
  gravar(id, c) { gravarInteiro(this.pasta(id, 'carrossel.json'), JSON.stringify(c, null, 2)); return c; }
  guardar(id, fn) { const c = this.exigir(id); fn(c); capaComImagem(c); c.revisao++; return this.gravar(id, c); }
  // `doVideo`, when it comes from a finished video: { videoId, assunto, material, minimo }, what the student wants of it, which text of it this is and how
  // few slides that text can fill. The text is a copy: the video may change or go away.
  criar(id, { de, texto = '', objetivo, chamada, visual = 'estilo', doVideo = null }) {
    fs.mkdirSync(this.pasta(id), { recursive: true }); gravarInteiro(this.pasta(id, 'origem.txt'), texto);
    return this.gravar(id, { versao: 1, revisao: 1, de, ...(doVideo && { assunto: doVideo.assunto, material: doVideo.material, minimo: doVideo.minimo }), objetivo, chamada, visual, estilo: null, fixos: visual === 'tweet' ? this.fixosDoTweet(id) : { arroba: '', logo: null }, proximo: 1, ...semNada() });
  }
  // The same request, written again as a Tweet. What was written for a style, and the story if there was one, goes away; the names of its slides are never used again.
  virarTweet(id) {
    const fixos = this.fixosDoTweet(id); this.gravarFatos(id, null);
    return this.guardar(id, c => Object.assign(c, semNada(), { visual: 'tweet', estilo: null, fixos }));
  }
  // A new carousel, from the window (theme, pasted text, finished video) or from an idea: the folder first, the ficha last.
  novo({ de, texto, objetivo, chamada, visual = 'estilo', tema, ideiaId = null, doVideo = null, referencia = null, pular = [], dataPlanejada = null }) {
    const id = this.store.novoIdDeTexto(tema); fs.mkdirSync(this.store.pasta(id), { recursive: true }); this.criar(id, { de, texto, objetivo, chamada, visual, doVideo });
    if (chamada.palavra) this.marca.guardarPalavra(chamada.palavra);
    const ficha = this.store.salvar(criarCarrossel({ id, tema, ideiaId, videoId: doVideo?.videoId, referencia, pular, dataPlanejada })); this.lembrarVisual(visual); return ficha;
  }
  // Only what comes marked in the next window: failing here does not cost the carousel.
  lembrarVisual(visual) { try { this.marca.guardarVisual(visual); } catch (e) { console.error('marca:', e.message); } }
  // What the other carousels of the same video say, the oldest first; a refused one does not count. Every version of a video ("Editar de novo") is
  // the same video. One broken folder does not cost the others.
  textosDoMesmoVideo({ id, videoId }) {
    if (!videoId) return [];
    const fichas = this.store.listar(), versaoDe = new Map(fichas.map(f => [f.id, f.versaoDe]));
    const original = v => { for (const passei = new Set(); versaoDe.get(v) && !passei.has(v); v = versaoDe.get(v)) passei.add(v); return v; };
    return fichas.filter(f => f.id !== id && f.videoId && f.etapa !== 'cancelado' && original(f.videoId) === original(videoId)).reverse()
      .map(f => { try { return this.texto(f.id); } catch (e) { console.error(`carrossel ${f.id}:`, e.message); return ''; } }).filter(Boolean);
  }
  // How the last Tweets of the student were asked to start, the newest first, and before them this one, when it is being written again.
  jeitosDeAntes(id, quantos = 2) {
    const l = [this.ler(id)?.jeito].filter(Boolean);
    for (const f of this.store.listar()) { if (l.length >= quantos) break; if (f.id !== id) try { const { jeito } = this.ler(f.id) || {}; if (jeito) l.push(jeito); } catch (e) { console.error(`carrossel ${f.id}:`, e.message); } }
    return l;
  }
  // What the last Tweets of the student used, the newest first, for the next one not to say it again: [[[oque, texto], …], …]. A refused one was not posted.
  jaUsados(id, quantos = 5) {
    const l = [];
    for (const f of this.store.listar()) { if (l.length >= quantos) break; if (f.id === id || f.etapa === 'cancelado') continue; try { const c = this.ler(f.id); if (c?.slides?.length && visualDe(c) === 'tweet') l.push(oQueUsou(c.slides.map(s => s.campos.texto), tarefaAgora(c.tarefa, c.slides)?.frase)); } catch (e) { console.error(`carrossel ${f.id}:`, e.message); } }
    return l;
  }
  origem(id) { return lerInteiro(this.pasta(id, 'origem.txt')) || ''; }
  // The story researched for this carousel, as `apurar` answered it, plus `anteriores`, the ones it had before. null = never researched: an
  // answer of "no story" is kept too, so whoever finds something here does not pay for it again. A broken file counts as none.
  fatos(id) {
    let f; try { f = this.json(id, 'apuracao.json'); } catch (e) { if (!(e instanceof SyntaxError)) throw e; }
    return Array.isArray(f?.fatos) ? f : null;
  }
  // `paginas`, when they come along, are kept apart: they are long, and the page of the Oficina never gets them.
  guardarFatos(id, { paginas, ...f }) { this.exigir(id); if (paginas) this.guardarPaginas(id, paginas, f); this.largarPorProvar(id); return this.gravarFatos(id, { ...f, anteriores: this.historiasContadas(id).filter(h => !ehEssa(h, f)) }); }
  // Every story this carousel ever had, the one of now last. It never forgets one: the list stays even when "Desfazer" leaves it without facts.
  historiasContadas(id) {
    let f; try { f = this.json(id, 'apuracao.json'); } catch (e) { if (!(e instanceof SyntaxError)) throw e; }
    return [...new Set([...(Array.isArray(f?.anteriores) ? f.anteriores : []).filter(h => !ehEssa(h, f)), linhaDaHistoria(f)])].filter(Boolean);
  }
  // The stories his other carousels tell, the newest first, each one with who it is about: the same person came out in two posts. A refused one was not posted.
  historiasDosOutros(id, quantos = 30) {
    const l = [];
    for (const f of this.store.listar()) {
      if (l.length >= quantos) break; if (f.id === id || f.etapa === 'cancelado') continue;
      try { const h = this.fatos(f.id); if (h?.achou && h.historia) l.push(linhaDaHistoria(h)); } catch (e) { console.error(`carrossel ${f.id}:`, e.message); }
    }
    return l;
  }
  // What the check refused goes with the facts to whoever writes next, the captions too, with the words of the page.
  acertarFatos(id, problemas) {
    const f = this.fatos(id), antes = f?.naoDizer || [], reprovados = problemas.filter((p, i) => ![...antes, ...problemas.slice(0, i)].some(x => x.frase === p.frase && (!p.motivo || x.motivo === p.motivo))).map(p => ({ frase: p.frase, pagina: p.oQueAPaginaDiz || '', gravidade: p.gravidade, ...(p.sobre && { sobre: p.sobre }), ...(p.motivo && { motivo: p.motivo }) }));
    if (f && reprovados.length) this.gravarFatos(id, { ...f, naoDizer: [...antes, ...reprovados] });
  }
  gravarFatos(id, f) { const arq = this.pasta(id, 'apuracao.json'); if (f) gravarInteiro(arq, JSON.stringify(f, null, 2)); else for (const x of [arq, this.pasta(id, PAGINAS), this.pasta(id, POR_PROVAR)]) fs.rmSync(x, { force: true }); return f; }
  // A research that was paid for and that nobody compared with the pages yet. `qual`: which request it answers.
  porProvar(id, qual) { let g; try { g = this.json(id, POR_PROVAR); } catch (e) { if (!(e instanceof SyntaxError)) throw e; } return g && g.qual === qual ? g.apuracao : null; }
  guardarPorProvar(id, qual, apuracao) { this.exigir(id); gravarInteiro(this.pasta(id, POR_PROVAR), JSON.stringify({ qual, apuracao }, null, 2)); }
  largarPorProvar(id) { fs.rmSync(this.pasta(id, POR_PROVAR), { force: true }); }
  // A text that was written and that the second reading did not get to finish: the plan's limit in between does not pay for it again. `qual`: what it was written from.
  textoEscrito(id, qual) { let g; try { g = this.json(id, ESCRITO); } catch (e) { if (!(e instanceof SyntaxError)) throw e; } return g && g.qual === qual ? g.escrito : null; }
  guardarTextoEscrito(id, qual, escrito) { this.exigir(id); gravarInteiro(this.pasta(id, ESCRITO), JSON.stringify({ qual, escrito }, null, 2)); }
  largarTextoEscrito(id) { fs.rmSync(this.pasta(id, ESCRITO), { force: true }); }
  // The text of the pages of the facts: { [key]: { link, titulo, texto } }, `texto` null when it did not open. A broken file counts as none: they are read again.
  paginas(id) { try { return this.json(id, PAGINAS) || {}; } catch (e) { if (!(e instanceof SyntaxError)) throw e; return {}; } }
  // Only the ones that some facts still need: the ones of now (`f`, when they are not written yet) and the ones "Desfazer" would bring back.
  guardarPaginas(id, novas, f = this.fatos(id)) {
    const usadas = new Set([f, ...['antes.json', DE_LADO].map(x => this.json(id, x)?.apuracao)].flatMap(linksDe).map(chaveDaPagina)), todas = { ...this.paginas(id), ...novas };
    gravarInteiro(this.pasta(id, PAGINAS), JSON.stringify(Object.fromEntries(Object.entries(todas).filter(([k]) => usadas.has(k)))));
  }
  // Slides fresh from the Roteiro get names never used before in this carousel.
  comIds(c, brutos) {
    return brutos.map(b => { const s = limparSlide(b, `s${c.proximo++}`); if ((s.tipo === 'tweet') !== (visualDe(c) === 'tweet')) throw new Error('Esse tipo de slide não existe neste visual.'); return s; });
  }

  // ---- the style and the images, always copies: deleting the original changes nothing here ----
  guardarImagem(id, origem, prefixo) {
    const dados = fs.readFileSync(origem), nome = `${prefixo}-${sha(dados)}${path.extname(origem)}`, destino = this.pasta(id, 'imagens', nome);
    if (!fs.existsSync(destino)) { fs.mkdirSync(path.dirname(destino), { recursive: true }); gravarInteiro(destino, dados); }
    return nome; // the name says the content: the same name is always the same picture
  }
  copiarEstilo(id, { id: estilo, versao, nome, pasta }) {
    const copia = `${estilo}-v${versao}`, destino = this.pasta(id, 'estilos', copia);
    if (!fs.existsSync(destino)) {
      const parcial = this.pasta(id, 'estilos', `.parcial-${copia}`); fs.rmSync(parcial, { recursive: true, force: true });
      fs.cpSync(pasta, parcial, { recursive: true, filter: de => path.basename(de) !== 'exemplos' }); renomear(parcial, destino);
    }
    const { arroba, logo } = this.marca.fixos(this.cerebroDir), fixos = { arroba, logo: logo ? this.guardarImagem(id, logo, 'logo') : null };
    return { estilo: { id: estilo, versao, nome }, fixos };
  }
  usarEstilo(id, estilo) { this.exigir(id); const veste = this.copiarEstilo(id, estilo); return this.guardar(id, c => { Object.assign(c, veste); }); }
  // A Tweet shows no logo; its photo, name and @ are the ones of this moment.
  fixosDoTweet(id) {
    const { arroba, nome, foto, recorte } = this.marca.fixos(this.cerebroDir);
    return { arroba, logo: null, nome, foto: foto ? this.guardarImagem(id, foto, 'retrato') : null, recorte };
  }
  // The same carousel in the other look, in one writing: until here it is still the one of before. `origens`: for each new slide, the ones on the
  // screen it came from; their images go to it as candidates, for the art to choose, and `deAntes` keeps the copy each one had, which is all that is
  // left of a photo deleted from the collection. The last slide of a Tweet wins no image: the one it would have goes to the slide before.
  // `convertido`: what the screen said. The numbers of the student (`digitados`, `numerosDoPedido`) go along, the only thing in it that proves one.
  // `conferir`: its story still has to be checked in the pages, in the same writing. The photos of the student that no slide shows, and the ones of a slide
  // nobody spoke of, go along as options only (`soOpcoes`).
  converter(id, { visual, estilo = null, slides, origens, convertido, medicao, conferir = false }) {
    const veste = visual === 'tweet' ? { estilo: null, fixos: this.fixosDoTweet(id) } : this.copiarEstilo(id, estilo);
    return this.guardar(id, c => {
      const tarefa = tarefaAgora(c.tarefa, c.slides);
      const usadas = new Map(c.slides.map(s => [s.id, [s.imagem, s.segunda].filter(i => i?.fotoId)])), vieram = origens.map(l => l.flatMap(de => usadas.get(de) || [])); if (visual === 'tweet') vieram.at(-2)?.push(...vieram.at(-1).splice(0));
      const guardadas = this.fotosGuardadas(id, c), ditos = new Set(origens.flat()), opcoes = c.slides.map((s, i) => ({ de: s.id, i, fotos: guardadas[i].filter(x => !x.aparece || !ditos.has(s.id)) }));
      const faltava = semRespostaNoTexto(c.recado); Object.assign(c, semNada(), { recado: recadoNoOutroVisual(c.recado, visual), daWeb: c.daWeb || {}, digitados: c.digitados || [], numerosDoPedido: c.numerosDoPedido || [], visual, convertido, medicao, ...veste }); c.slides = this.comIds(c, slides); c.tarefa = lerTarefa(tarefa, c.slides); if (faltava) juntarRecado(c, faltaResposta(c)); if (conferir) c.conferencia = { passo: 'conferir', slides: c.slides.map(s => s.id) };
      c.candidatas = Object.fromEntries(c.slides.map((s, i) => [s.id, [...new Set(vieram[i].map(x => x.fotoId))]]).filter(([, l]) => l.length)); c.deAntes = Object.fromEntries(vieram.flat().map(x => [x.fotoId, x]));
      this.levarFotos(c, opcoes.map(o => { const vai = origens.findIndex(l => l.includes(o.de)); return { i: vai < 0 ? o.i : vai, fotos: o.fotos }; }));
    });
  }
  // For each slide, the photos of the student in it that this carousel can still open by itself: [{ imagem, aparece }].
  fotosGuardadas(id, c) {
    return c.slides.map(s => { const vistas = fotosEm(s); return [...[s.imagem, s.segunda].filter(i => vistas.includes(i?.fotoId)).map(imagem => ({ imagem, aparece: true })), ...s.opcoes.filter(o => !ehDaWeb(o) && !vistas.includes(o)).map(o => this.copia(id, o, c)).filter(Boolean).map(imagem => ({ imagem, aparece: false }))]; });
  }
  // They wait, with their copies, to be options of slide `i` of the new ones (or of the last that has images), when the art ends.
  levarFotos(c, l) {
    const ultimo = Math.max(0, c.slides.length - (visualDe(c) === 'tweet' ? 2 : 1)), jaVao = new Set(Object.values(c.candidatas).flat()); c.soOpcoes = [];
    for (const { i, fotos } of l) for (const { imagem } of fotos) {
      const ref = imagem.fotoId, s = c.slides[Math.min(i, ultimo)]; if (!s || jaVao.has(ref)) continue;
      (c.candidatas[s.id] ||= []).push(ref); c.soOpcoes.push(ref); jaVao.add(ref); c.deAntes[ref] = imagem;
    }
  }
  // The text written again from zero, for another goal or with another story: the slides are others, and the photos of the student
  // that are no longer in his collection go along. The rest he still has there.
  reescrever(id, c, brutos) {
    const naColecao = ref => !!this.fotos?.foto(ref) && fs.existsSync(this.fotos.arquivo(ref)), fotos = this.fotosGuardadas(id, c).map(l => l.filter(x => !naColecao(x.imagem.fotoId))); c.slides = this.comIds(c, brutos); c.candidatas = {}; c.deAntes ||= {}; this.levarFotos(c, fotos.map((l, i) => ({ i, fotos: l })));
  }
  estiloDe(id, c) {
    if (visualDe(c) === 'tweet') return ESTILO_DO_TWEET;
    if (!c.estilo) return null;
    const pasta = this.pasta(id, 'estilos', `${c.estilo.id}-v${c.estilo.versao}`);
    if (!this.estilos.has(pasta)) this.estilos.set(pasta, lerEstilo(pasta).estilo); // a copy never changes
    return this.estilos.get(pasta);
  }
  // What `baixarImagem` left in imagens/ gets written down, with the page it came from. → its reference
  guardarDaWeb(id, { arquivo, largura, altura, pagina, titulo }) {
    const ref = path.parse(arquivo).name; if (!ARQUIVO_DE_IMAGEM.test(arquivo) || !ehDaWeb(ref)) throw new Error('Essa imagem não veio da Oficina.');
    this.guardar(id, c => { (c.daWeb ||= {})[ref] ||= { arquivo, largura, altura, pagina, titulo }; }); return ref;
  }
  // An image from the internet that is written down and still in the folder, or null.
  daWeb(id, ref, c = this.exigir(id)) { const i = ehDaWeb(ref) ? c.daWeb?.[ref] : null; return i && this.temArquivo(id, i) ? i : null; }
  temArquivo(id, imagem) { return fs.existsSync(this.pasta(id, 'imagens', imagem.arquivo)); }
  // The copy of an image that was on a slide when the look changed, or null.
  copia(id, ref, c = this.exigir(id)) { const i = typeof ref === 'string' && Object.hasOwn(c.deAntes || {}, ref) ? c.deAntes[ref] : null; return i && this.temArquivo(id, i) ? i : null; }
  // A photo of the collection (or the copy that is left of it), or an image from the internet → the `imagem` of a slide.
  imagemPraSlide(id, ref) {
    if (ehDaWeb(ref)) {
      const i = this.daWeb(id, ref); if (!i) throw new Recusa('Essa imagem não existe mais.', 404);
      return { arquivo: i.arquivo, fotoId: ref, largura: i.largura, altura: i.altura };
    }
    const f = this.fotos.foto(ref), arq = f && this.fotos.arquivo(ref);
    if (!arq || !fs.existsSync(arq)) { const copia = this.copia(id, ref); if (copia) return { ...copia }; throw new Recusa('Essa foto não existe mais.', 404); }
    return { arquivo: this.guardarImagem(id, arq, 'foto'), fotoId: ref, largura: f.largura, altura: f.altura };
  }
  // Where an image that the student asked for by its address may go: `lugar` 0, or 1 for the second one of a Tweet. → the least width it needs there
  larguraNoLugar(c, slide, lugar) {
    const s = c.slides.find(x => x.id === slide); if (!s) throw new Recusa('Esse slide não existe mais.', 404);
    if (lugar !== 0 && lugar !== 1) throw new Recusa('Esse lugar não existe no slide.', 400);
    if (lugar === 1 && (s.tipo !== 'tweet' || !s.imagem)) throw new Recusa('A segunda imagem só existe no Tweet, depois da primeira.');
    return s.tipo === 'tweet' ? LARGURA_NO_PAR : LARGURA_SOZINHA; // alone in a Tweet, or in a pair, what counts is how much it would grow: `porBaixada`
  }
  // What the slide shows in that place, to know later whether the student chose something else there.
  noLugar(c, slide, lugar) { const s = c.slides.find(x => x.id === slide); return JSON.stringify(lugar ? s.segunda?.arquivo ?? null : [s.imagem?.arquivo ?? null, !!s.desenho]); }
  // `baixada`: what `baixarImagem` answered; `tinha`: what `noLugar` said before the download. The slide is looked at as it is now, and nothing is
  // written before everything is known to be right. The image stays among the options of the slide, and so does the one that was there. If the
  // student changed that place meanwhile, his choice stays and the image is only an option, when there is room for one more.
  porBaixada(id, slide, lugar, baixada, tinha) {
    const c = this.exigir(id), largura = this.larguraNoLugar(c, slide, lugar), { tipo, imagem, segunda = null } = c.slides.find(x => x.id === slide), antes = lugar ? segunda : imagem;
    if (baixada.largura < largura || (tipo === 'tweet' && !(lugar || segunda ? vaiEmPar : vaiSozinha)(path.parse(baixada.arquivo).name, baixada))) throw new RecusaDeImagem('pequena');
    if (this.noLugar(c, slide, lugar) !== tinha) {
      if (c.slides.find(x => x.id === slide).opcoes.length >= MAX_OPCOES_DE_IMAGEM) return c;
      const ref = this.guardarDaWeb(id, baixada); return this.guardar(id, n => { const s = n.slides.find(x => x.id === slide); s.opcoes = [...new Set([...s.opcoes, ref])]; });
    }
    if ((lugar ? imagem : segunda)?.arquivo === baixada.arquivo) throw new Recusa('Essa imagem já está neste slide.');
    const ref = this.guardarDaWeb(id, baixada);
    return this.guardar(id, n => { const s = n.slides.find(x => x.id === slide); this.trocarImagem(id, n, s, ref, lugar); const eram = [antes?.fotoId, ...s.opcoes], { opcoes, fora } = opcoesComAsFotos({ mostra: [ref, s.imagem?.fotoId, s.segunda?.fotoId].filter(Boolean), antes: eram, resto: eram }); s.opcoes = opcoes; avisarDasFotos(n, s, fora); chegouImagem(n); });
  }
  // The slides still to be drawn go on without an image that somebody deleted from the folder. → was there any?
  soltarSumidas(id) {
    const c = this.exigir(id), sumiu = i => !!i && !this.temArquivo(id, i), dele = new Set((this.imagens(id, c) || []).filter(i => !this.pronta(i) && (sumiu(i.slide.imagem) || sumiu(i.slide.segunda))).map(i => i.slide.id)); if (!dele.size) return false;
    this.guardar(id, n => { for (const s of n.slides) if (dele.has(s.id)) { if (sumiu(s.imagem)) s.imagem = null; if (sumiu(s.segunda)) s.segunda = null; Object.assign(s, subirSegunda(s)); } }); return true;
  }

  // ---- changes by hand ----
  // Saves and answers; the pictures are up to `atualizar`.
  aplicar(id, m) {
    const c = this.exigir(id), um = () => { const s = c.slides.find(x => x.id === m.slide); if (!s) throw new Recusa('Esse slide não existe mais.', 404); return s; };
    const visual = visualDe(c), eram = comoEstao(c.slides);
    if (m?.tipo === 'estilo') {
      if (visual === 'tweet') throw new Recusa('O Tweet tem visual fixo. Pra usar o seu estilo, clique em Trocar o visual.');
      const e = this.desenhista.aprovado(m.estilo); if (!e) throw new Recusa('Esse estilo não existe mais ou ainda não foi aprovado.');
      return this.usarEstilo(id, e);
    }
    if (m?.tipo === 'texto') { const s = um(), antes = textoDe(s); if (Object.keys(m.campos || {}).some(k => !Object.hasOwn(tipoDe(s.tipo).campos, k))) throw new Recusa('Esse campo não existe mais neste slide.', 404); s.campos = limparCampos(s.tipo, { ...s.campos, ...m.campos }); if (textoDe(s) !== antes) delete s.fotoSua; this.anotarDigitados(c, antes, textoDe(s)); }
    else if (m?.tipo === 'imagem') { const lugar = m.lugar ?? 0; this.larguraNoLugar(c, m.slide, lugar); this.trocarImagem(id, c, um(), m.foto ?? null, lugar); if (![null, 'desenho'].includes(m.foto ?? null)) chegouImagem(c); }
    else if (m?.tipo === 'dispensar-foto') delete um().fotoSua; // the reminder of a photo of his own
    else if (m?.tipo === 'enquadrar') this.enquadrar(c, um(), m);
    else if (m?.tipo === 'mover') c.slides = mover(c.slides, m.slide, m.para, visual);
    else if (m?.tipo === 'tirar') { const { slides } = c; c.slides = tirar(slides, m.slide, visual); this.anotarDigitados(c, textoDe(slides.find(x => x.id === m.slide)), ''); }
    else if (m?.tipo === 'novo') c.slides = acrescentar(c.slides, m.modelo, m.depois ?? c.slides.at(-2)?.id, `s${c.proximo++}`, visual); // without a place: before the last one, the call
    else throw new Recusa('Não entendi essa mudança.', 400);
    acertarRecados(c, eram); capaComImagem(c); c.revisao++; return this.gravar(id, c);
  }
  // The numbers the student types are his, as long as he keeps them. The page saves while he types, so "1", "15" and "150" come before "1500"; and a
  // number he took out, that is on no other slide, proves nothing when the AI writes it later. `antes` and `agora`: the text of the slide he changed.
  anotarDigitados(c, antes, agora) { c.digitados = [...new Set([...semOsQueSairam(c.digitados || [], antes, [agora, ...c.slides.map(textoDe)].join('\n')), ...numerosNovos(antes, agora)])]; }
  trocarImagem(id, c, s, foto, lugar = 0) {
    lembrarCopias(c, s);
    if (foto === 'desenho') {
      const d = s.desenho || c.desenhosTirados[s.id]; if (!d) throw new Recusa('Esse slide não tem desenho.');
      s.desenho = d; s.imagem = null; delete c.desenhosTirados[s.id]; return;
    }
    const imagem = foto === null ? null : this.imagemPraSlide(id, foto);
    if (imagem && s.tipo === 'tweet' && imagem.arquivo === (lugar ? s.imagem : s.segunda)?.arquivo) throw new Recusa('Essa imagem já está neste slide.');
    if (imagem) delete s.fotoSua;
    if (lugar === 1) { if (imagem?.arquivo !== s.segunda?.arquivo) s.ajustes.enquadramentoDaSegunda = limparEnquadramento(); s.segunda = imagem; return; }
    if (!imagem && s.desenho) { c.desenhosTirados[s.id] = s.desenho; s.desenho = null; }
    if (imagem?.arquivo !== s.imagem?.arquivo) s.ajustes.enquadramento = { x: 50, y: 50, zoom: 1 };
    s.imagem = imagem; Object.assign(s, subirSegunda(s));
  }
  // The point of an image that cannot be cut out.
  enquadrar(c, s, { lugar: onde, x, y }) {
    const lugar = onde ?? 0; this.larguraNoLugar(c, s.id, lugar); if (!(lugar ? s.segunda : s.imagem)) throw new Recusa('Esse lugar do slide não tem imagem.');
    if (![x, y].every(n => typeof n === 'number' && n >= 0 && n <= 100)) throw new Recusa('O ponto da imagem vai de 0 a 100, nos dois sentidos.', 400);
    Object.assign(s.ajustes[lugar ? 'enquadramentoDaSegunda' : 'enquadramento'], { x, y });
  }
  async mudar(id, m) { this.aplicar(id, m); await this.atualizar(id); return this.ler(id); }

  // ---- the pictures ----
  // [{ slide, posicao, digital, arquivo }] in the order of the screen; null while there is no style.
  imagens(id, c = this.exigir(id)) {
    const estilo = this.estiloDe(id, c); if (!estilo) return null;
    const fixos = this.fixosDe(id, c), total = c.slides.length;
    return c.slides.map((slide, i) => { const d = digital(slide, { estilo, fixos, posicao: i + 1, total }); return { slide, posicao: i + 1, digital: d, arquivo: this.pasta(id, 'slides', `${d}.png`) }; });
  }
  fixosDe(id, c) {
    const { arroba, logo, nome = '', foto = null, recorte = null } = c.fixos, onde = arq => (arq ? this.pasta(id, 'imagens', arq) : null);
    return { arroba, logo: onde(logo), nomeDoLogo: logo, nome, foto: onde(foto), nomeDaFoto: foto, recorte };
  }
  pronta(i) { return fs.existsSync(i.arquivo) && fs.existsSync(i.arquivo.replace(/png$/, 'json')); }
  pendente(id, c = this.exigir(id)) { const l = this.imagens(id, c); return !l?.length || !l.every(i => this.pronta(i)); }
  erroDasImagens(id) { return this.erros.get(id) || null; }
  imagem(id, slide) { const c = this.ler(id), i = c && this.imagens(id, c)?.find(x => x.slide.id === slide); return i && this.pronta(i) ? i : null; }
  arquivos(id) {
    const l = this.imagens(id); if (!l?.length || !l.every(i => this.pronta(i))) throw new Recusa(ESPERE);
    return l.map(i => i.arquivo);
  }
  zip(id, legenda = '') {
    const l = this.arquivos(id).map((a, i) => ({ nome: `slide-${String(i + 1).padStart(2, '0')}.png`, dados: fs.readFileSync(a) }));
    return fazerZip(legenda ? [...l, { nome: 'legenda.txt', dados: legenda }] : l);
  }
  // Until every slide of the moment has its picture. Whoever asks while it runs waits for the same work, and what changed meanwhile goes next.
  async atualizar(id, { signal } = {}) {
    while (this.pendente(id)) {
      signal?.throwIfAborted();
      if (!this.fazendo.has(id)) {
        const s = signal ? AbortSignal.any([this.ctrl.signal, signal]) : this.ctrl.signal;
        this.fazendo.set(id, this.limite.run(() => this.fotografar(id, s), s).then(() => { this.erros.delete(id); }, e => { if (!s.aborted) this.erros.set(id, mensagemAmigavel(e.message)); throw e; }).finally(() => this.fazendo.delete(id)));
      }
      await this.fazendo.get(id);
    }
    this.erros.delete(id); this.limpar(id);
  }
  async fotografar(id, signal) {
    const c = this.exigir(id), l = this.imagens(id, c); if (!l?.length) throw new Error('Este carrossel ainda não tem slides com estilo.');
    const faltam = l.filter(i => !this.pronta(i)); if (!faltam.length) return;
    const semArquivo = faltam.find(i => [i.slide.imagem, i.slide.segunda].some(x => x && !this.temArquivo(id, x)));
    if (semArquivo) throw new Error(`A imagem do slide ${semArquivo.posicao} não está mais no computador. Escolha outra ou deixe o slide sem imagem.`);
    await this.renderizar({ estilo: this.estiloDe(id, c), slides: faltam.map(i => i.slide), fixos: this.fixosDe(id, c), posicoes: faltam.map(i => i.posicao), total: l.length, pastaSaida: this.pasta(id, 'slides'), pastaImagens: this.pasta(id, 'imagens'), signal });
  }
  // How much room the style gives to an image in each of these slides, with the texts of now: { [slide]: [width, height] }, null = none. One round of
  // pictures for all of them, with the test image and in a folder of its own, which goes away: none of it can pass for a finished slide.
  caixas(id, slideIds, { signal } = {}) {
    const s = signal ? AbortSignal.any([this.ctrl.signal, signal]) : this.ctrl.signal, pasta = this.pasta(id, '.caixas'), some = () => fs.rmSync(pasta, { recursive: true, force: true });
    return this.limite.run(async () => {
      const c = this.exigir(id), dele = c.slides.map((slide, i) => ({ slide, posicao: i + 1 })).filter(x => slideIds.includes(x.slide.id)); if (!dele.length) return {};
      some();
      try {
        const imagem = imagemDificil(pasta), slides = dele.map(({ slide }) => ({ ...slide, desenho: null, segunda: null, imagem }));
        const r = await this.renderizar({ estilo: this.estiloDe(id, c), slides, fixos: this.fixosDe(id, c), posicoes: dele.map(x => x.posicao), total: c.slides.length, pastaSaida: pasta, pastaImagens: pasta, signal: s });
        return Object.fromEntries(r.map((x, i) => [slides[i].id, x.caixa]));
      } finally { try { some(); } catch (e) { console.error('limpeza:', e.message); } }
    }, s);
  }
  // While `fn` puts images in the folder that nobody uses yet, the cleaning waits. Two may run at the same time: it waits for the last one.
  async semLimpar(id, fn) {
    const mais = n => { const q = (this.chegando.get(id) || 0) + n; if (q) this.chegando.set(id, q); else this.chegando.delete(id); };
    mais(1); try { return await fn(); } finally { mais(-1); }
  }
  // Leaves only what the slides of now, or the ones "Desfazer" would bring back, still use.
  limpar(id) {
    if (this.fazendo.has(id) || this.chegando.has(id)) return; // a folder in use; who waits for that work cleans after it
    const usos = [this.ler(id), this.json(id, 'antes.json')?.carrossel, this.json(id, DE_LADO)?.carrossel].filter(Boolean), ficam = { slides: new Set(), imagens: new Set(), estilos: new Set() };
    for (const c of usos) {
      for (const i of this.imagens(id, c) || []) ficam.slides.add(`${i.digital}.png`).add(`${i.digital}.json`);
      for (const x of [c.fixos.logo, c.fixos.foto, ...c.slides.flatMap(s => [s.imagem?.arquivo, s.segunda?.arquivo]), ...[...emUso(c)].flatMap(ref => [c.daWeb?.[ref]?.arquivo, c.deAntes?.[ref]?.arquivo])]) if (x) ficam.imagens.add(x);
      if (c.estilo) ficam.estilos.add(`${c.estilo.id}-v${c.estilo.versao}`);
    }
    for (const [sub, nomes] of Object.entries(ficam)) {
      let l; try { l = fs.readdirSync(this.pasta(id, sub)); } catch { continue; }
      for (const n of l) if (!nomes.has(n)) { try { fs.rmSync(this.pasta(id, sub, n), { recursive: true, force: true }); this.estilos.delete(this.pasta(id, sub, n)); } catch (e) { console.error('limpeza:', e.message); } }
    }
    this.esquecerDaWeb(id);
  }

  // The origin of an image goes away with its file. Nothing the student sees changes, so the revision stays.
  esquecerDaWeb(id) {
    const c = this.ler(id), usadas = c && emUso(c), sobras = c ? Object.keys(c.daWeb || {}).filter(ref => !usadas.has(ref)) : []; if (!sobras.length) return;
    for (const ref of sobras) delete c.daWeb[ref];
    try { this.gravar(id, c); } catch (e) { console.error('limpeza:', e.message); }
  }

  // ---- what the others read ----
  // { [slide]: [{ codigo, campo, motivo }] }, only the slides with something to say. It warns, never blocks.
  avisos(id, c = this.exigir(id)) {
    const estilo = this.estiloDe(id, c), r = {};
    for (const i of this.imagens(id, c) || c.slides.map(slide => ({ slide }))) {
      const { slide } = i, { campos } = tipoDe(slide.tipo), falta = faltaTexto(slide), l = [];
      if (falta.length) l.push({ codigo: 'falta-texto', campo: falta[0], motivo: `Falta o texto: ${falta.map(k => campos[k].nome).join(', ')}.` });
      const fora = new Map(); for (const x of estilo ? naoCabe(slide, estilo.dados.limites) : []) if (!fora.has(x.campo)) fora.set(x.campo, x);
      for (const { campo, indice, sobra } of fora.values()) l.push({ codigo: 'limite', campo, motivo: slide.tipo === 'tweet' ? `${campos[campo].nome}: passou ${sobra} ${sobra === 1 ? 'letra' : 'letras'} do que cabe ${slide.imagem ? 'com imagem' : 'no slide'}.` : indice !== null && indice >= campos[campo].ate ? `${campos[campo].nome}: não coube tudo, vão até ${campos[campo].ate}.` : `${campos[campo].nome}: não coube no estilo, passou ${sobra} ${sobra === 1 ? 'letra' : 'letras'}.` });
      if (i.arquivo && this.pronta(i)) for (const d of JSON.parse(fs.readFileSync(i.arquivo.replace(/png$/, 'json'), 'utf8')).defeitos) if (!(d.codigo === 'cortado' && fora.has(d.campo))) l.push(d);
      const semFonte = c.semFonte?.[slide.id]; if (semFonte && semFonte.texto === slide.campos.texto) l.push({ codigo: 'sem-fonte', campo: 'texto', motivo: avisoDosNumeros(semFonte.quais) });
      l.push(...avisosDaFonte(c, slide));
      for (const v of c.vistos) if (v.slide === slide.id && v.digital === i.digital) l.push({ codigo: 'visto', campo: null, motivo: v.motivo });
      if (l.length) r[slide.id] = l;
    }
    return r;
  }
  // What the Claude saw and nobody solved: it stays on the slide while the slide is the same.
  marcarVistos(id, problemas) { return this.guardar(id, c => { const l = this.imagens(id, c) || []; c.vistos = problemas.flatMap(p => { const i = l.find(x => x.slide.id === p.slide); return i ? [{ slide: p.slide, motivo: p.motivo, digital: i.digital }] : []; }); }); }
  // The sentences of the slides that may prove one of a caption: not the ones the owner is being warned about.
  textoProvado(id) {
    const c = this.exigir(id), nu = v => semNegrito(v).replace(/\s+/g, ' ').toLowerCase();
    return c.slides.map(s => {
      const texto = textoDe(s), presas = [c.naoAchei?.[s.id], c.semFonte?.[s.id]].filter(x => x?.texto === texto).flatMap(x => [...(x.frases || x.quais), ...(x.tarefa?.frases || [])]).map(nu), frases = frasesDe(texto), boas = frases.filter(f => !presas.some(p => nu(f).includes(p) || p.includes(nu(f))));
      return presas.length && boas.length === frases.length ? '' : boas.join('\n'); // a warning nobody can place is of the whole slide
    }).filter(Boolean).join('\n');
  }
  texto(id) { return carrosselEmTexto(this.exigir(id).slides); }
  // `recado`: the captions could not be checked. null = they were: what was said of the ones before no longer holds. `uma`: only one was written
  // again, and nobody looked at the others.
  recadoDasLegendas(id, recado, { uma = false } = {}) {
    if (uma && !recado) return;
    if (recado || this.exigir(id).recado?.includes(SEM_CONFERIR_LEGENDAS)) this.guardar(id, c => { tirarRecados(c, SEM_CONFERIR_LEGENDAS); if (recado) juntarRecado(c, recado); });
  }
  legendasEscritas(id) { return this.gravar(id, { ...this.exigir(id), legendasDe: sha(this.texto(id)) }); }
  // `desfaz`: what "Desfazer" would take back ('pedido', 'visual', 'historia'…), for the button to say it; null = nothing, or nobody wrote it down.
  resumo(id) {
    const c = this.ler(id); if (!c) return null; const desfazer = fs.existsSync(this.pasta(id, 'antes.json')); let desfaz = null; if (desfazer) try { desfaz = this.json(id, 'antes.json').motivo ?? null; } catch (e) { console.error(`carrossel ${id}:`, e.message); }
    return { slides: c.slides.length, revisao: c.revisao, avisos: Object.keys(this.avisos(id, c)).length, desfazer, desfaz, legendasVelhas: !!c.legendasDe && c.legendasDe !== sha(carrosselEmTexto(c.slides)), estilo: c.estilo?.nome || null };
  }

  // ---- "Desfazer": one step back, with the captions and the facts of that moment ----
  // "Contar outra história" may change nothing: the step that was there is set aside, and comes back when the carousel is again the one it belongs to.
  // Any other request takes its place, as always: it is one step only.
  guardarAntes(id, motivo, postagem) {
    const havia = motivo === 'historia' ? lerInteiro(this.pasta(id, 'antes.json')) : null; if (havia) gravarInteiro(this.pasta(id, DE_LADO), havia); else this.largarDeLado(id);
    gravarInteiro(this.pasta(id, 'antes.json'), JSON.stringify({ motivo, postagem, carrossel: this.exigir(id), apuracao: this.fatos(id) }, null, 2));
  }
  largarDeLado(id) { fs.rmSync(this.pasta(id, DE_LADO), { force: true }); }
  // What was asked is over, and the carousel is as it was before it.
  tirarAntes(id) { const deLado = this.pasta(id, DE_LADO); if (fs.existsSync(deLado)) renomear(deLado, this.pasta(id, 'antes.json')); else fs.rmSync(this.pasta(id, 'antes.json'), { force: true }); }
  desfazer(id) {
    const agora = this.exigir(id), antes = this.json(id, 'antes.json'); if (!antes) throw new Recusa('Não tem o que desfazer neste carrossel.');
    const carrossel = this.gravar(id, { ...antes.carrossel, revisao: agora.revisao + 1, proximo: agora.proximo });
    // Kept by the 0.8.0: there were no facts. A story that goes away now was already told, so it is not offered as new later.
    const apuracao = antes.apuracao || { fatos: null }, anteriores = [...new Set([...(apuracao.anteriores || []), ...this.historiasContadas(id)])].filter(h => !ehEssa(h, apuracao));
    this.gravarFatos(id, antes.apuracao || anteriores.length ? { ...apuracao, anteriores } : null);
    this.tirarAntes(id); this.erros.delete(id);
    return { carrossel, postagem: antes.postagem, motivo: antes.motivo };
  }

  // What was asked changed nothing: the student reads why, and what was said of the story, the images and the captions that stay still holds.
  ficouComoEstava(id, recado) { this.largarPorProvar(id); this.guardar(id, c => { trocarRecados(c, [recado], recadoQueFica(c.recado)); c.recadoDoEstilo = false; }); this.tirarAntes(id); return this.resumo(id); }

  async pararTudo() { this.ctrl.abort(new Error('A Oficina foi fechada.')); await Promise.allSettled([...this.fazendo.values()]); }
}
