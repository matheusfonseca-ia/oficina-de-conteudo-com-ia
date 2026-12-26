// The worker of the idea bank. Searches, rewritten ideas and scripts run on the SAME limiters as the videos
// (one job per room at a time), so the room never does two things at once.
// What is waiting lives in the bank (`pedidos` with estado "fila", ideas with `trabalho`): closing the Oficina
// in the middle only means retomar() starts that job again. An idea never leaves the bank: approving it creates
// a ficha and marks the idea.
import fs from 'node:fs';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import { comeco } from './comeco.mjs';
import { aplicar, ehCarrossel, fichaDaIdeia, lerData, podeMudarData, referenciaDaIdeia, videoPronto } from './ficha.mjs';
import { porQueFechou } from './ideia.mjs';
import { QUANTOS_ANGULOS, roteirosDe } from './angulos.mjs';
import { lerObjetivoEChamada, lerVisual } from './carrossel.mjs';
import { lerCerebro } from './cerebro.mjs';
import { textoDaEstrategia } from './estrategia.mjs';
import { lerArquivo } from './runner-sala.mjs';
import { lerAprendizados, lerOQueFuncionou, registrarAprendizado } from './aprendizados.mjs';
import { mensagemAmigavel } from './mensagens-erro.mjs';
import { buscarIdeias, modificarIdeia } from './runner-ideias.mjs';
import { sugerirPastas, PASTAS_PADRAO } from './runner-pastas.mjs';
import { escreverAngulos, escreverRoteiro, gerarNoEstilo, guardarRoteiro, roteiroEmTexto } from './runner-roteiro.mjs';
import { esperandoVez, marcaDaVez } from './vez-dos-agentes.mjs';

const TEMPO_PASTAS_MS = 90_000; // the student is waiting on the onboarding: after this, the default folders
const MAX_TITULOS = 40;         // how many old titles go in a prompt

export class Recusa extends Error { constructor(mensagem, status = 409) { super(mensagem); this.status = status; } }
const texto = (v, faltando = null) => {
  const t = typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : '';
  if (faltando && !t) throw new Recusa(faltando, 400);
  return t;
};

// What the Roteiro of the slides reads. A video script already written with the idea is good material too.
const ideiaEmTexto = i => [i.titulo, i.abertura && `Abertura pensada: ${i.abertura}`, i.porQueServe && `Por que serve pro público: ${i.porQueServe}`, i.roteiro && `Roteiro de vídeo já escrito sobre isso:\n${roteiroEmTexto(i.roteiro)}`].filter(Boolean).join('\n');

// `fazerCarrossel(pedido) → ficha`: Carrosseis.novo, set by the server (the carousels are made after this one).
// The title of a video whose recording is on the student's computer is the name of a file, that came from there, and who reads this has the internet: it goes as a quote.
const tituloDe = f => (f.brutoNoComputador && f.porta === 'bruto' && f.tema ? `(nome de arquivo, só pra não repetir o assunto) “${comeco(f.tema.replace(/[“”"<>\s]+/g, ' '), 79)}”` : comeco(f.tema, 300));

