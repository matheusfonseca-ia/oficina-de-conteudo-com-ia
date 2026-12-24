// The numbers of a Tweet that nobody can tell where they came from. Two lists: the wide one goes to the second reading, which can judge; the
// short one goes to the student, and only has what reads as a claim, because a warning on every slide teaches him to skip it.
// `numerosForaDe` (lib/carrossel.mjs) is the one of "Meu estilo", and stays as it was.
import { semNegrito } from './tweet.mjs';

const ESCALAS = { mil: 1e3, milhão: 1e6, milhões: 1e6, bilhão: 1e9, bilhões: 1e9, trilhão: 1e12, trilhões: 1e12 };
const POR_EXTENSO = { um: 1, uma: 1, dois: 2, duas: 2, três: 3, quatro: 4, cinco: 5, seis: 6, sete: 7, oito: 8, nove: 9, dez: 10 };
const palavras = l => `(?<!\\p{L})(?:${l.join('|')})(?!\\p{L})`;
// 1: the money sign; 2, 3 and 4: a time of the day; 5: a number, 6: its percentage, 7: its scale.
const NUMERO = new RegExp(`(?:((?:R|US)?\\$|€)\\s?)?(?:(\\d{1,2})(?:h(\\d{2})?|:(\\d{2}))(?![\\p{L}\\d])|(\\d+(?:[.,]\\d+)*)(\\s?%|\\s+por cento(?!\\p{L}))?(?:\\s+(${Object.keys(ESCALAS).join('|')})(?!\\p{L}))?)`, 'giu');
const SEM_SENTIDO_SOZINHA = new RegExp(`^${palavras('de do da dos das e ou em no na nos nas que por pra para com sem a o as os à às ao foi foram é mas já até desde se'.split(' '))}`, 'iu');

// "1.500,00" and "1500" are the same; so are "2,5 mil" and "2.500".
function valorDe(n, escala) {
  const semMilhar = /^\d{1,3}(?:\.\d{3})+(?:,\d+)?$/.test(n) ? n.replaceAll('.', '') : n;
  return Number((Number(semMilhar.replace(',', '.')) * (ESCALAS[escala?.toLowerCase()] || 1)).toPrecision(12));
}
// → [{ cru, valores, escrito, hora, dinheiro, porcento, escala, antes, depois }]; `escrito`: with the word that follows, for whoever looks for it.
function ler(texto) {
  return [...texto.matchAll(NUMERO)].map(m => {
    const [tudo, sinal, h, min1, min2, n, porcento, escala] = m, antes = texto.slice(0, m.index), depois = texto.slice(m.index + tudo.length), minutos = min1 || min2 || '00', hora = h !== undefined && Number(h) <= 24;
    const cru = n ?? h, valor = valorDe(cru, escala), dinheiro = !!sinal || /^\s+(?:reais|real|dólar(?:es)?|euros?)(?!\p{L})/iu.test(depois), ano = /^(?:19|20)\d\d$/.test(cru) && !dinheiro && !porcento && !escala;
    const palavra = /^[^\S\n]+(\p{L}[\p{L}-]*)/u.exec(depois)?.[1], junto = palavra && !sinal && !porcento && !ano && h === undefined && !SEM_SENTIDO_SOZINHA.test(palavra) ? ` ${palavra}` : '';
    return { cru, valor, valores: hora ? [`${Number(h)}:${minutos}`, ...(minutos === '00' ? [valor] : [])] : [valor], escrito: tudo.trim() + junto, hora, dinheiro, porcento: !!porcento, escala: !!escala, ano, antes, depois };
  });
}

// What only looks like a number (1️⃣, "G1", "GPT-5", "3D", "24/7", "1." opening a line) and the slide counting itself ("3 passos").
const semEnfeite = texto => semNegrito(texto).replace(/\d\uFE0F?\u20E3/g, ' ').replace(/24\/7/g, ' ').replace(/^\s*\d{1,2}[.)]\s/gm, '').replace(/(?<=(?<!\d)\p{L}-?)\d+(?:[.,]\d+)*/gu, '').replace(/\b\d[DG]\b/g, '')
  .replace(/(?<![\d.,])(?:[1-9]|10)\s+(?=(?:passo|dica|coisa|ideia|lição|lições|pergunta|erro|jeito|motivo|raz(?:ão|ões)|ponto|parte|etapa|regra|sina(?:l|is)|forma|maneira|exemplo|frase|slide)s?(?!\p{L}))/giu, '');
