// How long is left, in words, and the numbers of the Edição. Pure: the samples come from lib/cronometro.mjs, newest first.
import { ehCarrossel } from './ficha.mjs';

const JANELA = 10; // the student's computer and habits change: only the newest samples count
const MIN = 60_000;
const mediana = ns => { const o = [...ns].sort((a, b) => a - b), m = o.length >> 1; return o.length % 2 ? o[m] : (o[m - 1] + o[m]) / 2; };

// How long this work usually takes. A good part of an edit does not depend on the recording: it is worth FIXO more seconds of it. A change and
// an export are compared by their total time.
const FIXO = 300;
function costuma({ tipo, amostras, gravacaoSeg }) {
  const ultimas = amostras.slice(0, JANELA); if (tipo !== 'edicao') return ultimas.length ? mediana(ultimas.map(a => a.ms)) : null;
  const daqui = gravacaoSeg > 0 ? ultimas.filter(a => a.gravacaoSeg > 0).map(a => a.ms * (FIXO + gravacaoSeg) / (FIXO + a.gravacaoSeg)) : [];
  return daqui.length ? mediana(daqui) : null;
}
// `progresso`: the furthest the bar got (0 to 1). `trabalhadoMs`: the work since it got there.
export function estimar({ tipo, amostras, gravacaoSeg, progresso = 0, trabalhadoMs }) {
  const total = costuma({ tipo, amostras, gravacaoSeg }); if (total === null) return null;
  if (progresso >= 1) return { restanteMs: 0 }; // nothing but the last touches
  const restanteMs = total * (1 - progresso) - trabalhadoMs;
  return restanteMs > 0 ? { restanteMs } : { passou: true };
}

export function textoDoTempo(estimativa) {
  if (!estimativa) return null;
  if (estimativa.passou) return 'Está demorando mais que o costume';
  const min = estimativa.restanteMs / MIN;
  if (min < 1) return 'Falta menos de 1 min';
  if (min <= 1) return 'Falta cerca de 1 min';
  const perto = min <= 10 ? Math.ceil(min) : Math.round(min / 5) * 5;
  if (perto < 60) return `Faltam uns ${perto} min`;
  const dezenas = Math.round(min / 10), h = Math.floor(dezenas / 6), resto = (dezenas % 6) * 10;
  return `Falta cerca de ${h}h${resto || ''}`;
}

// How long an edit takes, in words. null: none was measured yet.
export function textoPorVideo(ms) {
  if (ms === null) return null;
  const min = Math.round(ms / MIN); if (!min) return 'menos de 1 min';
  return min < 60 ? `${min} min` : `${Math.floor(min / 60)}h${min % 60 ? String(min % 60).padStart(2, '0') : ''}`;
}

// When this version of the video was exported for the first time (null: not yet). The history says it: the first way out
// of `exportando` that is not a failure (it stays there) nor a cancel, after the last "editar de novo".
function primeiraExportacao(f) {
  const h = f.historico || [], inicio = h.findLastIndex(x => x.nota === 'editar de novo');
  return h.find((x, i) => i > Math.max(0, inicio) && h[i - 1].etapa === 'exportando' && !['exportando', 'cancelado'].includes(x.etapa))?.em ?? null;
}

// `amostras`: the ones of whole edits, and the same median that the estimate uses. The month is the one of this computer.
export function numerosDaEdicao({ fichas, amostras, agora }) {
  const mes = t => { const d = new Date(t); return d.getFullYear() * 12 + d.getMonth(); }, ultimas = amostras.slice(0, JANELA);
  const noMes = fichas.filter(f => !ehCarrossel(f)).map(primeiraExportacao).filter(em => em !== null && mes(em) === mes(agora)).length;
  return { noMes, porVideoMs: ultimas.length ? Math.round(mediana(ultimas.map(a => a.ms))) : null };
}
