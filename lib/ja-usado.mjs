// The parts of a Tweet that make two posts of the same person look like one: how it opens, how the story comes in, what he says of himself, the task and
// the invitation. Found by where they are and by their words, because nobody marks them; missing one only means it may be said again.
import { semNegrito } from './tweet.mjs';

const frases = texto => semNegrito(texto).replace(/\s*\n+\s*/g, '\n').split(/(?<=[.!?…]["”']?)\s+|\n/).map(f => f.trim()).filter(Boolean);
const linha = texto => semNegrito(texto).replace(/\s+/g, ' ').trim();
const DE_SI = /(?<!\p{L})(?:eu|meus?|minhas?|mim|comigo)(?!\p{L})/iu, FALA = /["“][^"”]*["”]/g; // what is between quotation marks was said by somebody else
const TAREFA = /^(?:hoje|agora|então|nesta semana|esta semana|amanhã|da próxima vez|antes de)(?!\p{L})/iu;
// `textos`: of the slides, in order; `daTarefa`: the task, when the Oficina knows which sentence it is. → [[oque, texto], …]
export function oQueUsou(textos, daTarefa) {
  const meio = textos.slice(1, -1), deSi = meio.flatMap(frases).filter(f => DE_SI.test(f.replace(FALA, ''))), finais = meio.slice(-2).flatMap(frases), tarefa = daTarefa || finais.find(f => TAREFA.test(f)) || (meio.length > 1 ? frases(meio.at(-1))[0] : '');
  return [['Capa', linha(textos[0])], ['Começo do slide 2', frases(textos[1] || '')[0]], ['Ele falando de si', deSi.join(' ')], ['Começo da tarefa', tarefa], ['Último slide', textos.length > 1 ? linha(textos.at(-1)) : '']].filter(([, t]) => t);
}
