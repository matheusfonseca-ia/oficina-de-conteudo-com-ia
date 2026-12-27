// Moves fichas through the rooms. One ExecutionLimiter(1) per room: a room handles one video at a time.
// The ficha on disk is the source of truth, so a restart only needs retomar().
import { aplicar, doZernio, ehCarrossel, emTrabalho, largado, podeDesfazer, salaDaEtapa } from './ficha.mjs';
import { fatosEmTexto, naoDizerEmTexto } from './apuracao.mjs';
import { recadoQueFica } from './recados.mjs';
import { lerObjetivoEChamada, podeContarOutra, textoDaChamada, VISUAIS, visualDe } from './carrossel.mjs';
import { Recusa } from './estilista.mjs';
import { ExecutionLimiter } from './execution.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { rodarEdicao, COMANDOS, lerEstado } from './runner-edicao.mjs';
import { rodarPostagem } from './runner-postagem.mjs';
import { rodarPesquisa } from './runner-pesquisa.mjs';
import { guardarRoteiro, rodarRoteiro } from './runner-roteiro.mjs';
import { rodarTextoDoCarrossel, SEM_ESTILO } from './runner-texto-carrossel.mjs';
import { rodarMontagem } from './runner-montagem.mjs';
import { baixarImagem, comHttps, RecusaDeImagem } from './baixar-imagem.mjs';
import { lerPagina } from './ler-pagina.mjs';
import { rodarPublicacao } from './publicar.mjs';
import { registrarAprendizado } from './aprendizados.mjs';
import { rodarAnalise, registrarOQueFuncionou } from './runner-analise.mjs';
import { mensagemAmigavel } from './mensagens-erro.mjs';
import { numerosDoAluno } from './numeros-do-tweet.mjs';
import { paginasDe, paginasPraEscrever } from './paginas-da-historia.mjs';
import { apagarPrevia, fazerPrevia, previaEm } from './previa.mjs';
import { Cronometro } from './cronometro.mjs';
import { estimar, textoDoTempo } from './estimativa.mjs';
import { andarPassos } from './passos.mjs';
import { esperandoVez } from './vez-dos-agentes.mjs';

// What the clock calls this work (null: not measured). A carousel and the preparing, before the style is chosen, are not.
const tipoDoTempo = f => (ehCarrossel(f) ? null : f.etapa === 'exportando' ? 'exportacao' : f.etapa === 'editando' ? (f.revisao ? 'ajuste' : 'edicao') : null);
const segundosDaGravacao = pastaVideo => { try { const n = Number(JSON.parse(fs.readFileSync(path.join(pastaVideo, 'edit', 'painel-contexto.json'), 'utf8')).videos[0].duracao); return Number.isFinite(n) && n > 0 ? n : null; } catch { return null; } };
const MONTANDO_A_PREVIA = 'Montando a prévia pra você assistir';
// What does not wait for the room: skipping and cancelling, the day of the content (it changes no step, and the work that ends reads the ficha again)
// and what the server itself writes while it holds the ficha (`reservar`).
const SEM_ESPERAR = ['pular', 'cancelou-edicao', 'tirou-gravacao', 'mudou-data', 'remarcou', 'sumiu', 'cancelou-agendamento', 'cancelando', 'desistiu-de-cancelar', 'varreu', 'conferiu-tardios'];
// The room already worked on this step (every run rewrites edit/escritorio.json), counting from the event that asked for it.
const REPETE = ['falhou', 'tentar de novo', 'voltou pra edição'];
function jaMexeu(f, pastaVideo) {
  try {
    const pedido = f.historico.findLast(h => h.etapa === f.etapa && !REPETE.includes(h.nota));
    return !!pedido && fs.statSync(path.join(pastaVideo, 'edit', 'escritorio.json')).mtimeMs > pedido.em;
  } catch { return false; }
}

// The computer of the student does one job at a time, and who puts them in line is lib/computador.mjs. Here they take no place: with it turned off, the room goes on with
// what is done by this one.
const SEM_LIMITE = { async run(fn, signal) { await null; signal?.throwIfAborted(); return fn(); } }; // never before who called has written it down
export const BATIDA_MS = 30_000;
const SONO_MS = 3 * 60_000;

