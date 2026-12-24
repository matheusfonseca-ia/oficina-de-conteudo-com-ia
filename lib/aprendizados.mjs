// Each "Pedir ajuste" in a room becomes one dated line in cerebro/aprendizados/<sala>.md.
// The room's prompt reads the last lines next time, as the owner's taste.
import fs from 'node:fs';
import path from 'node:path';

export const SALAS_QUE_APRENDEM = ['pesquisa', 'roteiro', 'postagem', 'carrossel']; // carrossel: what was asked about slides, apart from the videos' scripts
const arquivo = (cerebroDir, sala) => path.join(cerebroDir, 'aprendizados', `${sala}.md`);

export function registrarAprendizado(cerebroDir, sala, texto, agora = new Date()) {
  const t = String(texto ?? '').replace(/\s+/g, ' ').trim();
  if (!t || !SALAS_QUE_APRENDEM.includes(sala)) return false;
  fs.mkdirSync(path.dirname(arquivo(cerebroDir, sala)), { recursive: true });
  fs.appendFileSync(arquivo(cerebroDir, sala), `- ${agora.toISOString().slice(0, 10)}: ${t}\n`);
  return true;
}

// Lines, from the oldest, that every request carries from then on. Each one goes whole; when they are long, the oldest stay out, or a few of
// them would leave the rooms with more than the AI reads at once, and the student has no screen to take them out.
const MAX_LETRAS = 200_000;
export function asMaisNovas(linhas, max) {
  const ficam = linhas.slice(-max); let total = ficam.reduce((n, l) => n + l.length, 0);
  while (total > MAX_LETRAS && ficam.length > 1) total -= ficam.shift().length;
  return ficam;
}
export function lerAprendizados(cerebroDir, sala, max = 15) {
  let s; try { s = fs.readFileSync(arquivo(cerebroDir, sala), 'utf8'); } catch { return ''; }
  return asMaisNovas(s.split('\n').filter(l => l.startsWith('- ')), max).join('\n');
}
