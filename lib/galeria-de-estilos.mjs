// The gallery "Usar o estilo de um vídeo anterior": one card per style. Three kinds: a style the owner saved (`guardado:<id>`),
// a video already exported that nobody had to save (`video:<id>`) and the last choice made, while no finished video has it
// (`ultima`). Everything is read from the folders when the page asks; student folders are old and messy, so whatever cannot
// be read only takes its own card away.
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { SEQUENCIA, ehCarrossel } from './ficha.mjs';
import { aplicarEstilo, chaveDoEstilo, escolhasSemOVideo, estiloDoVideo, PLANO_DO_ESTILO, resolverRepetir, soEscolhas } from './estilos-de-edicao.mjs';
import { adaptar, aplicarMesmas, guardarUltimas, lerUltimas, resumoDaEscolha, NO_PAINEL, ULTIMAS } from './mesmas-escolhas.mjs';
import { Recusa, SO_LA } from './estilista.mjs';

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
// What a style leaves out of its key and the student still chose: with the badge, it has to be the one of the last choice.
const SO_DA_ULTIMA = ['broll', 'aplicarAjustesFixos', 'cortes', 'verificarFontes'];
const LINHAS_DA_ULTIMA = ['Caminho', 'B-roll', 'Ajustes fixos', 'Quantos cortes', 'Duração de cada corte', 'Verificar fontes', 'Exportação'];
const objeto = x => (x && typeof x === 'object' && !Array.isArray(x) ? x : {}), linhas = r => (Array.isArray(r) ? r.filter(Array.isArray) : []);
function comAUltima(escolhas, { limpas, chave }) {
  if (chaveDoEstilo(escolhas) !== chave) return escolhas; // the saved style changed after it was used
  const novas = linhas(limpas.resumo).filter(([k]) => LINHAS_DA_ULTIMA.includes(k)), ficam = linhas(escolhas.resumo).filter(([k]) => !LINHAS_DA_ULTIMA.includes(k) || (k === 'Exportação' && !novas.some(n => n[0] === k)));
  const suas = objeto(escolhas.respostas), dela = objeto(limpas.respostas), trocadas = SO_DA_ULTIMA.filter(k => k in suas || k in dela).map(k => [k, dela[k] ?? null]);
  return { ...escolhas, ...('padraoCompleto' in limpas ? { padraoCompleto: limpas.padraoCompleto } : {}), exportacao: limpas.exportacao || escolhas.exportacao, respostas: { ...suas, ...Object.fromEntries(trocadas) },
    resumo: [...novas.filter(([k]) => k === 'Caminho'), ...ficam, ...novas.filter(([k]) => k !== 'Caminho')] };
}
const nomeDoVideo = f => String(f.tema || f.id).replace(/\s+/g, ' ').trim();

export class Galeria {
  constructor({ store, banco, estilista, config, exportadoEm }) { Object.assign(this, { store, banco, estilista, config, exportadoEm }); this.videos = ''; }

  // Asked at every lap of the page. `ver` receives the videos that lap already read (with `exportadoEm`), so nothing here opens a folder.
  ver(videos) { this.videos = createHash('sha1').update(JSON.stringify(videos.filter(jaExportado).map(v => [v.id, v.exportadoEm ?? v.atualizadaEm, v.tema]))).digest('hex').slice(0, 12); }
  get rev() {
    // The folder of the looks changes its date when a file comes or goes, even by hand.
    const de = arq => tentar(() => { const s = fs.statSync(arq); return `${s.ino}.${s.mtimeMs}.${s.size}`; }, 0);
    return [this.estilista.rev, de(path.join(this.config.dados, ULTIMAS)), de(this.estilista.dirVisuais()), this.videos].join('-');
  }

