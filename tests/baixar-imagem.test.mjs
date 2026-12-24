import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { baixarImagem, enderecoPublico, RecusaDeImagem, redePublica } from '../lib/baixar-imagem.mjs';
import { fazerPNG } from './fixtures/png.mjs';

const MB = 1024 * 1024;
const FRASES = {
  endereco: 'Esse endereço não abre uma página da internet.', recusado: 'O site não deixou baixar essa imagem.', 'sem-imagem': 'Não achei imagem nesse link.',
  pequena: 'Essa imagem é pequena demais pro slide.', grande: 'Essa imagem passa de 15 MB.',
};
const png = (l = 900, a = 4) => fazerPNG(l, a, () => [10, 20, 30]);
const pedaco = (nome, dados) => { const n = Buffer.alloc(4); n.writeUInt32LE(dados.length); return Buffer.concat([Buffer.from(nome), n, dados, Buffer.alloc(dados.length % 2)]); };
const riff = (...pedacos) => { const c = Buffer.concat([Buffer.from('WEBP'), ...pedacos]), n = Buffer.alloc(4); n.writeUInt32LE(c.length); return Buffer.concat([Buffer.from('RIFF'), n, c]); };
const vp8x = (l, a) => { const d = Buffer.alloc(10); d.writeUIntLE(l - 1, 4, 3); d.writeUIntLE(a - 1, 7, 3); return pedaco('VP8X', d); };
const webp = (l, a) => riff(vp8x(l, a), pedaco('VP8 ', Buffer.alloc(41, 5)));
const seg = (m, d) => Buffer.concat([Buffer.from([0xff, m, (d.length + 2) >> 8, (d.length + 2) & 255]), d]);
const jpeg = (l, a, antes = []) => Buffer.concat([Buffer.from([0xff, 0xd8]), ...antes, seg(0xc0, Buffer.from([8, a >> 8, a & 255, l >> 8, l & 255, 1, 1, 17, 0])), seg(0xda, Buffer.from([1, 1, 0, 0, 63, 0])), Buffer.alloc(300, 7), Buffer.from([0xff, 0xd9])]);
const comMiniatura = (l, a) => jpeg(l, a, [seg(0xe1, Buffer.concat([Buffer.from('Exif\0\0MM\0*\0\0\0\x08\0\0', 'latin1'), jpeg(160, 120)]))]);
// Only the size in the header changes: nothing here opens the picture.
const pngDe = (l, a) => { const b = png(); b.writeUInt32BE(l, 16); b.writeUInt32BE(a, 20); return b; };

const tmp = t => { const p = fs.mkdtempSync(path.join(os.tmpdir(), 'ofc-web-')); t.after(() => fs.rmSync(p, { recursive: true, force: true })); return p; };
// The fake internet: `rotas` is { '/path': [type, body] | (req, res) => void }.
async function falso(t, rotas) {
  const s = http.createServer((req, res) => {
    s.pedidos.push(req);
    const r = rotas[req.url]; if (!r) return res.writeHead(404).end();
    if (typeof r === 'function') return r(req, res);
    res.writeHead(200, { 'content-type': r[0] }).end(r[1]);
  });
  s.pedidos = []; s.conexoes = 0; s.on('connection', () => s.conexoes++);
  await new Promise(ok => s.listen(0, '127.0.0.1', ok));
  t.after(() => { s.closeAllConnections(); s.close(); });
  s.url = `http://127.0.0.1:${s.address().port}`;
  s.vazio = async () => { const ate = performance.now() + 5000; while (await new Promise((ok, no) => s.getConnections((e, n) => (e ? no(e) : ok(n))))) { assert.ok(performance.now() < ate, 'ficou conexão aberta'); await new Promise(ok => setImmediate(ok)); } };
  return s;
}
// A server that speaks by hand: what node:http would never send. `fala(socket, path)`.
async function cru(t, fala) {
  const abertos = new Set(), s = net.createServer(c => { abertos.add(c); c.on('close', () => abertos.delete(c)); c.on('error', () => {}); c.once('data', d => fala(c, String(d).split(' ')[1])); });
  await new Promise(ok => s.listen(0, '127.0.0.1', ok)); t.after(() => { for (const c of abertos) c.destroy(); s.close(); });
  s.url = `http://127.0.0.1:${s.address().port}`; return s;
}
const responde = (...enderecos) => (_nome, _opcoes, cb) => cb(null, enderecos.map(address => ({ address, family: address.includes(':') ? 6 : 4 })));
const REDE = { portaPermitida: () => true, ipPermitido: ip => ip === '127.0.0.1' || enderecoPublico(ip), resolver: responde('127.0.0.1') };
const baixar = (endereco, pasta, extra = {}) => baixarImagem({ endereco, pasta, rede: REDE, ...extra });
const vai = para => (_req, res) => res.writeHead(302, { location: para }).end();
async function recusa(codigo, promessa, pasta) {
  await assert.rejects(promessa, e => { assert.ok(e instanceof RecusaDeImagem, e.stack); assert.deepEqual([e.codigo, e.message], [codigo, FRASES[codigo]]); return true; });
  if (pasta) assert.deepEqual(fs.readdirSync(pasta), []);
}

