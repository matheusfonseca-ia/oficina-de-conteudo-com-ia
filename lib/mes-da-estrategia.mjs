// The month of the strategy: when the boss invites to align it, and what the Oficina knows of the month before, counted without any AI.
// Months are 'AAAA-MM', in the time of this computer. Pure — no node:* imports, because the page (src/) bundles it too.
import { comeco } from './comeco.mjs';
import { ehCarrossel } from './ficha.mjs';

const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
export const mesDe = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
export const mesAnterior = mes => { const [ano, m] = mes.split('-').map(Number); return mesDe(new Date(ano, m - 2, 1)); };
export const nomeDoMes = mes => MESES[Number(mes.slice(5)) - 1];

const DIA_MS = 86_400_000, DIAS_DE_CASA = 20, TARDE_DEMAIS = 7, VOLTA_EM = 3, MAX_ADIOU = 2;
// Whoever is new only aligns a month that began with 20 days of house already behind, counted on the calendar.
function jaEraDeCasa(comecouEm, agora) { const c = new Date(comecouEm); return new Date(c.getFullYear(), c.getMonth(), c.getDate() + DIAS_DE_CASA) <= new Date(agora.getFullYear(), agora.getMonth(), 1); }
// The month to invite for, or null. `comecouEm` (ms): the end of the onboarding, null when nobody knows. `adiou`: { mes, vezes, em } of the last "Agora não".
export function mesParaAlinhar({ agora, comecouEm, alinhados = [], adiou = null }) {
  const mes = mesDe(agora), diasNoMes = new Date(agora.getFullYear(), agora.getMonth() + 1, 0).getDate();
  if (alinhados.includes(mes) || !Number.isFinite(comecouEm) || !jaEraDeCasa(comecouEm, agora)) return null;
  if (agora.getDate() > diasNoMes - TARDE_DEMAIS) return null; // the next month is about to ask
  if (adiou?.mes === mes && (adiou.vezes >= MAX_ADIOU || agora - adiou.em < VOLTA_EM * DIA_MS)) return null;
  return mes;
}

// When the boss asks again after an "Agora não", in the words of the notice: near the end of the month there is no other time in it.
export const perguntaDeNovo = ({ agora, ...resto }) => (mesParaAlinhar({ agora: new Date(agora.getTime() + VOLTA_EM * DIA_MS), ...resto }) === mesDe(agora) ? `em ${VOLTA_EM} dias` : 'no mês que vem');

// ---- the month in numbers ----
// "Editar de novo" splits a video in two with the same history, and what came before belongs to the version that was put away: the one that goes on
// only answers for what happened since.
const desdeAVersao = f => { const h = f.historico || []; return h.slice(h.findLastIndex(x => x.nota === 'editar de novo') + 1); };
const POSTADO = ['postado', 'postado na mão'];
// One date for each content, so it is counted in one month only. null: not posted, as far as the Oficina knows. `publicadoEm` is when the clock saw the
// post out, days later if the Oficina was closed; a scheduled one went out at the time that was asked for.
export function postadoEm(f) {
  const visto = Date.parse(f.publicacao?.publicadoEm ?? ''), marcado = Date.parse(f.publicacao?.pedido?.quando ?? '');
  return Number.isFinite(visto) ? (marcado < visto ? marcado : visto) : desdeAVersao(f).find(h => POSTADO.includes(h.nota))?.em ?? null;
}
// The first time it was ready: a carousel comes back to its approval at every change.
function prontoEm(f) {
  if (f.etapa === 'cancelado') return null;
  const saiu = (h, i, todos) => todos[i - 1]?.etapa === 'exportando' && !['exportando', 'cancelado'].includes(h.etapa);
  return desdeAVersao(f).find(ehCarrossel(f) ? h => h.etapa === 'aprovacao-pacote' : saiu)?.em ?? null;
}
// The views that were read at that mark. null is "nobody knows", never zero.
function viewsDe(f, marco) { const v = f.analise?.leituras?.find(l => l.marco === marco && !l.naoAchou)?.numeros?.total?.visualizacoes; return Number.isFinite(v) ? v : null; }
const mediana = l => { const o = l.toSorted((a, b) => a - b), m = o.length >> 1; return o.length % 2 ? o[m] : (o[m - 1] + o[m]) / 2; };
const MIN_PRA_COMPARAR = 3, MIN_VEZES = 1.5;
const nomeDe = f => comeco(f.tema) || comeco(f.roteiro?.titulo) || f.id;

// `melhor` and `pior`: { nome, views, vezes }, only among what was posted in the month and has views read at the same mark (`marco`): 48 hours and 7 days are
// never compared. 7 days when enough posts have it, or else 48 hours, or else whatever there is. `vezes`: over the median of the others, when there are
// enough of them and it is worth saying. A tie is neither the best nor the worst. `medidos`: how many have views read, at any mark.
export function resumoDoMes({ fichas, mes }) {
  const nele = ms => ms !== null && mesDe(new Date(ms)) === mes, postadas = fichas.filter(f => nele(postadoEm(f)));
  // The versions of one video are one thing done. `versaoDe` always points to a ficha that was already there, so this ends.
  const por = new Map(fichas.map(f => [f.id, f])), origem = f => { while (por.has(f.versaoDe)) f = por.get(f.versaoDe); return f.id; };
  const prontos = new Set(fichas.filter(f => nele(prontoEm(f))).map(origem)).size;
  const em = marco => postadas.map(f => ({ nome: nomeDe(f), views: viewsDe(f, marco) })).filter(x => x.views !== null).sort((a, b) => b.views - a.views);
  const d7 = em('7d'), h48 = em('48h'), marco = d7.length >= MIN_PRA_COMPARAR || (d7.length && !h48.length) ? '7d' : h48.length ? '48h' : null, lidas = marco === '7d' ? d7 : h48;
  const comVezes = x => {
    const outras = lidas.filter(y => y !== x).map(y => y.views), costume = outras.length >= MIN_PRA_COMPARAR ? mediana(outras) : 0, vezes = costume > 0 ? x.views / costume : 0;
    return { ...x, vezes: vezes >= MIN_VEZES ? Math.round(vezes * 10) / 10 : null };
  };
  const empata = (x, y) => x?.views === y?.views, [primeira] = lidas, ultima = lidas.at(-1);
  return { mes, postados: postadas.length, prontos, medidos: postadas.filter(f => ['7d', '48h'].some(m => viewsDe(f, m) !== null)).length, marco, melhor: primeira && !empata(primeira, lidas[1]) ? comVezes(primeira) : null,
    pior: lidas.length >= MIN_PRA_COMPARAR && !empata(ultima, lidas.at(-2)) ? comVezes(ultima) : null, temNumeros: lidas.length > 0 };
}