export class Orquestrador {
  // aoAdiar(motivo): the Análise postponed a reading (lib/runner-analise.mjs says why); the server uses it to raise the "reconnect" notice.
  // modelos(): the scripts the owner approved as a style (idea bank); every script is written looking at them.
  constructor({ store, config, cerebroDir, runners = {}, aoAdiar = null, modelos = () => [], cronometro = new Cronometro(store.dados) }) {
    Object.assign(this, { store, config, cerebroDir, aoAdiar, modelos, cronometro });
    this.runners = { pesquisa: runners.pesquisa || rodarPesquisa, roteiro: runners.roteiro || rodarRoteiro,
      edicao: runners.edicao || rodarEdicao, postagem: runners.postagem || rodarPostagem,
      publicar: runners.publicar || rodarPublicacao, previa: runners.previa || fazerPrevia,
      textoDoCarrossel: runners.textoDoCarrossel || rodarTextoDoCarrossel, montagem: runners.montagem || rodarMontagem, baixarImagem: runners.baixarImagem || baixarImagem, baixarPagina: runners.baixarPagina || lerPagina,
      analise: runners.analise || (args => rodarAnalise({ ...args, deps: { fichas: () => this.store.listar() } })) };
    this.limites = { pesquisa: new ExecutionLimiter(1), roteiro: new ExecutionLimiter(1), edicao: new ExecutionLimiter(1), postagem: new ExecutionLimiter(1), analise: new ExecutionLimiter(1),
      carrossel: new ExecutionLimiter(1) }; // the Edição's second table: a carousel does not wait for a 40-minute video
    this.limitePrevia = new ExecutionLimiter(1);
    this.rodando = new Map(); // fichaId → Promise
    this.naVez = new Set(); // the ones really being worked on: the others in `rodando` wait for the room
    this.previas = new Map(); // fichaId → how far its preview is
    this.semComputador = new Set(); // the ones that wait for the student's computer (lib/computador.mjs), with nobody working on them
    this.passos = new Map(); // fichaId → what is being done in the carousel now
    this.gravacoes = new Map(); // fichaId → seconds of the recording of the video being worked on
    this.semPrevia = new Set(); // the preview failed: waits for the owner to ask again
    this.controles = new Map(); // fichaId → AbortController do trabalho em andamento
    this.inicios = new Map(); // fichaId → quando o trabalho atual começou (o estado.json anterior não vale)
    this.links = new Map(); // carousel, slide and place → { endereco, p }: the image being downloaded for it
    this.ctrlDosLinks = new AbortController();
    this.parado = false; // depois de pararTudo() nada novo começa
    this.abrir(); this.ultimaBatida = Date.now();
    this.antesDeEnviar = null; // (fichaId): throws while it cannot be sent; set by the server
    this.aoSobrarEnvio = null; // (fichaId): there may be a send without an answer at the service; set by the server
    this.travadas = new Set(); // fichas cujo trabalho quebrou sem conseguir gravar o erro: esperam um evento do dono
  }
  // The carousels' side, made after this one (the style's worker shares the queue of `limites.carrossel`).
  ligarCarrosseis(partes) { this.doCarrossel = partes; }
  get carrosseis() { return this.doCarrossel.carrosseis; }
  // The server beats now and then. A computer that slept is an Oficina that was closed: what was waiting to be published has to be asked for again.
  bater(agora = Date.now()) { if (agora - this.ultimaBatida > SONO_MS) this.abrir(agora); this.ultimaBatida = agora; }
  abrir(agora = Date.now()) { this.abertaEm = agora; }
  ocupado(id) { return this.rodando.has(id); }
  // Its preview waits for a computer that is not working on it, and nobody knows until when: that holds nothing she wants to do with the video.
  previaParada(id) { return this.previas.has(id) && this.semComputador.has(id); }
  preso(id) { return this.ocupado(id) && !this.previaParada(id); }
  // `buraco`: it may have been worked on in a time that nobody measured, so this is not a sample any more.
  esperarComputador(id, tipo, esperando, buraco) {
    if (esperando) this.semComputador.add(id); else this.semComputador.delete(id);
    if (!tipo) return; if (buraco) this.cronometro.descartar(id);
    if (esperando) this.cronometro.pausar(id); else this.cronometro.comecar(id, tipo);
  }
  naFila(id) { return this.rodando.has(id) && (!this.naVez.has(id) || esperandoVez(this.config, this.controles.get(id)?.signal)); }
  andamento(id) {
    if (!this.rodando.has(id)) return null;
    if (this.previas.has(id)) return this.previas.get(id);
    if (this.passos.has(id)) return { progresso: null, mensagem: this.passos.get(id) };
    const pasta = this.store.pasta(id);
    // O estado.json da rodada anterior (ex.: "Pronto pra você escolher") fica no disco até a Máquina escrever o novo.
    let mtime = null; try { mtime = fs.statSync(path.join(pasta, 'edit', 'estado.json')).mtimeMs; } catch {}
    if (mtime === null || mtime < (this.inicios.get(id) ?? 0)) return null;
    const e = lerEstado(pasta);
    if (!e) return null;
    const passos = this.marcar(id, e, mtime);
    // The engine is done and only says goodbye: for who waits, the preview is already what is going on.
    if (e.etapa === 'revisao') return { progresso: 0, mensagem: MONTANDO_A_PREVIA };
    // The bar never goes back either, and says the same as the time.
    return { progresso: Math.max(e.progresso, this.cronometro.marca(id)?.progresso ?? 0), mensagem: e.mensagem, ...(passos ? { passos } : {}) };
  }
  // How far this work got: the furthest of the bar, and since when (in work time, by the date of what the engine wrote: nobody may have been
  // looking), and the steps of a whole edit, which is the answer. It goes with the stopwatch, so it survives the Oficina being closed.
  // A write that leaves `passos` out means the same ones as before, not all of them.
  marcar(id, { etapa, progresso, passo, passos }, escritoEm) {
    const m = this.cronometro.andando(id), marca = this.cronometro.marca(id); if (!m || !marca) return null;
    const novo = {}, ate = etapa === 'revisao' ? 1 : progresso <= 1 ? progresso : 0, r = m.tipo === 'edicao' ? andarPassos({ passo, passos: passos || marca.usados, vistos: marca.vistos }) : null;
    if (ate > marca.progresso) Object.assign(novo, { progresso: ate, desde: Math.max(0, m.ms - Math.max(0, Date.now() - escritoEm)) });
    if (m.tipo === 'edicao' && passos && passos.join() !== marca.usados?.join()) novo.usados = passos;
    if (r && r.vistos.join() !== marca.vistos.join()) novo.vistos = r.vistos;
    if (Object.keys(novo).length) this.cronometro.anotar(id, novo);
    return r?.lista;
  }
  // How long is left, in words. Asked at every lap of the page, so it only looks at what is in memory.
  tempo(id) {
    const m = this.naVez.has(id) && !this.semComputador.has(id) && !this.naFila(id) ? this.cronometro.andando(id) : null; if (!m) return null;
    const { progresso, desde } = this.cronometro.marca(id), texto = textoDoTempo(estimar({ tipo: m.tipo, amostras: this.cronometro.amostras(m.tipo), gravacaoSeg: this.gravacoes.get(id) ?? null, progresso: this.previas.has(id) ? 1 : progresso, trabalhadoMs: m.ms - desde }));
    return texto ? { texto } : null;
  }
  // The first whole edit that is going to be a sample, up to its preview: until it ends nobody knows how long one takes.
  primeiraMedida(id) { return this.naVez.has(id) && !this.semComputador.has(id) && this.cronometro.andando(id)?.tipo === 'edicao' && this.cronometro.vaiContar(id) && !this.cronometro.amostras('edicao').length; }
  comecarAMedir(id, tipo, pastaVideo) { this.gravacoes.set(id, segundosDaGravacao(pastaVideo)); this.cronometro.comecar(id, tipo); }
  medido(id) { this.cronometro.terminar(id, { gravacaoSeg: this.gravacoes.get(id) ?? null }); }
  evento(id, ev) {
    const f = this.store.carregar(id);
    if (!f) throw new Error('Vídeo não encontrado');
    // Taken back right after leaving the Roteiro: what was being written may still be stopping, and it starts again when that ends.
    const previaParada = this.previaParada(id); if (this.ocupado(id) && !previaParada && !SEM_ESPERAR.includes(ev.tipo) && !(ev.tipo === 'voltar-pra-edicao' && largado(f))) throw new Error('A sala ainda está trabalhando neste vídeo. Espere terminar.');
    const pronta = aplicar(f, ev);
    // The picture on the screen is not the one of the new text yet: approving now would publish the old one.
    if (ehCarrossel(f) && f.etapa === 'aprovacao-pacote' && ev.tipo === 'aprovou') this.carrosseis.arquivos(id);
    // The approved lesson is written first: "aprovado" on the screen has to mean the rooms will read it.
    if (ev.tipo === 'decidiu-aprendizado' && ev.decisao === 'aprovar') {
      const l = pronta.analise.leituras.find(x => x.marco === ev.marco);
      registrarOQueFuncionou(this.cerebroDir, [l.aprendizado], Object.values(l.links || {})[0] ?? null, new Date(), f.tipo, ehCarrossel(f) ? this.visualDoCarrossel(id) : null);
    }
    // roteiro.md is what the Edição reads. Written first: if the disk refuses it, nothing was approved and the click can be repeated.
    if (ev.tipo === 'trocou-angulo' || (ev.tipo === 'aprovou' && f.etapa === 'aprovacao-roteiro')) guardarRoteiro(this.store.pasta(id), pronta.roteiro);
    const nova = this.store.salvar(pronta);
    // "Pedir ajuste" ensina a sala: vira uma linha no Cérebro. Falhar aqui não pode desfazer o evento.
    if (ev.tipo === 'revisar') try { registrarAprendizado(this.cerebroDir, salaDaEtapa(f.etapa), ev.texto); } catch (e) { console.error('aprendizado:', e.message); }
    this.travadas.delete(id);
    // The ficha is saved first: when the child dies, trabalhar() already sees another etapa and records nothing.
    if (ev.tipo === 'cancelou-edicao' && (tipoDoTempo(f) || this.cronometro.andando(id))) this.cronometro.descartar(id);
    if (['cancelou-edicao', 'tirou-gravacao'].includes(ev.tipo)) this.controles.get(id)?.abort(new Error('Edição cancelada.'));
    else if (previaParada && nova.historico.length !== f.historico.length) this.controles.get(id)?.abort(new Error('Esta prévia não é mais precisa.')); // what she asked goes on when this one lets go
    this.acordar();
    // Looked for at every step she takes, and by the clock. In the background: the click never waits for it.
    if (nova.envioAnterior?.semResposta && ev.tipo !== 'varreu') this.aoSobrarEnvio?.(id);
    return nova;
  }
  // Something asked of the service about a ficha that no room is working on (another date, cancelling): until it ends nothing else touches the ficha,
  // the clock included, and closing the Oficina waits for it. `fn(signal)`.
  async reservar(id, fn) {
    if (this.ocupado(id)) throw new Error('A sala ainda está trabalhando neste vídeo. Espere terminar.');
    const ctrl = new AbortController(), p = Promise.resolve().then(() => fn(ctrl.signal)).finally(() => { this.rodando.delete(id); this.naVez.delete(id); this.controles.delete(id); this.inicios.delete(id); this.acordar(); });
    this.rodando.set(id, p); this.naVez.add(id); this.controles.set(id, ctrl); this.inicios.set(id, Date.now());
    return p;
  }
  // Waits for who holds the ficha now, if anybody does, however it ends.
  async quandoLivre(id) { await this.rodando.get(id)?.catch(() => {}); }
  // ---- the final screen of a carousel ----
  naTelaFinal(id, ev) {
    const f = this.store.carregar(id); if (!f) throw new Recusa('Esse carrossel não existe mais.', 404);
    if (this.ocupado(id)) throw new Recusa('A sala ainda está trabalhando neste carrossel. Espere terminar.');
    aplicar(f, ev); return f; // throws when it does not fit; nothing is saved here
  }
  // What "Desfazer" brings back is kept before anything changes, and only once the change is known to be possible.
  guardarAntes(f, motivo) { this.carrosseis.guardarAntes(f.id, motivo, f.postagem); this.store.salvar(aplicar(f, { tipo: 'mudou-slides', carrossel: this.carrosseis.resumo(f.id) })); }
  pedirNosSlides(id, { texto, slides } = {}) {
    const ev = { tipo: 'pedir-nos-slides', texto, slides }; this.guardarAntes(this.naTelaFinal(id, ev), 'pedido');
    const nova = this.evento(id, ev);
    try { registrarAprendizado(this.cerebroDir, 'carrossel', texto); } catch (e) { console.error('aprendizado:', e.message); }
    return nova;
  }
  // "Buscar outra": one image for one slide. The steps start again from zero, and that is all that changes before the room works.
  buscarNoSlide(id, { slide, texto } = {}) {
    const ev = { tipo: 'buscar-imagem', slide, texto }, f = this.naTelaFinal(id, ev); if (!this.carrosseis.exigir(id).slides.some(s => s.id === slide)) throw new Recusa('Esse slide não existe mais.', 404);
    this.guardarAntes(f, 'imagem'); this.carrosseis.guardar(id, c => Object.assign(c, { feito: [], candidatas: {}, recado: recadoQueFica(c.recado), recadoDoEstilo: false, medicao: { chamadas: 0, ms: 0 } }));
    return this.evento(id, ev);
  }
  trocarObjetivo(id, corpo) {
    const { objetivo, chamada } = lerObjetivoEChamada(corpo), ev = { tipo: 'trocou-objetivo' }; this.guardarAntes(this.naTelaFinal(id, ev), 'objetivo');
    this.carrosseis.guardar(id, c => Object.assign(c, { objetivo, chamada })); if (chamada.palavra) this.doCarrossel.marca.guardarPalavra(chamada.palavra);
    return this.evento(id, ev);
  }
  // Two ways. A finished carousel goes back to the Roteiro, and its slides only change when the text of the other look is ready. One that waits for a
  // style is written from zero as a Tweet: the slides first and the ficha after; closed in between, acordar() finishes it.
  trocarVisual(id, visual) {
    const esperando = this.store.carregar(id)?.etapa === 'esperando-estilo', ev = esperando ? { tipo: 'virou-tweet' } : { tipo: 'trocou-visual', visual }, f = this.naTelaFinal(id, ev);
    if (visualDe(this.carrosseis.exigir(id)) === visual) throw new Recusa(`Este carrossel já está no visual ${VISUAIS[visual]}.`);
    if (visual === 'estilo' && !this.doCarrossel.desenhista.padrao()) throw new Recusa(SEM_ESTILO);
    if (esperando) this.carrosseis.virarTweet(id); else this.guardarAntes(f, 'visual');
    const nova = this.evento(id, ev); this.carrosseis.lembrarVisual(visual); return nova;
  }
  contarOutra(id, { dica } = {}) {
    const ev = { tipo: 'outra-historia', dica: typeof dica === 'string' ? dica : '' }, f = this.naTelaFinal(id, ev);
    if (!podeContarOutra(this.carrosseis.exigir(id))) throw new Recusa('Só dá pra contar outra história num Tweet feito de um tema ou de uma ideia.');
    this.guardarAntes(f, 'historia'); return this.evento(id, ev);
  }
  // null when the slides cannot be read: the lesson is worth more than knowing the look it came from.
  visualDoCarrossel(id) { try { return visualDe(this.carrosseis.exigir(id)); } catch { return null; } }
  desfazer(id) {
    const f = this.store.carregar(id); if (this.ocupado(id)) throw new Recusa('A sala ainda está trabalhando neste carrossel. Espere terminar.');
    if (!f || !podeDesfazer(f)) throw new Recusa('Não tem o que desfazer neste carrossel.');
    const { postagem } = this.carrosseis.desfazer(id), nova = this.evento(id, { tipo: 'desfez', carrossel: this.carrosseis.resumo(id), postagem });
    this.refazerImagens(id); return nova;
  }
  // By hand: saved at once, the pictures come after.
  mudarSlides(id, mudanca) {
    const f = this.naTelaFinal(id, { tipo: 'mudou-slides' });
    if (mudanca.tipo === 'estilo' && this.visualDoCarrossel(id) === 'estilo' && this.doCarrossel.desenhista.aprovado(mudanca.estilo)) this.guardarAntes(f, 'estilo');
    this.carrosseis.aplicar(id, mudanca); const nova = this.evento(id, { tipo: 'mudou-slides', carrossel: this.carrosseis.resumo(id) });
    this.refazerImagens(id); return nova;
  }
  // "Colar um link", by hand too, but the image has to arrive first. The same address asked twice for the same place is one download;
  // another address for that place is refused until it ends, or the one asked first could arrive last and stay.
  usarLink(id, { slide, lugar = 0, endereco } = {}) {
    if (this.parado) throw new Recusa('A Oficina está sendo fechada.');
    const colado = typeof endereco === 'string' ? endereco.trim() : '', chave = JSON.stringify([id, slide, lugar]), agora = this.links.get(chave);
    if (agora?.endereco === colado) return agora.p;
    if (agora) throw new Recusa('Espere a imagem do outro link terminar de baixar.');
    const p = this.baixarPraSlide(id, { slide, lugar, colado }).finally(() => this.links.delete(chave));
    this.links.set(chave, { endereco: colado, p }); return p;
  }
  // What was true before the download is asked again after it, in one go with the writing. `historico` grows whenever the carousel leaves this
  // screen or goes back in time: then the slide may not be the one the student was looking at.
  async baixarPraSlide(id, { slide, lugar, colado }) {
    const ev = { tipo: 'mudou-slides' }, { signal } = this.ctrlDosLinks, cs = this.carrosseis, { length } = this.naTelaFinal(id, ev).historico, larguraMinima = cs.larguraNoLugar(cs.exigir(id), slide, lugar), tinha = cs.noLugar(cs.exigir(id), slide, lugar);
    if (!colado) throw new RecusaDeImagem('endereco');
    try {
      await cs.semLimpar(id, async () => {
        const baixada = await this.runners.baixarImagem({ endereco: comHttps(colado), pasta: cs.pasta(id, 'imagens'), larguraMinima, signal }).catch(e => {
          if (e instanceof RecusaDeImagem || signal.aborted) throw e;
          console.error('imagem do link:', e.message); throw new Recusa('Não consegui guardar essa imagem. Tente de novo.', 500);
        });
        signal.throwIfAborted();
        if (this.naTelaFinal(id, ev).historico.length !== length) throw new Recusa('O carrossel mudou enquanto a imagem baixava. Cole o link de novo.');
        cs.porBaixada(id, slide, lugar, baixada, tinha); this.evento(id, { ...ev, carrossel: cs.resumo(id) });
      });
    } catch (e) { try { cs.limpar(id); } catch (x) { console.error('limpeza:', x.message); } throw e; } // what arrived and nobody uses
    this.refazerImagens(id);
  }
  // The number of slides with a warning is only known after the measuring.
  refazerImagens(id) {
    this.carrosseis.atualizar(id).then(() => { const f = this.store.carregar(id); if (f?.etapa === 'aprovacao-pacote' && !this.ocupado(id)) this.store.salvar(aplicar(f, { tipo: 'mudou-slides', carrossel: this.carrosseis.resumo(id) })); })
      .catch(e => { if (!this.parado) console.error(`carrossel ${id}:`, e.message); });
  }
  retomar() {
    this.acordar(); if (!this.doCarrossel) return;
    for (const f of this.store.listar()) if (ehCarrossel(f) && f.etapa === 'aprovacao-pacote') try { if (this.carrosseis.pendente(f.id)) this.refazerImagens(f.id); } catch (e) { console.error(`carrossel ${f.id}:`, e.message); }
  }
  // What takes a carousel out of the wait for a style, or null. A Tweet waits for none: one that is here had its change stopped halfway.
  saidaDaEspera(id) {
    let tweet = false; try { tweet = visualDe(this.carrosseis.exigir(id)) === 'tweet'; } catch {} // the assembling says what is wrong with it
    return tweet ? 'virou-tweet' : this.doCarrossel.desenhista.padrao() ? 'estilo-aprovado' : null;
  }
  acordar() {
    if (this.parado) return;
    for (const f of this.store.listar()) {
      if (f.etapa === 'aprovacao-video' && !this.ocupado(f.id) && !this.semPrevia.has(f.id) && previaEm(this.store.pasta(f.id)) === null) { this.montarPrevia(f); continue; }
      // Asked here, and not only when the style is approved: it may have been approved while the text was still being written.
      if (f.etapa === 'esperando-estilo' && !this.ocupado(f.id) && this.doCarrossel) { const tipo = this.saidaDaEspera(f.id); if (tipo) this.evento(f.id, { tipo }); continue; }
      if (!emTrabalho(f) || this.ocupado(f.id) || this.travadas.has(f.id)) continue;
      const sala = f.etapa === 'montando-carrossel' ? 'carrossel' : salaDaEtapa(f.etapa);
      if (!this.limites[sala]) continue;
      const ctrl = new AbortController();
      const p = (f.brutoNoComputador && sala === 'edicao' ? SEM_LIMITE : this.limites[sala]).run(() => { this.naVez.add(f.id); return this.trabalhar(f.id, ctrl.signal); }, ctrl.signal)
        // Nada pode escapar como rejeição solta: derrubaria o servidor inteiro.
        // E a ficha que quebrou assim (ex.: não deu pra gravar a ficha) não roda de novo sozinha, senão vira um laço.
        .catch(e => { if (!ctrl.signal.aborted) { console.error('sala:', e.message); this.travadas.add(f.id); } })
        .finally(() => { this.rodando.delete(f.id); this.naVez.delete(f.id); this.controles.delete(f.id); this.inicios.delete(f.id); this.passos.delete(f.id); this.semComputador.delete(f.id); this.acordar(); });
      this.rodando.set(f.id, p); this.controles.set(f.id, ctrl); this.inicios.set(f.id, Date.now());
    }
  }
  // What only a sending needs. The mark is on the disk before the creation leaves: stopped in the middle, whoever goes on knows that there may be a post over there.
  doEnvio(id) { return { abertaEm: this.abertaEm, aoCriar: saida => this.store.salvar(aplicar(this.store.carregar(id), { tipo: 'criando', ...saida }), { jaNoDisco: true }) }; }
  async trabalhar(id, signal) {
    let f = this.store.carregar(id);
    if (!f || !emTrabalho(f)) return;
    // What the opening could not write is tried once more before anything leaves (lib/servico-antigo.mjs). Refused again, the runner says so.
    if (f.etapa === 'publicando') { try { this.antesDeEnviar?.(id); } catch { /* the ficha is as it was */ } f = this.store.carregar(id); if (!f || !emTrabalho(f)) return; }
    if (f.etapa === 'publicando' && doZernio(f.publicacao) && f.publicacao.criando) f = this.store.salvar(aplicar(f, { tipo: 'parou-criando' }));
    const pastaVideo = this.store.pasta(id), tipo = tipoDoTempo(f);
    if (tipo) {
      const semMedicao = this.cronometro.andando(id)?.tipo !== tipo; this.comecarAMedir(id, tipo, pastaVideo);
      // Half done and nobody measured it (an older version of the Oficina, tempos.json lost): the rest alone would be a short sample.
      if (semMedicao && jaMexeu(f, pastaVideo)) { this.cronometro.descartar(id); this.cronometro.comecar(id, tipo); }
    }
    try {
      const dados = await this.executar(f, pastaVideo, signal, tipo);
      const atual = this.store.carregar(id);
      if (atual.etapa === f.etapa) {
        // Edited again, or exported: the preview that was there shows the video before that.
        if (['editando', 'exportando'].includes(f.etapa)) { apagarPrevia(pastaVideo); this.semPrevia.delete(id); }
        this.store.salvar(aplicar(atual, { tipo: 'concluiu', dados }));
        if (tipo === 'exportacao') this.medido(id);
      }
    } catch (e) {
      // Parado pelo fechamento da Oficina: não é falha. A ficha fica na etapa de trabalho e o retomar() continua.
      if (signal?.aborted) return;
      if (tipo) this.cronometro.descartar(id);
      const atual = this.store.carregar(id);
      if (atual?.etapa === f.etapa) this.store.salvar(aplicar(atual, { tipo: 'falhou', mensagem: mensagemAmigavel(e), onde: e.onde, semResposta: e.semResposta, perdido: e.perdido, achou: e.achou }));
    } finally { this.cronometro.pausar(id); this.gravacoes.delete(id); } // an edit goes on in its preview; closed by the owner, when it reopens
  }
  async executar(f, pastaVideo, signal, tipo) {
    this.bater(); // it may have just woken up, before the first beat
    const base = { pastaVideo, ficha: f, config: this.config, signal }, daEdicao = { ...base, aoEsperar: (...a) => this.esperarComputador(f.id, tipo, ...a),
      aoFila: esperando => { if (tipo) esperando ? this.cronometro.pausar(f.id) : this.cronometro.comecar(f.id, tipo); } }; // only the work counts
    if (ehCarrossel(f)) {
      const { carrosseis, desenhista, fotos } = this.doCarrossel, dele = { ...base, carrosseis, desenhista, fotos, cerebroDir: this.cerebroDir, baixarPagina: this.runners.baixarPagina }, aoAndar = t => this.passos.set(f.id, t);
      if (f.etapa === 'roteiro') return this.runners.textoDoCarrossel({ ...dele, modelos: this.modelos(), aoAndar });
      if (f.etapa === 'montando-carrossel') return this.runners.montagem({ ...dele, modelos: this.modelos(), baixar: this.runners.baixarImagem, aoAndar });
      if (f.etapa === 'postagem') {
        const c = carrosseis.exigir(f.id), material = [carrosseis.origem(f.id), c.assunto, numerosDoAluno(c).join(', '), c.chamada.entrega && `O que a pessoa recebe quando atende o convite: ${c.chamada.entrega}`].filter(Boolean).join('\n\n');
        const { recado, ...postagem } = await this.runners.postagem({ ...base, cerebroDir: this.cerebroDir, carrossel: { visual: visualDe(c), texto: carrosseis.texto(f.id), fatos: fatosEmTexto(carrosseis.fatos(f.id)), temHistoria: !!carrosseis.fatos(f.id)?.achou, naoDizer: naoDizerEmTexto(carrosseis.fatos(f.id)), ...(visualDe(c) === 'tweet' && { paginas: paginasPraEscrever(carrosseis.fatos(f.id), carrosseis.paginas(f.id)), textos: Object.values(paginasDe(carrosseis.fatos(f.id), carrosseis.paginas(f.id))).map(p => p.texto).filter(Boolean), provados: carrosseis.textoProvado(f.id) }), usados: visualDe(c) === 'tweet' ? carrosseis.jaUsados(f.id) : [], material, chamada: textoDaChamada(c.chamada), palavra: c.chamada.palavra, pede: c.chamada } });
        if (recado !== undefined) carrosseis.recadoDasLegendas(f.id, recado, { uma: Number.isInteger(f.refazerOpcao) });
        if (!Number.isInteger(f.refazerOpcao)) carrosseis.legendasEscritas(f.id); // one caption alone does not bring the others up to date
        return { postagem, carrossel: carrosseis.resumo(f.id) };
      }
      // A picture that is gone from the disk comes back before anything goes up.
      if (f.etapa === 'publicando') { await carrosseis.atualizar(f.id, { signal }); return { publicacao: await this.runners.publicar({ ...base, carrosseis, ...this.doEnvio(f.id) }) }; }
    }
    switch (f.etapa) {
      case 'pesquisa': return { pesquisa: await this.runners.pesquisa({ ...base, cerebroDir: this.cerebroDir }) };
      case 'roteiro': return this.runners.roteiro({ ...base, cerebroDir: this.cerebroDir, modelos: this.modelos() });
      case 'bruto-recebido': { const r = await this.runners.edicao({ ...daEdicao, comando: COMANDOS.preparar }); return { sessao: r.sessao }; }
      case 'editando': {
        const comando = f.revisao ? `REVISAR: ${f.revisao}` : COMANDOS.montar;
        const r = await this.runners.edicao({ ...daEdicao, comando }); return { sessao: r.sessao };
      }
      case 'exportando': { const r = await this.runners.edicao({ ...daEdicao, comando: COMANDOS.exportar }); return { sessao: r.sessao }; }
      case 'postagem': return { postagem: await this.runners.postagem({ ...base, cerebroDir: this.cerebroDir }) };
      // "publicando" belongs to the Postagem room (its limiter); the runner returns the new `publicacao` record.
      case 'publicando': return { publicacao: await this.runners.publicar({ ...base, ...this.doEnvio(f.id) }) };
      case 'analise': {
        const r = await this.runners.analise({ ...base, cerebroDir: this.cerebroDir, ...(ehCarrossel(f) ? { texto: this.carrosseis.texto(f.id) } : {}) });
        if (!r.adiar) return { leitura: r.leitura };
        try { this.aoAdiar?.(r.motivo); } catch (e) { console.error('aviso da análise:', e.message); }
        return { adiar: true, ...(r.tentarEm && { tentarEm: r.tentarEm }) };
      }
      default: throw new Error(`Nenhuma sala sabe trabalhar na etapa ${f.etapa}`);
    }
  }
  // The edited video has no preview yet (just edited, or the Oficina closed in the middle): renders one, on a queue of its own.
  montarPrevia({ id, brutoNoComputador }) {
    const ctrl = new AbortController(), pastaVideo = this.store.pasta(id);
    const andar = n => this.previas.set(id, { progresso: n, mensagem: MONTANDO_A_PREVIA });
    andar(0);
    const p = (brutoNoComputador ? SEM_LIMITE : this.limitePrevia).run(() => { this.naVez.add(id); return this.renderizarPrevia(id, { pastaVideo, signal: ctrl.signal, aoAndar: andar }); }, ctrl.signal)
      .catch(e => { if (!ctrl.signal.aborted) { console.error('prévia:', e.message); this.semPrevia.add(id); } })
      .finally(() => { this.rodando.delete(id); this.naVez.delete(id); this.controles.delete(id); this.previas.delete(id); this.semComputador.delete(id); this.acordar(); });
    this.rodando.set(id, p); this.controles.set(id, ctrl);
  }
  // For who waits, the preview is still the same edit (or change): it only ends when there is something to watch.
  async renderizarPrevia(id, args) {
    const tipo = this.cronometro.andando(id)?.tipo;
    if (tipo) this.comecarAMedir(id, tipo, args.pastaVideo);
    try { await this.runners.previa({ ...args, ficha: this.store.carregar(id), aoEsperar: (...a) => this.esperarComputador(id, tipo, ...a) }); this.medido(id); }
    catch (e) { if (!args.signal.aborted) { this.cronometro.descartar(id); this.cronometro.terminar(id); } throw e; }
    finally { this.cronometro.pausar(id); this.gravacoes.delete(id); }
  }
  refazerPrevia(id) {
    if (this.store.carregar(id)?.etapa !== 'aprovacao-video') throw new Error('Este vídeo não está esperando revisão.');
    this.semPrevia.delete(id); this.acordar();
  }
  // Fechamento da Oficina: aborta tudo (o runner mata o Claude filho) e espera os filhos saírem, até `limite` ms.
  pararTudo(limite = 8000) {
    this.parado = true;
    for (const c of [...this.controles.values(), this.ctrlDosLinks]) c.abort(new Error('A Oficina foi fechada.'));
    const todos = Promise.allSettled([...this.rodando.values(), ...[...this.links.values()].map(l => l.p)]);
    let relogio;
    const tempo = new Promise(r => { relogio = setTimeout(r, limite); relogio.unref?.(); });
    return Promise.race([todos, tempo]).then(() => clearTimeout(relogio));
  }
  async esperarOcioso() { while (this.rodando.size) await Promise.allSettled([...this.rodando.values()]); }
}
