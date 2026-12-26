// O cartão "Último" da galeria: guarda a última escolha feita no painel da Máquina e adapta ela a outro vídeo.
// A escolha adaptada vai pro edit/escolhas.json do vídeo novo, como se o painel dele tivesse fechado.
import fs from 'node:fs';
import path from 'node:path';

export const ULTIMAS = 'ultimas-escolhas.json';
// Rótulos de ZERO.proporcao em motor/oficina-de-conteudo-motor/painel/dados.js.
const PROPORCAO = { vertical: 'Vertical 9:16', horizontal: 'Horizontal 16:9' };
// Respostas de B-roll que dependem de arquivos da pasta do outro vídeo (BROLL em dados.js, campo skill).
export const BROLL_DA_PASTA = ['Usar os clipes da pasta broll/', 'Usar os clipes que subi pela página (pasta broll/)'];
// Linhas do resumo que falam do outro vídeo.
const LINHAS_DO_VIDEO = ['Vídeo', 'Imagens enviadas'];
// Respostas de música que apontam pra música da pasta do outro vídeo: skill de ZERO/ESTILO em dados.js
// (formato-pronto) e rótulo da opção 'pasta' de ZERO.musica (do-zero). Ver também painel/app.js.
export const MUSICA_DA_PASTA = ['Usar a música que está na pasta', 'A música da pasta'];
// Campos do modo lote não podem vir pro edit/escolhas.json do vídeo novo.
// `estiloSalvo` (lib/estilos-de-edicao.mjs) diz de onde veio aquela escolha, junto com o pedido que não vai pro outro vídeo.
const CAMPOS_DE_LOTE = ['modo', 'lote', 'estiloSalvo'];

