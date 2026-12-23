// Some routers answer the DNS question about Instagram with a broken packet. The computer copes with it; the network library
// inside yt-dlp does its own DNS and gives up ("Could not resolve host"). This tiny local proxy only opens the connection,
// with the name resolved by the system: the content stays encrypted between yt-dlp and the site. It lives for one download.
import http from 'node:http';
import net from 'node:net';

export async function abrirPonte({ conectar = net.connect } = {}) {
  const abertos = new Set(), guardar = s => { abertos.add(s); s.on('close', () => abertos.delete(s)); s.on('error', () => s.destroy()); };
  const ponte = http.createServer((_, res) => { res.writeHead(501); res.end(); });
  ponte.on('connect', (req, cliente, inicio) => {
    guardar(cliente);
    let u; try { u = new URL(`http://${req.url}`); } catch { return cliente.end('HTTP/1.1 400 Bad Request\r\n\r\n'); }
    if (!/:443$/.test(req.url)) return cliente.end('HTTP/1.1 403 Forbidden\r\n\r\n'); // https only
    const site = conectar({ host: u.hostname.replace(/^\[|\]$/g, ''), port: 443, autoSelectFamily: true }); guardar(site);
    site.once('connect', () => { cliente.write('HTTP/1.1 200 Connection Established\r\n\r\n'); if (inicio.length) site.write(inicio); site.pipe(cliente); cliente.pipe(site); });
    site.once('error', () => { if (!site.bytesRead) cliente.end('HTTP/1.1 502 Bad Gateway\r\n\r\n'); });
    cliente.once('close', () => site.destroy()); site.once('close', () => cliente.destroySoon());
  });
  await new Promise((ok, falha) => { ponte.once('error', falha); ponte.listen(0, '127.0.0.1', ok); });
  return { url: `http://127.0.0.1:${ponte.address().port}`, fechar: () => { for (const s of abertos) s.destroy(); ponte.close(); } };
}