  // ---- what there is ----
  // The last choice. "Repetir o último vídeo" counts as what it repeated. null: there is none, or it cannot be read.
  ultima() {
    return tentar(() => {
      const u = lerUltimas(this.config.dados); if (!u) return null;
      const escolhas = (u.escolhas.caminho === 'repetir-ultimo' && u.preferencias && resolverRepetir(u.escolhas, u.preferencias)) || u.escolhas;
      const { escolhas: limpas, avisos } = escolhasSemOVideo(escolhas), chave = chaveDoEstilo(limpas); if (!chave) return null;
      // `daPasta`: it used music or clips that only exist in the folder of its video.
      return { ...u, escolhas, limpas, daPasta: avisos.length > 0, resumo: resumoDaEscolha(escolhas), chave, estiloId: u.escolhas.estiloSalvo?.id || null };
    });
  }
  // The style of one exported video, or null when it kept no choices that can be used.
  doVideo(ficha) {
    const e = tentar(() => estiloDoVideo(this.store.pasta(ficha.id))), chave = e && chaveDoEstilo(e.escolhas);
    return chave ? { ...e, ...(ficha.brutoNoComputador && { doComputador: true }), ficha, chave, em: this.exportadoEm(ficha.id) } : null;
  }
  // `grupos`: key → videos with those choices, the newest first. A video whose style was saved goes with that style.
  ler() {
    const fichas = this.store.listar(); this.ver(fichas.map(f => ({ ...f, exportadoEm: jaExportado(f) ? this.exportadoEm(f.id) : null })));
    const guardados = this.banco.estilos().map(e => ({ ...e, chave: chaveDoEstilo(e.escolhas) })), grupos = new Map();
    const videos = fichas.filter(jaExportado).map(f => this.doVideo(f)).filter(Boolean).sort((a, b) => (b.em ?? b.ficha.atualizadaEm ?? 0) - (a.em ?? a.ficha.atualizadaEm ?? 0));
    for (const v of videos) { const chave = guardados.find(e => e.videoId === v.ficha.id)?.chave || v.chave; grupos.set(chave, [...(grupos.get(chave) || []), v]); }
    const ultima = this.ultima(), escondidos = new Set(this.banco.escondidos());
    return { guardados, grupos, ultima, escondidos, comSelo: this.comSelo({ guardados, grupos, ultima, escondidos }) };
  }
  // The id of the card that carries the badge: the saved style that was used, whoever has the same choices, or the last choice
  // on a card of its own. The music and the clips of a folder only go with the card of that same video.
  comSelo({ guardados, grupos, ultima, escondidos }) {
    if (!ultima) return null;
    const serve = videoId => !ultima.daPasta || videoId === ultima.videoId, iguais = guardados.filter(e => e.chave === ultima.chave);
    const guardado = guardados.find(e => e.id === ultima.estiloId) || iguais.find(e => serve(e.videoId)); if (guardado) return `guardado:${guardado.id}`;
    const video = !iguais.length && !escondidos.has(ultima.chave) && grupos.get(ultima.chave)?.[0].ficha.id;
    return video && serve(video) ? `video:${video}` : 'ultima';
  }

