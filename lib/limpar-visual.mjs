// The cleaner of everything visual the Claude writes: slide templates (HTML), the style's CSS and drawings (SVG).
// It comes from material that is not ours, so nothing passes by default: the text is read into a tree, only what is on
// the lists survives, and the output is written again from the tree. No piece of the original text is ever returned.
import { TIPOS } from './carrossel.mjs';

const MAX_LETRAS = 60_000, MAX_ELEMENTOS = 400, MAX_FUNDO = 40;
const porNome = lista => new Map(lista.map(n => [n.toLowerCase(), n]));
const TAGS_HTML = porNome(['div', 'span', 'p', 'h1', 'h2', 'h3', 'ul', 'ol', 'li', 'figure', 'section']);
const TAGS_SVG = porNome(['svg', 'g', 'path', 'rect', 'circle', 'ellipse', 'line', 'polyline', 'polygon', 'text', 'tspan', 'defs', 'linearGradient', 'radialGradient', 'stop', 'clipPath']);
const DESENHAM = new Set(['path', 'rect', 'circle', 'ellipse', 'line', 'polyline', 'polygon', 'text']);
const DADOS = new Set(['data-campo', 'data-lista', 'data-item', 'data-visual', 'data-fixo', 'data-so-com-visual', 'data-so-sem-visual']);
const ATRIBUTOS_SVG = porNome(['id', 'href', 'viewBox', 'preserveAspectRatio', 'width', 'height', 'x', 'y', 'x1', 'y1', 'x2', 'y2', 'dx', 'dy', 'cx', 'cy', 'r', 'rx', 'ry', 'fx', 'fy', 'd', 'points', 'transform', 'offset',
  'fill', 'fill-rule', 'fill-opacity', 'stroke', 'stroke-width', 'stroke-linecap', 'stroke-linejoin', 'stroke-miterlimit', 'stroke-dasharray', 'stroke-dashoffset', 'stroke-opacity', 'opacity', 'stop-color', 'stop-opacity', 'vector-effect',
  'gradientUnits', 'gradientTransform', 'spreadMethod', 'clip-path', 'clip-rule', 'clipPathUnits', 'font-size', 'font-weight', 'font-family', 'letter-spacing', 'text-anchor', 'dominant-baseline']);
