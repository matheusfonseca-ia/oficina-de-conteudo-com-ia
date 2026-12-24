// The numbers of a Tweet that nobody can tell where they came from. Two lists: the wide one goes to the second reading, which can judge; the
// short one goes to the student, and only has what reads as a claim, because a warning on every slide teaches him to skip it.
// `numerosForaDe` (lib/carrossel.mjs) is the one of "Meu estilo", and stays as it was.
import { semNegrito } from './tweet.mjs';

const ESCALAS = { k: 1e3, mi: 1e6, bi: 1e9, mil: 1e3, milhão: 1e6, milhões: 1e6, bilhão: 1e9, bilhões: 1e9, trilhão: 1e12, trilhões: 1e12 };
const palavras = l => `(?<!\\p{L})(?:${l.join('|')})(?!\\p{L})`;
// What a million or a billion goes on with: "1 milhão e 200 mil", "2 milhões e meio". It is one number.
const ESPACO = '[^\\S\\n]+', RESTO_DO_MILHAO = `(?<=mi|bi|lhão|lhões)((?:${ESPACO}(?:e${ESPACO})?\\d{1,3}\\s?(?:mil|(?:mi|bi)lh(?:ão|ões))(?!\\p{L}))+|${ESPACO}e${ESPACO}mei[oa](?!\\p{L}))`;
// 1: the money sign; 2, 3 and 4: a time of the day; 5: a number, 6: its percentage, 7: its scale, 8: the rest of a million.
const NUMERO = new RegExp(`(?:((?:R|US)?\\$|€)\\s?)?(?:(\\d{1,2})(?:h(\\d{2})?|:(\\d{2}))(?![\\p{L}\\d])|(\\d+(?:[.,]\\d+)*)(\\s?%|\\s*por\\s?cento(?!\\p{L})|\\s+pontos?\\s+p[eo]rcentua(?:l|is)(?!\\p{L})|\\s?p\\.p\\.)?(?:(k|\\s?(?:mil|mi|bi|(?:mi|bi|tri)lh(?:ão|ões)))(?!\\p{L})(?:${RESTO_DO_MILHAO})?)?)`, 'giu');
// What is counted comes in the plural ("480 bolos"). These end in "s" too, and are not counted.
const NAO_SE_CONTA = /^(?:mais|menos|mas|às|aos|das|dos|nas|nos|as|os|apenas|depois|antes|pois|após|atrás|através|todos|todas|vamos|temos|somos|fomos|estamos|seus|suas|meus|minhas)$/iu;
const PERTO = 60; // how much of the text around a number says what it is

// "1.500,00" and "1500" are the same; so are "2,5 mil" and "2.500".
function valorDe(n, escala) {
  const semMilhar = /^\d{1,3}(?:\.\d{3})+(?:,\d+)?$/.test(n) ? n.replaceAll('.', '') : n;
  return Number((Number(semMilhar.replace(',', '.')) * (ESCALAS[escala?.trim().toLowerCase()] || 1)).toPrecision(12));
}
const somaDoResto = (resto, escala) => (!resto ? 0 : /mei[oa]$/i.test(resto) ? ESCALAS[escala.trim().toLowerCase()] / 2 : [...resto.matchAll(/(\d+)\s?(\p{L}+)/gu)].reduce((soma, [, n, e]) => soma + valorDe(n, e), 0));
// → [{ cru, valores, escrito, hora, dinheiro, porcento, escala, antes, depois }]; `escrito`: with the word that follows, for whoever looks for it.
function ler(texto) {
  return [...texto.matchAll(NUMERO)].map(m => {
    const [tudo, sinal, h, min1, min2, n, porcento, escala, resto] = m, fim = m.index + tudo.length, antes = texto.slice(Math.max(0, m.index - PERTO), m.index), depois = texto.slice(fim, fim + PERTO), minutos = min1 || min2 || '00', hora = h !== undefined && Number(h) <= 24;
    const cru = n ?? h, valor = valorDe(cru, escala) + somaDoResto(resto, escala), dinheiro = !!sinal || /^\s+(?:reais|real|dólar(?:es)?|euros?)(?!\p{L})/iu.test(depois), ano = /^(?:19|20)\d\d$/.test(cru) && !dinheiro && !porcento && !escala;
    const palavra = /^[^\S\n]+(\p{L}[\p{L}-]*)/u.exec(depois)?.[1], junto = palavra && !sinal && !porcento && !ano && h === undefined && /s$/i.test(palavra) && !NAO_SE_CONTA.test(palavra) ? ` ${palavra}` : '';
    return { cru, valor, valores: hora ? [`${Number(h)}:${minutos}`, ...(minutos === '00' ? [valor] : [])] : [valor], escrito: tudo.trim() + junto, hora, dinheiro, porcento: !!porcento, escala: !!escala, ano, antes, depois };
  });
}