// ---- where it may connect
for (const ip of ['127.0.0.1', '10.0.0.1', '172.16.0.1', '192.168.0.10', '169.254.169.254', '100.64.0.1', '0.0.0.0', '224.0.0.1', '::1', 'fe80::1', 'fc00::1', '::ffff:192.168.0.1', '64:ff9b::a00:1',
  '127.255.255.254', '172.31.255.255', '100.127.255.255', '192.0.0.1', '192.0.2.1', '192.88.99.1', '198.18.0.1', '198.19.255.255', '198.51.100.1', '203.0.113.1', '239.255.255.255', '240.0.0.1', '255.255.255.255',
  '::', '::ffff:127.0.0.1', '::ffff:7f00:1', '::ffff:8.8.8.8', '::127.0.0.1', '64:ff9b:1::a00:1', '2002:7f00:1::', '2002:c0a8:1::1', '2001::1', '2001:0:4136:e378:8000:63bf:3fff:fdd2', '2001:db8::1', '3fff::1', '100::1', '5f00::1', 'fec0::1', 'fd12:3456::1', 'ff02::1', 'fe80::1%en0', '2606:4700::1111%en0'])
  test(`não conecta em ${ip}`, () => assert.equal(enderecoPublico(ip), false));
for (const ip of ['8.8.8.8', '2606:4700::1111', '1.1.1.1', '172.15.255.255', '172.32.0.1', '100.63.255.255', '100.128.0.1', '169.253.0.1', '223.255.255.255', '2001:4860:4860::8888', '2a00:1450:4001::1'])
  test(`${ip} é da internet`, () => assert.equal(enderecoPublico(ip), true));
test('o que não é um IP escrito por inteiro nunca é público', () => {
  for (const x of ['', 'localhost', '2130706433', '0177.0.0.1', '0x7f.0.0.1', '127.1', '8.8.8.8.', '[2606:4700::1111]', ' 8.8.8.8', null, undefined, 8]) assert.equal(enderecoPublico(x), false, String(x));
});

