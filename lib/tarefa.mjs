// The task a Tweet gives to whoever reads: the smallest version of what the person of the story did. In the sixth real run every problem of substance was in it,
// because it came from another search and not from the story. The student also has to look at it before publishing, so the Oficina knows where it is.
import { frasesDe } from './frase-por-frase.mjs';
import { semNegrito } from './tweet.mjs';

const nu = v => semNegrito(v).normalize('NFC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim(), palavras = v => nu(v).split(' ').filter(Boolean);
const textoDe = s => Object.values(s.campos).flat().join('\n');

// ---- what is wrong with it, by its words ----
// Only this short list. Whether it needs a condition is for whoever checks to say (lib/conferir-nas-paginas.mjs): "se" by its words was wrong more than right.
// Words that are only said by who is teaching a rule, and orders to pay, declare, water or apply something. Short on purpose: whoever checks says the rest.
const TECNICA = /(?<!\p{L})(?:carnê-leão|pró-labore|darf|alíquotas?|dedu(?:z|ç)\p{L}*|retificador\p{L}*|remédios?|suplement\p{L}*|dos(?:e|es|agem)|saco plástico|adub\p{L}*|enraiz\p{L}*|estacas?|\d+(?:[.,]\d+)?[^\S\n]?(?:mg|g|gramas?|ml|calorias|kcal)|até o dia \d+|em até (?:\d+|uma|duas|três|quatro|cinco|seis) (?:minutos?|horas?|dias?|semanas?|mes(?:es)?|mês))(?!\p{L})/iu;
const ORDEM_TECNICA = /(?:^|[,.;:]\s+|(?<!\p{L})(?:e|hoje|depois|então|aí)\s+)(?:pag(?:a|ue)|declar[ae]|reg(?:a|ue)|aplic(?:a|que)) (?!nota)\p{L}+/iu;
export const pareceTecnica = frase => { const v = semNegrito(frase); return TECNICA.test(v) || ORDEM_TECNICA.test(v); };

// Why the check refused one, kept in `naoDizer`. Only a rule, or danger, takes the gesture of the story away with it: the refused task was the gesture. One that needed a
// condition is said again without it. After POR_RISCO comes the danger, in brackets, in the words of whoever checked.
export const POR_TECNICA = 'ensina uma regra técnica ou envolve segurança', POR_CONDICAO = 'só é verdade com uma condição', POR_RISCO = 'tem um risco';
const caiuPor = (...motivos) => f => !!f?.naoDizer?.some(n => n.sobre === 'tarefa' && motivos.some(m => n.motivo?.includes(m)));
export const gestoRetido = caiuPor(POR_TECNICA, POR_RISCO), caiuPorCondicao = caiuPor(POR_CONDICAO);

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
