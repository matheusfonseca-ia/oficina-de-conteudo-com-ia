// The task a Tweet gives to whoever reads: the smallest version of what the person of the story did. In the sixth real run every problem of substance was in it,
// because it came from another search and not from the story. The student also has to look at it before publishing, so the Oficina knows where it is.
import { frasesDe } from './frase-por-frase.mjs';
import { semNegrito } from './tweet.mjs';

export const MAX_DA_TAREFA = 25; // words
const nu = v => semNegrito(v).normalize('NFC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim(), palavras = v => nu(v).split(' ').filter(Boolean);
const textoDe = s => Object.values(s.campos).flat().join('\n');

// ---- what is wrong with it, by its words ----
// "se" after a verb of finding out asks something ("olha se a terra está seca"); anywhere else, before one of these, it is a condition.
const PERGUNTA = '(?<!(?<!\\p{L})(?:v[êe]|vej\\p{L}*|ver|olh\\p{L}*|confer\\p{L}*|confir\\p{L}*|pergunt\\p{L}*|anot\\p{L}*|escrev\\p{L}*|sab\\p{L}*|descobr\\p{L}*|repar\\p{L}*|marc\\p{L}*|diz\\p{L}*|test\\p{L}*|cont\\p{L}*)(?:[^\\S\\n]+(?:bem|aí|ali|só|pra (?:ele|ela|si)))?[^\\S\\n]+)';
const CONDICAO = new RegExp(`(?<!\\p{L})(?:desde que|a não ser que|a menos que|contanto que|exceto se|menos se|caso (?:a|o|as|os|ela|ele|você|não|seja|tenha|esteja|haja)|${PERGUNTA}se (?:for|forem|não|já|ainda|ela|ele|elas|eles|você|a|o|as|os|sua|seu|tiver|tem|estiver|está|houver|der|quiser|puder|precisar|passar|cair|vier|fizer|morar|usar|uma?|alguém))(?!\\p{L})`, 'iu');
export function defeitosDaTarefa(frase) {
  const n = palavras(frase).length; return [CONDICAO.test(semNegrito(frase)) && 'só é verdade com uma condição', n > MAX_DA_TAREFA && `tem ${n} palavras, e o máximo é ${MAX_DA_TAREFA}`].filter(Boolean);
}
// Words that are only said by who is teaching a rule. Short on purpose: whoever checks says the rest.
const TECNICA = /(?<!\p{L})(?:carnê-leão|pró-labore|alíquotas?|dedu(?:z|ç)\p{L}*|retificador\p{L}*|remédios?|suplement\p{L}*|dos(?:e|es|agem)|saco plástico|adub\p{L}*|enraiz\p{L}*|estacas?|\d+(?:[.,]\d+)?[^\S\n]?(?:mg|g|gramas?|ml|calorias|kcal))(?!\p{L})/iu;
export const pareceTecnica = frase => TECNICA.test(semNegrito(frase));

// ---- where it is ----
// `v`: { slide: its number or its name, frase }, as somebody said. → what is kept in the carousel, { slide, frases, texto }, or null when nothing like that is written.
export function lerTarefa(v, slides) {
  const quer = typeof v?.frase === 'string' ? frasesDe(v.frase).map(nu) : [], dito = slides.find((s, i) => s.id === v?.slide || i + 1 === Number(v?.slide)); if (!quer.length) return null;
  for (const s of new Set([dito, ...slides].filter(Boolean))) { const texto = textoDe(s), frases = frasesDe(texto).filter(f => quer.includes(nu(f))); if (frases.length) return { slide: s.id, frases, texto }; }
  return null;
}
// The same task in the slides of now, whoever changed them. A sentence that is no longer there gives its place to the new one that has most of its words; without
// one, it is gone: the student is asked to confirm this, and it cannot be another thing. → { slide, frase } or null
export function tarefaAgora(t, slides) {
  const s = t && slides.find(x => x.id === t.slide); if (!s) return null; const agora = frasesDe(textoDe(s)), antes = new Set(frasesDe(t.texto).map(nu)), novas = agora.filter(f => !antes.has(nu(f)));
  const parecida = f => { const dela = new Set(palavras(f)), quanto = x => palavras(x).filter(p => dela.has(p)).length / dela.size, [melhor] = novas.toSorted((a, b) => quanto(b) - quanto(a)); return melhor && quanto(melhor) >= 0.6 ? melhor : null; };
  const ficam = new Set(t.frases.map(f => agora.find(x => nu(x) === nu(f)) || parecida(f)).filter(Boolean)), frase = agora.filter(f => ficam.has(f)).join(' ');
  return frase ? { slide: s.id, frase } : null;
}
