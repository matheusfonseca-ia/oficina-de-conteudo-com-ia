// The task a Tweet gives to whoever reads: the smallest version of what the person of the story did. In the sixth real run every problem of substance was in it,
// because it came from another search and not from the story. The student also has to look at it before publishing, so the Oficina knows where it is.
import { frasesDe } from './frase-por-frase.mjs';
import { semNegrito } from './tweet.mjs';

export const MAX_DA_TAREFA = 25; // words
const nu = v => semNegrito(v).normalize('NFC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim(), palavras = v => nu(v).split(' ').filter(Boolean);
const textoDe = s => Object.values(s.campos).flat().join('\n');

// ---- what is wrong with it, by its words ----
// "se" asks something when a verb of finding out came before it in the same clause ("olha embaixo das folhas se tem bicho"), and is a condition when it opens the
// sentence, or comes after a comma or an "e", whatever the verb. A verb that only exists in a condition ("se chover") is one in both places.
const SE = /(?<![\p{L}-])se(?![\p{L}-])/giu, DESCOBRIR = /(?<!\p{L})(?:v[êe]|vej\p{L}*|ver|olh\p{L}*|observ\p{L}*|chec\p{L}*|confer\p{L}*|confir\p{L}*|verifi\p{L}*|pergunt\p{L}*|anot\p{L}*|escrev\p{L}*|sab\p{L}*|descobr\p{L}*|repar\p{L}*|not[ae]\p{L}*|perceb\p{L}*|decid\p{L}*|lembr\p{L}*|marc\p{L}*|di[zg]\p{L}*|test\p{L}*|cont[ae]\p{L}*|combin\p{L}*)(?!\p{L})/iu;
const SO_CONDICAO = /^\s+(?:(?:não|já|ainda|ela|ele|elas|eles|você|isso|alguém|(?:as?|os?|sua|seu)\s+\p{L}+)\s+)?(?:for|forem|tiver\p{L}*|estiver\p{L}*|houver|der|derem|quiser\p{L}*|puder\p{L}*|vier\p{L}*|fizer\p{L}*|chover|murchar|sobrar|faltar|precisar|acontecer|crescer|secar|cair|passar)(?!\p{L})/iu;
const DEPOIS = /^\s+(?:não|já|ainda|ela|ele|elas|eles|você|as?|os?|sua|seu|tem|está|uma?|alguém)(?!\p{L})/iu, DE_SI = /^\s+(?:pergunt|lembr|imagin|organiz|prepar)[ae](?!\p{L})/iu; // "se pergunta o que matou a última"
const OUTRAS = /(?<!\p{L})(?:desde que|a não ser que|a menos que|contanto que|exceto se|menos se|caso (?:as?|os?|ela|ele|você|não|seja|tenha|esteja|haja))(?!\p{L})/iu;
function temCondicao(frase) {
  const v = semNegrito(frase); if (OUTRAS.test(v)) return true;
  return frasesDe(v).some(f => [...f.matchAll(SE)].some(m => {
    const antes = f.slice(0, m.index), depois = f.slice(m.index + 2), oracao = antes.split(/[,;:()]/).at(-1); if (DE_SI.test(depois)) return false;
    if (!oracao.trim() || /(?<!\p{L})e\s+$/iu.test(oracao) || SO_CONDICAO.test(depois)) return true;
    return !DESCOBRIR.test(oracao) && DEPOIS.test(depois);
  }));
}
export const condicaoDaTarefa = frase => (temCondicao(frase) ? 'só é verdade com uma condição' : null);
export function tamanhoDaTarefa(frase) { const n = palavras(frase).length; return n > MAX_DA_TAREFA ? `tem ${n} palavras, e o máximo é ${MAX_DA_TAREFA}` : null; }
export const defeitosDaTarefa = frase => [condicaoDaTarefa(frase), tamanhoDaTarefa(frase)].filter(Boolean);
// Words that are only said by who is teaching a rule, and orders to pay, declare or water something. Short on purpose: whoever checks says the rest.
const TECNICA = /(?<!\p{L})(?:carnê-leão|pró-labore|darf|alíquotas?|dedu(?:z|ç)\p{L}*|retificador\p{L}*|remédios?|suplement\p{L}*|dos(?:e|es|agem)|saco plástico|adub\p{L}*|enraiz\p{L}*|estacas?|\d+(?:[.,]\d+)?[^\S\n]?(?:mg|g|gramas?|ml|calorias|kcal)|até o dia \d+|em até (?:\d+|uma|duas|três|quatro|cinco|seis) (?:minutos?|horas?|dias?|semanas?|mes(?:es)?|mês))(?!\p{L})/iu;
const ORDEM_TECNICA = /(?:^|[,.;:]\s+|(?<!\p{L})(?:e|hoje|depois|então|aí)\s+)(?:pag(?:a|ue)|declar[ae]|reg(?:a|ue)|molh[ae]|aplic(?:a|que)|tom[ae]) (?!nota)\p{L}+/iu;
export const pareceTecnica = frase => { const v = semNegrito(frase); return TECNICA.test(v) || ORDEM_TECNICA.test(v); };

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
