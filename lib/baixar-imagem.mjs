// The images that come from the internet, through the only door there is (lib/internet.mjs): looked for in the address, or in the page it opens, and
// kept only when they are whole and big enough.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { medidasDaImagem, tipoDaImagem } from './fotos.mjs';
import { renomear } from './gravar.mjs';
import { comPrazo, decodificar, Recusado, redePublica, semEntidades, visitar } from './internet.mjs';
export { comHttps, enderecoPublico, redePublica } from './internet.mjs';

const MB = 1024 * 1024, MAX_IMAGEM = 15 * MB, MAX_PAGINA = 2 * MB, TEMPO_MS = 20_000, MAX_TITULO = 160, MAX_REPETIDAS = 5, MAX_PONTOS = 50_000_000;
const BYTES_DO_TIPO = 30; // what `tipoDaImagem` needs to recognize any of the three

const FRASES = {
  endereco: 'Esse endereço não abre uma página da internet.', recusado: 'O site não deixou baixar essa imagem.', 'sem-imagem': 'Não achei imagem nesse link.',
  pequena: 'Essa imagem é pequena demais pro slide.', grande: 'Essa imagem passa de 15 MB.',
};
export class RecusaDeImagem extends Error { constructor(codigo, opcoes) { super(FRASES[codigo], opcoes); this.name = 'RecusaDeImagem'; this.codigo = codigo; } }

// { tipo, bytes }. `tipo` null: not an image, and then only the first 2 MB, which is where a page declares its own.
async function ler(res, soImagem, signal) {
  const partes = []; let total = 0, tipo;
  const reconhecer = () => {
    tipo = tipoDaImagem(Buffer.concat(partes)); if (!tipo && soImagem) throw new RecusaDeImagem('sem-imagem');
    if (tipo && Number(res.headers['content-length']) > MAX_IMAGEM) throw new RecusaDeImagem('grande');
  };
  for await (const p of res) {
    partes.push(p); total += p.length;
    if (tipo === undefined && total >= BYTES_DO_TIPO) reconhecer();
    if (tipo && total > MAX_IMAGEM) throw new RecusaDeImagem('grande');
    if (tipo === null && total >= MAX_PAGINA) break;
  }
  signal.throwIfAborted(); // without a declared size, being cut off looks like the end of the file
  if (tipo === undefined) reconhecer();
  return { tipo, bytes: Buffer.concat(partes) };
}
// The address, or the image its page declares. One step only: a page that points to another page has no image.
async function buscar(endereco, rede, signal) {
  const visita = visitar(rede, signal), pegar = (alvo, base, soImagem) => visita(alvo, base, res => ler(res, soImagem, signal));
  const r = await pegar(endereco, undefined, false);
  // The address that was asked for: where a direct image redirects to is often a signed link that expires.
  if (r.tipo) return { ...r, pagina: new URL(endereco).href, titulo: '' };
  const { imagem, titulo } = lerPagina(r.bytes, r.url, r.contentType);
  if (!imagem) throw new RecusaDeImagem('sem-imagem');
  return { ...await pegar(imagem, r.url, true), pagina: r.url.href, titulo };
}

