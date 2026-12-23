// Test fixture: a local stand-in for the Apify API. Never touches the network. Items have the shape of the real actors.
// modo: 'ok', 'sem-credito' (402 on every run), 'vazio' (runs find nothing).
import http from 'node:http';

export const TOKEN_APIFY = 'apify_api_' + 'T'.repeat(36);
const H = 3600, agoraS = () => Math.floor(Date.now() / 1000);
export const reel = (code, username, play_count, extra = {}) => ({ code, taken_at: agoraS() - 90 * H, media_type: 2, play_count, user: { username }, caption: { text: `Post ${code}\nsegunda linha` }, ...extra });
export const postDoPerfil = (shortcode, username, play_count, horas, extra = {}) => ({ shortcode, is_video: true, play_count, taken_at: agoraS() - horas * H, owner: { username }, caption: `Legenda ${shortcode}`, is_ad: false, ...extra });
// Six ordinary videos of 20 mil views: the median of every profile here is 20 mil.
const perfilComum = u => [30, 60, 90, 120, 150, 180].map((h, i) => postDoPerfil(`${u}_v${i}`.replace(/\W/g, '_'), u, 20_000, h));

export async function iniciarApifyFalso({ modo = 'ok', reels = [reel('REEL_A', 'criador.um', 170_000), reel('REEL_B', 'criador.dois', 40_000)], perfis = {} } = {}) {
  const chamadas = [];
  const server = http.createServer((req, res) => {
    let corpo = '';
    req.on('data', c => { corpo += c; });
    req.on('end', () => {
      const entrada = corpo ? JSON.parse(corpo) : null;
      chamadas.push({ metodo: req.method, caminho: req.url, cabecalhos: req.headers, entrada });
      const json = (status, obj) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(obj)); };
      if (req.headers.authorization !== `Bearer ${TOKEN_APIFY}`) return json(401, { error: { type: 'user-or-token-not-found' } });
      if (req.url === '/v2/users/me') return json(200, { data: { username: 'aluno' } });
      if (modo === 'sem-credito') return json(402, { error: { type: 'not-enough-usage' } });
      if (/^\/v2\/actors\/data-slayer~instagram-search-reels\/run-sync-get-dataset-items\?/.test(req.url)) return json(201, modo === 'vazio' ? [] : reels);
      if (/^\/v2\/actors\/instagram-scraper~instagram-profile-posts-scraper\/run-sync-get-dataset-items\?/.test(req.url)) {
        const u = entrada.instagramUsernames[0]; return json(201, modo === 'vazio' ? [] : perfis[u] || perfilComum(u));
      }
      json(404, { error: { type: 'page-not-found' } });
    });
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  return { base: `http://127.0.0.1:${server.address().port}`, chamadas, fechar: () => new Promise(r => { server.close(r); server.closeAllConnections?.(); }) };
}