test('só http e https, sem usuário e senha, nas portas 80 e 443', async t => {
  const pasta = tmp(t); let perguntas = 0;
  const rede = { ...redePublica, resolver: (_n, _o, cb) => { perguntas++; cb(new Error('não era pra perguntar')); } };
  for (const e of ['file:///etc/passwd', 'ftp://site.com/a.jpg', 'data:image/png;base64,AAAA', 'javascript:alert(1)', 'http://ana:senha@site.com/', 'http://ana@site.com/', 'http://:senha@site.com/', 'http://site.com:8080/', 'https://site.com:22/', 'http://8.8.8.8:5432/', 'site', '', null, undefined])
    await recusa('endereco', baixar(e, pasta, { rede }), pasta);
  assert.equal(perguntas, 0);
  // The network of the tests frees the port, never the scheme or the password.
  for (const e of ['file:///etc/passwd', 'ftp://127.0.0.1/', 'http://ana:senha@127.0.0.1:9/']) await recusa('endereco', baixar(e, pasta), pasta);
});
test('IP escrito de jeito diferente é o mesmo IP', async t => {
  const pasta = tmp(t), rede = { ...redePublica, resolver: () => assert.fail('IP não passa pelo DNS') };
  for (const h of ['127.0.0.1', '2130706433', '0x7f000001', '0177.0.0.1', '0x7f.1', '127.1', '127.0.0.1.', '１２７.0.0.1', '127%2e0%2e0%2e1', '0', '[::1]', '[0:0:0:0:0:0:0:1]', '[::ffff:127.0.0.1]', '[::ffff:7f00:1]', '[64:ff9b::7f00:1]', '[2002:7f00:1::]', '[fe80::1%25en0]', '[fe80::1%en0]', '169.254.169.254'])
    await recusa('endereco', baixar(`http://${h}/`, pasta, { rede }), pasta);
});
test('nome que resolve pra rede de casa: não conecta', async t => {
  const pasta = tmp(t);
  for (const ips of [['127.0.0.1'], ['192.168.0.10', '10.0.0.1'], ['::1'], ['::ffff:127.0.0.1'], []]) await recusa('endereco', baixar('http://casa.exemplo/', pasta, { rede: { ...redePublica, resolver: responde(...ips) } }), pasta);
});
test('nome com IP de casa e IP público: só o público é usado', async t => {
  const pasta = tmp(t), s = await falso(t, { '/a.png': ['image/png', png()] }), oferecidos = [];
  // 127.0.0.1 plays the public one here.
  const rede = { ...REDE, resolver: responde('10.0.0.1', '::1', '127.0.0.1', '192.168.0.1'), ipPermitido: ip => { oferecidos.push(ip); return REDE.ipPermitido(ip); } };
  const r = await baixar(s.url.replace('127.0.0.1', 'misto.exemplo') + '/a.png', pasta, { rede });
  assert.equal(r.largura, 900); assert.equal(s.conexoes, 1); assert.deepEqual(oferecidos, ['10.0.0.1', '::1', '127.0.0.1', '192.168.0.1']);
});
test('o nome é conferido de novo a cada redirecionamento', async t => {
  const pasta = tmp(t), s = await falso(t, { '/': vai('/a.png'), '/a.png': ['image/png', png()] }); let vez = 0;
  const rede = { ...REDE, resolver: (n, o, cb) => responde(vez++ ? '10.0.0.1' : '127.0.0.1')(n, o, cb) };
  await recusa('endereco', baixar(s.url.replace('127.0.0.1', 'muda.exemplo'), pasta, { rede }), pasta);
  assert.deepEqual([vez, s.conexoes], [2, 1]);
});
test('redirecionamento ou imagem da página que leva pra rede de casa: não conecta', async t => {
  const pasta = tmp(t), dentro = await falso(t, { '/a.png': ['image/png', png()] }), porta = dentro.address().port;
  const alvo = dentro.url + '/a.png', nome = `http://dentro.exemplo:${porta}/a.png`;
  const s = await falso(t, {
    '/ip': vai(alvo), '/nome': vai(nome), '/arquivo': vai('file:///etc/passwd'), '/senha': vai('http://a:b@site.exemplo/'), '/metadados': vai('http://169.254.169.254/latest/meta-data/'), '/torto': vai('http://'),
    '/pagina': ['text/html', `<meta property="og:image" content="${alvo}">`], '/volta': ['text/html', '<meta property="og:image" content="/ip">'],
  });
  const minha = s.address().port, rede = { ...REDE, portaPermitida: p => p === minha || redePublica.portaPermitida(p) };
  for (const c of ['/ip', '/nome', '/arquivo', '/senha', '/metadados', '/torto', '/pagina', '/volta']) await recusa('endereco', baixar(s.url + c, pasta, { rede }), pasta);
  // By IP too, with the port free.
  const soUm = { ...REDE, resolver: responde('10.0.0.1') };
  await recusa('endereco', baixar(s.url + '/nome', pasta, { rede: soUm }), pasta);
  assert.equal(dentro.conexoes, 0);
});
test('quatro redirecionamentos passam, o quinto é recusado', async t => {
  const pasta = tmp(t), s = await falso(t, { '/5': vai('/4'), '/4': vai('3'), '/3': vai('/2'), '/2': vai('/1'), '/1': vai('/a.png'), '/a.png': ['image/png', png()] });
  await recusa('recusado', baixar(s.url + '/5', pasta), pasta); assert.equal(s.pedidos.length, 5);
  assert.equal((await baixar(s.url + '/4', pasta)).largura, 900);
});

