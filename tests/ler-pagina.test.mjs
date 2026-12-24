// The pages here were written by us, and the server is on this computer: nothing goes to the internet.
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import zlib from 'node:zlib';
import { chaveDaPagina, lerPagina, lerPaginas, MAX_TEXTO, textoDoHtml } from '../lib/ler-pagina.mjs';
import { enderecoPublico, Recusado, redePublica } from '../lib/internet.mjs';

const HISTORIA = 'A confeiteira anotou cada encomenda num caderno, e o caderno mostrou o que vendia. '.repeat(8).trim();
const pagina = (corpo, cabeca = '') => `<!doctype html><html><head><title>O caderno &amp; o bolo</title>${cabeca}</head><body>${corpo}</body></html>`;
async function servir(t, rotas) {
  const s = http.createServer((req, res) => { s.pedidos.push(req.url); const r = rotas[req.url]; if (!r) return res.writeHead(404).end(); if (typeof r === 'function') return r(req, res); res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(r); });
  s.pedidos = []; await new Promise(ok => s.listen(0, '127.0.0.1', ok)); t.after(() => { s.closeAllConnections(); s.close(); }); s.url = `http://127.0.0.1:${s.address().port}`; return s;
}
const REDE = { portaPermitida: () => true, ipPermitido: ip => ip === '127.0.0.1' || enderecoPublico(ip), resolver: (_n, _o, cb) => cb(null, [{ address: '127.0.0.1', family: 4 }]) };

