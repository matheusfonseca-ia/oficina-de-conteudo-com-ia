import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { gravarTema, lerInicio, marcarGuiaVisto, marcarSalaAberta } from '../lib/inicio.mjs';
import { criarRotasIdeias } from '../lib/rotas-ideias.mjs';
import { CORES, ORDEM } from '../src/layout.js';

const PAGINA = fs.readFileSync('src/shell.html', 'utf8'), CSS = PAGINA.match(/<style>([\s\S]*?)<\/style>/)[1].replace(/\/\*[\s\S]*?\*\//g, '');
const bloco = seletor => { const m = CSS.match(new RegExp(`(?:^|\\n)\\s*${seletor.replace('.', '\\.')} \\{([^}]*)\\}`)); assert.ok(m, `falta o bloco ${seletor}`); return m; };
const variaveis = texto => Object.fromEntries([...texto.matchAll(/(--[\w-]+):\s*((?:[^;"']|"[^"]*"|'[^']*')+);/g)].map(m => [m[1], m[2].trim()]));
const ESCURO = variaveis(bloco(':root')[1]), CLARO = variaveis(bloco('body.claro')[1]), MODOS = [['escuro', ESCURO], ['claro', CLARO]];
const LITERAL = /(?:#|%23)[0-9a-f]{3,8}\b|\b(?:rgb|hsl)a?\(|(?<![\w-])(?:white|black)(?![\w-])/i;

// ---- reading a colour of the page: "#rrggbb", "rgba(...)", "var(--x)" or "color-mix(in srgb, <colour> 16%, <colour>)" ----
const partir = s => { const l = ['']; let n = 0; for (const c of s) { if (c === '(') n++; if (c === ')') n--; if (c === ',' && !n) l.push(''); else l[l.length - 1] += c; } return l.map(x => x.trim()); };
function cor(texto, vars) {
  const t = texto.trim(); let m;
  if (t === 'transparent') return [0, 0, 0, 0];
  if ((m = t.match(/^var\((--[\w-]+)\)$/))) { assert.ok(vars[m[1]], `${m[1]} não existe`); return cor(vars[m[1]], vars); }
  if ((m = t.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i))) { const h = m[1].length === 3 ? [...m[1]].map(c => c + c).join('') : m[1]; return [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16)).concat(1); }
  if ((m = t.match(/^rgba?\(([^)]+)\)$/))) { const v = m[1].split(',').map(Number); return v.length === 4 ? v : [...v, 1]; }
  if ((m = t.match(/^color-mix\(in srgb,(.+)\)$/))) {
    const [a, b] = partir(m[1]), [, quem, pct] = a.match(/^(.+?) ([\d.]+)%$/), p = pct / 100, x = cor(quem, vars), y = cor(b, vars), alfa = x[3] * p + y[3] * (1 - p);
    return [0, 1, 2].map(i => (alfa ? (x[i] * x[3] * p + y[i] * y[3] * (1 - p)) / alfa : 0)).concat(alfa);
  }
  throw new Error(`cor que não sei ler: ${t}`);
}
const sobre = (f, b) => [0, 1, 2].map(i => f[i] * f[3] + b[i] * (1 - f[3])).concat(1);
const luz = c => { const [r, g, b] = c.slice(0, 3).map(v => { const x = v / 255; return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const contraste = (a, b) => { const [x, y] = [luz(a), luz(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
// The backgrounds from the front to the back; the last one is opaque.
const medir = (texto, fundos, vars) => { const b = fundos.map(f => cor(f, vars)).reduceRight((atras, f) => sobre(f, atras)); return contraste(sobre(cor(texto, vars), b), b); };
// The words in the colour of a room, as in src/shell.html.
const LETRA = CSS.match(/--letra: ([^;]+);/)[1];
const v = nome => `var(--${nome})`, mistura = (nome, pct, outra = 'transparent') => `color-mix(in srgb, ${v(nome)} ${pct}%, ${outra})`;

test('a conta do contraste está certa', () => {
  assert.equal(contraste([255, 255, 255, 1], [0, 0, 0, 1]), 21);
  assert.ok(Math.abs(contraste(cor('#777777', {}), cor('#fff', {})) - 4.48) < 0.01);
  assert.deepEqual(cor('color-mix(in srgb, #000000 50%, #ffffff)', {}).map(Math.round), [128, 128, 128, 1]);
});

test('nenhuma cor fixa fora das duas listas de cores', () => {
  const resto = CSS.replace(bloco(':root')[0], '').replace(bloco('body.claro')[0], '');
  const fixas = [...resto.matchAll(/([\w-]+)\s*:\s*([^;{}]+)[;}]/g)].filter(([, , valor]) => LITERAL.test(valor.replace(/url\([^)]*woff2[^)]*\)/, ''))).map(m => m[0].slice(0, 90));
  assert.deepEqual(fixas, []);
  assert.deepEqual([...PAGINA.slice(PAGINA.indexOf('<body')).matchAll(/style="([^"]*)"/g)].filter(m => LITERAL.test(m[1])).map(m => m[0]), []);
});

test('nem no JavaScript da tela (a cena e a TV têm as suas, e o aluno escolhe as dele)', () => {
  const DA_CENA = ['builders.js', 'leds.js', 'main.js', 'decor.js', 'tela.js', 'chefe.js', 'contorno.js', 'pacote.js', 'layout.js', 'festa.js'];
  const fixas = fs.readdirSync('src').filter(f => f.endsWith('.js') && !DA_CENA.includes(f)).flatMap(f => fs.readFileSync(path.join('src', f), 'utf8').split('\n').filter(l => /['"`: ](?:#[0-9a-f]{6}|#[0-9a-f]{3})\b(?!-)|\brgba?\(\d/i.test(l)).map(l => `${f}: ${l.match(/.{0,30}(?:#[0-9a-f]{3,6}\b|rgba?\().{0,20}/i)[0]}`));
  assert.deepEqual(fixas.filter(l => !l.includes("c || '#888888'")), []); // where the picker starts when the student has no colour yet
});

test('o claro e o escuro têm as mesmas variáveis', () => {
  assert.ok(Object.keys(ESCURO).length > 10); assert.deepEqual(Object.keys(CLARO).sort(), Object.keys(ESCURO).sort());
});

test('toda regra que diz a cor do texto e a do fundo dá pra ler nos dois modos', () => {
  const ruins = []; let vistas = 0;
  for (const [, seletor, corpo] of CSS.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const texto = corpo.match(/(?:^|[;\s])color:\s*([^;]+)/)?.[1], fundo = corpo.match(/(?:^|[;\s])background(?:-color)?:\s*((?:var|color-mix)\([^;]*)/)?.[1];
    if (!texto || !fundo || /url\(|inherit|--pagina|--tocar/.test(texto + fundo)) continue;
    for (const [modo, vars] of MODOS) for (const sala of /--sala/.test(texto + fundo) ? [...ORDEM, 'cerebro'] : [null]) {
      const c = medir(texto, [fundo, v('surface')], { ...vars, '--letra': LETRA, '--sala': sala && CORES[sala][modo === 'claro' ? 'ink' : 'chip'] }); vistas++;
      if (c < 4.5) ruins.push(`${modo} ${sala || ''} ${seletor.trim()}: ${c.toFixed(2)}`);
    }
  }
  assert.ok(vistas > 40, `só ${vistas}`); assert.deepEqual(ruins, []);
});

// What inherits its background: the text of the page over each surface where it shows up.
const LISOS = ['surface', 'surface-soft', 'cream', 'poco', 'campo', 'campo-fundo'];
const PARES = [
  ...['ink', 'grey'].flatMap(t => LISOS.map(f => [t, [v(f)]])),
  ...['apagado', 'ink-suave'].flatMap(t => ['surface', 'surface-soft', 'cream', 'campo', 'campo-fundo'].map(f => [t, [v(f)]])),
  ...['vermelho', 'vermelho-suave', 'verde', 'link', 'ambar-forte', 'ambar-texto', 'aviso-texto', 'estrela', 'ouro'].flatMap(t => ['surface', 'surface-soft'].map(f => [t, [v(f)]])),
  ...['ink', 'grey', 'vermelho', 'ambar-forte'].map(t => [t, [v('ambar-fundo'), v('surface')]]), // what waits for the person
  ['ink', [mistura('ambar', 18), v('surface')]], ['ink', [mistura('problema', 20), v('surface')]], ['ambar-texto', [mistura('ambar', 10), v('surface-soft')]],
  ['verde', [mistura('verde', 16), v('surface-soft')]], ['ink', [mistura('traco', 12), v('surface-soft')]], ['ink', [mistura('realce', 8), v('campo-fundo')]], ['grey', [mistura('realce', 8), v('campo-fundo')]],
  ['sobre-conta', [v('conta')]], ...['porta-ideia-a', 'porta-ideia-b', 'porta-carrossel-a', 'porta-carrossel-b', 'porta-gravei-a', 'porta-gravei-b', 'bom-a', 'bom-b', 'bom-c'].map(f => ['sobre-porta', [v(f)]]), ['sobre-foto', [mistura('foto', 82), v('foto')]], ['ambar-na-foto', [mistura('foto', 86), v('foto')]], ['sobre-faixa', [v('faixa')]], ['ink', [v('veu-forte'), v('cream')]],
];
test('cada par de texto e fundo tem contraste de 4,5 ou mais nos dois modos', () => {
  const ruins = MODOS.flatMap(([modo, vars]) => PARES.map(([t, f]) => [`${modo}: ${t} em ${f[0]}`, medir(v(t), f, vars)])).filter(([, c]) => c < 4.5).map(([n, c]) => `${n} = ${c.toFixed(2)}`);
  assert.deepEqual(ruins, []);
});

test('a cor de cada sala também serve de texto nos dois modos', () => {
  const ruins = [];
  for (const [modo, vars] of MODOS) for (const [sala, c] of Object.entries(CORES)) {
    const com = { ...vars, '--letra': LETRA, '--sala': modo === 'claro' ? c.ink : c.chip };
    // Straight on the page, the colour itself; over a wash of it, only the one of the words (--letra).
    for (const [t, fundos] of [['sala', [v('surface'), v('surface-soft')]], ['letra', [v('surface'), v('surface-soft'), mistura('sala', 14, v('surface-soft')), mistura('sala', 16, v('surface')), mistura('sala', 22, v('surface'))]]]) for (const f of fundos) { const n = medir(v(t), [f], com); if (n < 4.5) ruins.push(`${modo}: ${t} de ${sala} em ${f} = ${n.toFixed(2)}`); }
    for (const [t, f] of [['ink', mistura('sala', 22, v('surface'))], ['grey', mistura('sala', 17, v('surface'))], ['grey', mistura('sala', 14, v('surface-soft'))]]) { const n = medir(v(t), [f], com); if (n < 4.5) ruins.push(`${modo}: ${t} em ${sala} ${f} = ${n.toFixed(2)}`); }
    for (const f of [mistura('sala', 14, v('surface-soft')), mistura('sala', 34, v('surface'))]) { const n = medir(v('ink'), [f], com); if (n < 4.5) ruins.push(`${modo}: texto em ${sala} ${f} = ${n.toFixed(2)}`); }
    const n = medir(v('cream'), [v('sala')], com); if (n < 4.5) ruins.push(`${modo}: botão cheio de ${sala} = ${n.toFixed(2)}`);
  }
  assert.deepEqual(ruins, []);
});

// ---- where the choice is kept ----
const pasta = () => fs.mkdtempSync(path.join(os.tmpdir(), 'ofc-tema-'));
test('abre no escuro, e a escolha fica no computador', () => {
  const dados = path.join(pasta(), 'nova'); assert.equal(lerInicio(dados).tema, 'escuro');
  gravarTema(dados, 'claro'); assert.equal(lerInicio(dados).tema, 'claro');
  marcarGuiaVisto(dados); marcarSalaAberta(dados); assert.deepEqual(lerInicio(dados), { guia: true, novidade: false, convite: false, abertura: false, tema: 'claro', som: false }, 'uma coisa não apaga a outra');
  gravarTema(dados, 'escuro'); assert.deepEqual([lerInicio(dados).tema, lerInicio(dados).guia], ['escuro', true]);
  fs.writeFileSync(path.join(dados, 'inicio.json'), '{"tema":"rosa"}'); assert.equal(lerInicio(dados).tema, 'escuro');
  fs.writeFileSync(path.join(dados, 'inicio.json'), 'quebrado'); assert.equal(lerInicio(dados).tema, 'escuro');
});
test('POST /api/tema grava, e outro valor é recusado sem gravar', async () => {
  const dados = pasta(), atender = criarRotasIdeias({ pesquisador: {}, banco: {}, config: { dados } }), mandar = corpo => atender('POST', '/api/tema', async () => corpo);
  assert.deepEqual(await mandar({ tema: 'claro' }), { status: 200, corpo: { ok: true } });
  for (const corpo of [{ tema: 'rosa' }, {}, { tema: null }, { tema: ['escuro'] }]) { const r = await mandar(corpo); assert.equal(r.status, 400); assert.ok(r.corpo.erro); }
  assert.equal(lerInicio(dados).tema, 'claro');
});
