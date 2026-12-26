// An editing style: what makes a finished video look the way it does, kept to be used on the next ones.
// From one of the owner's videos: the choices of the panel plus the "[gosto]" adjustments of the review.
// From a reference: what the engine wrote (CRIAR_ESTILO). Applying either one = writing the edit/escolhas.json of the other
// video, as if its panel had just closed. `regras` go in "observacoes", which the engine treats as the owner's own requests.
import fs from 'node:fs';
import path from 'node:path';
import { FORMATOS, ZERO, BROLL, CORTES, ESTILOS_MAQUINA, EXPORTACAO } from '../motor/oficina-de-conteudo-motor/painel/dados.js';
import { adaptar, orientacaoDe, resumoDaEscolha, MUSICA_DA_PASTA, BROLL_DA_PASTA } from './mesmas-escolhas.mjs';
import { comeco } from './comeco.mjs';
import { gravarInteiro } from './gravar.mjs';

const MAX_REGRAS = 12, LIMITE_REGRAS = 2000; // of what the AI writes: the owner's rules have no limit
export const PLANO_DO_ESTILO = 'plano-do-estilo.md'; // inside edit/ of the video that receives the style
const HEX = /^#[0-9a-f]{6}$/i;
const lerTexto = arq => { try { return fs.readFileSync(arq, 'utf8').replace(/^﻿/, ''); } catch { return null; } };
const lerJson = arq => { try { return JSON.parse(lerTexto(arq)); } catch { return null; } };
const curto = (v, max) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);

export const formatoDe = id => FORMATOS.find(f => f.id === id) || null;
const rotulo = (lista, id) => { const o = lista.find(x => x.id === id); return o ? o.skill || o.rotulo : undefined; };

// One rule per line, without bullets.
export function limparRegras(texto) {
  return String(texto ?? '').split('\n').map(l => l.replace(/^\s*(?:[-*•]\s+)?/, '').replace(/\s+/g, ' ').trim()).filter(Boolean).join('\n');
}
export const regrasDaIA = lista => limparRegras((Array.isArray(lista) ? lista : []).map(r => curto(r, 200)).join('\n')).split('\n').slice(0, MAX_REGRAS).join('\n').slice(0, LIMITE_REGRAS).trim();
// Only hexadecimal colors reach the page; without the main one there is no palette to show.
export function limparCores(c) {
  const r = Object.fromEntries(['fundo', 'destaque', 'texto', 'card'].filter(k => HEX.test(c?.[k] || '')).map(k => [k, c[k].toUpperCase()]));
  return r.destaque ? r : null;
}
// "- **[gosto]** legenda 10% maior" → "legenda 10% maior". The "[deste vídeo]" ones stay out.
export function gostosDoPlano(plano) {
  const linhas = String(plano ?? '').split('\n').filter(l => /\[gosto\]/i.test(l) && !/\[deste v[ií]deo\]/i.test(l));
  return [...new Set(linhas.map(l => l.replace(/^\s*(?:[-*•]|\d+[.)])\s+/, '').replace(/\*{0,2}\[gosto\]\*{0,2}/i, '').replace(/^[\s:–—-]+/, '').replace(/\s+/g, ' ').trim()).filter(Boolean))].slice(0, MAX_REGRAS);
}