// "4K" is image quality only when a word about image comes right before, on the same line ("tela 4K", "grava as aulas em 4K"); otherwise it is 4,000.
// Even there, what is counted ("no vídeo 4K pessoas") or paid by the month is a claim.
const IMAGEM = 'v[ií]deos?|telas?|tvs?|c[âa]meras?|resolu(?:ção|ções)|qualidade|monitor(?:es)?|imagem|imagens|filmagem|gravaç(?:ão|ões)|projetor(?:es)?|webcam';
const FILMAR = '(?:(?:re)?grav|film|edit|export|renderiz|assist|transmit)\\p{L}*(?:[^\\S\\n](?:tudo|sempre|só|(?:[oa]s?|uma?|cada|(?:me|se)us?|minhas?|suas?)[^\\S\\n]\\p{L}+))?';
const QUALIDADE_DE_IMAGEM = new RegExp(`(?=[48]k)(?<=(?<!\\p{L})(?:(?:${IMAGEM})(?:[^\\S\\n]em)?|(?:resolução|qualidade)(?::|[^\\S\\n]de)|${FILMAR}[^\\S\\n]em)[^\\S\\n])[48]k(?:[^\\S\\n](?:e|ou)[^\\S\\n][48]k)?(?![\\p{L}\\d]|\\s+(?:de\\s+)?(?:gente(?!\\p{L})|(?!(?:mais|menos|mas|às|aos|das|dos|nas|nos|as|os|depois|antes|pois)(?!\\p{L}))\\p{L}+s(?!\\p{L}))|\\s+por\\s+(?:mês|semana|dia|ano)(?!\\p{L}))`, 'giu');
// What only looks like a number (1️⃣, "G1", "GPT-5", "3D", "24/7", "4K", "1." opening a line) and the slide counting itself ("3 passos").
const semEnfeite = texto => semNegrito(texto).replace(/\d\uFE0F?\u20E3/g, ' ').replace(/24\/7|50\/50/g, ' ').replace(/^\s*\d{1,2}[.)]\s/gm, '').replace(/(?<=(?<!\d)\p{L}-?)\d+(?:[.,]\d+)*/gu, '').replace(/\b\d[DG]\b/g, '').replace(QUALIDADE_DE_IMAGEM, '')
  .replace(/(?<![\d.,])(?:[1-9]|10)\s+(?=(?:passo|dica|coisa|ideia|lição|lições|pergunta|erro|jeito|motivo|raz(?:ão|ões)|ponto(?!s?\s+p[eo]rcentua)|parte|etapa|regra|sina(?:l|is)|forma|maneira|exemplo|frase|slide)s?(?!\p{L}))/giu, '');
