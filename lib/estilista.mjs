// The worker of the editing styles. Saving one from a video is instant; studying a reference takes the Edição room
// (same queue as the videos: one job at a time), with the engine's command CRIAR_ESTILO. What is waiting lives in the bank,
// so a reopened Oficina goes on from there.
import fs from 'node:fs';
import path from 'node:path';
import { formatosInstalados } from '../motor/oficina-de-conteudo-motor/painel/catalogo.mjs';
import { ESTILOS_MAQUINA, FORMATOS } from '../motor/oficina-de-conteudo-motor/painel/dados.js';
import { rodarEdicao, COMANDOS } from './runner-edicao.mjs';
import { aplicarEstilo, atualizarVisuais, nomeDoVisual, chaveDoEstilo, escolhasDaReferencia, estiloDoVideo, formatoDe, limparCores, regrasDaIA } from './estilos-de-edicao.mjs';
import { baixarReferencia, conferirReferencia, lerLink } from './baixar-referencia.mjs';
import { comeco } from './comeco.mjs';
import { lerUltimas } from './mesmas-escolhas.mjs';
import { mensagemAmigavel } from './mensagens-erro.mjs';
import { tirarMiniatura } from './video.mjs';
import { gravarInteiro } from './gravar.mjs';
import { esperandoVez, marcaDaVez } from './vez-dos-agentes.mjs';