// "Repetir o último vídeo" only points at the saved preferences, which change with every video: the style keeps what they said that day.
export function resolverRepetir(escolhas, prefs) {
  const comum = { versao: escolhas.versao ?? 1, video: escolhas.video, audios: escolhas.audios || [], observacoes: escolhas.observacoes ?? null, imagensEnviadas: [], brollEnviados: [], exportacao: escolhas.exportacao };
  const cor = HEX.test(prefs?.corMarca || '') ? prefs.corMarca : null;
  const formato = formatoDe(prefs?.formato);
  const saida = ['Exportação', (escolhas.resumo || []).find(([k]) => k === 'Exportação')?.[1]];
  if (formato) {
    const id = prefs.estiloVisual || 'original', nome = (prefs.resumo || []).find(([k]) => k === 'Estilo visual')?.[1] || (id === 'original' ? 'Original do formato' : id);
    return { ...comum, caminho: 'formato-pronto', formato: { id: formato.id, nome: formato.nome }, estiloVisual: { id, nome },
      respostas: { musica: escolhas.respostas?.musica === 'Sem música' ? 'Sem música' : 'A do estilo', efeitos: 'Os do estilo', corDestaque: cor ? 'A cor da minha marca' : 'A do estilo', corMarca: cor, aplicarAjustesFixos: true, cortes: null, broll: formato.id === 'reels-com-broll' ? 'Buscar clipes na internet' : null },
      resumo: [['Formato', formato.nome], ['Estilo visual', nome], ...(saida[1] ? [saida] : [])] };
  }
  const z = prefs?.zero;
  if (!z || !rotulo(ZERO.nivel, z.nivel)) return null;
  const visual = ZERO.estilo.find(e => e.id === z.estilo);
  const respostas = { proporcao: rotulo(ZERO.proporcao, z.proporcao) || 'Vertical 9:16', nivel: rotulo(ZERO.nivel, z.nivel), legendas: rotulo(ZERO.legendas, z.legendas) || rotulo(ZERO.legendas, 'padrao'),
    estiloVisual: { id: z.estilo || 'claro', nome: visual?.rotulo || z.estilo || 'Claro tecnológico' }, marca: z.estilo === 'marca' || z.legendas === 'marca' ? { cor, fundo: null, fonte: null } : null,
    musica: rotulo(ZERO.musica, z.musica) || rotulo(ZERO.musica, 'eletronica'), efeitos: rotulo(ZERO.efeitos, z.efeitos) || 'Completos', verificarFontes: z.nivel === 'basico' ? null : rotulo(ZERO.verificar, z.verificar) || null };
  return { ...comum, caminho: 'do-zero', padraoCompleto: false, respostas,
    resumo: [['Proporção', respostas.proporcao], ['Nível', respostas.nivel], ['Legendas', respostas.legendas], ['Estilo visual', respostas.estiloVisual.nome], ['Música', respostas.musica], ...(saida[1] ? [saida] : [])] };
}

// The choices without what belonged to that video's folder: its own music and clips would not exist in the next one.
export function escolhasSemOVideo(escolhas) {
  const e = structuredClone(escolhas), avisos = [], r = e.respostas || {};
  const trocar = (chave, valor) => { r[chave] = valor; const linha = { musica: 'Música', broll: 'B-roll' }[chave]; e.resumo = (e.resumo || []).map(([k, v]) => [k, k === linha ? valor : v]); };
  if ((e.audios || []).some(a => a.uso === 'musica') || MUSICA_DA_PASTA.includes(r.musica)) {
    trocar('musica', e.caminho === 'do-zero' ? rotulo(ZERO.musica, 'eletronica') : 'A do estilo');
    avisos.push('A música era um arquivo daquele vídeo. Nos próximos entra a música do estilo.');
  }
  if (BROLL_DA_PASTA.includes(r.broll)) { trocar('broll', rotulo(BROLL, 'internet')); avisos.push('Os clipes de apoio eram daquele vídeo. Nos próximos a Edição busca na internet.'); }
  Object.assign(e, { audios: [], observacoes: null, imagensEnviadas: [], brollEnviados: [], respostas: r });
  e.resumo = (e.resumo || []).filter(([k]) => !['Vídeo', 'Imagens enviadas'].includes(k) && !/^Arquivo /.test(k));
  return { escolhas: e, avisos };
}

