// The gallery "Usar o estilo de um vídeo anterior": one card per style. Three kinds: a style the owner saved (`guardado:<id>`),
// a video already exported that nobody had to save (`video:<id>`) and the last choice made, while no finished video has it
// (`ultima`). Everything is read from the folders when the page asks; student folders are old and messy, so whatever cannot
// be read only takes its own card away.
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { SEQUENCIA, ehCarrossel } from './ficha.mjs';
import { aplicarEstilo, chaveDoEstilo, escolhasSemOVideo, estiloDoVideo, resolverRepetir } from './estilos-de-edicao.mjs';
import { adaptar, aplicarMesmas, guardarUltimas, lerUltimas, resumoDaEscolha, NO_PAINEL, ULTIMAS } from './mesmas-escolhas.mjs';
import { Recusa } from './estilista.mjs';

export { chaveDoEstilo };
const ILEGIVEL = 'Não consegui ler este estilo.';
const SUMIU = 'Esse estilo não está mais na galeria. Escolha outro.';
const DONO = 'deste estilo';
const tentar = (fn, senao = null) => { try { return fn(); } catch { return senao; } };
const quando = arq => tentar(() => Math.round(fs.statSync(arq).mtimeMs));
const lerJson = arq => tentar(() => JSON.parse(fs.readFileSync(arq, 'utf8').replace(/^﻿/, '')));
const par = x => (x && typeof x.id === 'string' ? { id: x.id, nome: String(x.nome || x.id) } : null);
// By the step, not by the file: the student may have deleted the MP4, and one being written is not ready yet.
const jaExportado = f => !ehCarrossel(f) && SEQUENCIA.indexOf(f.etapa) > SEQUENCIA.indexOf('exportando');
const visualDe = e => (e?.caminho === 'do-zero' ? e.respostas?.estiloVisual : e?.estiloVisual);
const nomeDoVideo = f => String(f.tema || f.id).replace(/\s+/g, ' ').trim();

export class Galeria {
  constructor({ store, banco, estilista, config, exportadoEm }) { Object.assign(this, { store, banco, estilista, config, exportadoEm }); this.videos = ''; }

  // Asked at every lap of the page. `ver` receives the videos that lap already read (with `exportadoEm`), so nothing here opens a folder.
  ver(videos) { this.videos = createHash('sha1').update(JSON.stringify(videos.filter(jaExportado).map(v => [v.id, v.exportadoEm ?? v.atualizadaEm, v.tema]))).digest('hex').slice(0, 12); }
  get rev() {
    const u = tentar(() => fs.statSync(path.join(this.config.dados, ULTIMAS)));
    return [this.estilista.rev, u ? `${u.ino}.${u.mtimeMs}.${u.size}` : 0, this.videos].join('-');
  }

  // ---- what there is ----
  // The last choice. "Repetir o último vídeo" counts as what it repeated. null: there is none, or it cannot be read.
  ultima() {
    return tentar(() => {
      const u = lerUltimas(this.config.dados); if (!u) return null;
      const escolhas = (u.escolhas.caminho === 'repetir-ultimo' && u.preferencias && resolverRepetir(u.escolhas, u.preferencias)) || u.escolhas;
      const chave = chaveDoEstilo(escolhasSemOVideo(escolhas).escolhas); if (!chave) return null;
      return { ...u, escolhas, resumo: resumoDaEscolha(escolhas), chave, estiloId: u.escolhas.estiloSalvo?.id || null };
    });
  }
  // The style of one exported video, or null when it kept no choices that can be used.
  doVideo(ficha) {
    const e = tentar(() => estiloDoVideo(this.store.pasta(ficha.id))), chave = e && chaveDoEstilo(e.escolhas);
    return chave ? { ...e, ficha, chave, em: this.exportadoEm(ficha.id) } : null;
  }
  // `grupos`: key → videos with those choices, the newest first. A video whose style was saved goes with that style.
  ler() {
    const fichas = this.store.listar(); this.ver(fichas.map(f => ({ ...f, exportadoEm: jaExportado(f) ? this.exportadoEm(f.id) : null })));
    const guardados = this.banco.estilos().map(e => ({ ...e, chave: chaveDoEstilo(e.escolhas) })), grupos = new Map();
    const videos = fichas.filter(jaExportado).map(f => this.doVideo(f)).filter(Boolean).sort((a, b) => (b.em ?? b.ficha.atualizadaEm ?? 0) - (a.em ?? a.ficha.atualizadaEm ?? 0));
    for (const v of videos) { const chave = guardados.find(e => e.videoId === v.ficha.id)?.chave || v.chave; grupos.set(chave, [...(grupos.get(chave) || []), v]); }
    const ultima = this.ultima(), escondidos = new Set(this.banco.escondidos());
    // The card that carries the badge: the saved style that was used, or whoever has the same choices.
    const doUltimo = ultima && (guardados.find(e => e.id === ultima.estiloId) || guardados.find(e => e.chave === ultima.chave));
    return { guardados, grupos, ultima, escondidos, doUltimo };
  }