export class Pesquisador {
  constructor({ banco, store, config, cerebroDir, limites, runners = {}, pular = [], aoCriarFicha = () => {}, tempoPastasMs = TEMPO_PASTAS_MS }) {
    Object.assign(this, { banco, store, config, cerebroDir, limites, pular, aoCriarFicha, tempoPastasMs });
    this.runners = { ideias: runners.ideias || buscarIdeias, modificar: runners.modificar || modificarIdeia, pastas: runners.pastas || sugerirPastas,
      escrever: runners.escrever || escreverRoteiro, angulos: runners.angulos || escreverAngulos, estilo: runners.estilo || gerarNoEstilo };
    this.fazerCarrossel = null;
    this.rodando = new Map(); // job key → { p, ctrl }
    this.ativos = new Set();  // keys whose turn has come (the others are in the queue)
    this.parado = false;
    this.abertura = randomBytes(3).toString('hex'); // makes `rev` new after a restart
    this.giro = 0;
  }
  sinal(chave) { return this.rodando.get(chave)?.ctrl.signal; }
  get rev() { return `${this.abertura}-${this.banco.rev}-${this.giro}${marcaDaVez(this.config, [...this.ativos].map(k => this.sinal(k)))}`; }
  // What the page draws. `trabalhando`: keys of the jobs that already started.
  estado() { const { pastas, pedidos, ideias, modelos } = this.banco.ler(); return { rev: this.rev, pastas, pedidos, ideias, modelos, trabalhando: [...this.ativos].filter(k => !esperandoVez(this.config, this.sinal(k))) }; }
  // What the scene needs to know (lib/resumo.mjs).
  resumo() {
    const b = this.banco.ler(), nasPastas = i => i.pastaId !== null, novas = b.ideias.filter(i => i.status === 'nova' && !i.vista);
    const salaDaIdeia = i => (i.trabalho === 'modificar' && nasPastas(i) ? 'pesquisa' : 'roteiro');
    const comErro = b.pedidos.filter(p => p.estado === 'erro'), ideiasComErro = b.ideias.filter(i => i.erro && !porQueFechou(i));
    return {
      trabalhos: { pesquisa: b.pedidos.some(p => p.tipo === 'ideias' && p.estado === 'fila') || b.ideias.some(i => i.trabalho && salaDaIdeia(i) === 'pesquisa'),
        roteiro: b.pedidos.some(p => p.tipo === 'estilo' && p.estado === 'fila') || b.ideias.some(i => i.trabalho && salaDaIdeia(i) === 'roteiro') },
      // How many went wrong: the requests and, apart, the ideas themselves, by the room where the student finds them (only while trying again still works).
      pedidosComErro: { pesquisa: comErro.filter(p => p.tipo === 'ideias').length, roteiro: comErro.filter(p => p.tipo === 'estilo').length },
      ideiasComErro: { pesquisa: ideiasComErro.filter(nasPastas).length, roteiro: ideiasComErro.filter(i => !nasPastas(i)).length },
      guardadas: b.ideias.filter(i => nasPastas(i) && i.status !== 'recusada').length, // the ones its folders show
      novas: { pesquisa: novas.filter(nasPastas).length, roteiro: novas.filter(i => !nasPastas(i)).length },
      feitas: b.feitas || 0,
    };
  }

  // ---- what the student asks for ----
  pesquisar({ texto: t, pastaId = null } = {}) {
    const pedido = texto(t);
    if (!this.banco.pastas().length) this.banco.salvarPastas(PASTAS_PADRAO);
    if (pastaId !== null && !this.banco.pastas().some(p => p.id === pastaId)) throw new Recusa('Essa pasta não existe mais.', 404);
    if (pastaId === null && !pedido) throw new Recusa('Escreva o que você quer pesquisar.', 400);
    return this.pedir({ tipo: 'ideias', pastaId, texto: pedido });
  }
  gerarNoEstilo(modeloId, t) {
    if (!this.banco.modelos().some(m => m.id === modeloId)) throw new Recusa('Esse modelo não existe mais.', 404);
    return this.pedir({ tipo: 'estilo', modeloId, texto: texto(t) });
  }
  // A double click asks for the same thing twice: the one in the queue answers for both.
  pedir({ tipo, pastaId = null, modeloId = null, texto: t }) {
    const igual = this.banco.ler().pedidos.find(p => p.estado === 'fila' && p.tipo === tipo && p.pastaId === pastaId && p.modeloId === modeloId && p.texto === t);
    const pedido = igual ? structuredClone(igual) : this.banco.criarPedido({ tipo, pastaId, modeloId, texto: t });
    this.acordar();
    return pedido;
  }
  tentar(pedidoId) {
    if (this.banco.pedido(pedidoId)?.estado !== 'erro') throw new Recusa('Esse pedido não está mais aqui.', 404);
    const p = this.banco.mudarPedido(pedidoId, { estado: 'fila', erro: null });
    this.acordar();
    return p;
  }
  dispensar(pedidoId) { this.banco.tirarPedido(pedidoId); this.parar('pedido:' + pedidoId); }

