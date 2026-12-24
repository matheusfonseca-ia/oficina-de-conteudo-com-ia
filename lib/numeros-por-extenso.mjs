// Reads the numbers of a text in Portuguese, in words, in digits or mixed: "mil e duzentos", "1 milhão e 200 mil", "dois vírgula cinco". Pure.
// It walks from word to word, and a part only joins the number that is open when it may follow it: hundreds, then tens, then units; and a
// scale smaller than the one before. Anything else starts another number, so "entre um milhão e dois milhões" are two.
const UNIDADES = { um: 1, uma: 1, dois: 2, duas: 2, três: 3, tres: 3, quatro: 4, cinco: 5, seis: 6, sete: 7, oito: 8, nove: 9 };
const ATE_19 = { dez: 10, onze: 11, doze: 12, treze: 13, quatorze: 14, catorze: 14, quinze: 15, dezesseis: 16, dezessete: 17, dezoito: 18, dezenove: 19 };
const DEZENAS = { vinte: 20, trinta: 30, quarenta: 40, cinquenta: 50, sessenta: 60, setenta: 70, oitenta: 80, noventa: 90 };
const CENTENAS = ['duzent', 'trezent', 'quatrocent', 'quinhent', 'seiscent', 'setecent', 'oitocent', 'novecent'].flatMap((c, i) => [[`${c}os`, (i + 2) * 100], [`${c}as`, (i + 2) * 100]]);
const VALE = new Map([...Object.entries({ ...UNIDADES, ...ATE_19, ...DEZENAS, cem: 100, cento: 100 }), ...CENTENAS]);
const MILHAO = 1e6, ESCALA = new Map(Object.entries({ mil: 1e3, milhão: MILHAO, milhões: MILHAO, bilhão: 1e9, bilhões: 1e9, trilhão: 1e12, trilhões: 1e12 })), SO_COM_ALGARISMO = new Map([['mi', MILHAO], ['bi', 1e9]]);
const MEIO = new Set(['meio', 'meia']), POUCO = new Set(['pouco', 'bocado', 'tanto']);
// "vinte e poucos": nobody knows how many.
const VAGO = /^(?:pouc[oa]s?|tant[oa]s?|mei[oa]|uns|umas|algo|algum\p{L}*|quebrad[oa]s?|pico)$/u;

const NAO_E_COISA = /^(?:por|porcento|a|ao|o|e|ou|de|do|da|em|no|na|que|foi|era|para|pra|com|mas|já|até|não|se|eu|ele|ela)$/; // after a number that ended