  // ---- the cards ----
  listar(videoId = null) {
    const contexto = videoId ? this.contexto(videoId) : null, { guardados, grupos, ultima, escondidos, doUltimo } = this.ler(), cartoes = [];
    for (const e of guardados) {
      const grupo = (e.chave && grupos.get(e.chave)) || [];
      cartoes.push({ em: Math.max(e.criadoEm || 0, grupo[0]?.em || 0), cartao: this.cartaoGuardado(e, grupo, contexto, e === doUltimo) });
    }
    const guardadas = new Set(guardados.map(e => e.chave));
    for (const [chave, [v, ...outros]] of grupos) {
      if (guardadas.has(chave) || escondidos.has(chave)) continue;
      cartoes.push({ em: v.em ?? v.ficha.atualizadaEm ?? 0, cartao: this.cartaoDeVideo(v, 1 + outros.length, contexto, !doUltimo && chave === ultima?.chave) });
    }
    if (ultima && !cartoes.some(c => c.cartao.ultimo)) cartoes.push({ em: 0, cartao: this.cartaoDaUltima(ultima, contexto) });
    const peso = c => (c.cartao.motivo ? 2 : 0) + (c.cartao.ultimo ? 0 : 1);
    return cartoes.sort((a, b) => peso(a) - peso(b) || b.em - a.em).map(c => c.cartao);
  }
  cartaoGuardado(e, grupo, contexto, ultimo) {
    // The video that plays: the one it came from, or another with the same choices when that file is gone.
    const dele = e.videoId && this.store.carregar(e.videoId), toca = e.videoId && [dele && this.exportadoEm(dele.id) !== null && dele.id, grupo.find(v => v.em !== null)?.ficha.id, dele?.id].find(Boolean);
    const em = quando(path.join(this.banco.pasta(e.id), 'miniatura.jpg'));
    return { id: `guardado:${e.id}`, tipo: 'guardado', nome: String(e.nome || ''), ultimo, usos: Math.max(e.usos || 0, grupo.length), videoId: toca || null,
      imagem: em !== null ? `/api/estilos/${encodeURIComponent(e.id)}/miniatura.jpg?v=${em}` : toca ? this.imagemDoVideo(toca) : null,
      formato: par(e.formato), visual: par(e.estiloVisual || visualDe(e.escolhas)), cores: e.cores || null, regras: String(e.regras || ''), origem: e.origem, motivo: this.motivoDoGuardado(e, contexto) };
  }
  cartaoDeVideo(v, usos, contexto, ultimo) {
    return { id: `video:${v.ficha.id}`, tipo: 'video', nome: `o de "${nomeDoVideo(v.ficha)}"`, ultimo, usos, videoId: v.ficha.id, imagem: this.imagemDoVideo(v.ficha.id),
      formato: par(v.formato), visual: par(v.estiloVisual), cores: v.cores, regras: v.regras, origem: 'video', motivo: this.motivo(v, contexto) };
  }
  cartaoDaUltima(u, contexto) {
    return { id: 'ultima', tipo: 'ultima', nome: u.resumo, ultimo: true, usos: 0, videoId: null, imagem: null, formato: par(u.escolhas.formato), visual: par(visualDe(u.escolhas)), cores: null, regras: '', origem: null, motivo: this.motivo(u, contexto, {}) };
  }
  // The MP4 may be gone; the picture taken while it was there still shows how it looked.
  imagemDoVideo(id) {
    const em = this.exportadoEm(id) ?? quando(path.join(this.store.pasta(id), 'edit', 'miniatura.jpg'));
    return em === null ? null : `/api/videos/${encodeURIComponent(id)}/miniatura.jpg?v=${em}`;
  }
  contexto(videoId) { return lerJson(path.join(this.store.pasta(videoId), 'edit', 'painel-contexto.json')) || {}; }

