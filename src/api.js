const H = { 'x-oficina': '1', 'content-type': 'application/json' };
async function ler(r) { const b = await r.json().catch(() => ({})); if (!r.ok) throw Object.assign(new Error(b.erro || `Erro ${r.status}`), { status: r.status }); return b; }
const arquivo = (caminho, file, signal) => fetch(caminho, { method: 'POST', signal, headers: { 'x-oficina': '1', 'content-type': 'application/octet-stream', 'x-nome-arquivo': encodeURIComponent(file.name) }, body: file }).then(ler);
export const api = {
  estado: () => fetch('/api/estado', { cache: 'no-store' }).then(ler),
  get: caminho => fetch(caminho, { cache: 'no-store' }).then(ler),
  post: (caminho, corpo = {}) => fetch(caminho, { method: 'POST', headers: H, body: JSON.stringify(corpo) }).then(ler),
  del: caminho => fetch(caminho, { method: 'DELETE', headers: H }).then(ler),
  upload: file => arquivo('/api/upload', file),
  uploadEstilo: file => arquivo('/api/estilos/arquivo', file),
  uploadFoto: file => arquivo('/api/fotos', file),
  uploadFotoDePerfil: file => arquivo('/api/marca/foto', file),
  uploadLogo: file => arquivo('/api/marca/logo', file),
  uploadPrint: (id, file) => arquivo(`/api/estilos-de-carrossel/${encodeURIComponent(id)}/prints`, file, AbortSignal.timeout(60_000)), // the next ones wait for this one: it cannot take forever
  uploadFonte: file => arquivo('/api/marca/fonte', file),
  uploadBruto: (id, file) => arquivo(`/api/videos/${encodeURIComponent(id)}/bruto`, file),
};