  // ---- the cards ----
  listar(videoId = null) {
    const contexto = videoId ? this.contexto(videoId) : null, { guardados, grupos, ultima, escondidos, comSelo } = this.ler(), cartoes = [];
    const vestir = (id, x) => (id === comSelo ? { ...x, escolhas: comAUltima(x.escolhas, ultima) } : x);
    for (const e of guardados) {
      const grupo = (e.chave && grupos.get(e.chave)) || [];
      cartoes.push({ em: Math.max(e.criadoEm || 0, grupo[0]?.em || 0), cartao: this.cartaoGuardado(vestir(`guardado:${e.id}`, e), grupo, contexto, `guardado:${e.id}` === comSelo) });
    }
    const guardadas = new Set(guardados.map(e => e.chave));
    for (const [chave, [v, ...outros]] of grupos) {
      if (guardadas.has(chave) || escondidos.has(chave)) continue;
      cartoes.push({ em: v.em ?? v.ficha.atualizadaEm ?? 0, cartao: this.cartaoDeVideo(vestir(`video:${v.ficha.id}`, v), 1 + outros.length, contexto, `video:${v.ficha.id}` === comSelo) });
    }
    if (comSelo === 'ultima') cartoes.push({ em: 0, cartao: this.cartaoDaUltima(ultima, contexto) });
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
    return { id: `video:${v.ficha.id}`, tipo: 'video', nome: nomeDoVideo(v.ficha), ultimo, usos, videoId: v.ficha.id, imagem: this.imagemDoVideo(v.ficha.id),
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
  // `daqui`: this video is edited on this server, and not on the student's computer.
  contexto(videoId) { return { ...lerJson(path.join(this.store.pasta(videoId), 'edit', 'painel-contexto.json')), daqui: !this.store.carregar(videoId)?.brutoNoComputador }; }

  // ---- why it does not fit ----
  // `contexto` null = no video is asking: only what is wrong with the style itself counts.
  motivo({ escolhas, orientacao, doComputador, videoId }, contexto, dono = { dono: DONO }) {
    if (this.estilista.visualExcluido(visualDe(escolhas)?.id)) return 'O visual deste estilo foi excluído.';
    if (!contexto) return null;
    if (contexto.daqui && this.estilista.deLa({ doComputador, videoId }) && !this.estilista.temVisual(visualDe(escolhas)?.id)) return SO_LA;
    return tentar(() => { const r = adaptar({ escolhas, orientacao }, contexto, null, dono); return r.ok ? null : r.motivo.replace(NO_PAINEL, ''); }, ILEGIVEL);
  }
  motivoDoGuardado(e, contexto) { return e.chave ? this.estilista.visualSumiu(e) || this.motivo(e, contexto) : `${ILEGIVEL} Exclua ele e guarde de novo.`; }

  // ---- using and hiding ----
  // A video of the group that carries the badge counts as the card: the page may still show the one that was the newest.
  temOSelo(cartaoId, chave, { comSelo, ultima }) { return cartaoId === comSelo || (chave === ultima?.chave && cartaoId.startsWith('video:') && !!comSelo?.startsWith('video:')); }
  // Reads the card once and returns what uses it on a video: in "usar em todos" the first use already rewrites the last choice.
  // `seguir(usado)` sends the video on; only then the use counts and becomes the last choice.
  preparar(cartaoId) {
    const [tipo, id] = this.partes(cartaoId), agora = this.ler(), sumiu = () => { throw new Recusa(SUMIU, 404); };
    // What the last choice brings to another card may also have been made for a video of the student's computer.
    const escolhasDe = (x, ficha) => { if (!this.temOSelo(cartaoId, x.chave, agora)) return x.escolhas; const u = agora.ultima, limpas = this.estilista.soAsEscolhas(u, ficha) ? soEscolhas(u.limpas) : u.limpas; return limpas ? comAUltima(x.escolhas, { ...u, limpas }) : x.escolhas; };
    let motivo, escrever;
    if (tipo === 'guardado') {
      const e = this.banco.estilo(id) || sumiu(); e.chave = chaveDoEstilo(e.escolhas);
      motivo = c => this.motivoDoGuardado(e, c);
      escrever = ficha => { this.estilista.usar(id, ficha, escolhasDe(e, ficha)); return { id, nome: e.nome }; };
    } else if (tipo === 'video') {
      const v = this.exportado(id) || sumiu(), tema = nomeDoVideo(v.ficha), estilo = { id: `video:${id}`, nome: `o de "${tema}"`, tema, orientacao: v.orientacao, regras: v.regras };
      motivo = c => this.motivo(v, c);
      escrever = ficha => { this.conferir(aplicarEstilo(this.store.pasta(ficha.id), ficha.bruto, { ...estilo, escolhas: escolhasDe(v, ficha) }, { plano: v.plano, deLa: this.estilista.soAsEscolhas(v, ficha) })); return { id: estilo.id, nome: estilo.nome }; };
    } else {
      const u = (tipo === 'ultima' && agora.ultima) || sumiu();
      motivo = c => this.motivo(u, c, {});
      // No id: only the choices go, there is no style to say it was used.
      escrever = ficha => {
        let ultimas = u; const pasta = this.store.pasta(ficha.id);
        if (this.estilista.soAsEscolhas(u, ficha)) { ultimas = { ...u, escolhas: soEscolhas(u.escolhas) }; if (!ultimas.escolhas) throw new Recusa(ILEGIVEL); fs.rmSync(path.join(pasta, 'edit', PLANO_DO_ESTILO), { force: true }); }
        this.conferir(aplicarMesmas(this.config.dados, pasta, ficha.bruto, { ultimas })); return { id: null, nome: u.resumo };
      };
    }
    return (ficha, seguir = () => {}) => {
      const nao = motivo(this.contexto(ficha.id)); if (nao) throw new Recusa(nao);
      const usado = escrever(ficha); seguir(usado);
      if (tipo === 'guardado') try { this.banco.usado(id); } catch (e) { console.error('estilos:', e.message); }
      try { guardarUltimas(this.config.dados, this.store.pasta(ficha.id)); } catch (e) { console.error('últimas escolhas:', e.message); }
      return usado;
    };
  }
  usar(cartaoId, ficha, seguir) { return this.preparar(cartaoId)(ficha, seguir); }
  // Takes an automatic card away: the style, not the video, so another video with the same choices does not bring it back.
  esconder(cartaoId) {
    const [tipo, id] = this.partes(cartaoId), agora = this.ler();
    if (tipo === 'guardado' && this.banco.estilo(id)) throw new Recusa('Esse estilo foi guardado por você. Pra tirar ele daqui, exclua o estilo.');
    const v = tipo === 'video' && this.exportado(id);
    if (!v && !(tipo === 'ultima' && agora.ultima)) throw new Recusa(SUMIU, 404);
    if (!v || this.temOSelo(cartaoId, v.chave, agora)) throw new Recusa('Esse é o último estilo que você usou, e ele fica sempre na galeria.');
    this.banco.esconder(v.chave);
  }
  partes(cartaoId) { const [, tipo, id] = /^(guardado|video|ultima)(?::(.+))?$/.exec(typeof cartaoId === 'string' ? cartaoId : '') || []; return [tipo, id]; }
  exportado(id) { const f = this.store.carregar(id); return f && jaExportado(f) ? this.doVideo(f) : null; }
  conferir(r) { if (!r.ok) throw new Recusa(r.motivo.replace(NO_PAINEL, '')); }
}
