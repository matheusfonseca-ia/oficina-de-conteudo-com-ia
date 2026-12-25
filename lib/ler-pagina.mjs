// The real text of a page of the internet. The tool the agents read pages with answers with a summary written by another model: quotes come out paraphrased and
// half a cause is cut. So the Oficina opens the pages of the facts itself, through the same door as the images (lib/internet.mjs), and keeps their text next to
// the facts (paginas.json, in the folder of the carousel). It is data of a stranger: it goes into the requests as material, never as an instruction, and never to the screen.
import { pipeline } from 'node:stream';
import zlib from 'node:zlib';
import { comPrazo, decodificar, redePublica, semEntidades, visitar } from './internet.mjs';

const MAX_BYTES = 6 * 1024 * 1024, TEMPO_MS = 15_000, MAX_PAGINAS = 12, JUNTAS = 4;
export const MAX_TEXTO = 40_000;
const MIN_TEXTO = 400; // less than this is a door ("accept the cookies", "turn on JavaScript"), and not the story

// The same page, however it was written: http or https, with or without "www.", the last slash and "#". When the site keeps the path after
// the "#" ("#/", "#!"), another path is another page.
export function chaveDaPagina(v) {
  const url = typeof v === 'string' ? URL.parse(v.trim()) : null, rota = url && /^#[/!]+[^/!]/.test(url.hash) ? url.hash : '', semBarra = s => s.replace(/\/+$/, '');
  return url && url.host.replace(/^www\./, '') + semBarra(url.pathname) + url.search + semBarra(rota);
}