// ---- a style made on the student's computer, on a video that is edited here ----
// The engine of this server has a terminal, and what came from another computer is text of somebody else for it: names, rules, plan. So only the choices go, and each one is
// taken again from the lists of the panel; a color is a color, and the look is its id, that names a file of this server. null: these are not choices.
const DA_PAGINA = ['A do estilo', 'Os do estilo', 'A cor da minha marca'], conhecido = new Set([...Object.values(ZERO), ...Object.values(CORTES), BROLL].flat().flatMap(o => [o.rotulo, o.skill]).filter(Boolean).concat(DA_PAGINA));
const daLista = v => (conhecido.has(v) ? v : null), hex = v => (HEX.test(v || '') ? v : null);
export const nomeDoVisual = id => (id === 'original' ? 'Original do formato' : (Object.hasOwn(ESTILOS_MAQUINA, id) && ESTILOS_MAQUINA[id].nome) || ZERO.estilo.find(e => e.id === id)?.rotulo || null);
const RESPOSTAS = { musica: daLista, efeitos: daLista, corDestaque: daLista, broll: daLista, proporcao: daLista, nivel: daLista, legendas: daLista, verificarFontes: daLista, corMarca: hex, aplicarAjustesFixos: v => (typeof v === 'boolean' ? v : null),
  cortes: v => (v ? { quantidade: daLista(v.quantidade), duracao: daLista(v.duracao) } : null), estiloVisual: v => visualPeloId(v),
  // The name of the font is what she typed on the panel of this server: no list has it, so only what a name can have.
  marca: v => (v ? { cor: hex(v.cor), fundo: ['claro', 'escuro'].includes(v.fundo) ? v.fundo : null, fonte: /^[\p{L}\p{N} _-]{1,40}$/u.test(v.fonte || '') ? v.fonte : null } : null) };
const visualPeloId = v => (typeof v?.id === 'string' ? { id: v.id, nome: nomeDoVisual(v.id) || v.id } : null);
export function soEscolhas(e) {
  const formato = formatoDe(e?.formato?.id), r = e?.respostas || {}, x = e?.exportacao, lado = parseInt(x?.resolucao, 10), qualidade = EXPORTACAO.resolucao.find(o => o.id === String(lado));
  if (!['formato-pronto', 'do-zero', 'repetir-ultimo'].includes(e?.caminho) || (e.caminho === 'formato-pronto' && !formato)) return null;
  const respostas = Object.fromEntries(Object.keys(RESPOSTAS).filter(k => k in r).map(k => [k, RESPOSTAS[k](r[k])])), visual = visualPeloId(e.estiloVisual), doVisual = (visual || respostas.estiloVisual)?.nome;
  const naLinha = ([k, v]) => (k === 'Formato' ? formato?.nome : k === 'Estilo visual' ? doVisual : LINHAS.includes(k) ? daLista(v) : null);
  return { versao: 1, caminho: e.caminho, video: null, audios: [], ...(typeof e.padraoCompleto === 'boolean' && { padraoCompleto: e.padraoCompleto }), ...(formato && { formato: { id: formato.id, nome: formato.nome } }), ...(visual && { estiloVisual: visual }), respostas,
    resumo: [...(e.resumo || []).filter(Array.isArray).map(l => [l[0], naLinha(l)]).filter(([, v]) => v), ...(qualidade ? [['Exportação', `${qualidade.rotulo} ${lado}p, ${Number(x.fps) || 60} fps`]] : [])], observacoes: null, imagensEnviadas: [], brollEnviados: [],
    ...(qualidade && { exportacao: { resolucao: `${lado}p`, nome: qualidade.rotulo, largura: Number(x.largura) || lado, altura: Number(x.altura) || lado, fps: Number(x.fps) || 60 } }) };
}
const LINHAS = ['Música', 'B-roll', 'Cor de destaque', 'Efeitos sonoros', 'Efeitos', 'Proporção', 'Nível', 'Legendas', 'Verificar fontes', 'Quantos cortes', 'Duração de cada corte'];

