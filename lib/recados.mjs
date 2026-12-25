// What the Oficina says about a whole carousel (`recado`), one message in each line, so that the final screen can show them one by one. (Older ones are
// all in the same line, and that is why a message is looked for inside the text.) One that speaks of something still open stays until that is
// solved, or until the story or the image it is about is another; the rest is about what was just asked, and goes away with the next request.
import { CAPA_SEM_IMAGEM, NAO_ACHEI, NAO_ACHEI_OUTRA } from './arte-do-tweet.mjs';
import { SEM_CONFERIR_LEGENDAS } from './conferir-legendas.mjs';
import { FALTOU_PAGINA, oQueVende, SEM_CONFERENCIA } from './conferir-nas-paginas.mjs';
import { semNegrito } from './tweet.mjs';

const emRecados = l => l.filter(Boolean).join('\n') || null;
export const emLista = l => (l.length > 1 ? `${l.slice(0, -1).join(', ')} e ${l.at(-1)}` : `${l[0]}`);
// `ditos`: message → the revision in which it was last said. Said again, it is news, also in the same words: the screen shows it to whoever had read it.
export function juntarRecado(c, texto) { if (!c.recado?.includes(texto)) c.recado = emRecados([c.recado, texto]); (c.ditos ||= {})[texto] = c.revisao; }
// What a request leaves: the new messages first, then the ones of before that stay.
export function trocarRecados(c, novos, ficam = null) { c.recado = null; for (const r of novos.filter(Boolean)) juntarRecado(c, r); c.recado = emRecados([c.recado, ficam]); }
const semFrase = (recado, frase) => (recado || '').replace(frase, '').replace(/ {2,}/g, ' ').replace(/ ?\n\s*/g, '\n').trim() || null;
export function tirarRecados(c, ...frases) { for (const f of frases) if (c.recado?.includes(f)) c.recado = semFrase(c.recado, f); }

// ---- the story ----
export const PARECIDA = 'A história é parecida com o tema, mas não é igual. Se não servir, use Contar outra história.';
// No story of somebody: the text puts whoever reads in a situation, and the owner may know one. 'sem-busca' is any research that gave nothing to work
// with (no internet, took too long, an answer that could not be read), so it only says what is true of all. `comFatos`: there are pages of what helps.
export const semHistoriaPraContar = (motivo, comFatos) => [motivo === 'sem-busca' ? 'Desta vez a pesquisa de uma história real não deu certo, então o texto parte de uma situação que o seu público conhece.' : 'Não achei uma história real completa que combinasse com esse tema, então o texto parte de uma situação que o seu público conhece.',
  comFatos && 'Os dados que entraram têm o link em De onde veio.', motivo === 'sem-busca' ? 'Pra tentar de novo, use Contar outra história.' : 'Se você lembra de um caso bom, escreva em Contar outra história.'].filter(Boolean).join(' ');
const SEM_HISTORIA = /(?:Desta vez a pesquisa de uma história real|Não achei uma história real completa)[^\n]*?Contar outra história\./;

