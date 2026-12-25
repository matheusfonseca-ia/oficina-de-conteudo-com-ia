// The only door to the internet for what comes from outside: the images (lib/baixar-imagem.mjs) and the pages of a story (lib/ler-pagina.mjs). The address
// is untrusted (the AI found it on a page, or someone pasted it) and this runs next to the student's router and other services: it only connects to a
// public IP, checked again on every redirect.
import dns from 'node:dns';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';

const MAX_SALTOS = 4;
// Nothing about the student. `identity`: what arrives is what is counted, no compressed bomb.
const CABECALHOS = {
  'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36',
  accept: 'text/html,image/webp,image/png,image/jpeg;q=0.9,*/*;q=0.5', 'accept-language': 'pt-BR,pt;q=0.9,en;q=0.8', 'accept-encoding': 'identity',
};

// `codigo`: 'endereco' (it is no address of the internet) or 'recusado' (the site did not hand it over).
export class Recusado extends Error { constructor(codigo) { super(codigo); this.name = 'Recusado'; this.codigo = codigo; } }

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
  if (!url || !['http:', 'https:'].includes(url.protocol) || url.username || url.password || !rede.portaPermitida(portaDe(url))) throw new Recusado('endereco');
  const ip = url.hostname.replace(/^\[|\]$/g, '');
  if (net.isIP(ip) && !rede.ipPermitido(ip)) throw new Recusado('endereco'); // an IP never goes through `lookup`
  return url;
}
// Runs inside the connection, so the IP that was checked is the IP it connects to (no second DNS question to change the answer).
const soPermitidos = rede => (nome, opcoes, pronto) => rede.resolver(nome, { ...opcoes, all: true }, (erro, achados) => {
  if (erro) return pronto(erro);
  const bons = achados.filter(a => rede.ipPermitido(a.address));
  if (!bons.length) return pronto(new Recusado('endereco'));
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
// → pegar(address, base, ler): what `ler(res)` made of the answer, with the `url` it came from and its `contentType`. The redirects are followed here, four at
// most, counted for everything the same visitor asks.
export function visitar(rede, signal) {
  let saltos = 0;
  return async (alvo, base, ler) => {
    for (let url = conferir(alvo, base, rede); ;) {
      const res = await abrir(url, rede, signal);
      try {
        const destino = res.statusCode >= 300 && res.statusCode < 400 && res.headers.location;
        if (!destino && (res.statusCode < 200 || res.statusCode > 299)) throw new Recusado('recusado');
        if (!destino) return { url, contentType: res.headers['content-type'], ...await ler(res) };
        if (++saltos > MAX_SALTOS) throw new Recusado('recusado');
        url = conferir(destino, url, rede);
      } finally { res.destroy(); }
    }
  };
}
// Everything `fn(signal)` does has to end in `ms`, or when `signal` aborts, and then it is the reason of whoever aborted that goes up.
export async function comPrazo(ms, signal, fn) {
  signal?.throwIfAborted();
  const prazo = new AbortController(), relogio = setTimeout(() => prazo.abort(), ms), parar = () => prazo.abort(); signal?.addEventListener('abort', parar, { once: true });
  try { return await fn(prazo.signal); } catch (e) { signal?.throwIfAborted(); throw e; } finally { clearTimeout(relogio); signal?.removeEventListener('abort', parar); }
}

// ---- reading the page ----
// The page is untrusted: every expression here has to finish in linear time.
const CHARSET = /charset\s{0,9}=\s{0,9}["']?([\w-]{1,40})/i;
const ENTIDADES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ensp: ' ', emsp: ' ', thinsp: ' ', ndash: '–', mdash: '—', hellip: '…', lsquo: '‘', rsquo: '’', sbquo: '‚', ldquo: '“', rdquo: '”', bdquo: '„', laquo: '«', raquo: '»', ordf: 'ª', ordm: 'º', deg: '°', sect: '§', bull: '•', middot: '·', euro: '€', pound: '£', cent: '¢', copy: '©', reg: '®', trade: '™', iexcl: '¡', iquest: '¿', szlig: 'ß', aelig: 'æ', oslash: 'ø', times: '×', frac12: '½', frac14: '¼', shy: '', zwnj: '', zwj: '' };
const ACENTOS = { acute: '\u0301', grave: '\u0300', circ: '\u0302', tilde: '\u0303', uml: '\u0308', cedil: '\u0327', ring: '\u030A' }, COM_ACENTO = /^([a-z])(acute|grave|circ|tilde|uml|cedil|ring)$/i, WINDOWS = new TextDecoder('windows-1252');
const letra = n => (n > 127 && n < 160 ? WINDOWS.decode(Uint8Array.of(n)) : n > 0 && n <= 0x10ffff && (n < 0xd800 || n > 0xdfff) ? String.fromCodePoint(n) : ''); // "&#146;" is an apostrophe in every browser
export const semEntidades = t => t.replace(/&(?:#x([\da-f]{1,8})|#(\d{1,10})|([a-z]{2,8}\d{0,2}));/gi, (tudo, hex, dec, nome) => {
  if (hex || dec) return letra(hex ? parseInt(hex, 16) : Number(dec));
  const m = COM_ACENTO.exec(nome); return m ? (m[1] + ACENTOS[m[2].toLowerCase()]).normalize('NFC') : Object.hasOwn(ENTIDADES, nome.toLowerCase()) ? ENTIDADES[nome.toLowerCase()] : tudo;
});
export function decodificar(bytes, tipo) {
  const nome = (CHARSET.exec(tipo || '') || CHARSET.exec(bytes.toString('latin1', 0, 2048)))?.[1] || 'utf-8';
  try { return new TextDecoder(nome).decode(bytes); } catch { return new TextDecoder().decode(bytes); }
}