  aberta(id) {
    const i = this.banco.ideia(id);
    if (!i) throw new Recusa('Essa ideia não existe mais.', 404);
    const motivo = porQueFechou(i, this.temVideo(i)); if (motivo) throw new Recusa(motivo);
    return i;
  }
  temVideo({ destinos: { video } }) { const f = video && this.store.carregar(video); return !!f && videoPronto(f, fs.existsSync(path.join(this.store.pasta(video), 'edit', 'final.mp4'))); }
  pedirRoteiro(id) {
    const i = this.aberta(id);
    if (i.roteiro || i.trabalho === 'roteiro') return i;
    if (i.trabalho) throw new Recusa('A Pesquisa ainda está refazendo esta ideia. Espere terminar.');
    const nova = this.banco.mudarIdeia(id, { trabalho: 'roteiro', erro: null });
    this.acordar();
    return nova;
  }
  // "Ver outros ângulos": the Roteiro completes the three, without touching the one that is there.
  pedirAngulos(id) {
    const i = this.aberta(id);
    if (i.pastaId === null) throw new Recusa('Outros ângulos são só pras ideias da Pesquisa.');
    if (i.trabalho === 'angulos') return i;
    if (i.trabalho === 'modificar') throw new Recusa('A Pesquisa ainda está refazendo esta ideia. Espere terminar.');
    const { length } = roteirosDe(i);
    if (!length) throw new Recusa('Peça o roteiro desta ideia primeiro.');
    if (length >= QUANTOS_ANGULOS) throw new Recusa('Essa ideia já tem os três roteiros.');
    const nova = this.banco.mudarIdeia(id, { trabalho: 'angulos', erro: null });
    this.acordar();
    return nova;
  }
  // "Escrever o roteiro de todas": only the ones without a script.
  pedirRoteiros(pastaId) {
    const alvo = this.banco.ler().ideias.filter(i => i.pastaId === pastaId && i.status === 'nova' && !i.roteiro && !i.trabalho).map(i => i.id);
    for (const id of alvo) this.pedirRoteiro(id);
    return alvo.length;
  }
  modificar(id, t) {
    const pedido = texto(t, 'Escreva o que você quer mudar.');
    const i = this.aberta(id);
    if (i.trabalho === 'modificar') throw new Recusa('A sala já está refazendo esta ideia. Espere terminar.');
    const nova = this.banco.mudarIdeia(id, { trabalho: 'modificar', pedido, erro: null });
    this.parar('ideia:' + id); // a script of the old version is no longer wanted
    const deNovo = i.erro?.trabalho === 'modificar' && i.pedido === pedido; // "Tentar de novo": the room already wrote this down
    if (!deNovo) try { registrarAprendizado(this.cerebroDir, i.pastaId === null ? 'roteiro' : 'pesquisa', pedido); } catch (e) { console.error('aprendizado:', e.message); }
    this.acordar();
    return nova;
  }
  recusar(id) {
    this.aberta(id);
    const nova = this.banco.mudarIdeia(id, { status: 'recusada', trabalho: null, erro: null, vista: true });
    this.parar('ideia:' + id);
    return nova;
  }
  recuperar(id) {
    const i = this.banco.ideia(id);
    if (!i) throw new Recusa('Essa ideia não existe mais.', 404);
    return i.status === 'recusada' ? this.banco.mudarIdeia(id, { status: 'nova' }) : i;
  }
  // Creates the video or the carousel. Twice (double click, or the Oficina closed right in the middle) gives the same one, for each kind.
  // `data`: the day it was asked for, on the calendar.
  aprovar(id, { tipo = 'video', objetivo, chamada, visual, dataPlanejada: data = null } = {}) {
    if (!['video', 'carrossel'].includes(tipo)) throw new Recusa('Escolha entre vídeo ou carrossel.', 400);
    let dataPlanejada; try { dataPlanejada = lerData(data); } catch (e) { throw new Recusa(e.message, 400); }
    const carrossel = tipo === 'carrossel';
    const i = this.banco.ideia(id);
    if (!i) throw new Recusa('Essa ideia não existe mais.', 404);
    const pronta = this.store.listar().find(f => f.ideiaId === id && ehCarrossel(f) === carrossel);
    const marcar = fichaId => this.banco.mudarIdeia(id, { status: 'aprovada', destinos: { ...i.destinos, [tipo]: fichaId }, vista: true, ...(carrossel ? {} : { trabalho: null, erro: null }) });
    if (pronta) {
      if (i.destinos[tipo] !== pronta.id || i.status !== 'aprovada') marcar(pronta.id);
      const semDia = dataPlanejada && !pronta.dataPlanejada && pronta.etapa !== 'agendado' && !podeMudarData(pronta); // a scheduled one has its own
      return semDia ? this.store.salvar(aplicar(pronta, { tipo: 'mudou-data', em: dataPlanejada })) : pronta;
    }
    if (i.status === 'recusada') throw new Recusa('Essa ideia está em Recusadas. Recupere ela primeiro.');
    if (i.trabalho === 'modificar') throw new Recusa('A sala ainda está refazendo esta ideia. Espere terminar.');
    if (carrossel) {
      let pedido; try { pedido = { ...lerObjetivoEChamada({ objetivo, chamada }), visual: lerVisual(visual) }; } catch (e) { throw new Recusa(e.message, 400); }
      const ficha = this.fazerCarrossel({ ...pedido, de: 'ideia', texto: ideiaEmTexto(i), tema: i.titulo, ideiaId: id, referencia: referenciaDaIdeia(i), pular: this.pular, dataPlanejada });
      marcar(ficha.id); this.aoCriarFicha(ficha); return ficha; // a video script still being written goes on: the idea may become a video later
    }
    const videoId = this.store.novoIdDeTexto(i.titulo), pasta = this.store.pasta(videoId);
    fs.mkdirSync(pasta, { recursive: true });
    const ficha = fichaDaIdeia({ id: videoId, ideia: i, pular: this.pular, dataPlanejada });
    if (ficha.roteiro) guardarRoteiro(pasta, ficha.roteiro);
    this.store.salvar(ficha);
    marcar(videoId);
    this.parar('ideia:' + id); // the video writes its own scripts from here
    this.aoCriarFicha(ficha);
    return ficha;
  }
  tirarModelo(id) {
    const pedidos = this.banco.ler().pedidos.filter(p => p.modeloId === id).map(p => p.id);
    this.banco.tirarModelo(id);
    for (const p of pedidos) this.parar('pedido:' + p);
  }
  // The boss's suggestion. Never an error: without the AI the default folders come, with a notice.
  async sugerirPastas() {
    const { texto: perfil } = lerCerebro(this.cerebroDir);
    if (!perfil?.trim()) throw new Recusa('Responda as perguntas do chefe primeiro.');
    const chave = 'pastas';
    if (this.rodando.has(chave)) return this.rodando.get(chave).p;
    const ctrl = new AbortController();
    const p = (async () => {
      try { return { pastas: await this.runners.pastas({ perfil, pastaTrabalho: this.pastaTrabalho(), config: this.config, signal: AbortSignal.any([ctrl.signal, AbortSignal.timeout(this.tempoPastasMs)]) }), aviso: null }; }
      catch (e) {
        if (ctrl.signal.aborted) throw new Recusa('A Oficina está fechando.', 503);
        console.error('pastas:', e.message);
        return { pastas: PASTAS_PADRAO, aviso: 'O chefe não conseguiu pensar nas pastas agora. Deixei três pra você começar: mude como quiser.' };
      }
    })().finally(() => this.rodando.delete(chave));
    this.rodando.set(chave, { p, ctrl });
    return p;
  }