// What makes two videos have the same style: a text to compare, '' when these are not choices anyone can use.
// The adjustments of the review, the proportion and the export stay out.
export function chaveDoEstilo(escolhas) {
  const e = escolhas, r = e?.respostas || {}, cor = v => (HEX.test(v || '') ? String(v).toUpperCase() : v || null);
  if (e?.caminho === 'repetir-ultimo') return 'repetir-ultimo';
  if (e?.caminho === 'formato-pronto' && typeof e.formato?.id === 'string') return JSON.stringify(['formato', e.formato.id, e.estiloVisual?.id || 'original', r.musica || 'A do estilo', r.efeitos || 'Os do estilo', cor(r.corMarca) || r.corDestaque || 'A do estilo']);
  if (e?.caminho === 'do-zero' && typeof r.nivel === 'string') return JSON.stringify(['zero', r.nivel, r.legendas || null, r.estiloVisual?.id || null, r.musica || null, r.efeitos || null, r.marca ? [cor(r.marca.cor), r.marca.fundo || null, r.marca.fonte || null] : null]);
  return '';
}

export const SEM_ESCOLHAS = 'Esse vídeo não guardou as escolhas da edição, então não dá pra salvar o estilo dele.';
// What the bank keeps about the style of one of the owner's videos. Throws in pt-BR when there is nothing to keep.
export function estiloDoVideo(pastaVideo) {
  const edit = nome => path.join(pastaVideo, 'edit', nome);
  const contexto = lerJson(edit('painel-contexto.json')) || {}, plano = lerTexto(edit('plano.md'));
  let escolhas = lerJson(edit('escolhas.json'));
  if (!escolhas?.caminho || escolhas.modo === 'lote') throw new Error(SEM_ESCOLHAS);
  if (escolhas.caminho === 'repetir-ultimo') { escolhas = resolverRepetir(escolhas, contexto.preferencias); if (!escolhas) throw new Error(SEM_ESCOLHAS); }
  // A style used on this video put its rules in the requests: they are part of how it looks.
  const herdadas = String(escolhas.estiloSalvo?.regras ?? '').split('\n').filter(Boolean);
  const { escolhas: limpas, avisos } = escolhasSemOVideo(escolhas);
  delete limpas.estiloSalvo; delete limpas.salvoEm;
  const visual = limpas.caminho === 'do-zero' ? limpas.respostas?.estiloVisual : limpas.estiloVisual;
  return { escolhas: limpas, plano, orientacao: orientacaoDe(contexto.videos?.[0]), resumo: resumoDaEscolha(limpas), regras: limparRegras([...new Set([...herdadas, ...gostosDoPlano(plano)])].join('\n')), avisos,
    formato: limpas.formato || null, estiloVisual: visual || null, cores: limparCores(lerJson(edit('cores.json'))) || limparCores((Array.isArray(contexto.estilosVisuais) ? contexto.estilosVisuais : []).find(e => e?.id === visual?.id)?.cores) };
}

// The choices of a style that came from a reference: the format the engine found closest, dressed in the new look.
export function escolhasDaReferencia({ formato, visual }, exportacao = null) {
  const x = exportacao?.resolucao && exportacao?.fps ? exportacao : { resolucao: '1080p', nome: EXPORTACAO.resolucao.find(o => o.id === '1080').rotulo, fps: 60 };
  const lado = parseInt(x.resolucao, 10) || 1080, longo = Math.round((lado * 16) / 9), deitado = formato.orient === 'h';
  const saida = { resolucao: `${lado}p`, nome: x.nome || 'Full HD', largura: deitado ? longo : lado, altura: deitado ? lado : longo, fps: Number(x.fps) || 60 };
  const broll = formato.id === 'reels-com-broll' ? rotulo(BROLL, 'internet') : null;
  return { versao: 1, caminho: 'formato-pronto', video: null, audios: [], formato: { id: formato.id, nome: formato.nome }, estiloVisual: visual,
    respostas: { musica: 'A do estilo', efeitos: 'Os do estilo', corDestaque: 'A do estilo', corMarca: null, aplicarAjustesFixos: false, cortes: null, broll },
    resumo: [['Formato', formato.nome], ['Estilo visual', visual.nome], ...(broll ? [['B-roll', broll]] : []), ['Música', 'A do estilo'], ['Exportação', `${saida.nome} ${saida.resolucao} (${saida.largura} × ${saida.altura}), ${saida.fps} fps`]],
    observacoes: null, imagensEnviadas: [], brollEnviados: [], exportacao: saida };
}

