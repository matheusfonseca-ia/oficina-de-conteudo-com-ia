// The calendar of the Postagem: the day, the state and the place of each content. Days are 'AAAA-MM-DD' and weeks begin on Sunday, both in the time of
// this computer; `agora` is in ms. Pure — no node:* imports, because the page (src/) bundles it too. `v` is a video (or carousel) as /api/estado sends it.
import { diaLocal } from './dia.mjs';
import { CHAMADAS, chamadaDo, naHora, naoSaiu, redeParada, temFalha } from './esperando.mjs';
import { aindaMarcado, ehTikTok, envioQueSaiu, jaSaiu, MARGEM_CANCELAR_MS, semAcompanhar, semConfirmacao } from './ficha.mjs';
import { postadoEm } from './mes-da-estrategia.mjs';

export { ehTikTok, podeMudarData } from './ficha.mjs';

const iso = ms => (Number.isFinite(ms) ? new Date(ms).toISOString() : null);

// { em: ISO, de } or null. `de`: 'publicado' (when it went out), 'agendado' (the date Zernio has or, without a schedule, when it was sent),
// 'plano' (the day the student chose) or 'sugestao' (the hour the Postagem suggested, only when all that is left is posting).
export function dataDe(v) {
  const com = (em, de) => (em ? { em, de } : null);
  if (v.etapa === 'cancelado') return null;
  if (jaSaiu(v) && !(semAcompanhar(v) && !v.publicacao.publicadoEm)) return com(iso(postadoEm(v)), 'publicado');
  if (['agendado', 'publicando'].includes(v.etapa) || semAcompanhar(v)) return com(v.publicacao?.pedido?.quando ?? iso(v.historico.findLast(h => h.nota === 'aprovado pra publicar')?.em), 'agendado');
  if (envioQueSaiu(v)) return com(envioQueSaiu(v).em, 'publicado');
  if (v.dataPlanejada) return com(v.dataPlanejada, 'plano');
  return v.etapa === 'pronto-pra-postar' ? com(iso(Date.parse(v.postagem?.horario ?? '')), 'sugestao') : null;
}

// Delivered to TikTok and still a draft there, until she says that she published it (`publicou`) or its numbers show it. By hand (`manual`), it is live.
export const soRascunho = (c, v) => c.status === 'publicado' && ehTikTok(c) && !c.publicou && !v.analise?.leituras?.some(l => l.numeros?.porRede?.[c.plataforma]);
// It is only asked of her for a week. After that nobody knows, and who comes from an older version would get a list of everything she ever sent there.
const PEDIR_MS = 7 * 24 * 3600e3; export const aindaPede = (v, agora = Date.now()) => !(agora - Date.parse(v.publicacao?.publicadoEm ?? '') > PEDIR_MS);

const aindaVem = (v, agora) => Date.parse(v.publicacao?.pedido?.quando ?? '') > agora;
// What the card says: { cor, texto, nota }. What waits for the student has the same call of the first screen (CHAMADAS); "Em produção" is only for what a room is
// working on. `cor`: 'producao', 'espera', 'pronto', 'agendado', 'no-ar' or 'erro'. `nota`: one more line, or ''. `estado`: /api/estado (some calls depend on
// the rest of it), with `agora`.
export function comoEsta(v, { agora = Date.now(), ...estado } = {}) {
  const diz = (cor, texto, nota = '') => ({ cor, texto, nota }), RASCUNHO = 'Falta publicar no TikTok', velho = envioQueSaiu(v);
  if (v.erro || temFalha(v)) return diz('erro', 'Deu erro');
  if (velho) { const n = velho.redes.filter(ehTikTok).length; return n && n === velho.redes.length ? diz('pronto', `${RASCUNHO} (envio anterior)`) : diz('no-ar', CHAMADAS['envio-anterior'], n ? RASCUNHO : ''); }
  if (naoSaiu(v)) return diz('erro', CHAMADAS['nao-saiu']);
  if (semAcompanhar(v)) return aindaMarcado(v, agora) ? diz('agendado', v.publicacao.talvez ? 'Pode estar agendado' : 'Agendado', 'Fora da Oficina') : diz('pronto', 'Confira nas suas redes');
  if (jaSaiu(v)) {
    const foram = Object.values(v.publicacao?.contas || {}).filter(c => ['publicado', 'manual'].includes(c.status)), rascunhos = foram.filter(c => soRascunho(c, v)).length;
    const falta = aindaPede(v, agora) ? RASCUNHO : 'Enviado pro TikTok';
    return rascunhos && rascunhos === foram.length ? diz('pronto', falta) : diz('no-ar', 'No ar', rascunhos ? falta : '');
  }
  if (v.etapa === 'publicando') return diz('agendado', 'Enviando…');
  if (redeParada(v)) return diz('espera', CHAMADAS['rede-parada']);
  if (semConfirmacao(v, agora)) return diz('espera', CHAMADAS['sem-confirmacao']); if (v.etapa === 'agendado') return diz('agendado', aindaVem(v, agora) ? 'Agendado' : 'Publicando…'); // "agora", or its hour came: the networks have the word
  if (v.etapa === 'pronto-pra-postar' && !naHora(v, agora)) return diz('pronto', dataDe(v) ? 'Você posta' : 'Pronto pra postar');
  if (v.esperandoComputador) return diz('producao', 'Esperando o seu computador');
  const chamada = naHora(v, agora) ? CHAMADAS['hora-de-postar'] : chamadaDo(v, estado); return chamada ? diz('espera', chamada) : diz('producao', 'Em produção');
}

export function passouDoDia(v, agora) {
  const data = dataDe(v); return !!data && ['plano', 'sugestao'].includes(data.de) && diaLocal(new Date(data.em)) < diaLocal(new Date(agora));
}

// How many have a day in what is left of this week, chosen or scheduled: a suggestion is nobody's plan, and neither is what went wrong or is already going out.
export function marcadosNaSemana(videos, agora) {
  const hoje = diaLocal(new Date(agora)), sabado = semanaDe(hoje)[6];
  return videos.filter(v => { const data = dataDe(v), dia = data && diaLocal(new Date(data.em)); return (data?.de === 'plano' || (data?.de === 'agendado' && (semAcompanhar(v) ? aindaMarcado(v, agora) : aindaVem(v, agora)))) && !v.erro && !temFalha(v) && !naoSaiu(v) && dia >= hoje && dia <= sabado; }).length;
}

// A send without an answer that may be at another account of Zernio: only the student can look there. The others are looked for by the clock.
export const noutraConta = v => v.tardios?.find(t => t.outraConta) ?? null;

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