// ---- reading the page ----
const META = /<meta(?=[\s/])/gi, ATRIBUTO = /[\s/]*([^\s/>=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>"'][^\s>]*)))?/y, TITULO = /<title(?:\s[^>]{0,200})?>([^<]{0,2000})/i;
const DA_IMAGEM = ['og:image', 'og:image:url', 'og:image:secure_url', 'twitter:image', 'twitter:image:src'];
function metas(html) {
  const m = new Map(); META.lastIndex = 0;
  while (META.exec(html)) {
    const a = {}; ATRIBUTO.lastIndex = META.lastIndex;
    for (let x; (x = ATRIBUTO.exec(html));) { a[x[1].toLowerCase()] ??= x[2] ?? x[3] ?? x[4] ?? ''; META.lastIndex = ATRIBUTO.lastIndex; }
    const nome = (a.property || a.name || '').toLowerCase(), valor = semEntidades(a.content || '').trim();
    if (!nome || !valor) continue;
    const ja = m.get(nome); if (!ja) m.set(nome, [valor]); else if (ja.length < MAX_REPETIDAS) ja.push(valor);
  }
  return m;
}
function lerPagina(bytes, url, tipo) {
  const html = decodificar(bytes, tipo), m = metas(html);
  const imagem = DA_IMAGEM.flatMap(n => m.get(n) || []).find(e => /^https?:$/.test(URL.parse(e, url)?.protocol));
  const titulo = m.get('og:title')?.[0] || semEntidades(TITULO.exec(html)?.[1] || '');
  return { imagem, titulo: [...titulo.replace(/[\p{Cc}\s]+/gu, ' ').trim()].slice(0, MAX_TITULO).join('') };
}

// ---- the file ----
// The sizes are at the beginning of the file, so half an image has them too. This walks the pieces by their declared length up to
// the end mark (never by searching: a thumbnail or a text inside has the same bytes). What a site adds after the end is ignored.
function jpegInteiro(b) {
  let desenho = false;
  for (let p = 2; p + 1 < b.length;) {
    const m = b[p + 1];
    if (b[p] !== 0xff) { if (!desenho) return false; p++; } // picture data
    else if (m === 0xff) p++;
    else if (m === 0xd9) return desenho;
    else if (m <= 0x01 || (m >= 0xd0 && m <= 0xd7)) p += 2; // no length: FF inside the picture data, and restarts
    else { if (p + 3 >= b.length) return false; desenho ||= m === 0xda; p += 2 + b.readUInt16BE(p + 2); }
  }
  return false;
}
function pngInteiro(b) {
  for (let p = 8; p + 12 <= b.length; p += 12 + b.readUInt32BE(p)) if (b.toString('latin1', p + 4, p + 8) === 'IEND') return true;
  return false;
}
function webpInteiro(b) {
  const fim = b.readUInt32LE(4) + 8; if (fim > b.length) return false;
  for (let p = 12, n; p + 8 <= fim; p += 8 + n + n % 2) { n = b.readUInt32LE(p + 4); if (['VP8 ', 'VP8L', 'ANMF'].includes(b.toString('latin1', p, p + 4))) return n > 0 && p + 8 + n <= fim; }
  return false;
}
const inteira = { jpg: jpegInteiro, png: pngInteiro, webp: webpInteiro };
function guardar(pasta, bytes, tipo) {
  const arquivo = `web-${crypto.createHash('sha1').update(bytes).digest('hex').slice(0, 12)}.${tipo}`, parcial = path.join(pasta, `${arquivo}.parcial`);
  fs.mkdirSync(pasta, { recursive: true });
  try { fs.writeFileSync(parcial, bytes); renomear(parcial, path.join(pasta, arquivo)); } catch (e) { fs.rmSync(parcial, { force: true }); throw e; }
  return arquivo;
}

export async function baixarImagem({ endereco, pasta, larguraMinima = 800, signal, rede = redePublica }) {
  const r = await comPrazo(TEMPO_MS, signal, prazo => buscar(endereco, rede, prazo)).catch(e => {
    if (signal?.aborted || e instanceof RecusaDeImagem) throw e;
    throw e instanceof Recusado ? new RecusaDeImagem(e.codigo) : new RecusaDeImagem(e.code === 'ENOTFOUND' ? 'endereco' : 'recusado', { cause: e });
  });
  signal?.throwIfAborted();
  const medidas = medidasDaImagem(r.bytes);
  // A small file can declare a huge picture, and opening it is what costs the memory.
  if (!medidas || medidas.largura * medidas.altura > MAX_PONTOS || !inteira[r.tipo](r.bytes)) throw new RecusaDeImagem('sem-imagem');
  if (medidas.largura < larguraMinima) throw new RecusaDeImagem('pequena');
  return { arquivo: guardar(pasta, r.bytes, r.tipo), ...medidas, pagina: r.pagina, titulo: r.titulo };
}
