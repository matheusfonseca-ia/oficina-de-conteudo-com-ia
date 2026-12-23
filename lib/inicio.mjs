// The first visit: the student sees the guide of the rooms once, right after the onboarding. Kept on disk
// (not in the browser), so changing browsers does not bring it back.
import fs from 'node:fs';
import path from 'node:path';

const arquivo = dados => path.join(dados, 'inicio.json');
export function lerInicio(dados) {
  try { return { guia: !!JSON.parse(fs.readFileSync(arquivo(dados), 'utf8'))?.guiaVistoEm }; } catch { return { guia: false }; }
}
export function marcarGuiaVisto(dados, agora = new Date()) {
  if (lerInicio(dados).guia) return;
  fs.mkdirSync(dados, { recursive: true });
  fs.writeFileSync(arquivo(dados), JSON.stringify({ guiaVistoEm: agora.toISOString() }, null, 2));
}