// ---- numbers in words, only in the sources: who speaks says "trezentos bolos", and the slide has 300
const UNIDADES = { um: 1, uma: 1, dois: 2, duas: 2, três: 3, tres: 3, quatro: 4, cinco: 5, seis: 6, sete: 7, oito: 8, nove: 9 };
const ATE_19 = { dez: 10, onze: 11, doze: 12, treze: 13, quatorze: 14, catorze: 14, quinze: 15, dezesseis: 16, dezessete: 17, dezoito: 18, dezenove: 19 };
const DEZENAS = { vinte: 20, trinta: 30, quarenta: 40, cinquenta: 50, sessenta: 60, setenta: 70, oitenta: 80, noventa: 90 };
const CENTENAS = Object.fromEntries(['duzent', 'trezent', 'quatrocent', 'quinhent', 'seiscent', 'setecent', 'oitocent', 'novecent'].flatMap((c, i) => [[`${c}os`, (i + 2) * 100], [`${c}as`, (i + 2) * 100]]));
const VALE = { ...UNIDADES, ...ATE_19, ...DEZENAS, ...CENTENAS, cem: 100, cento: 100 };
const POR_EXTENSO = (() => {
  const uma = o => `(?:${Object.keys(o).join('|')})(?!\\p{L})`, sp = '(?:[^\\S\\n]+|[^\\S\\n]*\\n[^\\S\\n]*)', e = `${sp}e${sp}`; // a line may break in the middle, a paragraph may not
  // "vinte e poucos", "cento e um pouco": nobody knows how many.
  const vago = `${e}(?:pouc[oa]s?|tant[oa]s?|mei[oa]|uns|umas|um${sp}(?:pouco|bocado|tanto)|algo|algum\\p{L}*|quebrad[oa]s?|pico|l[áa]${sp}vai)(?!\\p{L})(?:${sp}mil(?!\\p{L}))?`;
  const unidade = `(?!um${sp}(?:pouco|bocado|tanto)(?!\\p{L}))${uma(UNIDADES)}`, ate99 = `(?:${uma(DEZENAS)}(?:${e}${unidade})?|${uma(ATE_19)}|${unidade})`;
  // "dez por cento e vinte clientes" is 10% and 20 clients; "vendi por cento e vinte" is 120.
  const numero = `(?:\\d|(?<!\\p{L})(?:${Object.keys(VALE).join('|')}|mil|(?:tri|bi|mi)lh(?:ão|ões)|mei[oa]|pouc[oa]s|tant[oa]s))`, cento = `(?=cento)(?<!${numero}\\s+por\\s+)cento(?!\\p{L})`;
  const centena = `(?:${cento}${e}${ate99}|${uma(CENTENAS)}(?:${e}${ate99})?)`, ate999 = `(?:${centena}|cem(?!\\p{L})|${ate99})`, resto = `(?:${e}${ate999}|${sp}${centena})`;
  // Millions and billions, with what comes after them: digits and words may be mixed ("1 milhão e duzentos mil").
  const n3 = `(?:${ate999}|(?<![\\d.,])\\d{1,3})\\s*`, escala = '(?:tri|bi|mi)lh(?:ão|ões)(?!\\p{L})', liga = `(?:${e}|${sp})`, fim = `(?:${e}mei[oa](?!\\p{L})|${liga}(?:${n3})?mil(?!\\p{L})${resto}?|${resto})`;
  const grande = `${n3}${escala}(?:(?:${liga}${n3}${escala})+${fim}?|${fim})`;
  return new RegExp(`(?<!\\p{L})(?:${grande}|(?<![\\d.,])(\\d{1,3})\\s?mil(?!\\p{L})${resto}|(?:${ate999}${sp})?(?<!\\d\\s?)mil(?!\\p{L})${resto}?|${ate999}|${cento}(?=${vago}))(${vago})?`, 'giu');
})();
// "trezentos e vinte mil e dez" → 320010; "dois milhões e meio" → 2500000. "cento" alone ("por cento") is no number, and "3 mil e duzentos" goes on proving 3 mil.
function emAlgarismos(tudo, milhares, vago) {
  if (vago) return tudo;
  let total = 0, mil = 0, agora = 0, escala = 0;
  for (const p of tudo.toLowerCase().match(/\d+|\p{L}+/gu)) {
    if (p === 'mil') { mil = (agora || 1) * 1000; agora = 0; } else if (/^mei[oa]$/.test(p)) total += escala / 2;
    else if (ESCALAS[p]) { escala = ESCALAS[p]; total += (mil + agora) * escala; mil = agora = 0; } else if (p !== 'e') agora += VALE[p] ?? Number(p);
  }
  return `${milhares ? `${milhares} mil ` : ''}${total + mil + agora}`;
}
const comAlgarismos = fonte => fonte.replace(POR_EXTENSO, emAlgarismos).replace(/(\d+)\s+vírgula\s+((?:zero\s+)*)(\d+)/giu, (_, n, zeros, resto) => `${n},${'0'.repeat(zeros.match(/zero/gi)?.length || 0)}${resto}`);

// What can prove a number: a percentage, only another one; money, other money or a number as big as money gets ("faturou 1,5 milhão"). The rest, any.
const prova = (n, f) => (n.porcento ? f.porcento : !n.dinheiro || f.dinheiro || f.escala || f.valor >= 1000);
// Rounded, a number has a source only when the text says it was, and it was rounded to the right side. → does this source value fit?
function arredondamento({ antes, valor }) {
  const jeito = valor > 0 && /(mais de|mais que|acima de|quase|cerca de|perto de|em torno de|aproximadamente)\s+$/i.exec(antes)?.[1].toLowerCase(); if (!jeito) return null;
  const algarismos = String(valor).replace('.', '').replace(/^0+|0+$/g, '').length, passo = 10 ** (Math.floor(Math.log10(valor)) - algarismos + 1), perto = valor * 0.2;
  if (/^(?:mais|acima)/.test(jeito)) return fonte => fonte >= valor && fonte < valor + passo;
  return jeito === 'quase' ? fonte => fonte <= valor && fonte >= valor - perto : fonte => Math.abs(fonte - valor) <= perto;
}
function semFonte(texto, fontes) {
  const daFonte = fontes.flatMap(f => ler(comAlgarismos(f || ''))), porTipo = new Map(); // read once for each kind, and not for each number of the slide
  const provas = n => {
    const tipo = n.porcento ? 'porcento' : n.dinheiro ? 'dinheiro' : 'outro';
    if (!porTipo.has(tipo)) { const l = daFonte.filter(f => prova(n, f)); porTipo.set(tipo, { iguais: new Set(l.flatMap(f => f.valores)), valores: l.map(f => f.valor) }); }
    return porTipo.get(tipo);
  };
  return ler(semEnfeite(texto)).filter(n => {
    const { iguais, valores } = provas(n); if (n.valores.some(v => iguais.has(v))) return false;
    const serve = arredondamento(n); return !serve || !valores.some(serve);
  });
}