// ---- what it finds
test('imagem direta: nome pelo conteúdo, medidas e origem', async t => {
  const pasta = path.join(tmp(t), 'nova'), s = await falso(t, { '/a.png?v=1': ['text/plain', png()], '/b': ['image/webp', webp(1200, 700)], '/c.gif': ['image/gif', jpeg(1000, 600)] });
  const a = await baixar(s.url + '/a.png?v=1#topo', pasta);
  assert.match(a.arquivo, /^web-[0-9a-f]{12}\.png$/); assert.deepEqual(a, { arquivo: a.arquivo, largura: 900, altura: 4, pagina: s.url + '/a.png?v=1#topo', titulo: '' });
  assert.deepEqual(fs.readFileSync(path.join(pasta, a.arquivo)), png());
  const b = await baixar(s.url + '/b', pasta); assert.match(b.arquivo, /\.webp$/); assert.deepEqual([b.largura, b.altura], [1200, 700]);
  const c = await baixar(s.url + '/c.gif', pasta); assert.match(c.arquivo, /\.jpg$/); assert.deepEqual([c.largura, c.altura], [1000, 600]);
  assert.equal((await baixar(s.url + '/a.png?v=1', pasta)).arquivo, a.arquivo);
  assert.deepEqual(fs.readdirSync(pasta).sort(), [a.arquivo, b.arquivo, c.arquivo].sort());
});
test('o pedido não leva cookie, origem nem compactação', async t => {
  const s = await falso(t, { '/': (_q, r) => r.writeHead(302, { location: '/a.png', 'set-cookie': 'x=1' }).end(), '/a.png': ['image/png', png()] });
  await baixar(s.url, tmp(t));
  for (const { headers: h } of s.pedidos) { assert.deepEqual([h.cookie, h.referer, h.authorization, h['accept-encoding']], [undefined, undefined, undefined, 'identity']); assert.match(h['user-agent'], /^Mozilla\/5\.0 /); }
});
test('página: a imagem que ela declara, com o título e o endereço dela', async t => {
  const pasta = tmp(t), img = ['image/png', png()], html = x => ['text/html; charset=utf-8', `<!doctype html><html><head><meta charset="utf-8"><title>\n Título  da <x</title>${x}</head><body><img src="/outra.png"></body></html>`];
  const s = await falso(t, {
    '/i/a.png': img, '/i/a.png?w=1&h=2': img, '/foto.jpg': html('<meta property="og:image" content="/i/a.png">'),
    '/og': html('<meta property="og:image" content="ABS/i/a.png"/>'), '/twitter': html('<META content=/i/a.png data-x name=twitter:image>'),
    '/blog/relativo': html("<meta\n content = '../i/a.png'\n property = 'OG:Image' >"), '/escapado': html('<meta content="/i/a.png?w=1&amp;h=2" property="og:image">'),
    '/maior': html('<meta name="description" content="a > b, <meta property=\'og:image\' content=\'/nao.png\'>"><meta property="og:image" content="/i/a.png">'),
    '/vazio': html('<meta property="og:image" content=""><meta property="og:image" content="data:image/png;base64,AA"><meta name="twitter:image" content="/i/a.png">'),
    '/os-dois': html('<meta name="twitter:image" content="/nao.png"><meta property="og:image" content="/i/a.png">'),
    '/curto': vai('/blog/relativo'), '/imagem-vai': html('<meta property="og:image" content="/muda">'), '/muda': vai('/i/a.png'),
  });
  for (const c of ['/foto.jpg', '/twitter', '/blog/relativo', '/escapado', '/maior', '/vazio', '/os-dois', '/curto', '/imagem-vai']) {
    const r = await baixar(s.url + c, pasta);
    assert.deepEqual([r.largura, r.titulo, r.pagina], [900, 'Título da', s.url + (c === '/curto' ? '/blog/relativo' : c)], c);
  }
  assert.equal(s.pedidos.at(-1).url, '/i/a.png');
});
test('título: og:title antes, sem código de HTML, curto e no alfabeto da página', async t => {
  const pasta = tmp(t), og = '<meta property="og:image" content="/a.png">', pag = (x, tipo = 'text/html') => [tipo, Buffer.isBuffer(x) ? x : og + x];
  const s = await falso(t, {
    '/a.png': ['image/png', png()], '/nenhum': pag(''), '/og': pag('<title>Site</title><meta property="og:title" content="Caf&eacute; &amp;lt; p&#227;o &#x1F600;&#0;&#xD800;&#9999999999; &quot;ok&quot;">'),
    '/longo': pag(`<title>${'😀'.repeat(500)}</title>`), '/latin': pag(Buffer.from(og + '<title>Educação</title>', 'latin1'), 'text/html; charset=ISO-8859-1'),
    '/latin-na-pagina': pag(Buffer.from('<meta charset="windows-1252">' + og + '<title>Educação</title>', 'latin1')), '/estranho': pag('<title>oi</title>', 'text/html; charset=nada'),
  });
  const titulo = async c => (await baixar(s.url + c, pasta)).titulo;
  assert.equal(await titulo('/nenhum'), ''); assert.equal(await titulo('/og'), 'Café &lt; pão 😀 "ok"'); assert.equal(await titulo('/longo'), '😀'.repeat(160));
  assert.equal(await titulo('/latin'), 'Educação'); assert.equal(await titulo('/latin-na-pagina'), 'Educação'); assert.equal(await titulo('/estranho'), 'oi');
});
test('sem imagem: página sem nenhuma, SVG, GIF, vazio, arquivo estragado e página que aponta pra outra página', async t => {
  const pasta = tmp(t), inteira = png(), foto = jpeg(1000, 600);
  const s = await falso(t, {
    '/nada': ['text/html', '<title>oi</title><img src="/a.png">'], '/svg': ['image/svg+xml', '<svg xmlns="http://www.w3.org/2000/svg" width="900" height="900"></svg>'], '/gif': ['image/gif', Buffer.concat([Buffer.from('GIF89a'), Buffer.alloc(80, 3)])],
    '/vazio': ['image/png', ''], '/a.png': ['image/png', inteira], '/outra': ['text/html', '<meta property="og:image" content="/a.png">'], '/pagina-pagina': ['text/html', '<meta property="og:image" content="/outra">'],
    '/og-svg': ['text/html', '<meta property="og:image" content="/svg">'], '/og-vazio': ['text/html', '<meta property="og:image" content="/vazio">'],
    '/partida.png': ['image/png', inteira.subarray(0, -14)], '/partida.jpg': ['image/jpeg', foto.subarray(0, -40)], '/partida.webp': ['image/webp', webp(900, 700).subarray(0, -10)], '/so-cabecalho.webp': ['image/webp', riff(vp8x(900, 700), pedaco('EXIF', Buffer.from('VP8 ANMF')))], '/miniatura.jpg': ['image/jpeg', comMiniatura(1000, 600).subarray(0, -40)], '/progressiva.jpg': ['image/jpeg', Buffer.concat([foto.subarray(0, -2), seg(0xc4, Buffer.from([0xff, 0xd9, 1])), seg(0xda, Buffer.alloc(6)), Buffer.alloc(9, 7)])],
    '/iend.png': ['image/png', Buffer.concat([inteira.subarray(0, 33), Buffer.from('\0\0\0\x08tEXtIEND\0abc0000', 'latin1'), inteira.subarray(33, -14)])], '/sem-medida.jpg': ['image/jpeg', Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(60)])],
  });
  for (const c of ['/nada', '/svg', '/gif', '/vazio', '/pagina-pagina', '/og-svg', '/og-vazio', '/partida.png', '/partida.jpg', '/partida.webp', '/so-cabecalho.webp', '/sem-medida.jpg', '/miniatura.jpg', '/iend.png', '/progressiva.jpg']) await recusa('sem-imagem', baixar(s.url + c, pasta), pasta);
  assert.ok(!s.pedidos.some(p => p.url === '/a.png'));
});
test('largura mínima: 799 não passa, 800 passa, e quem chama escolhe', async t => {
  const pasta = tmp(t), s = await falso(t, { '/799': ['image/png', png(799)], '/800': ['image/png', png(800)], '/500': ['image/png', png(500)] });
  await recusa('pequena', baixar(s.url + '/799', pasta), pasta); await recusa('pequena', baixar(s.url + '/500', pasta), pasta);
  assert.equal((await baixar(s.url + '/800', pasta)).largura, 800); assert.equal((await baixar(s.url + '/500', pasta, { larguraMinima: 500 })).largura, 500);
});