const SEM_EFEITO = new Set(['xmlns', 'xmlns:xlink', 'version', 'aria-hidden', 'role', 'focusable', 'xml:space']); // dropped without a complaint
const VAZIAS = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr']);
const FONTE = /^var\(--fonte-(?:titulo|texto)\)(?:\s*,\s*(?:sans-serif|serif|monospace))?$/;
const VALOR_SVG = /^[\w\s.,#%()+*/-]*$/; // no colon, quote or ampersand: nothing here can be an address or code
const INTERNO = /^url\(#([\w-]+)\)$/;
const COR_ESCRITA = /#[0-9a-f]{3,8}\b|\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\(|\b(?:white|black|red|green|blue|yellow|orange|purple|pink|gr[ae]y|navy|teal|gold|silver|beige|ivory)\b/i;
export const FIXOS = ['arroba', 'logo', 'posicao', 'total', 'ordem'];
const temLetra = s => /[\p{L}\p{N}]/u.test(s);

// ---- reading ----
const ENTIDADES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: '\u00a0' };
const decodificar = s => s.replace(/&(?:#(\d{1,7})|#x([0-9a-f]{1,6})|([a-z]+));/gi, (tudo, dec, hex, nome) => {
  if (nome) return Object.hasOwn(ENTIDADES, nome) ? ENTIDADES[nome] : tudo;
  const n = dec ? Number(dec) : parseInt(hex, 16);
  return n >= 32 && n <= 0x10ffff && !(n >= 0xd800 && n <= 0xdfff) ? String.fromCodePoint(n) : ' ';
});
const ABRE = /<([A-Za-z][\w:-]*)((?:\s+[A-Za-z_:@][\w:.-]*(?:\s*=\s*(?:"[^"]*"|'[^']*'))?)*)\s*(\/?)>/y;
const FECHA = /<\/([A-Za-z][\w:-]*)\s*>/y;
const ATRIBUTO = /([A-Za-z_:@][\w:.-]*)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'))?/g;

// → { raiz, erro }. Any tag it does not understand stops the reading: what was read until there is still a valid tree.
function ler(texto) {
  const raiz = { tag: null, attrs: {}, filhos: [] }, pilha = [raiz], s = String(texto ?? '');
  if (s.length > MAX_LETRAS) return { raiz, erro: `Passou de ${MAX_LETRAS} caracteres.` };
  let i = 0, elementos = 0;
  const topo = () => pilha.at(-1);
  while (i < s.length) {
    const menor = s.indexOf('<', i), ate = menor < 0 ? s.length : menor;
    if (ate > i) { topo().filhos.push(decodificar(s.slice(i, ate))); i = ate; continue; }
    if (s.startsWith('<!--', i)) { const fim = s.indexOf('-->', i + 4); if (fim < 0) return { raiz, erro: 'Tem um comentário que não fecha.' }; i = fim + 3; continue; }
    FECHA.lastIndex = ABRE.lastIndex = i;
    const f = FECHA.exec(s);
    if (f) {
      if (pilha.length < 2 || topo().tag !== f[1].toLowerCase()) return { raiz, erro: `A tag </${f[1]}> fecha no lugar errado.` };
      pilha.pop(); i = FECHA.lastIndex; continue;
    }
    const a = ABRE.exec(s);
    if (!a) return { raiz, erro: `Não entendi este pedaço: ${s.slice(i, i + 40)}` };
    if (++elementos > MAX_ELEMENTOS) return { raiz, erro: `Passou de ${MAX_ELEMENTOS} elementos.` };
    if (pilha.length > MAX_FUNDO) return { raiz, erro: 'Tem elemento demais um dentro do outro.' };
    const no = { tag: a[1].toLowerCase(), attrs: {}, filhos: [] };
    for (const [, nome, v1, v2] of a[2].matchAll(ATRIBUTO)) { const k = nome.toLowerCase(); if (!Object.hasOwn(no.attrs, k)) no.attrs[k] = decodificar(v1 ?? v2 ?? ''); }
    topo().filhos.push(no); i = ABRE.lastIndex;
    if (!a[3] && !VAZIAS.has(no.tag)) pilha.push(no);
  }
  return { raiz, erro: pilha.length > 1 ? `A tag <${topo().tag}> não fecha.` : null };
}

// ---- keeping only what is on the lists ----
function* andar(no) { for (const f of no.filhos) if (typeof f !== 'string') { yield f; yield* andar(f); } }
function limparAtributos(no, noSvg, ids, { molde, recusar }) {
  const attrs = {};
  for (const [nome, valor] of Object.entries(no.attrs)) {
    if (SEM_EFEITO.has(nome)) continue;
    const v = valor.trim(), fora = motivo => recusar(`O atributo ${nome} em <${no.tag}> ${motivo}.`);
    if (nome === 'class' && molde) { if (/^[\w\s-]*$/.test(v)) attrs.class = v.replace(/\s+/g, ' '); else fora('tem caracteres que não podem'); continue; }
    if (DADOS.has(nome) && molde && !noSvg) { if (/^[A-Za-z]*$/.test(v)) attrs[nome] = v; else fora('tem um valor que não existe'); continue; }
    const certo = noSvg ? ATRIBUTOS_SVG.get(nome) : null;
    if (!certo) { fora('não pode ser usado'); continue; }
    if (certo === 'id') { if (/^[A-Za-z][\w-]*$/.test(v)) attrs.id = v; else fora('tem caracteres que não podem'); continue; }
    if (certo === 'href') { if (/^#[\w-]+$/.test(v) && ids.has(v.slice(1))) attrs.href = v; else fora('só pode apontar pra dentro do próprio desenho'); continue; }
    if (!VALOR_SVG.test(v)) { fora('tem caracteres que não podem'); continue; }
    if (/url/i.test(v)) { if (ids.has(INTERNO.exec(v)?.[1])) attrs[certo] = v; else fora('só pode apontar pra dentro do próprio desenho'); continue; }
    if (certo === 'font-family' && !FONTE.test(v)) { fora('só aceita var(--fonte-titulo) ou var(--fonte-texto)'); continue; }
    // A colour written in the template would ignore the student's brand and the "cor" adjustment.
    if (molde && ['fill', 'stroke', 'stop-color'].includes(certo) && COR_ESCRITA.test(v)) { fora('precisa usar as variáveis de cor do estilo'); continue; }
    attrs[certo] = v;
  }
  return attrs;
}
function filtrar(no, noSvg, ids, opcoes) {
  const filhos = [];
  for (const f of no.filhos) {
    if (typeof f === 'string') { filhos.push(f); continue; }
    const dentro = noSvg || f.tag === 'svg', tag = (dentro ? TAGS_SVG : TAGS_HTML).get(f.tag);
    if (!tag) { opcoes.recusar(`A tag <${f.tag}> não pode ser usada${TAGS_HTML.has(f.tag) || TAGS_SVG.has(f.tag) ? ' nesse lugar' : ''}.`); continue; }
    filhos.push({ tag, attrs: limparAtributos(f, dentro, ids, opcoes), filhos: filtrar(f, dentro, ids, opcoes) });
  }
  return filhos;
}
const idsDe = raiz => new Set([...andar(raiz)].filter(n => TAGS_SVG.has(n.tag) && n.attrs.id).map(n => n.attrs.id.trim()));

// ---- writing ----
const escapar = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
// `prefixo`: put in front of every id, so two drawings on the same page never answer for each other.
export function escrever(no, { prefixo = '' } = {}) {
  if (typeof no === 'string') return escapar(no);
  const dentro = no.filhos.map(f => escrever(f, { prefixo })).join('');
  if (!no.tag) return dentro;
  const comPrefixo = (k, v) => (!prefixo ? v : k === 'id' ? prefixo + v : k === 'href' ? '#' + prefixo + v.slice(1) : String(v).replace(/^url\(#/, `url(#${prefixo}`));
  const attrs = Object.entries(no.attrs || {}).map(([k, v]) => (v === '' && k.startsWith('data-') ? ` ${k}` : ` ${k}="${escapar(comPrefixo(k, v))}"`)).join('');
  return `<${no.tag}${attrs}>${dentro}</${no.tag}>`;
}

// ---- the template of one kind of slide ----
const tem = (no, attr) => Object.hasOwn(no.attrs, attr);
// The template as the slide will see it: with an image, or without one.
function* visiveis(no, comVisual, dentroDe = []) {
  for (const f of no.filhos) {
    if (typeof f === 'string') { yield { texto: f, dentroDe }; continue; }
    if (tem(f, comVisual ? 'data-so-sem-visual' : 'data-so-com-visual')) continue;
    yield { no: f, dentroDe };
    yield* visiveis(f, comVisual, [...dentroDe, f]);
  }
}
function conferirMolde(arvore, tipo, recusar) {
  const campos = TIPOS[tipo].campos;
  for (const comVisual of [true, false]) {
    const onde = comVisual ? 'com imagem' : 'sem imagem', vezes = {}; let visuais = 0;
    for (const { no, texto, dentroDe } of visiveis(arvore, comVisual)) {
      const item = dentroDe.find(p => tem(p, 'data-item')), noCampo = dentroDe.some(p => tem(p, 'data-campo') || tem(p, 'data-fixo') || tem(p, 'data-visual'));
      if (texto !== undefined) { if (temLetra(texto) && !noCampo && !(item && ![...andar(item)].some(n => tem(n, 'data-campo')))) recusar(`O texto "${texto.trim().slice(0, 40)}" está fixo no slide: só entra texto que vem dos campos.`); continue; }
      if (noCampo && [...DADOS].some(d => tem(no, d))) recusar(`Tem um ${[...DADOS].find(d => tem(no, d))} dentro de outro campo.`);
      if (tem(no, 'data-visual')) visuais++;
      if (tem(no, 'data-fixo') && (!FIXOS.includes(no.attrs['data-fixo']) || (no.attrs['data-fixo'] === 'ordem' && !item))) recusar(`data-fixo="${no.attrs['data-fixo']}" não existe aqui. Use ${FIXOS.join(', ')} (ordem só dentro de data-item).`);
      if (tem(no, 'data-item') && !tem(dentroDe.at(-1) || { attrs: {} }, 'data-lista')) recusar('data-item precisa ficar direto dentro de data-lista.');
      if (tem(no, 'data-lista')) {
        const nome = no.attrs['data-lista'];
        if (!Object.hasOwn(campos, nome) || !campos[nome].lista) recusar(`A lista "${nome}" não existe no tipo ${tipo}.`); else vezes[nome] = (vezes[nome] || 0) + 1;
        const itens = no.filhos.filter(f => typeof f !== 'string' && tem(f, 'data-item'));
        if (itens.length !== 1) recusar(`A lista "${nome}" precisa ter um data-item, e só um: a Oficina repete ele.`);
        else if ([...andar(itens[0])].filter(n => tem(n, 'data-campo')).length > 1) recusar(`O item da lista "${nome}" tem mais de um data-campo="item".`);
      }
      if (tem(no, 'data-campo')) {
        const nome = no.attrs['data-campo'];
        if (item) { if (nome !== 'item') recusar(`Dentro de data-item o campo se chama "item", não "${nome}".`); }
        else if (!Object.hasOwn(campos, nome) || campos[nome].lista) recusar(`O campo "${nome}" não existe no tipo ${tipo}${Object.hasOwn(campos, nome) ? ' como texto: use data-lista' : ''}.`);
        else vezes[nome] = (vezes[nome] || 0) + 1;
      }
    }
    for (const nome of Object.keys(campos)) {
      if (!vezes[nome]) recusar(`Falta o campo "${nome}" no slide ${onde}.`);
      if (vezes[nome] > 1) recusar(`O campo "${nome}" aparece ${vezes[nome]} vezes no slide ${onde}.`);
    }
    if (comVisual && visuais !== 1) recusar(visuais ? 'Tem mais de um data-visual no slide.' : 'Falta o lugar da imagem: um elemento com data-visual.');
  }
}
export function limparMolde(html, tipo) {
  const recusados = [], recusar = m => { if (!recusados.includes(m)) recusados.push(m); };
  const { raiz, erro } = ler(html);
  if (erro) recusar(erro);
  const arvore = { tag: null, attrs: {}, filhos: filtrar(raiz, false, idsDe(raiz), { molde: true, recusar }) };
  conferirMolde(arvore, tipo, recusar);
  return { arvore, recusados };
}

// ---- a drawing: cleaned and used; null when nothing worth showing is left ----
// The same drawing as a tree, for whoever still has to put it somewhere.
export function lerDesenho(svg) {
  const s = String(svg ?? ''), de = s.search(/<svg[\s>]/i), ate = s.toLowerCase().lastIndexOf('</svg>');
  if (de < 0 || ate < de) return null;
  const { raiz, erro } = ler(s.slice(de, ate + 6));
  if (erro) return null;
  const limpos = filtrar(raiz, false, idsDe(raiz), { molde: false, recusar() {} }).filter(f => typeof f !== 'string');
  if (limpos.length !== 1 || limpos[0].tag !== 'svg') return null;
  const { width, height, viewBox, ...attrs } = limpos[0].attrs, medidas = [width, height].map(v => /^\d+(?:\.\d+)?(?:px)?$/.test(v ?? '') ? parseFloat(v) : 0);
  const caixa = viewBox || (medidas.every(Boolean) ? `0 0 ${medidas.join(' ')}` : null), numeros = (caixa || '').split(/[\s,]+/).map(Number);
  if (numeros.length !== 4 || !(numeros[2] > 0) || !(numeros[3] > 0)) return null;
  const no = { tag: 'svg', attrs: { viewBox: numeros.join(' '), ...attrs }, filhos: limpos[0].filhos };
  return [...andar(no)].some(n => DESENHAM.has(n.tag)) ? no : null;
}
export const limparDesenho = svg => { const no = lerDesenho(svg); return no && escrever(no); };

// ---- the CSS of the style ----
const FUNCOES = new Set(['var', 'calc', 'min', 'max', 'clamp', 'minmax', 'repeat', 'fit-content', 'color-mix', 'linear-gradient', 'radial-gradient', 'conic-gradient', 'repeating-linear-gradient', 'repeating-radial-gradient', 'repeating-conic-gradient',
  'rotate', 'translate', 'translatex', 'translatey', 'scale', 'scalex', 'scaley', 'skew', 'skewx', 'skewy', 'matrix', 'polygon', 'circle', 'ellipse', 'inset', 'counter', 'blur', 'brightness', 'contrast', 'drop-shadow', 'grayscale', 'opacity', 'saturate', 'sepia']);
const FUNCOES_DO_SELETOR = new Set(['not', 'is', 'where', 'has', 'nth-child', 'nth-last-child', 'nth-of-type', 'nth-last-of-type']);
const funcoesDe = s => [...s.replace(/"[^"]*"|'[^']*'/g, '""').matchAll(/([\w-]*)\s*\(/g)].map(m => m[1].toLowerCase());
// Splits at `sep`, but not inside quotes or parentheses. null: something never closes.
function partir(s, sep) {
  const partes = ['']; let aspas = null, nivel = 0;
  for (const c of s) {
    if (aspas) { if (c === aspas) aspas = null; } else if (c === '"' || c === "'") aspas = c; else if (c === '(') nivel++; else if (c === ')') { if (--nivel < 0) return null; }
    else if (c === sep && !nivel) { partes.push(''); continue; }
    partes[partes.length - 1] += c;
  }
  return aspas || nivel ? null : partes.map(p => p.trim());
}
function motivoDaDeclaracao(prop, valor) {
  if (!/^(?:--)?-?[a-z][\w-]*$/i.test(prop)) return 'não é uma propriedade de CSS';
  if (/^--(?:cor|fonte)-/.test(prop)) return 'é uma variável da Oficina e não pode ser trocada';
  if (!valor || /[<>{}@\\;]/.test(valor.replace(/"[^"<\\]*"|'[^'<\\]*'/g, ''))) return 'tem um valor que não pode';
  if (/[<\\]/.test(valor)) return 'tem um valor que não pode';
  const ruim = funcoesDe(valor).find(f => f && !FUNCOES.has(f)); if (ruim) return `usa ${ruim}(), que não pode`;
  if (/^(?:animation|transition|behavior|-moz-binding|cursor|will-change)/.test(prop)) return 'não pode ser usada num slide parado';
  if (prop === 'position' && !/^(?:relative|absolute|static)$/.test(valor)) return 'só aceita relative, absolute ou static';
  if (prop === 'zoom' || prop === 'scale') return 'não pode: o tamanho da letra vem de font-size'; // the measuring would read a size that is not the one on screen
  if (prop === 'font') return 'não pode: use font-family, font-size e font-weight separados';
  if (prop === 'font-family' && !FONTE.test(valor)) return 'só aceita var(--fonte-titulo) ou var(--fonte-texto)';
  if (/text-fill-color|text-stroke/.test(prop) || (/background-clip$/.test(prop) && /text/.test(valor)) || (prop === 'background' && /\btext\b/.test(valor))) return 'atrapalha a conferência de contraste e não pode';
  if (prop === 'content' && (/[\p{L}\p{N}]/u.test((valor.match(/"[^"]*"|'[^']*'/g) || []).join('')))) return 'não pode escrever texto no slide';
  if (COR_ESCRITA.test(valor.replace(/var\([^)]*\)/g, ''))) return 'tem uma cor escrita: use var(--cor-fundo), var(--cor-texto), var(--cor-destaque) ou var(--cor-apoio)';
  return null;
}
function limparSeletor(s) {
  if (!s || !/^[\w\s.:>+~*,()="'[\]-]+$/.test(s) || /(?:^|[\s>+~,(])(?:html|body)\b|:root|:host/i.test(s)) return null;
  if (funcoesDe(s).some(f => !FUNCOES_DO_SELETOR.has(f))) return null;
  return /^\.slide(?![\w-])/.test(s) ? s : `.slide ${s}`; // the style never reaches outside the slide
}
export function limparCSS(css) {
  const recusados = [], recusar = m => { if (!recusados.includes(m)) recusados.push(m); }, regras = [];
  let s = String(css ?? '');
  if (s.length > MAX_LETRAS) return { css: '', recusados: [`O CSS passou de ${MAX_LETRAS} caracteres.`] };
  s = s.replace(/\/\*[\s\S]*?\*\//g, ' ');
  if (s.includes('/*')) return { css: '', recusados: ['Tem um comentário no CSS que não fecha.'] };
  while (s.trim()) {
    const abre = s.indexOf('{');
    if (abre < 0) { recusar(`Não entendi este pedaço do CSS: ${s.trim().slice(0, 40)}`); break; }
    const seletor = s.slice(0, abre).replace(/\s+/g, ' ').trim();
    let fim = abre + 1, aspas = null;
    for (; fim < s.length; fim++) { const c = s[fim]; if (aspas) { if (c === aspas) aspas = null; } else if (c === '"' || c === "'") aspas = c; else if (c === '}' || c === '{') break; }
    if (s[fim] !== '}') { recusar(`O bloco de "${seletor.slice(0, 40)}" não fecha ou tem outro bloco dentro. @media, @import e @font-face não podem.`); break; }
    const corpo = s.slice(abre + 1, fim); s = s.slice(fim + 1);
    const seletores = partir(seletor, ',')?.map(limparSeletor);
    if (!seletores || seletores.includes(null)) { recusar(`O seletor "${seletor.slice(0, 60)}" não pode ser usado.`); continue; }
    const linhas = [], partes = partir(corpo, ';');
    if (!partes) { recusar(`Tem aspas ou parênteses abertos em "${seletor.slice(0, 40)}".`); continue; }
    for (const d of partes.filter(Boolean)) {
      const dois = d.indexOf(':'), prop = d.slice(0, Math.max(0, dois)).trim(), nome = prop.startsWith('--') ? prop : prop.toLowerCase(), valor = d.slice(dois + 1).replace(/\s+/g, ' ').trim();
      const motivo = dois < 1 ? 'não é uma propriedade de CSS' : motivoDaDeclaracao(nome, valor);
      if (motivo) recusar(`Em "${seletor.slice(0, 40)}", ${nome || d.slice(0, 30)} ${motivo}.`); else linhas.push(`${nome}:${valor}`);
    }
    if (linhas.length) regras.push(`${seletores.join(',')}{${linhas.join(';')}}`);
  }
  return { css: regras.join('\n'), recusados };
}
