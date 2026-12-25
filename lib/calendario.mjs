// The calendar of the Postagem: the day, the state and the place of each content. Days are 'AAAA-MM-DD' and weeks begin on Sunday, both in the time of
// this computer; `agora` is in ms. Pure — no node:* imports, because the page (src/) bundles it too. `v` is a video (or carousel) as /api/estado sends it.
import { diaLocal } from './dia.mjs';
import { temFalha } from './esperando.mjs';
import { jaSaiu, MARGEM_CANCELAR_MS } from './ficha.mjs';
import { postadoEm } from './mes-da-estrategia.mjs';

export { podeMudarData } from './ficha.mjs';

const iso = ms => (Number.isFinite(ms) ? new Date(ms).toISOString() : null);

// { em: ISO, de } or null. `de`: 'publicado' (when it went out), 'agendado' (the date Post for Me has or, without a schedule, when it was sent),
// 'plano' (the day the student chose) or 'sugestao' (the hour the Postagem suggested, only when all that is left is posting).
export function dataDe(v) {
  const com = (em, de) => (em ? { em, de } : null);
  if (v.etapa === 'cancelado') return null;
  if (jaSaiu(v)) return com(iso(postadoEm(v)), 'publicado');
  if (['agendado', 'publicando'].includes(v.etapa)) return com(v.publicacao?.pedido?.quando ?? iso(v.historico.findLast(h => h.nota === 'aprovado pra publicar')?.em), 'agendado');
  if (v.dataPlanejada) return com(v.dataPlanejada, 'plano');
  return v.etapa === 'pronto-pra-postar' ? com(iso(Date.parse(v.postagem?.horario ?? '')), 'sugestao') : null;
}

export const ESTADOS = { producao: 'Em produção', aprovar: 'Falta aprovar', pronto: 'Pronto pra postar', agendado: 'Agendado', 'no-ar': 'No ar', erro: 'Deu erro' };
const DA_ETAPA = { 'aprovacao-pacote': 'aprovar', 'pronto-pra-postar': 'pronto', 'publicando': 'agendado', 'agendado': 'agendado' };
// Back at the approval because no network took it: it still says so there, until it is approved again.
const voltouComFalha = v => v.etapa === 'aprovacao-pacote' && Object.values(v.publicacao?.contas || {}).some(c => c.status === 'falhou');
export const estadoDe = v => (v.erro || temFalha(v) || voltouComFalha(v) ? 'erro' : jaSaiu(v) ? 'no-ar' : DA_ETAPA[v.etapa] ?? 'producao');

export function passouDoDia(v, agora) {
  const data = dataDe(v); return !!data && ['plano', 'sugestao'].includes(data.de) && diaLocal(new Date(data.em)) < diaLocal(new Date(agora));
}

// ---- weeks and months ----
// Always counted on the calendar, never by adding 24 hours: a day may have 23 or 25.
const partes = dia => { const [a, m, d] = dia.split('-').map(Number); return [a, m - 1, d]; };
const somar = (dia, n) => { const [a, m, d] = partes(dia); return diaLocal(new Date(a, m, d + n)); };
export const semanaDe = dia => { const domingo = somar(dia, -new Date(...partes(dia)).getDay()); return Array.from({ length: 7 }, (_, i) => somar(domingo, i)); };
// Whole weeks: the first and the last may have days of the months around.
export function mesDe(dia) {
  const [a, m] = partes(dia), ultimo = diaLocal(new Date(a, m + 1, 0)), semanas = [semanaDe(diaLocal(new Date(a, m, 1)))];
  while (semanas.at(-1)[6] < ultimo) semanas.push(semanaDe(somar(semanas.at(-1)[6], 1)));
  return semanas;
}
// `visao`: 'semana' or 'mes'. A month from the 31st lands on the last day of a shorter one.
export function andar(dia, visao, passos) {
  if (visao === 'semana') return somar(dia, 7 * passos);
  const [a, m, d] = partes(dia), ultimo = new Date(a, m + passos + 1, 0).getDate(); return diaLocal(new Date(a, m + passos, Math.min(d, ultimo)));
}

// { dias: Map of day → its contents, by the hour, semData: the ones without a day that still can go out, in the order they came }.
export function porDia(videos) {
  const com = videos.map(v => ({ v, data: dataDe(v) })), dias = new Map();
  for (const { v, data } of com.filter(x => x.data).sort((a, b) => Date.parse(a.data.em) - Date.parse(b.data.em))) {
    const dia = diaLocal(new Date(data.em)); if (dias.has(dia)) dias.get(dia).push(v); else dias.set(dia, [v]);
  }
  return { dias, semData: com.filter(({ v, data }) => !data && !jaSaiu(v) && v.etapa !== 'cancelado').map(({ v }) => v) };
}

// The moment of who is put on that day: the hour it had, the one of the suggestion, or 18:00. `v` null: what is going to be created for that day.
// Today, with that hour gone (or too close to schedule), the next full hour; late at night there is none, and it still has to be today.
export function comHora(dia, v, agora) {
  const tinha = new Date((v && dataDe(v)?.em) ?? v?.postagem?.horario ?? NaN), [a, m, d] = partes(dia), naHora = (h, min) => new Date(a, m, d, h, min);
  const quando = isNaN(tinha) ? naHora(18, 0) : naHora(tinha.getHours(), tinha.getMinutes()), minimo = new Date(agora + MARGEM_CANCELAR_MS);
  if (dia !== diaLocal(new Date(agora)) || quando > minimo) return quando.toISOString();
  const cheia = new Date(minimo); cheia.setHours(cheia.getHours() + 1, 0, 0, 0);
  return (diaLocal(cheia) === dia ? cheia : naHora(23, 59)).toISOString();
}