const lerJson = (arq) => { try { return JSON.parse(fs.readFileSync(arq, 'utf8').replace(/^﻿/, '')); } catch { return null; } };
function gravarJson(arq, obj) {
  fs.mkdirSync(path.dirname(arq), { recursive: true });
  const tmp = `${arq}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(obj, null, 2), 'utf8');
  fs.renameSync(tmp, arq);
}

export function orientacaoDe(v) {
  if (!v) return null;
  if (v.orientacao === 'vertical' || v.orientacao === 'horizontal') return v.orientacao;
  const [w, h] = String(v.resolucao || '').split(/x/i).map(Number);
  if (w && h && w !== h) return w > h ? 'horizontal' : 'vertical';
  return null;
}

export function resumoDaEscolha(e) {
  if (e.caminho === 'formato-pronto') return [e.formato?.nome, e.estiloVisual?.nome].filter(Boolean).join(' + ');
  if (e.caminho === 'do-zero') return `Do zero${e.respostas?.estiloVisual?.nome ? ` + ${e.respostas.estiloVisual.nome}` : ''}`;
  if (e.caminho === 'repetir-ultimo') return 'Repetir o último vídeo';
  return 'Última escolha';
}

export function guardarUltimas(dadosDir, pastaVideo, agora = new Date()) {
  const escolhas = lerJson(path.join(pastaVideo, 'edit', 'escolhas.json'));
  if (!escolhas?.caminho) return null;
  if (escolhas.modo === 'lote') return null;
  const contexto = lerJson(path.join(pastaVideo, 'edit', 'painel-contexto.json')) || {};
  // "Repetir o último vídeo" points at the preferences of that day: the gallery needs them to know what was repeated.
  const repetiu = escolhas.caminho === 'repetir-ultimo' && contexto.preferencias ? { preferencias: contexto.preferencias } : {};
  // Made for a video of the student's computer (lib/computador.mjs): used on one that is edited here, only the choices go.
  const deLa = lerJson(path.join(pastaVideo, 'ficha.json'))?.brutoNoComputador ? { doComputador: true } : {};
  const ultimas = { escolhas, orientacao: orientacaoDe(contexto.videos?.[0]), resumo: resumoDaEscolha(escolhas), salvoEm: agora.toISOString(), videoId: path.basename(pastaVideo), ...repetiu, ...deLa };
  gravarJson(path.join(dadosDir, ULTIMAS), ultimas);
  return ultimas;
}

export function lerUltimas(dadosDir) {
  const u = lerJson(path.join(dadosDir, ULTIMAS));
  return u?.escolhas?.caminho ? u : null;
}

const saidaDaExportacao = (x) => (x?.largura && x?.altura ? (x.altura > x.largura ? 'vertical' : 'horizontal') : null);

// The end of every reason. Who has no panel in front of the student (the gallery) takes it out.
export const NO_PAINEL = ' Escolha no painel.';
const recusa = (porque) => ({ ok: false, motivo: porque + NO_PAINEL });

// `dono`: de quem é a escolha, pra dizer no motivo (os estilos salvos usam esta mesma função).
export function adaptar(ultimas, contexto, arquivoVideo, { dono = 'do último vídeo' } = {}) {
  const e = ultimas.escolhas;
  if ((e.audios || []).some((a) => a.uso === 'musica') || MUSICA_DA_PASTA.includes(e.respostas?.musica)) {
    return recusa('O último vídeo usou uma música da pasta dele.');
  }
  if (BROLL_DA_PASTA.includes(e.respostas?.broll)) return recusa('O último vídeo usou clipes da pasta dele.');
  const formatoId = e.caminho === 'formato-pronto' ? e.formato?.id : null;
  if (formatoId && Array.isArray(contexto?.formatos) && !contexto.formatos.includes(formatoId)) {
    return recusa(`O formato ${dono} não está instalado.`);
  }
  const doZero = e.caminho === 'do-zero';
  const alvo = orientacaoDe(contexto?.videos?.[0]);
  const origem = saidaDaExportacao(e.exportacao) || ultimas.orientacao || 'vertical';
  if (!doZero && alvo && alvo !== origem) return recusa(`Esse vídeo é ${alvo} e o formato ${dono} é ${origem}.`);
  const saida = doZero ? alvo || origem : origem;

  const { salvoEm, ...resto } = e;
  for (const k of CAMPOS_DE_LOTE) delete resto[k];
  const nova = { ...resto, video: arquivoVideo, audios: [], observacoes: null, imagensEnviadas: [], brollEnviados: [] };
  let resumo = (e.resumo || []).filter(([k]) => !LINHAS_DO_VIDEO.includes(k));
  const lado = e.exportacao ? parseInt(e.exportacao.resolucao, 10) : NaN;
  if (e.exportacao && !Number.isNaN(lado)) {
    const longo = Math.round((lado * 16) / 9);
    nova.exportacao = { ...e.exportacao, largura: saida === 'vertical' ? lado : longo, altura: saida === 'vertical' ? longo : lado };
    const x = nova.exportacao;
    const textoExportacao = `${x.nome} ${x.resolucao} (${x.largura} × ${x.altura}), ${x.fps} fps`;
    resumo = resumo.map(([k, v]) => (k === 'Exportação' ? [k, textoExportacao] : [k, v]));
  }
  if (doZero) {
    nova.respostas = { ...(e.respostas || {}), proporcao: PROPORCAO[saida] };
    resumo = resumo.map(([k, v]) => (k === 'Proporção' ? [k, PROPORCAO[saida]] : [k, v]));
  }
  nova.resumo = [['Vídeo', arquivoVideo], ...resumo];
  return { ok: true, escolhas: nova };
}

// `ultimas`: the choice, when who calls already read it. Whether its look was deleted is up to who calls (lib/galeria-de-estilos.mjs).
export function aplicarMesmas(dadosDir, pastaVideo, arquivoPadrao, { ultimas = lerUltimas(dadosDir) } = {}) {
  if (!ultimas) return { ok: false, motivo: 'Ainda não tem escolha guardada. Escolha no painel de um vídeo primeiro.' };
  const contexto = lerJson(path.join(pastaVideo, 'edit', 'painel-contexto.json'));
  const r = adaptar(ultimas, contexto, contexto?.videos?.[0]?.arquivo || arquivoPadrao);
  if (r.ok) gravarJson(path.join(pastaVideo, 'edit', 'escolhas.json'), { ...r.escolhas, salvoEm: new Date().toISOString() });
  return r;
}
