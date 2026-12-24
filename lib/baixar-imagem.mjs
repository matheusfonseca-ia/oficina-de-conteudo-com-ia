// The only door to the internet for images. The address is untrusted (the AI found it on a page, or someone pasted it) and this
// runs next to the student's router and other services: it only connects to a public IP, checked again on every redirect.
import crypto from 'node:crypto';
import dns from 'node:dns';
import fs from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import path from 'node:path';
import { medidasDaImagem, tipoDaImagem } from './fotos.mjs';
import { renomear } from './gravar.mjs';

const MB = 1024 * 1024, MAX_IMAGEM = 15 * MB, MAX_PAGINA = 2 * MB, TEMPO_MS = 20_000, MAX_SALTOS = 4, MAX_TITULO = 160, MAX_REPETIDAS = 5, MAX_PONTOS = 50_000_000;
const BYTES_DO_TIPO = 30; // what `tipoDaImagem` needs to recognize any of the three
// Nothing about the student. `identity`: what arrives is what is counted, no compressed bomb.
const CABECALHOS = {
  'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36',
  accept: 'text/html,image/webp,image/png,image/jpeg;q=0.9,*/*;q=0.5', 'accept-language': 'pt-BR,pt;q=0.9,en;q=0.8', 'accept-encoding': 'identity',
};

const FRASES = {
  endereco: 'Esse endereço não abre uma página da internet.', recusado: 'O site não deixou baixar essa imagem.', 'sem-imagem': 'Não achei imagem nesse link.',
  pequena: 'Essa imagem é pequena demais pro slide.', grande: 'Essa imagem passa de 15 MB.',
};
export class RecusaDeImagem extends Error { constructor(codigo, opcoes) { super(FRASES[codigo], opcoes); this.name = 'RecusaDeImagem'; this.codigo = codigo; } }

// What a person types or pastes often comes without the beginning.
export const comHttps = endereco => (/^[a-z][a-z\d+.-]*:\/\//i.test(endereco) ? endereco : `https://${endereco}`);

// ---- where it may connect ----
const lista = (tipo, faixas) => { const l = new net.BlockList(); for (const f of faixas) { const [ip, bits] = f.split('/'); l.addSubnet(ip, Number(bits), tipo); } return l; };
const V4_FECHADO = lista('ipv4', ['0.0.0.0/8', '10.0.0.0/8', '100.64.0.0/10', '127.0.0.0/8', '169.254.0.0/16', '172.16.0.0/12', '192.0.0.0/24', '192.0.2.0/24', '192.88.99.0/24', '192.168.0.0/16',
  '198.18.0.0/15', '198.51.100.0/24', '203.0.113.0/24', '224.0.0.0/4', '240.0.0.0/4']);
// IPv6 is the other way around: only the global range is open, which already leaves out loopback, local, multicast, mapped and
// NAT64. Inside it, Teredo and other protocols (2001::/23), 6to4 (2002::/16) and documentation stay closed.
const V6_ABERTO = lista('ipv6', ['2000::/3']), V6_FECHADO = lista('ipv6', ['2001::/23', '2001:db8::/32', '2002::/16', '3fff::/20']);
export function enderecoPublico(ip) {
  if (typeof ip !== 'string' || ip.includes('%')) return false; // a zone id only exists on the local network
  const v = net.isIP(ip);
  return v === 4 ? !V4_FECHADO.check(ip, 'ipv4') : v === 6 && V6_ABERTO.check(ip, 'ipv6') && !V6_FECHADO.check(ip, 'ipv6');
}
// Only the tests pass another one, because their server is on 127.0.0.1 and on a high port.
export const redePublica = { portaPermitida: porta => porta === 80 || porta === 443, ipPermitido: enderecoPublico, resolver: dns.lookup };

const portaDe = url => Number(url.port) || (url.protocol === 'https:' ? 443 : 80);
// `URL` already turns decimal, octal, hex and short spellings into the plain IP.
function conferir(endereco, base, rede) {
  const url = URL.parse(endereco, base);
  if (!url || !['http:', 'https:'].includes(url.protocol) || url.username || url.password || !rede.portaPermitida(portaDe(url))) throw new RecusaDeImagem('endereco');
  const ip = url.hostname.replace(/^\[|\]$/g, '');
  if (net.isIP(ip) && !rede.ipPermitido(ip)) throw new RecusaDeImagem('endereco'); // an IP never goes through `lookup`
  return url;
}
// Runs inside the connection, so the IP that was checked is the IP it connects to (no second DNS question to change the answer).
const soPermitidos = rede => (nome, opcoes, pronto) => rede.resolver(nome, { ...opcoes, all: true }, (erro, achados) => {
  if (erro) return pronto(erro);
  const bons = achados.filter(a => rede.ipPermitido(a.address));
  if (!bons.length) return pronto(new RecusaDeImagem('endereco'));
  if (opcoes.all) pronto(null, bons); else pronto(null, bons[0].address, bons[0].family);
});

// ---- talking to the site ----
// `agent: false`: one connection per request, closed at the end, and never through a proxy (it would do its own DNS).
const abrir = (url, rede, signal) => new Promise((resolve, reject) => {
  const req = (url.protocol === 'https:' ? https : http).request(url, { agent: false, headers: CABECALHOS, lookup: soPermitidos(rede), signal });
  req.on('response', res => { res.on('error', () => {}); resolve(res); }); // whoever reads it gets the error too
  req.on('error', reject); req.on('close', () => reject(new Error('closed without an answer'))); // a 101 closes it with neither of the two
  req.end();
});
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
  let saltos = 0;
  const pegar = async (alvo, base, soImagem) => {
    for (let url = conferir(alvo, base, rede); ;) {
      const res = await abrir(url, rede, signal);
      try {
        const destino = res.statusCode >= 300 && res.statusCode < 400 && res.headers.location;
        if (!destino && (res.statusCode < 200 || res.statusCode > 299)) throw new RecusaDeImagem('recusado');
        if (!destino) return { url, contentType: res.headers['content-type'], ...await ler(res, soImagem, signal) };
        if (++saltos > MAX_SALTOS) throw new RecusaDeImagem('recusado');
        url = conferir(destino, url, rede);
      } finally { res.destroy(); }
    }
  };
  const r = await pegar(endereco, undefined, false);
  // The address that was asked for: where a direct image redirects to is often a signed link that expires.
  if (r.tipo) return { ...r, pagina: new URL(endereco).href, titulo: '' };
  const { imagem, titulo } = lerPagina(r.bytes, r.url, r.contentType);
  if (!imagem) throw new RecusaDeImagem('sem-imagem');
  return { ...await pegar(imagem, r.url, true), pagina: r.url.href, titulo };
}