// A number that is part of a name: right after a word written like a brand (iPhone, ChatGPT), one with a capital in the middle of a sentence, or a
// product everybody knows. The first word of a sentence always has a capital, so there it has to be known.
const CONHECIDOS = new RegExp(palavras('windows office word excel android galaxy pixel kindle chrome photoshop linux ubuntu python java xbox claude opus sonnet haiku gemini llama'.split(' ')), 'iu');
const NUNCA_NOME = new RegExp(palavras('em só de com as os e a o no na por mais foram são lei leis artigo decreto súmula'.split(' ')), 'iu');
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
  if (n.dinheiro || n.escala) return valor > 0;
  if (/^\s?(?:min(?:uto)?s?|seg(?:undo)?s?|s|graus?)(?!\p{L})/iu.test(depois)) return false;
  if (valor <= 31 && /(?<!\p{L}|(?:por|ao|cada) )dia\s$/iu.test(antes)) return false; // "dia 15", but not "por dia 40 clientes"
  if (/^\s+horas?(?!\p{L})/iu.test(depois) && (valor === 24 || /(?<!\p{L})às\s$/iu.test(antes))) return false;
  if (/(?<!\d\s)(?<!\p{L})anos\s$/iu.test(antes) && valor % 10 === 0) return false; // "Anos 90"
  if (n.ano) return valor !== anoDeAgora && !CONHECIDOS.test(antes.split(/\s+/).at(-2) || '');
  if (/(?<!\p{L})(?:passo|slide|dica|parte|etapa|regra|erro|aula|capítulo)\s$/iu.test(antes)) return false;
  return valor > 10 && !parteDeNome(n);
}

// The numbers a text gained, as they are written: what the student types by hand is his, and needs no other source. The ones that were already
// there prove nothing, even when he changed the words around them. "40%" and "40" are not the same.
export function numerosNovos(antes, agora) {
  const tinha = chavesDe(antes);
  return [...new Set(ler(semEnfeite(agora)).filter(n => !tinha.has(chaveDe(n))).map(n => (n.dinheiro && !ler(n.escrito)[0].dinheiro ? `R$ ${n.escrito}` : n.escrito)))]; // "1 real" is written down as money too
}
// `lista` (what `numerosNovos` answered before) without the numbers that were in `antes` and are not in `agora`.
export function semOsQueSairam(lista, antes, agora) {
  const tinha = chavesDe(antes), ficou = chavesDe(agora);
  return lista.filter(x => [...chavesDe(x)].every(k => !tinha.has(k) || ficou.has(k)));
}
const chaveDe = n => [n.valores[0], n.porcento, n.dinheiro].join(), chavesDe = texto => new Set(ler(semEnfeite(texto)).map(chaveDe));
// The numbers of a carousel that are the student's own: typed on a slide, or in a request he wrote.
export const numerosDoAluno = c => [...(c.digitados || []), ...(c.numerosDoPedido || [])];
const semRepetir = l => [...new Set(l.map(n => n.escrito))];
export const numerosSemFonte = (texto, fontes) => semRepetir(semFonte(texto, fontes));
// `agora`: whose year needs no source.
export const afirmacoesSemFonte = (texto, fontes, agora = new Date()) => semRepetir(semFonte(texto, fontes).filter(n => afirma(n, agora.getFullYear())));
export const avisoDosNumeros = l => `Não achei de onde ${l.length > 1 ? 'saíram' : 'saiu'} ${l.length > 1 ? `${l.slice(0, -1).join(', ')} e ${l.at(-1)}` : l[0]}. Confira antes de aprovar.`;