test('imagem inteira passa: com miniatura dentro, em partes, com sobra no fim e nos três jeitos de WEBP', async t => {
  const pasta = tmp(t), foto = jpeg(1000, 600), sobra = Buffer.from('\r\n<!-- cache -->\xff\xda', 'latin1'), quadro = Buffer.alloc(24);
  const vp8 = Buffer.alloc(20); vp8.writeUInt16LE(900, 6); vp8.writeUInt16LE(700, 8); const vp8l = Buffer.alloc(20); vp8l[0] = 0x2f; vp8l.writeUInt32LE(899 | (699 << 14), 1);
  const s = await falso(t, Object.fromEntries(Object.entries({
    miniatura: comMiniatura(1000, 600), 'sobra-jpg': Buffer.concat([foto, sobra]), 'sobra-png': Buffer.concat([png(), sobra]), 'sobra-webp': Buffer.concat([webp(900, 700), sobra]),
    partes: Buffer.concat([foto.subarray(0, -2), Buffer.from([0xff, 0, 0xff, 0xd3, 1, 0xff, 0xff]), seg(0xc4, Buffer.from([0xff, 0xd9, 1])), seg(0xda, Buffer.alloc(6)), Buffer.alloc(9, 7), seg(0xfe, Buffer.from('fim')), foto.subarray(-2)]),
    simples: riff(pedaco('VP8 ', vp8)), 'sem-perda': riff(pedaco('VP8L', vp8l)), animado: riff(vp8x(900, 700), pedaco('ANIM', Buffer.alloc(6)), pedaco('ANMF', quadro)),
  }).map(([n, b]) => [`/${n}`, ['image/x', b]])));
  for (const c of ['miniatura', 'sobra-jpg', 'sobra-png', 'sobra-webp', 'partes', 'simples', 'sem-perda', 'animado']) assert.ok((await baixar(`${s.url}/${c}`, pasta)).largura >= 900, c);
});
test('até 50 milhões de pontos; acima disso o arquivo pequeno não engana', async t => {
  const pasta = tmp(t), s = await falso(t, { '/16000': ['image/png', pngDe(16000, 16000)], '/passou': ['image/png', pngDe(10000, 5001)], '/certo': ['image/png', pngDe(10000, 5000)] });
  await recusa('sem-imagem', baixar(s.url + '/16000', pasta), pasta); await recusa('sem-imagem', baixar(s.url + '/passou', pasta), pasta);
  assert.equal((await baixar(s.url + '/certo', pasta)).altura, 5000);
});