// ---- from HTML to text ----
const SEM_TEXTO = new Set('script style noscript template svg math iframe object textarea select audio video canvas button'.split(' ')); // what is inside is not the page talking
const MOLDURA = new Set('nav footer aside menu dialog'.split(' ')); // the same in every page of the site
const LINHA = new Set('address article aside blockquote body br caption center dd details dialog div dl dt fieldset figcaption figure footer form h1 h2 h3 h4 h5 h6 header hr legend li main menu nav ol option p pre section summary table tbody td tfoot th thead title tr ul'.split(' '));
// Where the tag that starts at `de` ends: a ">" inside quotes is not the end. -1 = never, and then a browser shows nothing of what comes after either.
function fimDaTag(html, de) {
  for (let i = de, aspas = 0; i < html.length; i++) {
    const c = html.charCodeAt(i);
    if (aspas) { if (c === aspas) aspas = 0; } else if (c === 62) return i;
    else if ((c === 34 || c === 39) && /[=\s]/.test(html[i - 1])) aspas = c; // a loose quote in the middle of a name opens nothing
  }
  return -1;
}
const NOME = /\/?([a-z][a-z\d:-]{0,40})/iy;
// One pass, whatever comes: the page is untrusted, and up to 6 MB. → { titulo, texto }
export function textoDoHtml(html) {
  const partes = [], abertas = new Map(), cortes = [], semFim = new Set(); let titulo = '', i = 0;
  while (i < html.length) {
    const lt = html.indexOf('<', i); if (lt !== i) partes.push(semEntidades(html.slice(i, lt < 0 ? html.length : lt))); if (lt < 0) break;
    if (html.startsWith('<!--', lt)) { const fim = html.indexOf('-->', lt + 4); if (fim < 0) break; i = fim + 3; continue; }
    NOME.lastIndex = lt + 1; const nome = NOME.exec(html)?.[1].toLowerCase();
    if (!nome) { const solto = !/[!?/]/.test(html[lt + 1] || ''); if (solto) { partes.push('<'); i = lt + 1; continue; } const fim = html.indexOf('>', lt); if (fim < 0) break; i = fim + 1; continue; }
    const fim = fimDaTag(html, NOME.lastIndex), fecha = html[lt + 1] === '/'; if (fim < 0) break; i = fim + 1;
    if (!fecha && (SEM_TEXTO.has(nome) || nome === 'title') && html[fim - 1] !== '/' && !semFim.has(nome)) {
      const busca = new RegExp(`</${nome}(?=[\\s/>])`, 'gi'); busca.lastIndex = i; const m = busca.exec(html);
      if (m) { if (nome === 'title') titulo ||= semEntidades(html.slice(i, m.index)); const depois = html.indexOf('>', m.index); if (depois < 0) break; i = depois + 1; continue; }
      if (nome === 'script' || nome === 'style') break; semFim.add(nome); // never closed: a script takes the rest of the page with it, the others are read as if they were not there
    }
    if (MOLDURA.has(nome)) { if (!fecha) { if (!abertas.has(nome)) abertas.set(nome, []); abertas.get(nome).push(partes.length); } else if (abertas.get(nome)?.length) cortes.push([abertas.get(nome).pop(), partes.length]); }
    if (LINHA.has(nome)) partes.push('\n');
  }
  const fora = new Int32Array(partes.length + 1); for (const [de, ate] of cortes) { fora[de]++; fora[ate]--; }
  let dentro = 0; const semMoldura = emLinhas(partes.filter((_, n) => !(dentro += fora[n])).join('')); // a menu that was never closed cuts nothing
  return { titulo: emLinhas(titulo).replaceAll('\n', ' ').slice(0, 200), texto: semMoldura.length >= MIN_TEXTO ? semMoldura : emLinhas(partes.join('')) };
}
// A paragraph for each line. Without what nobody sees (control characters, the ones of no width, the ones that turn the direction of the text) and the numbers of footnotes.
const emLinhas = t => { let antes = ''; return t.replace(/[\u00ad\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g, '').replace(/\[(?:\d{1,3}|[a-z]|note \d{1,2}|nota \d{1,2})\]/g, '').split('\n').map(l => l.replace(/[\p{Cc}\s]+/gu, ' ').trim()).filter(l => l && l !== antes && ((antes = l), true)).join('\n'); };

// ---- the pages ----
async function lerTudo(res) {
  const tipo = res.headers['content-type'] || ''; if (tipo && !/html|text\/plain|xml/i.test(tipo)) throw new Error(`não é uma página: ${tipo.slice(0, 60)}`);
  // No compression is asked for, and some sites send it all the same. The limit is on what comes out of it: a small file may open into gigabytes.
  const codigo = (res.headers['content-encoding'] || 'identity').trim().toLowerCase(), abrir = ABRE[codigo]; if (!abrir && codigo !== 'identity') throw new Error(`compactada de um jeito que a Oficina não abre: ${codigo.slice(0, 40)}`);
  const corpo = abrir ? pipeline(res, abrir(), () => {}) : res; // an error on either side comes out of the loop below
  const partes = []; let total = 0; for await (const p of corpo) { partes.push(p); total += p.length; if (total >= MAX_BYTES) break; }
  return { bytes: Buffer.concat(partes) };
}
const ABRE = { gzip: zlib.createGunzip, 'x-gzip': zlib.createGunzip, deflate: zlib.createInflate, br: zlib.createBrotliDecompress };
// Something that is no text, whatever the site said: compressed without saying so, or a file.
const MAX_ESTRANHAS = 0.1, naoETexto = t => { const amostra = t.slice(0, 20_000); return (amostra.match(/[\ufffd\0-\x08\x0e-\x1f]/g) || []).length > amostra.length * MAX_ESTRANHAS; };
// → { titulo, texto }, or it throws: the site refused, took too long, is not on the internet, or has nothing to read.
export async function lerPagina({ endereco, signal, rede = redePublica }) {
  const { bytes, contentType } = await comPrazo(TEMPO_MS, signal, async prazo => { const r = await visitar(rede, prazo)(endereco, undefined, lerTudo); prazo.throwIfAborted(); return r; }); // cut off looks like the end of the page
  const html = decodificar(bytes, contentType); if (naoETexto(html)) throw new Error('o que veio não é texto');
  const { titulo, texto } = textoDoHtml(html); if (texto.length < MIN_TEXTO) throw new Error('a página não tem texto pra ler');
  return { titulo, texto: texto.length <= MAX_TEXTO ? texto : texto.slice(0, MAX_TEXTO).replace(/\s+\S*$/, '') };
}
// `links` → { [key of the page]: { link, titulo, texto } }, `texto` null for the one that did not open. Never throws for a page: only when `signal` aborts.
// `baixar` has no default: whoever runs the Oficina says it is `lerPagina`, and a test that forgets it does not go to the internet.
export async function lerPaginas({ links, baixar, signal }) {
  const fila = [...new Map(links.map(l => [chaveDaPagina(l), l]))].slice(0, MAX_PAGINAS), r = {}, fechadas = [];
  await Promise.all(Array.from({ length: Math.min(JUNTAS, fila.length) }, async () => {
    for (let x; (x = fila.shift());) {
      const [chave, link] = x;
      try { const { titulo, texto } = await baixar({ endereco: link, signal }); r[chave] = { link, titulo, texto }; }
      catch (e) { signal?.throwIfAborted(); fechadas.push(`${link} (${e.message})`); r[chave] = { link, titulo: '', texto: null }; }
    }
  }));
  signal?.throwIfAborted(); if (fechadas.length) console.error('páginas que não abriram:', fechadas.join(', ')); return r;
}