  // ---- why it does not fit ----
  // `contexto` null = no video is asking: only what is wrong with the style itself counts.
  motivo({ escolhas, orientacao }, contexto, dono = { dono: DONO }) {
    if (this.estilista.visualExcluido(visualDe(escolhas)?.id)) return 'O visual deste estilo foi excluído.';
    if (!contexto) return null;
    return tentar(() => { const r = adaptar({ escolhas, orientacao }, contexto, null, dono); return r.ok ? null : r.motivo.replace(NO_PAINEL, ''); }, ILEGIVEL);
  }
  motivoDoGuardado(e, contexto) { return e.chave ? this.estilista.visualSumiu(e) || this.motivo(e, contexto) : `${ILEGIVEL} Exclua ele e guarde de novo.`; }

  // ---- using and hiding ----
  // Reads the card once and returns what uses it on a video: in "usar em todos" the first use already rewrites the last choice.
  preparar(cartaoId) {
    const [tipo, id] = this.partes(cartaoId), sumiu = () => { throw new Recusa(SUMIU, 404); };
    let motivo, escrever;
    if (tipo === 'guardado') {
      const e = this.banco.estilo(id) || sumiu(); e.chave = chaveDoEstilo(e.escolhas);
      motivo = c => this.motivoDoGuardado(e, c);
      escrever = ficha => { this.estilista.usar(id, ficha); try { this.banco.usado(id); } catch (x) { console.error('estilos:', x.message); } return { id, nome: e.nome }; };
    } else if (tipo === 'video') {
      const v = this.exportado(id) || sumiu(), tema = nomeDoVideo(v.ficha), estilo = { id: `video:${id}`, nome: `o de "${tema}"`, tema, escolhas: v.escolhas, orientacao: v.orientacao, regras: v.regras };
      motivo = c => this.motivo(v, c);
      escrever = ficha => { this.conferir(aplicarEstilo(this.store.pasta(ficha.id), ficha.bruto, estilo, { plano: v.plano })); return { id: estilo.id, nome: estilo.nome }; };
    } else {
      const u = (tipo === 'ultima' && this.ultima()) || sumiu();
      motivo = c => this.motivo(u, c, {});
      // No id: only the choices go, there is no style to say it was used.
      escrever = ficha => { this.conferir(aplicarMesmas(this.config.dados, this.store.pasta(ficha.id), ficha.bruto, { ultimas: u })); return { id: null, nome: u.resumo }; };
    }
    return ficha => {
      const nao = motivo(this.contexto(ficha.id)); if (nao) throw new Recusa(nao);
      const usado = escrever(ficha);
      try { guardarUltimas(this.config.dados, this.store.pasta(ficha.id)); } catch (e) { console.error('últimas escolhas:', e.message); }
      return usado;
    };
  }
  // Writes the choices of the video; the server sends the "escolhas-prontas" event.
  usar(cartaoId, ficha) { return this.preparar(cartaoId)(ficha); }
  // Takes an automatic card away: the style, not the video, so another video with the same choices does not bring it back.
  esconder(cartaoId) {
    const [tipo, id] = this.partes(cartaoId), ultima = this.ultima();
    if (tipo === 'guardado' && this.banco.estilo(id)) throw new Recusa('Esse estilo foi guardado por você. Pra tirar ele daqui, exclua o estilo.');
    const v = tipo === 'video' && this.exportado(id);
    if (!v && !(tipo === 'ultima' && ultima)) throw new Recusa(SUMIU, 404);
    if (!v || v.chave === ultima?.chave) throw new Recusa('Esse é o último estilo que você usou, e ele fica sempre na galeria.');
    this.banco.esconder(v.chave);
  }
  partes(cartaoId) { const [, tipo, id] = /^(guardado|video|ultima)(?::(.+))?$/.exec(typeof cartaoId === 'string' ? cartaoId : '') || []; return [tipo, id]; }
  exportado(id) { const f = this.store.carregar(id); return f && jaExportado(f) ? this.doVideo(f) : null; }
  conferir(r) { if (!r.ok) throw new Recusa(r.motivo.replace(NO_PAINEL, '')); }
}
