// Each "Pedir ajuste" in a room becomes one dated line in cerebro/aprendizados/<sala>.md.
// The room's prompt reads the last lines next time, as the owner's taste.
import fs from 'node:fs';
import path from 'node:path';
import { diaLocal } from './dia.mjs';

export const SALAS_QUE_APRENDEM = ['pesquisa', 'roteiro', 'postagem', 'carrossel']; // carrossel: what was asked about slides, apart from the videos' scripts
const arquivo = (cerebroDir, sala) => path.join(cerebroDir, 'aprendizados', `${sala}.md`);

export function registrarAprendizado(cerebroDir, sala, texto, agora = new Date()) {
  const t = String(texto ?? '').replace(/\s+/g, ' ').trim();
  if (!t || !SALAS_QUE_APRENDEM.includes(sala)) return false;
  fs.mkdirSync(path.dirname(arquivo(cerebroDir, sala)), { recursive: true });
  fs.appendFileSync(arquivo(cerebroDir, sala), `- ${diaLocal(agora)}: ${t}\n`);
  return true;
}

// What every request carries from then on, from the oldest line. On the disk they are all whole; here, when they are long, the oldest stay out,
// and one that is too much by itself goes only with its start. Otherwise the rooms would be left with more than the AI reads at once, trying
// again would send the same, and the student has no screen to take it out.
const MAX_LETRAS = 200_000, ehItem = l => l.startsWith('- ');
function queCabem(linhas) {
  const ficam = linhas.map(l => (l.length > MAX_LETRAS ? `${l.slice(0, MAX_LETRAS)}…` : l)); let total = ficam.reduce((n, l) => n + l.length, 0);
  while (total > MAX_LETRAS && ficam.length > 1) total -= ficam.shift().length;
  return ficam;
}
// `menos`: today's request, when it already goes on its own.
export function lerAprendizados(cerebroDir, sala, max = 15, { menos = null } = {}) {
  let s; try { s = fs.readFileSync(arquivo(cerebroDir, sala), 'utf8'); } catch { return ''; }
  return queCabem(s.split('\n').filter(ehItem).slice(-max).filter(l => menos === null || !l.endsWith(`: ${menos}`))).join('\n');
}
// The approved lessons (lib/runner-analise.mjs writes them), with whatever else is in the file. null: there is none yet.
export function lerOQueFuncionou(cerebroDir) {
  let s; try { s = fs.readFileSync(path.join(cerebroDir, 'o-que-funcionou.md'), 'utf8'); } catch { return null; }
  const itens = s.split('\n').filter(ehItem), cabem = queCabem(itens); if (cabem.length === itens.length && cabem.at(-1) === itens.at(-1)) return s;
  return [...s.trimEnd().split('\n').filter(l => !ehItem(l)), ...cabem].join('\n');
}