function pedidoDoEstilo(estilo, temPlano) {
  const linhas = [estilo.tema ? `Use o estilo de edição do meu vídeo "${estilo.tema}".` : `Use o meu estilo de edição salvo "${estilo.nome}".`]; // `tema`: straight from a video, nobody named it
  if (estilo.regras) linhas.push('O que esse estilo pede:', ...estilo.regras.split('\n').map(r => `- ${r}`));
  if (temPlano) linhas.push(`O arquivo edit/${PLANO_DO_ESTILO} é o plano do vídeo de onde esse estilo veio. Repita dele a aparência, os tamanhos, o ritmo dos cortes e os efeitos. O assunto, as falas, as imagens e os tempos são deste vídeo: não copie nada do conteúdo do outro.`);
  return linhas.join('\n');
}

// Writes the choices of the video. { ok } or { ok: false, motivo } (another orientation, a format that is not installed...).
// `deLa`: the style is of a video edited on the student's computer and this one is edited here, so nothing goes but the choices (soEscolhas).
export function aplicarEstilo(pastaVideo, arquivoPadrao, estilo, { plano = null, deLa = false, agora = new Date() } = {}) {
  if (deLa) { estilo = { ...estilo, escolhas: soEscolhas(estilo.escolhas) }; plano = null; if (!estilo.escolhas) return { ok: false, motivo: 'Não consegui ler este estilo.' }; }
  const contexto = lerJson(path.join(pastaVideo, 'edit', 'painel-contexto.json'));
  const r = adaptar({ escolhas: estilo.escolhas, orientacao: estilo.orientacao }, contexto, contexto?.videos?.[0]?.arquivo || arquivoPadrao, { dono: `do estilo "${comeco(estilo.nome)}"` });
  if (!r.ok) return r;
  const edit = path.join(pastaVideo, 'edit'), copia = path.join(edit, PLANO_DO_ESTILO);
  if (plano) gravarInteiro(copia, plano); else fs.rmSync(copia, { force: true });
  const escolhas = { ...r.escolhas, ...(!deLa && { observacoes: pedidoDoEstilo(estilo, !!plano), estiloSalvo: { id: estilo.id, nome: estilo.nome, regras: estilo.regras || '' } }), salvoEm: agora.toISOString() };
  gravarInteiro(path.join(edit, 'escolhas.json'), JSON.stringify(escolhas, null, 2));
  return { ok: true, escolhas };
}

// Before the panel opens. It only knows the looks that existed when the video was prepared: the ones saved since then go in, the
// ones deleted leave. And "Repetir o último vídeo" goes away: here that is the card "Último" of the gallery.
export function atualizarVisuais(pastaVideo, visuais, existe) {
  const arq = path.join(pastaVideo, 'edit', 'painel-contexto.json'), contexto = lerJson(arq);
  if (!contexto || typeof contexto !== 'object' || Array.isArray(contexto)) return false;
  const novo = { ...contexto, semRepetir: true };
  if (Array.isArray(contexto.estilosVisuais)) {
    const novos = new Map(visuais.map(v => [v.id, v]));
    const lista = contexto.estilosVisuais.filter(e => e.origem !== 'pessoa' || novos.has(e.id) || existe(e.id)).map(e => (e.origem === 'pessoa' && novos.has(e.id) ? { ...e, ...novos.get(e.id) } : e));
    for (const v of visuais) if (!lista.some(e => e.id === v.id)) lista.push({ ...v, origem: 'pessoa' });
    novo.estilosVisuais = lista;
  }
  if (JSON.stringify(novo) === JSON.stringify(contexto)) return false;
  gravarInteiro(arq, JSON.stringify(novo, null, 2));
  return true;
}