test('fica o que a página conta: sem script, estilo, menu nem rodapé, com parágrafos, entidades e título', () => {
  const r = textoDoHtml(pagina(`<nav><ul><li>Início<li>Contato</ul></nav><script>var x = "<p>não</p>";</script><style>p { color: red }</style><!-- <p>nem isto</p> --><noscript>Ligue o JavaScript</noscript>
    <article><h1>O caderno</h1><p>Ela vendia no <b>bal</b>cão &mdash; at&eacute; 2019.</p><p title="a > b">Disse:&nbsp;&#8220;n&#227;o sei&#8221;.<br>E 2 < 3.</p><p>${HISTORIA}</p></article><aside>Leia também</aside><footer>Todos os direitos</footer>`));
  assert.equal(r.titulo, 'O caderno & o bolo'); assert.equal(r.texto, `O caderno\nEla vendia no balcão — até 2019.\nDisse: “não sei”.\nE 2 < 3.\n${HISTORIA}`);
});
test('menu que nunca fecha não leva a página junto, e página toda dentro de uma moldura continua inteira', () => {
  assert.match(textoDoHtml(pagina(`<nav><p>${HISTORIA}</p>`)).texto, /confeiteira/); assert.match(textoDoHtml(pagina(`<aside><p>${HISTORIA}</p></aside>`)).texto, /confeiteira/); assert.match(textoDoHtml(pagina(`<svg><p>${HISTORIA}</p>`)).texto, /confeiteira/);
});
test('sem nota de rodapé nem letra que ninguém vê', () => assert.equal(textoDoHtml('<p>Em 2001 ele come\u00ad\u200bçou[11] a \u202eestudar.[a]</p>').texto, 'Em 2001 ele começou a estudar.'));
test('página feita pra travar a leitura não trava', () => {
  const n = 1_500_000, ruins = ['<'.repeat(n), '<!--'.repeat(n / 4), '<nav>'.repeat(n / 5), '<svg>'.repeat(n / 5), '<svg><title>'.repeat(n / 12), '<a "'.repeat(n / 4), `<a x="${'<a '.repeat(n / 3)}`, '&'.repeat(n), '&#'.repeat(n / 2), '</nav>'.repeat(n / 6), '<p\n'.repeat(n / 3), ' \n'.repeat(n / 2), '<title>'.repeat(n / 7), 'a'.repeat(n), '['.repeat(n)];
  const base = process.cpuUsage().user; for (const h of ruins) textoDoHtml(h); assert.ok(process.cpuUsage().user - base < 20_000_000, 'demorou demais');
});
test('lê a página: alfabeto certo, até 40 mil letras sem cortar palavra', async t => {
  const s = await servir(t, { '/a': (_q, r) => r.writeHead(200, { 'content-type': 'text/html' }).end(Buffer.from(pagina(`<p>São João, maçã. ${HISTORIA}</p>`, '<meta charset="iso-8859-1">'), 'latin1')), '/longa': pagina(`<p>${'palavra '.repeat(9000)}</p>`) });
  assert.match((await lerPagina({ endereco: s.url + '/a', rede: REDE })).texto, /^São João, maçã\./); const { texto } = await lerPagina({ endereco: s.url + '/longa', rede: REDE }); assert.ok(texto.length <= MAX_TEXTO && texto.length > MAX_TEXTO - 20); assert.match(texto, /palavra$/);
});
test('a mesma proteção das imagens: só internet pública, conferida de novo a cada redirecionamento', async t => {
  const s = await servir(t, { '/vai': (_q, r) => r.writeHead(302, { location: '/a' }).end(), '/casa': (_q, r) => r.writeHead(302, { location: 'http://192.168.0.1/' }).end(), '/volta': (_q, r) => r.writeHead(302, { location: '/volta' }).end(), '/a': pagina(`<p>${HISTORIA}</p>`) });
  assert.match((await lerPagina({ endereco: s.url + '/vai', rede: REDE })).texto, /confeiteira/); const recusa = (endereco, codigo, rede = REDE) => assert.rejects(lerPagina({ endereco, rede }), e => e instanceof Recusado && e.codigo === codigo, endereco);
  await recusa(s.url + '/casa', 'endereco'); await recusa(s.url + '/volta', 'recusado'); await recusa(s.url + '/nada', 'recusado'); const antes = s.pedidos.length;
  for (const e of [s.url + '/a', 'http://169.254.169.254/latest', 'http://[::1]/', 'file:///etc/passwd', 'http://ana:x@site.example/', 'http://0x7f.1/']) await recusa(e, 'endereco', redePublica);
  await recusa('http://casa.example/', 'endereco', { ...redePublica, resolver: (_n, _o, cb) => cb(null, [{ address: '10.0.0.1', family: 4 }]) }); assert.equal(s.pedidos.length, antes, 'nem conectou');
});
test('o que não é página pra ler não vira texto: PDF, porta de entrada vazia', async t => {
  const s = await servir(t, { '/pdf': (_q, r) => r.writeHead(200, { 'content-type': 'application/pdf' }).end('%PDF'), '/porta': pagina('<p>Ligue o JavaScript pra continuar.</p>') });
  await assert.rejects(lerPagina({ endereco: s.url + '/pdf', rede: REDE }), /não é uma página/); await assert.rejects(lerPagina({ endereco: s.url + '/porta', rede: REDE }), /não tem texto/);
});
test('site que manda compactado mesmo sem pedir: é aberto, com o mesmo limite depois de aberto; o que não dá pra abrir não vira texto', async t => {
  const html = pagina(`<p>São João. ${HISTORIA}</p>`), vai = (codigo, corpo) => (_q, r) => r.writeHead(200, { 'content-type': 'text/html; charset=utf-8', ...(codigo && { 'content-encoding': codigo }) }).end(corpo), bomba = zlib.gzipSync(Buffer.concat([Buffer.from('<p>Começo. '), Buffer.alloc(300 * 1024 * 1024, 'a ')]));
  const s = await servir(t, { '/gzip': vai('gzip', zlib.gzipSync(html)), '/br': vai('BR', zlib.brotliCompressSync(html)), '/deflate': vai('deflate', zlib.deflateSync(html)), '/nada': vai('identity', html), '/calado': vai(null, zlib.gzipSync(html)), '/lixo': vai(null, zlib.brotliCompressSync(Buffer.from(Array.from({ length: 30_000 }, (_, i) => (i * 7919) % 251)))), '/zz': vai('zz', html), '/quebrado': vai('gzip', zlib.gzipSync(html).subarray(0, 60)), '/mentira': vai('gzip', html), '/bomba': vai('gzip', bomba) }), ler = c => lerPagina({ endereco: s.url + c, rede: REDE });
  for (const c of ['/gzip', '/br', '/deflate', '/nada']) assert.match((await ler(c)).texto, /^São João\. A confeiteira/, c); for (const c of ['/calado', '/lixo', '/zz', '/quebrado', '/mentira']) await assert.rejects(ler(c), c);
  const antes = process.memoryUsage().arrayBuffers; assert.ok((await ler('/bomba')).texto.length <= MAX_TEXTO); assert.ok(process.memoryUsage().arrayBuffers - antes < 60 * 1024 * 1024, 'não abriu a bomba inteira');
});
test('15 segundos por página, e o que chegou pela metade não vale', { timeout: 10_000 }, async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] }); let chegou; const esperou = new Promise(ok => { chegou = ok; }), s = await servir(t, { '/lenta': (_q, r) => { r.writeHead(200, { 'content-type': 'text/html' }); r.write(pagina(`<p>${HISTORIA}</p>`)); chegou(); } });
  const p = lerPagina({ endereco: s.url + '/lenta', rede: REDE }), fim = assert.rejects(p); await esperou; t.mock.timers.tick(15_000); await fim;
});
test('várias: até 12, quatro por vez, cada página uma vez; a que falha fica sem texto; abortar lança', async t => {
  t.mock.method(console, 'error', () => {}); let agora = 0, juntas = 0; const pedidos = [];
  const baixar = async ({ endereco }) => { pedidos.push(endereco); juntas = Math.max(juntas, ++agora); await new Promise(ok => setTimeout(ok, 2)); agora--; if (endereco.endsWith('/3')) throw new Error('fechada'); return { titulo: 'T', texto: HISTORIA }; };
  const links = [...Array.from({ length: 14 }, (_, i) => `https://site.example.com/${i}`), 'http://www.site.example.com/1/'], r = await lerPaginas({ links, baixar });
  assert.equal(pedidos.length, 12); assert.equal(juntas, 4); assert.deepEqual(r['site.example.com/3'], { link: 'https://site.example.com/3', titulo: '', texto: null }); assert.equal(r[chaveDaPagina('http://www.site.example.com/1/')].texto, HISTORIA);
  const c = new AbortController(), p = lerPaginas({ links, baixar, signal: c.signal }); c.abort(new Error('fechou')); await assert.rejects(p, /fechou/);
});