// ---- limits, refusals and giving up
const semFim = (comeco, mandados = { n: 0 }) => (_req, res) => {
  const bloco = Buffer.alloc(256 * 1024, 32); res.write(comeco);
  const mais = () => { while (!res.destroyed) { mandados.n += bloco.length; if (!res.write(bloco)) return res.once('drain', mais); } }; mais();
};
test('imagem sem tamanho declarado para nos 15 MB e não deixa arquivo', async t => {
  const pasta = tmp(t), mandados = { n: 0 }, s = await falso(t, { '/a.png': semFim(png(), mandados) });
  await recusa('grande', baixar(s.url + '/a.png', pasta), pasta); await s.vazio(); assert.ok(mandados.n < 40 * MB, `${mandados.n}`);
});
test('tamanho declarado acima de 15 MB é recusado sem baixar; 15 MB em ponto passam', async t => {
  const limite = jpeg(900, 600), certo = Buffer.concat([limite.subarray(0, -2), Buffer.alloc(15 * MB - limite.length, 7), limite.subarray(-2)]);
  const pasta = tmp(t), s = await falso(t, { '/a.png': (_q, r) => { r.writeHead(200, { 'content-length': 15 * MB + 1 }); r.write(png()); }, '/certo': ['image/jpeg', certo] });
  await recusa('grande', baixar(s.url + '/a.png', pasta), pasta); await s.vazio();
  assert.equal(certo.length, 15 * MB); assert.equal((await baixar(s.url + '/certo', pasta)).largura, 900);
});
test('página sem fim é lida até 2 MB', async t => {
  const pasta = tmp(t), m = { n: 0 }, s = await falso(t, { '/a.png': ['image/png', png()], '/com': semFim('<meta property="og:image" content="/a.png">', m), '/sem': semFim('<p>') });
  assert.equal((await baixar(s.url + '/com', pasta)).largura, 900); assert.ok(m.n < 20 * MB, `${m.n}`);
  await recusa('sem-imagem', baixar(s.url + '/sem', pasta)); await s.vazio();
});
test('página feita pra travar a leitura não trava', async t => {
  const rotas = {}, cheio = x => x.repeat(Math.floor(2 * MB / x.length));
  for (const [i, x] of ['<meta', '<meta ', '<meta a="', "<meta a='", '<meta a=', '<meta a ', '<title', '<title ', '<title>', '&', '<!--', ' ', '<meta "', '<meta =', '&#', '<meta name=a content=b>', '<meta name=og:image content=x:>'].entries()) { rotas[`/${i}`] = ['text/html', cheio(x)]; rotas[`/t${i}`] = ['text/html', '<meta a' + cheio(x)]; }
  // The work of this process, and not the clock on the wall: with the computer busy, waiting for a turn took more than the reading. All of them together
  // are about 1 s of work, and a reading that goes back over the page would take minutes.
  const pasta = tmp(t), s = await falso(t, rotas), antes = process.cpuUsage(), relogio = performance.now();
  for (const c of Object.keys(rotas)) await recusa('sem-imagem', baixar(s.url + c, pasta), pasta);
  assert.ok(process.cpuUsage(antes).user < 10_000_000); assert.ok(performance.now() - relogio < 120_000, 'nem fica esperando à toa');
});
test('o site recusa, some no meio ou não responde nada que preste', async t => {
  const pasta = tmp(t), s = await falso(t, {
    '/403': (_q, r) => r.writeHead(403, { 'content-type': 'image/png' }).end(png()), '/500': (_q, r) => r.writeHead(500).end(), '/cai': (_q, r) => { r.writeHead(200, { 'content-length': 5000 }); r.write(png()); setImmediate(() => r.destroy()); },
    '/cai-sem-tamanho': (_q, r) => { r.write(png()); setImmediate(() => r.destroy()); }, '/desliga': (_q, r) => r.destroy(), '/sem-destino': (_q, r) => r.writeHead(302).end(), '/lixo': (_q, r) => r.socket.end('oi\r\n\r\n'),
  });
  for (const c of ['/403', '/404', '/500', '/cai', '/cai-sem-tamanho', '/desliga', '/sem-destino', '/lixo']) await recusa('recusado', baixar(s.url + c, pasta), pasta);
  const erro = code => ({ ...REDE, resolver: (_n, _o, cb) => cb(Object.assign(new Error(code), { code })) });
  await recusa('endereco', baixar('http://nao-existe.exemplo/', pasta, { rede: erro('ENOTFOUND') }), pasta); await recusa('recusado', baixar('http://site.exemplo/', pasta, { rede: erro('EAI_AGAIN') }), pasta);
  await s.vazio();
});
test('resposta que não interessa é largada na hora, mesmo sem fim', async t => {
  const pasta = tmp(t), aberta = (status, headers) => (_q, r) => { r.writeHead(status, headers); r.write('x'); };
  const s = await falso(t, { '/vai': aberta(302, { location: '/a.png' }), '/403': aberta(403), '/a.png': ['image/png', png()] });
  assert.equal((await baixar(s.url + '/vai', pasta)).largura, 900); await s.vazio();
  await recusa('recusado', baixar(s.url + '/403', pasta)); await s.vazio();
});
test('site que troca de protocolo (101) é recusado, e abortar também solta', { timeout: 10_000 }, async t => {
  const pasta = tmp(t), troca = 'HTTP/1.1 101 Switching Protocols\r\nConnection: Upgrade\r\nUpgrade: websocket\r\n\r\n';
  let chegou; const s = await cru(t, (c, caminho) => { c.write(caminho === '/seco' ? 'HTTP/1.1 101 Oi\r\n\r\n' : troca); chegou?.(); });
  for (const c of ['/', '/seco']) await recusa('recusado', baixar(s.url + c, pasta), pasta);
  const motivo = new Error('A Oficina foi fechada.'), ctrl = new AbortController(), espera = new Promise(ok => { chegou = ok; });
  const pedido = baixar(s.url + '/', pasta, { signal: ctrl.signal }); pedido.catch(() => {}); await espera; ctrl.abort(motivo);
  await assert.rejects(pedido, e => e === motivo); assert.deepEqual(fs.readdirSync(pasta), []);
});
test('sem tamanho declarado, o que chegou até o prazo ou o aborto não vale como inteiro', { timeout: 10_000 }, async t => {
  const pasta = tmp(t), ok = 'HTTP/1.1 200 OK\r\nConnection: close\r\n\r\n'; let chegou;
  // Everything needed is already there, and the site keeps the connection open: a page dripping and an image stalled.
  const s = await cru(t, (c, caminho) => { c.write(ok); c.write(caminho === '/pagina' ? '<title>oi</title>' + ' '.repeat(100) : caminho === '/com-imagem' ? '<meta property="og:image" content="/a.png">' : png()); setImmediate(chegou); });
  t.mock.timers.enable({ apis: ['setTimeout'] });
  for (const caminho of ['/pagina', '/com-imagem', '/a.png']) for (const jeito of ['prazo', 'aborto']) {
    const espera = new Promise(r => { chegou = r; }), ctrl = new AbortController(), motivo = new Error('fechou'), pedido = baixar(s.url + caminho, pasta, { signal: ctrl.signal }); pedido.catch(() => {});
    await espera; for (let i = 0; i < 20; i++) await new Promise(r => setImmediate(r));
    if (jeito === 'prazo') { t.mock.timers.tick(20_000); await recusa('recusado', pedido, pasta); } else { ctrl.abort(motivo); await assert.rejects(pedido, e => e === motivo, caminho); assert.deepEqual(fs.readdirSync(pasta), []); }
  }
});
test('os 20 segundos valem pra tudo junto', async t => {
  const chegou = {}, espera = Object.fromEntries(['pagina', 'imagem'].map(k => [k, new Promise(ok => { chegou[k] = ok; })]));
  const pasta = tmp(t), s = await falso(t, { '/': (_q, r) => chegou.pagina(r), '/a.png': (_q, r) => { r.write(png().subarray(0, 60)); chegou.imagem(); } });
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let fim = false; const pedido = baixar(s.url, pasta).finally(() => { fim = true; }); pedido.catch(() => {});
  const r = await espera.pagina; t.mock.timers.tick(12_000); r.end('<meta property="og:image" content="/a.png">');
  await espera.imagem; t.mock.timers.tick(7_999); await new Promise(ok => setImmediate(ok)); assert.equal(fim, false);
  t.mock.timers.tick(1); await recusa('recusado', pedido, pasta); await s.vazio();
});
test('o nome que nunca resolve também para nos 20 segundos', async t => {
  const pasta = tmp(t); t.mock.timers.enable({ apis: ['setTimeout'] });
  let perguntou; const espera = new Promise(ok => { perguntou = ok; }), pedido = baixar('http://site.exemplo/', pasta, { rede: { ...REDE, resolver: () => perguntou() } }); pedido.catch(() => {});
  await espera; t.mock.timers.tick(20_000); await recusa('recusado', pedido, pasta);
});
test('abortar no meio: vai embora com o motivo de quem abortou, sem arquivo nem conexão', async t => {
  const motivo = new Error('A Oficina foi fechada.'), ctrl = new AbortController(), pasta = tmp(t);
  const s = await falso(t, { '/a.png': (_q, r) => { r.write(png().subarray(0, 60)); setImmediate(() => ctrl.abort(motivo)); } });
  await assert.rejects(baixar(s.url + '/a.png', pasta, { signal: ctrl.signal }), e => e === motivo); await s.vazio();
  await assert.rejects(baixar(s.url + '/a.png', pasta, { signal: ctrl.signal }), e => e === motivo);
  assert.equal(s.conexoes, 1); assert.deepEqual(fs.readdirSync(pasta), []);
});
test('se o disco falha, o erro é do disco e não sobra pedaço', async t => {
  const pasta = tmp(t), s = await falso(t, { '/a.png': ['image/png', png()] });
  const { arquivo } = await baixar(s.url + '/a.png', pasta); fs.rmSync(path.join(pasta, arquivo)); fs.mkdirSync(path.join(pasta, arquivo, 'x'), { recursive: true });
  await assert.rejects(baixar(s.url + '/a.png', pasta), e => !(e instanceof RecusaDeImagem)); assert.deepEqual(fs.readdirSync(pasta), [arquivo]);
});
