// Every sentence of a text that is going out, with a number, so whoever checks answers for each one and the Oficina knows when one was skipped: the short
// sentence between two scenes ("Ele não sabia.") was where the worst errors of the real runs were, and nobody had pointed at it.
import { acharTrecho, pedacosDe } from './passagem.mjs';
import { semNegrito } from './tweet.mjs';

const FIM = /(?<!(?<!\p{L})(?:Dra?|Sra?|Srta|Profa?|Av|St|Jr|Ltda|Cia|Inc|\p{Lu}))([.!?…]+["”’')]*)\s+/gu, LETRA = /[\p{L}\p{N}]/u;
export const frasesDe = texto => semNegrito(texto).replace(FIM, '$1\n').split('\n').map(x => x.trim()).filter(x => LETRA.test(x));
// `textos`: [{ id, texto }] → [{ n: "s2.1", id, frase }]
export const numerar = textos => textos.flatMap(({ id, texto }) => frasesDe(texto).map((frase, i) => ({ n: `${id}.${i + 1}`, id, frase })));

// What a sentence may be, when it is not something that happened or is true out there.
const FORA = { opinião: /^opini/i, conselho: /^(?:conselho|instru)/i, tarefa: /^tarefa/i, pergunta: /^pergunta/i, convite: /^(?:convite|chamada)/i, imaginado: /^imagin/i, 'do dono': /^d[oa] don/i };
export const REGRA_DO_APOIO = `Responda por TODAS as frases numeradas, cada uma uma vez, em "frases":
- A frase conta algo como acontecido, ou dá algo como verdadeiro no mundo: {"n": "...", "apoio": "..."}. "apoio" é a passagem que diz AQUILO, copiada letra por letra, na língua em que está, de 4 a 60 palavras. Não traduza e não resuma: a Oficina procura essas palavras no texto, e apoio que não está lá conta como invenção. Passagem que só fala do mesmo assunto não é apoio. Ninguém diz aquilo: "apoio": null. Uma frase com duas afirmações precisa das duas passagens, separadas por " [...] ".
- A frase não afirma nada disso: {"n": "...", "fora": "..."}, sem "apoio", com um destes: ${Object.keys(FORA).map(x => `"${x}"`).join(', ')}. "opinião" também é o comentário e o suspense que não contam nada; "tarefa", a ação que o texto manda quem lê fazer; "conselho", qualquer outra recomendação; "imaginado", a situação de quem lê; "do dono", o que ele conta de si, dos clientes e do que oferece. Afirmação no meio de uma opinião continua sendo afirmação.
- Frase curta de ligação também conta ("Ele não sabia.", "ficou assim até o fim"): são as que mais mentem, porque ninguém repara.`;

// Every piece has to be in one of the texts, word for word.
// The whole of it first: the page may have dots of its own.
export const provado = (apoio, fontes) => { const esta = p => fontes.some(t => acharTrecho(p, t, { exato: true, inteiro: true })), l = pedacosDe(apoio); return l.length > 0 && (esta(apoio) || l.every(esta)); };
const achada = x => x && typeof x.apoio === 'string' && x.apoio.trim();
// `frases`: what was numbered; `lista`: the answer; `fontes`: the texts that prove; `aceita(x)`: proof that is in none of them and still counts. → { semApoio: [the ones nothing proves], faltam: [the ones it said nothing of] }
export function lerApoios(lista, frases, fontes, aceita = () => false) {
  const por = new Map((Array.isArray(lista) ? lista : []).filter(x => x && typeof x === 'object').map(x => [String(x.n ?? '').trim(), x])), semApoio = [], faltam = [];
  for (const f of frases) {
    const x = por.get(f.n);
    if (x && x.apoio === null) semApoio.push(f); // whatever else it says of the sentence
    else if (achada(x)) { if (!provado(x.apoio, fontes) && !aceita(x)) semApoio.push(f); }
    else if (x && typeof x.fora === 'string' && Object.values(FORA).some(r => r.test(x.fora.trim()))) continue;
    else faltam.push(f);
  }
  return { semApoio, faltam };
}