  // ---- the work ----
  pastaTrabalho() { fs.mkdirSync(this.banco.dir, { recursive: true }); return this.banco.dir; }
  parar(chave) { this.rodando.get(chave)?.ctrl.abort(new Error('Pedido cancelado.')); }
  retomar() { try { this.acordar(); } catch (e) { console.error('ideias:', e.message); } } // a bank that cannot be read now must not stop the Oficina from opening
  acordar() {
    if (this.parado) return;
    const { pedidos, ideias } = this.banco.ler();
    for (const p of pedidos) if (p.estado === 'fila') this.comecar('pedido:' + p.id, p.tipo === 'ideias' ? 'pesquisa' : 'roteiro', s => this.atender(p.id, s));
    for (const i of ideias) if (i.trabalho) this.comecar('ideia:' + i.id, i.trabalho === 'modificar' && i.pastaId !== null ? 'pesquisa' : 'roteiro', s => this.trabalharNaIdeia(i.id, s));
  }
  comecar(chave, sala, fn) {
    if (this.rodando.has(chave)) return;
    const ctrl = new AbortController();
    const p = this.limites[sala].run(async () => { this.ativos.add(chave); this.giro++; await fn(ctrl.signal); }, ctrl.signal)
      .then(() => true, e => { if (ctrl.signal.aborted) return true; console.error('ideias:', e.message); return false; }) // false: it could not even record the failure
      .then(ok => { this.rodando.delete(chave); this.ativos.delete(chave); this.giro++; if (ok) this.acordar(); });
    this.rodando.set(chave, { p, ctrl });
  }
  // Common to every prompt of the Pesquisa.
  contexto(signal, { menos = null } = {}) {
    const ler = nome => lerArquivo(path.join(this.cerebroDir, nome));
    return { perfil: ler('perfil.md'), estrategia: textoDaEstrategia(this.cerebroDir), pastaTrabalho: this.pastaTrabalho(), config: this.config, cerebroDir: this.cerebroDir, signal, oQueFuncionou: lerOQueFuncionou(this.cerebroDir), aprendizados: lerAprendizados(this.cerebroDir, 'pesquisa', 15, { menos }) };
  }
  titulos(filtro) { return this.banco.ler().ideias.filter(filtro).slice(-MAX_TITULOS).map(i => i.titulo); }
  jaTem() { return [...new Set([...this.titulos(i => i.status !== 'recusada'), ...this.store.listar().slice(0, MAX_TITULOS).map(tituloDe).filter(Boolean)])]; } // only so that nothing is repeated: the start says which one it is

