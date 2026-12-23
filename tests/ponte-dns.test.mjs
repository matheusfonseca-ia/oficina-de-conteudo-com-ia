import test from 'node:test';
import assert from 'node:assert/strict';
import net from 'node:net';
import { abrirPonte } from '../lib/ponte-dns.mjs';

const falar = (url, texto, depois) => new Promise(ok => { const { port } = new URL(url), s = net.connect(port, '127.0.0.1', () => s.write(texto)); let r = ''; s.on('data', c => { r += c; if (depois && /200/.test(r)) { s.write(depois); depois = null; } if (/eco:/.test(r)) s.end(); }); s.on('error', () => {}); s.on('close', () => ok(r)); });

test('ponte: leva a conexão até o site e fecha tudo no fim', async t => {
  const site = net.createServer(s => { s.on('error', () => {}); s.on('data', d => s.write('eco:' + d)); }); await new Promise(r => site.listen(0, '127.0.0.1', r)); t.after(() => site.close());
  const pedidos = [], p = await abrirPonte({ conectar: o => { pedidos.push([o.host, o.port]); return o.host === 'fora.exemplo' ? net.connect(1, '127.0.0.1') : net.connect(site.address().port, '127.0.0.1'); } });
  assert.match(p.url, /^http:\/\/127\.0\.0\.1:\d+$/);
  assert.match(await falar(p.url, 'CONNECT www.exemplo.com:443 HTTP/1.1\r\n\r\n', 'oi'), /200[\s\S]*eco:oi/);
  assert.match(await falar(p.url, 'CONNECT fora.exemplo:443 HTTP/1.1\r\n\r\n'), /502/);
  assert.match(await falar(p.url, 'CONNECT www.exemplo.com:22 HTTP/1.1\r\n\r\n'), /403/); // only https
  assert.match(await falar(p.url, 'GET http://www.exemplo.com/ HTTP/1.1\r\nHost: x\r\nConnection: close\r\n\r\n'), /501/);
  assert.deepEqual(pedidos, [['www.exemplo.com', 443], ['fora.exemplo', 443]]);
  const presa = falar(p.url, 'CONNECT www.exemplo.com:443 HTTP/1.1\r\n\r\n'); await new Promise(r => setTimeout(r, 100)); p.fechar(); assert.match(await presa, /200/);
  assert.equal(await falar(p.url, 'CONNECT www.exemplo.com:443 HTTP/1.1\r\n\r\n'), '');
});
