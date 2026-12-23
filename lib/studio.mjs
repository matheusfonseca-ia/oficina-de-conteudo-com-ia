// Opens the HyperFrames Studio of an edited video without calling the agent: it takes a second, costs nothing from the
// student's plan and does not wait for the Edição, which may be busy with another video. The link carries a key that expires
// (one hour), so an old link is never good for long: asking again gives a new one for the same Studio.
import fs from 'node:fs';
import path from 'node:path';
import { chamarHyperframes } from './checagem.mjs';
import { rodar } from './video.mjs';

// The project the engine made: edit/projeto, edit/ itself, or the only folder of edit/ that has a composition.
export function pastaDoProjeto(pastaVideo) {
  const edit = path.join(pastaVideo, 'edit'), tem = p => { try { return fs.readFileSync(path.join(p, 'index.html'), 'utf8').includes('data-composition-id'); } catch { return false; } };
  if (tem(path.join(edit, 'projeto'))) return path.join(edit, 'projeto');
  if (tem(edit)) return edit;
  let achadas = []; try { achadas = fs.readdirSync(edit, { withFileTypes: true }).filter(d => d.isDirectory()).map(d => path.join(edit, d.name)).filter(tem); } catch {}
  return achadas.length === 1 ? achadas[0] : null;
}

// Only a link that opens counts: 401 is an expired key.
export async function studioResponde(url) {
  try { const r = await fetch(url, { signal: AbortSignal.timeout(1500) }); await r.body?.cancel(); return r.ok; } catch { return false; }
}

// The link of the Studio, or null when it could not be opened this way (the caller asks the engine).
export async function abrirStudio({ pastaVideo, signal, chamar = chamarHyperframes }) {
  const cwd = pastaDoProjeto(pastaVideo);
  if (!cwd) return null;
  const { cmd, args, opcoes } = chamar(['preview', '--background', '--no-open', '--json']);
  const r = await rodar(cmd, args, { ...opcoes, cwd, signal, timeout: 60_000 });
  let url = null; try { url = JSON.parse(r.stdout.slice(r.stdout.indexOf('{'))).result.studioUrl; } catch {}
  if (!/^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(url || '') || !await studioResponde(url)) { console.error('studio:', (r.stderr || r.stdout || r.error?.message || 'sem resposta').trim().slice(-300)); return null; }
  return url;
}