  async atender(id, signal) {
    const p = this.banco.pedido(id);
    if (p?.estado !== 'fila') return;
    try {
      if (p.tipo === 'ideias') {
        const pastas = this.banco.pastas(), refs = lerCerebro(this.cerebroDir).perfil?.referencias;
        const r = await this.runners.ideias({ ...this.contexto(signal), texto: p.texto, pastas, pasta: pastas.find(x => x.id === p.pastaId) || null,
          pessoas: (Array.isArray(refs) ? refs : refs?.pessoas) || [], recusadas: this.titulos(i => i.status === 'recusada' && i.pastaId !== null), existentes: this.jaTem() });
        if (!signal.aborted) this.banco.entregar(id, r.ideias, { aviso: r.aviso });
      } else {
        const modelo = this.banco.modelos().find(m => m.id === p.modeloId);
        if (!modelo) return this.banco.tirarPedido(id);
        const roteiros = await this.runners.estilo({ ...this.contexto(signal), modelo, texto: p.texto, existentes: [...new Set([...this.jaTem(), ...this.titulos(i => i.pastaId === null)])] });
        if (!signal.aborted) this.banco.entregar(id, roteiros.map(r => ({ origem: 'estilo', modeloId: modelo.id, titulo: r.titulo, abertura: r.gancho, roteiro: r })));
      }
    } catch (e) {
      if (signal.aborted) return;
      this.banco.mudarPedido(id, { estado: 'erro', erro: mensagemAmigavel(e) });
    }
  }
  async trabalharNaIdeia(id, signal) {
    const i = this.banco.ideia(id);
    if (!i?.trabalho) return;
    try {
      let campos;
      if (i.trabalho === 'modificar' && i.pastaId !== null) {
        const ctx = this.contexto(signal, { menos: i.pedido }); // today's request goes on its own, not among the ones of other videos
        campos = { ...await this.runners.modificar({ ...ctx, ideia: i, texto: i.pedido }), roteiro: null, roteiros: [] };
      }
      else if (i.trabalho === 'angulos') campos = { roteiros: await this.runners.angulos({ ...this.contexto(signal), tema: i.titulo, referencia: referenciaDaIdeia(i), modelos: this.banco.modelos(), ja: roteirosDe(i) }) };
      else {
        const refazer = i.trabalho === 'modificar';
        const r = await this.runners.escrever({ ...this.contexto(signal), tema: i.titulo, abertura: refazer ? null : i.abertura, referencia: referenciaDaIdeia(i), modelos: this.banco.modelos(),
          revisao: refazer ? i.pedido : null, anterior: refazer ? i.roteiro : null });
        campos = i.pastaId === null ? { roteiro: r, titulo: r.titulo, abertura: r.gancho } : { roteiro: r };
      }
      if (!signal.aborted) this.banco.mudarIdeia(id, { ...campos, trabalho: null, pedido: null, erro: null, ...(i.trabalho === 'modificar' ? { vista: false } : {}) });
    } catch (e) {
      if (signal.aborted) return;
      this.banco.mudarIdeia(id, { trabalho: null, erro: { trabalho: i.trabalho, mensagem: mensagemAmigavel(e) } });
    }
  }
  // Closing: stops every job without marking an error (the bank still says what is missing).
  pararTudo(limite = 8000) {
    this.parado = true;
    const todos = [...this.rodando.values()];
    for (const { ctrl } of todos) ctrl.abort(new Error('A Oficina foi fechada.'));
    let relogio; const tempo = new Promise(r => { relogio = setTimeout(r, limite); relogio.unref?.(); });
    return Promise.race([Promise.allSettled(todos.map(t => t.p)), tempo]).then(() => clearTimeout(relogio));
  }
  async esperarOcioso() { while (this.rodando.size) await Promise.allSettled([...this.rodando.values()].map(t => t.p)); }
}