// ---- reading the page ----
// The page is untrusted and up to 2 MB: every expression here has to finish in linear time.
const META = /<meta(?=[\s/])/gi, ATRIBUTO = /[\s/]*([^\s/>=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>"'][^\s>]*)))?/y;
const TITULO = /<title(?:\s[^>]{0,200})?>([^<]{0,2000})/i, CHARSET = /charset\s{0,9}=\s{0,9}["']?([\w-]{1,40})/i;
const DA_IMAGEM = ['og:image', 'og:image:url', 'og:image:secure_url', 'twitter:image', 'twitter:image:src'];
const ENTIDADES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' }, ACENTOS = { acute: '\u0301', grave: '\u0300', circ: '\u0302', tilde: '\u0303', uml: '\u0308', cedil: '\u0327' };
const letra = n => (n > 0 && n <= 0x10ffff && (n < 0xd800 || n > 0xdfff) ? String.fromCodePoint(n) : '');
const semEntidades = t => t.replace(/&(?:#x([\da-f]{1,8})|#(\d{1,10})|([a-z])(acute|grave|circ|tilde|uml|cedil)|(amp|lt|gt|quot|apos|nbsp));/gi, (_, hex, dec, l, acento, nome) =>
  hex ? letra(parseInt(hex, 16)) : dec ? letra(Number(dec)) : l ? (l + ACENTOS[acento.toLowerCase()]).normalize('NFC') : ENTIDADES[nome.toLowerCase()]);
function decodificar(bytes, tipo) {
  const nome = (CHARSET.exec(tipo || '') || CHARSET.exec(bytes.toString('latin1', 0, 2048)))?.[1] || 'utf-8';
  try { return new TextDecoder(nome).decode(bytes); } catch { return new TextDecoder().decode(bytes); }
}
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
  signal?.throwIfAborted();
  const prazo = new AbortController(), relogio = setTimeout(() => prazo.abort(), TEMPO_MS), parar = () => prazo.abort(); signal?.addEventListener('abort', parar, { once: true });
  let r;
  try { r = await buscar(endereco, rede, prazo.signal); }
  catch (e) {
    signal?.throwIfAborted();
    if (e instanceof RecusaDeImagem) throw e;
    throw new RecusaDeImagem(e.code === 'ENOTFOUND' ? 'endereco' : 'recusado', { cause: e });
  } finally { clearTimeout(relogio); signal?.removeEventListener('abort', parar); }
  signal?.throwIfAborted();
  const medidas = medidasDaImagem(r.bytes);
  // A small file can declare a huge picture, and opening it is what costs the memory.
  if (!medidas || medidas.largura * medidas.altura > MAX_PONTOS || !inteira[r.tipo](r.bytes)) throw new RecusaDeImagem('sem-imagem');
  if (medidas.largura < larguraMinima) throw new RecusaDeImagem('pequena');
  return { arquivo: guardar(pasta, r.bytes, r.tipo), ...medidas, pagina: r.pagina, titulo: r.titulo };
}
