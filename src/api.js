// A TypeError, as the browser says it, but in Portuguese: the connection itself fell. Giving up (AbortError, TimeoutError) goes as it is.
const pedir = (...a) => fetch(...a).catch(e => { throw e instanceof TypeError ? new TypeError('Não consegui falar com a Oficina. Tente de novo.') : e; });
const H = { 'x-oficina': '1', 'content-type': 'application/json' };
async function ler(r) { const b = await r.json().catch(() => ({})); if (!r.ok) throw Object.assign(new Error(b.erro || `Erro ${r.status}`), { status: r.status, codigo: b.codigo, envio: b.envio }); return b; }
const arquivo = (caminho, file, signal, mais = {}) => pedir(caminho, { method: 'POST', signal, headers: { 'x-oficina': '1', 'content-type': 'application/octet-stream', 'x-nome-arquivo': encodeURIComponent(file.name), ...mais }, body: file }).then(ler);
export const api = {
  estado: signal => pedir('/api/estado', { cache: 'no-store', signal }).then(ler),
  get: caminho => pedir(caminho, { cache: 'no-store' }).then(ler),
  post: (caminho, corpo = {}) => pedir(caminho, { method: 'POST', headers: H, body: JSON.stringify(corpo) }).then(ler),
  del: caminho => pedir(caminho, { method: 'DELETE', headers: H }).then(ler),
  upload: (file, dataPlanejada = null) => arquivo('/api/upload', file, undefined, dataPlanejada ? { 'x-data-planejada': dataPlanejada } : {}),
  uploadEstilo: file => arquivo('/api/estilos/arquivo', file),
  uploadFoto: file => arquivo('/api/fotos', file),
  uploadFotoDePerfil: file => arquivo('/api/marca/foto', file),
  uploadLogo: file => arquivo('/api/marca/logo', file),
  uploadPrint: (id, file) => arquivo(`/api/estilos-de-carrossel/${encodeURIComponent(id)}/prints`, file, AbortSignal.timeout(60_000)), // the next ones wait for this one: it cannot take forever
  uploadFonte: file => arquivo('/api/marca/fonte', file),
  uploadBruto: (id, file) => arquivo(`/api/videos/${encodeURIComponent(id)}/bruto`, file),
};