// ---- the ones with the number of a slide ----
const semResposta = n => `O texto não responde direto à pergunta do tema. Se você tem essa resposta, ponha no slide ${n}.`, SEM_RESPOSTA = /O texto não responde direto à pergunta do tema\. Se você tem essa resposta, ponha no slide (\d+)\./g;
// `virada`: the number of the slide where the answer would be; without it, the one before the task.
export function faltaResposta({ slides, tarefa, virada }) {
  const ultimo = slides.length - 1, daTarefa = slides.findIndex(s => s.id === tarefa?.slide);
  return semResposta(Number.isInteger(virada) && virada > 1 && virada <= ultimo ? virada : Math.max(2, daTarefa > 0 ? daTarefa : ultimo - 1));
}
export const semRespostaNoTexto = recado => (recado || '').search(SEM_RESPOSTA) >= 0;
export const mudeiOTexto = quais => `Conferi a história nas páginas e mudei o texto ${quais.length > 1 ? `dos slides ${emLista(quais)}. Se você tinha corrigido algum deles à mão, veja se continua certo.` : `do slide ${quais[0]}. Se você tinha corrigido esse texto à mão, veja se continua certo.`}`;
const MUDEI = /Conferi a história nas páginas e mudei o texto (?:do slide|dos slides) (\d+(?:(?:, | e )\d+)*)\. Se você tinha corrigido (?:algum deles|esse texto) à mão, veja se continua certo\./g;
export const saiuDasOpcoes = (fotos, n, cabem) => `${fotos > 1 ? `${fotos} fotos suas saíram` : 'Uma foto sua saiu'} das opções do slide ${n}, onde só cabem ${cabem}. Pra usar de novo, escolha nas suas fotos ou mande outra vez.`;
const SAIU = /(?:Uma foto sua saiu|\d+ fotos suas saíram) das opções do slide (\d+), onde só cabem[^\n]*?outra vez\./g;
const textoDe = s => Object.values(s.campos).flat().join('\n'), palavras = t => (semNegrito(t).toLowerCase().match(/[\p{L}\p{N}]+/gu) || []).join(' ');
export const comoEstao = slides => slides.map(s => ({ id: s.id, texto: palavras(textoDe(s)) }));
// The slides changed (`antes`: comoEstao() of the ones of before): the number goes along with its slide, and the message goes away with the slide, or
// when somebody wrote other words in the one that was missing the answer. A comma is not an answer, nor is what the Roteiro changed on a request
// (`aMao` false): "shorter" changes the words too.
export function acertarRecados(c, antes, { aMao = true } = {}) {
  if (!c.recado) return; const agora = comoEstao(c.slides), ditos = {};
  const acertar = (re, dizer, resolvido = () => false) => { c.recado = c.recado.replace(re, (frase, numeros) => {
    const eram = numeros.match(/\d+/g).map(n => antes[n - 1]).filter(Boolean), quais = eram.map(s => agora.findIndex(x => x.id === s.id) + 1).filter(Boolean).sort((a, b) => a - b);
    const nova = !quais.length || resolvido(eram[0], agora[quais[0] - 1]) ? '' : dizer(quais, frase); if (nova && c.ditos?.[frase] !== undefined) ditos[nova] = c.ditos[frase]; return nova;
  }); };
  acertar(SEM_RESPOSTA, ([n]) => semResposta(n), (era, e) => aMao && era.texto !== e.texto); acertar(MUDEI, mudeiOTexto); acertar(SAIU, ([n], frase) => frase.replace(/do slide \d+/, `do slide ${n}`));
  c.recado = semFrase(c.recado, ''); if (c.ditos) Object.assign(c.ditos, ditos);
}

// ---- what stays ----
// The same story, or none: what whoever approves has to weigh about it.
const daHistoria = recado => [SEM_HISTORIA.exec(recado || '')?.[0], PARECIDA, oQueVende(recado)];
const osQueEstao = (recado, l) => emRecados(l.filter(r => r && recado?.includes(r)));
// After a request that does not change the story. Nobody checked the captions since, nor the other slides (`historia` false: all of them were).
export const recadoQueFica = (recado, { historia = true } = {}) => osQueEstao(recado, [...daHistoria(recado), ...(recado?.match(SEM_RESPOSTA) || []), ...(historia ? [SEM_CONFERENCIA, FALTOU_PAGINA] : []), CAPA_SEM_IMAGEM, SEM_CONFERIR_LEGENDAS]);
// In the other look the images are chosen again, and only a Tweet has "Contar outra história".
export const recadoNoOutroVisual = (recado, visual) => (visual === 'tweet' ? osQueEstao(recado, daHistoria(recado)) : oQueVende(recado) || null);
// An image that somebody put by hand: the search that found none is over.
export const chegouImagem = c => tirarRecados(c, NAO_ACHEI, NAO_ACHEI_OUTRA);
export const capaComImagem = c => { if (c.slides[0]?.imagem) tirarRecados(c, CAPA_SEM_IMAGEM); };