// In the sources "três" is 3 and "mil" alone is 1000.
const comAlgarismos = fonte => fonte.replace(new RegExp(palavras(Object.keys(POR_EXTENSO)), 'giu'), p => POR_EXTENSO[p.toLowerCase()]).replace(/(?<!\d\s?)(?<!\p{L})mil(?!\p{L})/giu, '1 mil');

// Rounded, a number has a source only when the text says it was, and it was rounded to the right side.
function arredondado(n, fonte) {
  const jeito = /(mais de|mais que|acima de|quase|cerca de|perto de|em torno de|aproximadamente)\s+$/i.exec(n.antes)?.[1].toLowerCase(); if (!jeito || !(n.valor > 0)) return false;
  const casas = String(n.valor).replace('.', '').replace(/^0+/, '').replace(/0+$/, '').length, passo = 10 ** (Math.floor(Math.log10(n.valor)) - casas + 1), falta = fonte - n.valor, perto = Math.abs(falta) <= n.valor * 0.2;
  return /^(?:mais|acima)/.test(jeito) ? falta >= 0 && falta < passo : jeito === 'quase' ? falta <= 0 && perto : perto;
}
function semFonte(texto, fontes) {
  const daFonte = fontes.flatMap(f => ler(comAlgarismos(f || ''))), conhecidos = new Set(daFonte.flatMap(n => n.valores));
  return ler(semEnfeite(texto)).filter(n => !n.valores.some(v => conhecidos.has(v)) && !daFonte.some(f => arredondado(n, f.valor)));
}

// A number that is part of a name: right after a word written like a brand (iPhone, ChatGPT), one with a capital in the middle of a sentence, or a
// product everybody knows. The first word of a sentence always has a capital, so there it has to be known.
const CONHECIDOS = new RegExp(palavras('windows office word excel android galaxy pixel kindle chrome photoshop linux ubuntu python java xbox claude opus sonnet haiku gemini llama'.split(' ')), 'iu');
const NUNCA_NOME = new RegExp(palavras('em só de com as os e a o no na por mais foram são'.split(' ')), 'iu');
function parteDeNome({ antes }) {
  const m = /(?<!\p{L})(\p{L}+)[^\S\n]$/u.exec(antes); if (!m) return false;
  const palavra = m[1], comeca = /(?:^|[.!?…:"“”\n]|\p{Extended_Pictographic}\uFE0F?)\s*$/u.test(antes.slice(0, m.index));
  if (CONHECIDOS.test(palavra)) return true;
  return !NUNCA_NOME.test(palavra) && (/\p{Ll}\p{L}*\p{Lu}|^\p{Lu}{2,4}$/u.test(palavra) || (!comeca && /^\p{Lu}/u.test(palavra)));
}
function afirma(n, anoDeAgora) {
  const { antes, depois, valor } = n;
  if (n.hora || /^[ºª°]/.test(depois) || /#$/.test(antes)) return false;
  if (n.porcento) return valor !== 100;
  if (n.dinheiro || n.escala) return true;
  if (/^\s+horas?(?!\p{L})/iu.test(depois) && (valor === 24 || /(?<!\p{L})às\s$/iu.test(antes))) return false;
  if (/(?<!\d\s)(?<!\p{L})anos\s$/iu.test(antes) && valor % 10 === 0) return false; // "Anos 90"
  if (/(?<!\p{L})(?:passo|slide|dica|parte|etapa|regra|erro|aula|capítulo)\s$/iu.test(antes)) return false;
  if (n.ano) return valor !== anoDeAgora && !CONHECIDOS.test(antes.split(/\s+/).at(-2) || '');
  return valor > 10 && !parteDeNome(n);
}

const semRepetir = l => [...new Set(l.map(n => n.escrito))];
export const numerosSemFonte = (texto, fontes) => semRepetir(semFonte(texto, fontes));
// `agora`: whose year needs no source.
export const afirmacoesSemFonte = (texto, fontes, agora = new Date()) => semRepetir(semFonte(texto, fontes).filter(n => afirma(n, agora.getFullYear())));
export const avisoDosNumeros = l => `Não achei de onde ${l.length > 1 ? 'saíram' : 'saiu'} ${l.length > 1 ? `${l.slice(0, -1).join(', ')} e ${l.at(-1)}` : l[0]}. Confira antes de aprovar.`;
