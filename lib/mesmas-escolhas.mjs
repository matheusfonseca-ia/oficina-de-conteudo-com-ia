// "Usar as mesmas escolhas": guarda a última escolha feita no painel da Máquina e adapta ela a outro vídeo.
// A escolha adaptada vai pro edit/escolhas.json do vídeo novo, como se o painel dele tivesse fechado.
import fs from 'node:fs';
import path from 'node:path';

const ARQUIVO = 'ultimas-escolhas.json';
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
  const ultimas = { escolhas, orientacao: orientacaoDe(contexto.videos?.[0]), resumo: resumoDaEscolha(escolhas), salvoEm: agora.toISOString() };
  gravarJson(path.join(dadosDir, ARQUIVO), ultimas);
  return ultimas;
}

export function lerUltimas(dadosDir) {
  const u = lerJson(path.join(dadosDir, ARQUIVO));
  return u?.escolhas?.caminho ? u : null;
}

const saidaDaExportacao = (x) => (x?.largura && x?.altura ? (x.altura > x.largura ? 'vertical' : 'horizontal') : null);

// `dono`: de quem é a escolha, pra dizer no motivo (os estilos salvos usam esta mesma função).
export function adaptar(ultimas, contexto, arquivoVideo, { dono = 'do último vídeo' } = {}) {
  const e = ultimas.escolhas;
  if ((e.audios || []).some((a) => a.uso === 'musica') || MUSICA_DA_PASTA.includes(e.respostas?.musica)) {
    return { ok: false, motivo: 'O último vídeo usou uma música da pasta dele. Escolha no painel.' };
  }
  if (BROLL_DA_PASTA.includes(e.respostas?.broll)) return { ok: false, motivo: 'O último vídeo usou clipes da pasta dele. Escolha no painel.' };
  const formatoId = e.caminho === 'formato-pronto' ? e.formato?.id : null;
  if (formatoId && Array.isArray(contexto?.formatos) && !contexto.formatos.includes(formatoId)) {
    return { ok: false, motivo: `O formato ${dono} não está instalado. Escolha no painel.` };
  }
  const doZero = e.caminho === 'do-zero';
  const alvo = orientacaoDe(contexto?.videos?.[0]);
  const origem = saidaDaExportacao(e.exportacao) || ultimas.orientacao || 'vertical';
  if (!doZero && alvo && alvo !== origem) return { ok: false, motivo: `Esse vídeo é ${alvo} e o formato ${dono} é ${origem}. Escolha no painel.` };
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

// `excluido(id)`: that look was deleted by the owner (lib/estilista.mjs).
export function aplicarMesmas(dadosDir, pastaVideo, arquivoPadrao, { excluido = () => false } = {}) {
  const ultimas = lerUltimas(dadosDir);
  if (!ultimas) return { ok: false, motivo: 'Ainda não tem escolha guardada. Escolha no painel de um vídeo primeiro.' };
  if (excluido((ultimas.escolhas.estiloVisual || ultimas.escolhas.respostas?.estiloVisual)?.id)) return { ok: false, motivo: 'O estilo visual do último vídeo foi excluído. Escolha no painel.' };
  const contexto = lerJson(path.join(pastaVideo, 'edit', 'painel-contexto.json'));
  const r = adaptar(ultimas, contexto, contexto?.videos?.[0]?.arquivo || arquivoPadrao);
  if (r.ok) gravarJson(path.join(pastaVideo, 'edit', 'escolhas.json'), { ...r.escolhas, salvoEm: new Date().toISOString() });
  return r;
}