// Words and digits. `solto`: does not go on from the one before (a comma, a blank line). One line break is the text turning the line.
function dividir(texto) {
  const p = []; let fim = 0;
  for (const m of texto.matchAll(/\d+(?:[.,]\d+)*|\p{L}+/gu)) {
    const entre = texto.slice(fim, m.index), algarismo = /^\d/.test(m[0]);
    // Of the digits, only a small amount can have more after it; "1.200" and the 5 of "GPT5" are not parts of anything.
    p.push({ t: m[0].toLowerCase(), inicio: m.index, fim: m.index + m[0].length, solto: /\S|\n[^\S\n]*\n/.test(entre), algarismo, parte: algarismo && /^\d{1,3}(?:,\d+)?$/.test(m[0]) && !(p.length && !entre && !p.at(-1).algarismo) });
    fim = m.index + m[0].length;
  }
  return p;
}
export function lerNumeros(texto) {
  const p = dividir(texto), achados = [];
  const ligada = i => (i < p.length && !p[i].solto ? p[i].t : null), depoisDoE = i => (ligada(i) === 'e' && ligada(i + 1) !== null ? i + 1 : -1); // the next word, when nothing cuts it from this one
  const escalaEm = (i, algarismo) => { const t = ligada(i); return t === null ? 0 : ESCALA.get(t) || (algarismo && SO_COM_ALGARISMO.get(t)) || 0; };
  const quantia = t => VALE.has(t) || ESCALA.has(t) || MEIO.has(t) || /^\d|^(?:pouc|tant)[oa]s$/.test(t);
  // "dez por cento e vinte clientes" is 10% and 20 clients; "vendi por cento e vinte" is 120.
  const ehPorcento = i => p[i].t === 'cento' && i > 1 && ligada(i) && ligada(i - 1) === 'por' && quantia(p[i - 2].t);
  const valorEm = i => (/^uma?$/.test(p[i].t) && POUCO.has(ligada(i + 1)) ? 0 : VALE.get(p[i].t) || 0); // "um pouco"
  // Where a vague amount ends, or -1.
  function vagaAte(i) {
    const j = depoisDoE(i); if (j < 0) return -1;
    const fim = VAGO.test(p[j].t) ? j + 1 : (p[j].t === 'um' && POUCO.has(ligada(j + 1))) || (/^l[áa]$/.test(p[j].t) && ligada(j + 1) === 'vai') ? j + 2 : -1;
    return fim > 0 && escalaEm(fim) ? fim + 1 : fim;
  }
  // "dez mil e um mês depois": what is counted by 10.001 comes in the plural, so a singular word after "um" is another thing. Not in "em dois mil e um abri".
  const outraCoisa = (depois, comeco, valor) => { const t = ligada(depois); return t !== null && !p[depois].algarismo && (!/s$/.test(t) || /[êí]s$|^mes$/.test(t)) && !NAO_E_COISA.test(t) && !(valor === 2000 && comeco > 0 && ligada(comeco) && /^(?:em|de|desde|até|ano)$/.test(p[comeco - 1].t)); };
  // From 1 to 999: { valor, fim }, or null.
  function ate999(i) {
    if (p[i].algarismo) return p[i].parte ? { valor: Number(p[i].t.replace(',', '.')), fim: i + 1, algarismo: true } : null;
    let valor = ehPorcento(i) ? 0 : valorEm(i), fim = i + 1; if (!valor) return null;
    for (let menor = p[i].t === 'cem' || valor < 20 ? 0 : valor < 100 ? 10 : 100; menor;) { // what may come next is smaller than this
      const j = depoisDoE(fim), v = j < 0 || p[j].algarismo ? 0 : valorEm(j); if (!v || v >= menor) break;
      valor += v; fim = j + 1; menor = v < 20 ? 0 : 10;
    }
    return p[i].t === 'cento' && valor === 100 ? null : { valor, fim, centena: valor >= 100 };
  }
  // A small amount and its scale: { valor, escala, fim }, or null. "mil" alone is one thousand.
  function parte(i) {
    if (p[i].t === 'mil') return { valor: 1000, escala: 1000, fim: i + 1 };
    const g = ate999(i); if (!g) return null;
    if (ligada(g.fim) === 'vírgula' && Number.isInteger(g.valor)) {
      let k = g.fim + 1; while (ligada(k) === 'zero') k++;
      const f = ligada(k) === null ? null : ate999(k); if (f && Number.isInteger(f.valor)) Object.assign(g, { valor: Number(`${g.valor}.${'0'.repeat(k - g.fim - 1)}${f.valor}`), fim: f.fim, decimal: true });
    }
    const escala = escalaEm(g.fim, g.algarismo); return { ...g, valor: Number((g.valor * (escala || 1)).toPrecision(12)), escala: escala || 1, fim: g.fim + (escala ? 1 : 0) };
  }
  function numero(i) {
    const n = parte(i); if (!n) return null;
    let { valor, escala, fim } = n, composto = !!n.decimal, vago = false;
    while (escala > 1) {
      const e = depoisDoE(fim), j = e > 0 ? e : ligada(fim) === null ? -1 : fim; if (j < 0) break;
      if (e > 0 && MEIO.has(p[j].t) && escala >= MILHAO) { valor += escala / 2; fim = j + 1; composto = true; break; } // "dois milhões e meio"
      const q = parte(j); if (!q || q.escala >= escala) break;
      // "3 mil e 200" is written 3.200, "dois mil vinte" may be two numbers, and who writes "5 mil e uma" goes on with "semana".
      if (q.escala === 1 && (q.algarismo || (!q.centena && (e < 0 || n.algarismo)) || (q.valor === 1 && outraCoisa(q.fim, i, valor)))) break;
      valor += q.valor; escala = q.escala; fim = q.fim; composto = true;
    }
    const ate = vagaAte(fim); if (ate > 0) { fim = ate; vago = true; }
    return { inicio: p[i].inicio, fim: p[fim - 1].fim, valor, vago, composto, digitos: !!n.algarismo, proxima: fim };
  }
  for (let i = 0; i < p.length;) {
    if (p[i].algarismo && !p[i].parte) { i += escalaEm(i + 1, true) ? 2 : 1; continue; } // "1.200 mil": not to be read as "mil"
    const vaga = p[i].t === 'cento' && !ehPorcento(i) ? vagaAte(i + 1) : -1, n = numero(i) || (vaga > 0 ? { inicio: p[i].inicio, fim: p[vaga - 1].fim, valor: 0, vago: true, composto: false, digitos: false, proxima: vaga } : null);
    if (!n) { i++; continue; }
    const { proxima, ...achado } = n; achados.push(achado); i = proxima;
  }
  return achados; // [{ inicio, fim, valor, vago, composto, digitos }]; `composto`: made of more than one part; `digitos`: it starts with digits
}