export class Recusa extends Error { constructor(mensagem, status = 409) { super(mensagem); this.status = status; } }
// Studying a reference is work of the engine, on a video that would have to go to the student's computer first.
export const SEM_APRENDER = 'Com a edição no seu computador, ainda não dá pra criar um estilo a partir de um link ou de um arquivo. Guarde o estilo de um vídeo seu que já ficou pronto.';
export const SO_LA = 'O visual deste estilo só existe no seu computador.';
const SEM_ESTILO = 'A Edição terminou sem escrever o estilo. Tente de novo.';
const quando = arq => { try { return Math.round(fs.statSync(arq).mtimeMs); } catch { return null; } }; // also the ?v= of the picture
const umaLinha = v => String(v ?? '').replace(/\s+/g, ' ').trim(), curto = (v, max) => umaLinha(v).slice(0, max); // `curto`: only for what the AI writes
const ler = arq => { try { return fs.readFileSync(arq, 'utf8').replace(/^﻿/, ''); } catch { return null; } };
// The panel and the engine show a look by the title of its file: it has to be the name on the card.
const comTitulo = (md, nome) => (/^\s*#\s+.*$/m.test(md) ? md.replace(/^\s*#\s+.*$/m, `# ${nome}`) : `# ${nome}\n\n${md}`);

// The look a style wears (a video edited "do zero" keeps it among the answers).
const visualDe = e => e.estiloVisual?.id || e.escolhas?.estiloVisual?.id || e.escolhas?.respostas?.estiloVisual?.id || null;

// Copy, then delete: the look never exists in neither place (the two folders may be on different disks).
function levar(de, para) { fs.mkdirSync(path.dirname(para), { recursive: true }); fs.copyFileSync(de, para); fs.rmSync(de, { force: true }); }

export class Estilista {
  constructor({ banco, store, config, limite, runners = {} }) {
    Object.assign(this, { banco, store, config, limite });
    this.runners = { edicao: runners.edicao || rodarEdicao, baixar: runners.baixar || baixarReferencia, conferir: runners.conferir || conferirReferencia, miniatura: runners.miniatura || tirarMiniatura };
    this.rodando = new Map(); // pedidoId → { p, ctrl }
    this.passo = new Map();   // pedidoId → what it is doing now (missing = in the queue)
    this.parado = false; this.giro = 0;
    this.abertura = Math.random().toString(36).slice(2, 8); // makes `rev` new after a restart
  }
  get rev() { return `${this.abertura}-${this.banco.rev}-${this.giro}${marcaDaVez(this.config, [...this.rodando.values()].map(r => r.ctrl.signal))}`; }
  passoDe(id) { return (!esperandoVez(this.config, this.rodando.get(id)?.ctrl.signal) && this.passo.get(id)) || null; }
  estado() {
    const { estilos, pedidos } = this.banco.ler();
    // The page does not need the choices and the folders: only what it draws.
    return { rev: this.rev, pedidos: pedidos.map(p => ({ id: p.id, link: p.link, nome: p.nome, estado: p.estado, erro: p.erro, passo: this.passoDe(p.id) })),
      estilos: estilos.map(({ escolhas, ...e }) => ({ ...e, escolhas: escolhas?.resumo || [], imagem: quando(path.join(this.banco.pasta(e.id), 'miniatura.jpg')) })) };
  }
  resumo() { const { estilos, pedidos } = this.banco.ler(); return { total: estilos.length, trabalho: pedidos.some(p => p.estado === 'fila'), comErro: pedidos.filter(p => p.estado === 'erro').length }; }

  // ---- the looks in the engine's folder ----
  dirVisuais() { return path.join(this.config.maquinaDir, 'estilos-visuais'); }
  arqVisual(id) { return path.join(this.dirVisuais(), `${id}.md`); }
  visuais() { return this.banco.ler().estilos.filter(e => e.origem === 'referencia').map(e => ({ id: e.id, nome: e.nome, resumo: e.resumo, ...(e.cores ? { cores: e.cores } : {}) })); }
  // A deleted look keeps a copy here: a video made with it can still be saved as a style, and the look comes back.
  arqExcluido(id) { return path.join(this.config.dados, 'estilos', 'visuais-excluidos', `${id}.md`); }
  visualExcluido(id) { return !!id && !fs.existsSync(this.arqVisual(id)) && fs.existsSync(this.arqExcluido(id)); }
  // The file of a look that only exists because of this style is gone: the reason, or null.
  visualSumiu(e) { return (e.origem === 'referencia' || e.visualHerdado) && !fs.existsSync(this.arqVisual(visualDe(e) || e.id)) ? 'O arquivo desse estilo sumiu do computador. Exclua ele e crie de novo com o link do vídeo.' : null; }
  // Whether a style came from a video edited on the student's computer: by its mark or, saved before there was one, by its video. And whether that matters for `ficha`:
  // going back to a computer, everything goes; on a video edited here, only the choices (lib/estilos-de-edicao.mjs, soEscolhas).
  deLa(e) { return !!(e.doComputador || (e.videoId && this.store.carregar(e.videoId)?.brutoNoComputador)); }
  soAsEscolhas(e, ficha) { return !ficha.brutoNoComputador && this.deLa(e); }
  temVisual(id) { return !id || !!nomeDoVisual(id) || (this.banco.idValido(id) && fs.existsSync(this.arqVisual(id))); }
  // With the editing on the student's computer, the looks of the Máquina that is there are not here to be found: only the deleted ones leave.
  prepararPainel(pastaVideo) { return atualizarVisuais(pastaVideo, this.visuais(), id => (this.config.edicaoNoComputador ? !this.visualExcluido(id) : fs.existsSync(this.arqVisual(id)))); }

  // ---- what the student asks for ----
  // The same video saved twice updates its style instead of making a copy (the name and the rules the owner wrote stay).
  async salvarDoVideo(videoId, nome) {
    const ficha = this.store.carregar(videoId);
    if (!ficha) throw new Recusa('Vídeo não encontrado.', 404);
    const pastaVideo = this.store.pasta(videoId), { plano, ...dados } = estiloDoVideo(pastaVideo), antigo = this.banco.doVideo(videoId);
    const id = antigo?.id || this.banco.novoId(umaLinha(nome) || ficha.tema || 'meu estilo', x => fs.existsSync(this.arqVisual(x)));
    const pasta = this.banco.pasta(id), volta = this.visualExcluido(visualDe(dados));
    if (volta) levar(this.arqExcluido(visualDe(dados)), this.arqVisual(visualDe(dados)));
    fs.mkdirSync(pasta, { recursive: true });
    if (plano) gravarInteiro(path.join(pasta, 'plano.md'), plano); else fs.rmSync(path.join(pasta, 'plano.md'), { force: true });
    const estilo = this.banco.guardar({ ...dados, ...(volta ? { visualHerdado: true } : {}), ...(ficha.brutoNoComputador && { doComputador: true }), id, origem: 'video', videoId, link: null,
      nome: this.banco.nomeLivre(umaLinha(nome) || antigo?.nome || dados.resumo, id), regras: antigo?.regras || dados.regras });
    this.banco.mostrar(chaveDoEstilo(dados.escolhas));
    const mp4 = path.join(pastaVideo, 'edit', 'final.mp4');
    if (fs.existsSync(mp4)) try { await this.runners.miniatura(mp4, path.join(pasta, 'miniatura.jpg')); this.giro++; } catch (e) { console.error('imagem do estilo:', e.message); }
    return estilo;
  }
  aprenderDoLink({ link, nome }) {
    if (this.config.edicaoNoComputador) throw new Recusa(SEM_APRENDER);
    let limpo; try { limpo = lerLink(link); } catch (e) { throw new Recusa(e.message, 400); }
    const igual = this.banco.ler().pedidos.find(p => p.link === limpo && p.estado === 'fila'); // double click
    const p = igual ? structuredClone(igual) : this.banco.criarPedido({ link: limpo, nome });
    this.acordar();
    return p;
  }
  // `arquivo`: the upload that just arrived; it moves into the request's folder.
  aprenderDoArquivo({ arquivo, extensao, nome }) {
    const p = this.banco.criarPedido({ arquivo: `referencia${extensao}`, nome });
    try { fs.mkdirSync(this.banco.pastaDoPedido(p.id), { recursive: true }); fs.renameSync(arquivo, path.join(this.banco.pastaDoPedido(p.id), p.arquivo)); }
    catch (e) { this.banco.tirarPedido(p.id); throw e; }
    this.acordar();
    return p;
  }
  tentar(id) {
    if (this.config.edicaoNoComputador) throw new Recusa(SEM_APRENDER);
    if (this.banco.pedido(id)?.estado !== 'erro') throw new Recusa('Esse pedido não está mais aqui.', 404);
    const p = this.banco.mudarPedido(id, { estado: 'fila', erro: null });
    this.acordar();
    return p;
  }
  async dispensar(id) {
    const r = this.rodando.get(id);
    r?.ctrl.abort(new Error('Pedido cancelado.')); await r?.p; // the engine leaves the folder before it is deleted
    if (this.banco.pedido(id)) this.banco.tirarPedido(id);
  }
  modificar(id, campos) {
    const e = this.banco.modificar(id, campos), arq = this.arqVisual(id), md = e.origem === 'referencia' ? ler(arq) : null;
    if (md) gravarInteiro(arq, comTitulo(md, e.nome));
    if (e.origem === 'referencia' && e.escolhas?.estiloVisual) return this.banco.guardar({ id, escolhas: { ...e.escolhas, estiloVisual: { id, nome: e.nome }, resumo: e.escolhas.resumo.map(([k, v]) => [k, k === 'Estilo visual' ? e.nome : v]) } });
    return e;
  }
  // The videos already edited keep how they look; one that is being edited with it right now would lose the file halfway.
  excluir(id) {
    const e = this.banco.estilo(id);
    if (!e) throw new Recusa('Esse estilo não existe mais.', 404);
    // Chosen on the panel, a look is only in the choices of the video.
    // The look whose file goes away with this style (one of the Máquina's own never does).
    const visual = e.origem === 'referencia' ? id : e.visualHerdado ? visualDe(e) : null;
    const vestido = f => { try { return !!visual && visualDe({ escolhas: JSON.parse(ler(path.join(this.store.pasta(f.id), 'edit', 'escolhas.json'))) }) === visual; } catch { return false; } };
    const usando = this.store.listar().find(f => ['editando', 'aprovacao-video', 'exportando'].includes(f.etapa) && (f.estiloUsado?.id === id || vestido(f)));
    if (usando) throw new Recusa(`O vídeo "${comeco(usando.tema) || usando.id}" está sendo editado com esse estilo. Exclua quando ele terminar.`);
    this.banco.tirar(id, chaveDoEstilo(e.escolhas));
    // The look of a reference may also dress a style saved from a video: the file only goes away with the last one that uses it.
    if (!visual) return;
    const herdeiros = this.banco.estilos().filter(x => visualDe(x) === visual), arq = this.arqVisual(visual);
    if (!herdeiros.length) { if (fs.existsSync(arq)) levar(arq, this.arqExcluido(visual)); }
    else for (const x of herdeiros) if (x.id !== visual) this.banco.guardar({ id: x.id, visualHerdado: true });
  }
  // Writes the choices of the video; the server sends the "escolhas-prontas" event. `escolhas`: in place of the ones the style keeps.
  usar(estiloId, ficha, escolhas = null) {
    const e = this.banco.estilo(estiloId);
    if (!e) throw new Recusa('Esse estilo não existe mais.', 404);
    const sumiu = this.visualSumiu(e); if (sumiu) throw new Recusa(sumiu);
    const deLa = this.soAsEscolhas(e, ficha); if (deLa && !this.temVisual(visualDe(e))) throw new Recusa(SO_LA);
    const r = aplicarEstilo(this.store.pasta(ficha.id), ficha.bruto, escolhas ? { ...e, escolhas } : e, { deLa, plano: e.origem === 'video' ? ler(path.join(this.banco.pasta(e.id), 'plano.md')) : null });
    if (!r.ok) throw new Recusa(r.motivo);
    return e;
  }

  // ---- the work ----
  retomar() { try { this.acordar(); } catch (e) { console.error('estilos:', e.message); } }
  acordar() {
    if (this.parado) return;
    for (const p of this.banco.ler().pedidos) {
      if (p.estado !== 'fila' || this.rodando.has(p.id)) continue;
      const ctrl = new AbortController();
      const trabalho = this.limite.run(() => this.estudar(p.id, ctrl.signal), ctrl.signal)
        .catch(e => { if (!ctrl.signal.aborted) console.error('estilos:', e.message); })
        .then(() => { this.rodando.delete(p.id); this.passo.delete(p.id); this.giro++; });
      this.rodando.set(p.id, { p: trabalho, ctrl });
    }
  }
  dizer(id, texto) { this.passo.set(id, texto); this.giro++; }
  async estudar(id, signal) {
    const p = this.banco.pedido(id);
    if (p?.estado !== 'fila') return;
    const pasta = this.banco.pastaDoPedido(id);
    try {
      fs.mkdirSync(pasta, { recursive: true });
      const achado = () => fs.readdirSync(pasta).find(n => /^referencia\.[a-z0-9]+$/i.test(n));
      if (!achado()) {
        if (!p.link) throw new Error('O arquivo desse vídeo não está mais aqui. Dispense este pedido e envie de novo.');
        this.dizer(id, 'Baixando o vídeo');
        await this.runners.baixar({ link: p.link, pasta, config: this.config, signal });
      }
      const video = achado(), mp4 = path.join(pasta, video);
      const medidas = await this.runners.conferir(mp4, { signal });
      this.dizer(id, 'Estudando a edição');
      let ids = []; try { ids = formatosInstalados(this.config.skillsDir); } catch (e) { console.error('formatos:', e.message); }
      const instalados = ids.map(formatoDe).filter(f => f && f.id !== 'cortes-de-video-longo');
      if (!instalados.length) throw new Error('Nenhum formato de edição está instalado. Instale a Máquina de Edição com IA Básico e tente de novo.');
      const edit = nome => path.join(pasta, 'edit', nome);
      fs.rmSync(path.join(pasta, 'edit'), { recursive: true, force: true }); fs.mkdirSync(path.join(pasta, 'edit'), { recursive: true });
      gravarInteiro(edit('pedido-de-estilo.json'), JSON.stringify({ video, nome: p.nome || null, orientacao: medidas.vertical ? 'vertical' : 'horizontal', duracao: Math.round(medidas.duracao),
        formatos: instalados.map(f => ({ id: f.id, nome: f.nome, descricao: f.desc, orientacao: f.orient === 'h' ? 'horizontal' : 'vertical' })) }, null, 2));
      await this.runners.edicao({ pastaVideo: pasta, ficha: { id }, comando: COMANDOS.estilo, config: this.config, signal });
      signal.throwIfAborted();
      await this.receber(p, pasta, mp4, instalados, medidas, signal);
    } catch (e) {
      if (signal.aborted) return;
      this.banco.mudarPedido(id, { estado: 'erro', erro: mensagemAmigavel(e) });
    }
  }
  // What the engine wrote is checked before it becomes a style: the look (estilo.md) and the summary (estilo.json).
  async receber(p, pasta, mp4, instalados, medidas, signal) {
    const md = ler(path.join(pasta, 'edit', 'estilo.md')); let j = null; try { j = JSON.parse(ler(path.join(pasta, 'edit', 'estilo.json'))); } catch {}
    if (!md || md.trim().length < 200 || !/##\s*Pap[eé]is/i.test(md) || !j) throw new Error(SEM_ESTILO);
    const orient = medidas.vertical ? 'v' : 'h', formato = instalados.find(f => f.id === j.formato) || instalados.find(f => f.orient === orient) || instalados[0];
    const nome = this.banco.nomeLivre(p.nome || curto(j.nome, 60) || 'Estilo de referência');
    const id = this.banco.novoId(nome, x => fs.existsSync(this.arqVisual(x)) || fs.existsSync(this.arqExcluido(x)) || Object.hasOwn(ESTILOS_MAQUINA, x)), visual = { id, nome };
    const destino = this.banco.pasta(id);
    fs.mkdirSync(destino, { recursive: true });
    try { await this.runners.miniatura(mp4, path.join(destino, 'miniatura.jpg'), { signal }); } catch (e) { signal.throwIfAborted(); console.error('imagem do estilo:', e.message); }
    fs.mkdirSync(this.dirVisuais(), { recursive: true });
    gravarInteiro(this.arqVisual(id), comTitulo(md, nome));
    const regras = regrasDaIA(j.regras);
    this.banco.entregar(p.id, { id, nome, origem: 'referencia', videoId: null, link: p.link, resumo: curto(j.resumo, 300) || formato.desc, regras, avisos: [], formato: { id: formato.id, nome: formato.nome }, estiloVisual: visual,
      cores: limparCores(j.cores), orientacao: formato.orient === 'h' ? 'horizontal' : 'vertical', escolhas: escolhasDaReferencia({ formato, visual }, lerUltimas(this.config.dados)?.escolhas?.exportacao) });
    // The reference itself is not kept: it is someone else's video. The link stays on the card.
    try { fs.rmSync(pasta, { recursive: true, force: true }); } catch (e) { console.error('limpeza:', e.message); }
  }
  pararTudo(limite = 8000) {
    this.parado = true;
    const todos = [...this.rodando.values()];
    for (const { ctrl } of todos) ctrl.abort(new Error('A Oficina foi fechada.'));
    let relogio; const tempo = new Promise(r => { relogio = setTimeout(r, limite); relogio.unref?.(); });
    return Promise.race([Promise.allSettled(todos.map(t => t.p)), tempo]).then(() => clearTimeout(relogio));
  }
  async esperarOcioso() { while (this.rodando.size) await Promise.allSettled([...this.rodando.values()].map(t => t.p)); }
}
