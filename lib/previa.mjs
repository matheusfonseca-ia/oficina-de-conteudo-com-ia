// The preview of an edited video: a light MP4 (edit/previa.mp4) the student watches inside the Oficina before approving.
// The Oficina renders it by itself with HyperFrames, without calling the agent: nothing from the student's plan is spent.
import fs from 'node:fs';
import path from 'node:path';
import { chamarHyperframes } from './checagem.mjs';
import { rodar } from './video.mjs';

export const arqPrevia = pastaVideo => path.join(pastaVideo, 'edit', 'previa.mp4');
export const previaEm = pastaVideo => { try { return Math.round(fs.statSync(arqPrevia(pastaVideo)).mtimeMs); } catch { return null; } };
export const apagarPrevia = pastaVideo => { try { for (const n of ['previa.mp4', 'previa.jpg']) fs.rmSync(path.join(pastaVideo, 'edit', n), { force: true }); } catch (e) { console.error('prévia:', e.message); } };
const TEMPO_PREVIA = 60 * 60 * 1000;

// The project the engine made: where edit/estado.json says, edit/projeto, edit/ itself, or the only folder of edit/ that has a composition.
export function pastaDoProjeto(pastaVideo) {
  const edit = path.join(pastaVideo, 'edit'), tem = p => { try { return fs.readFileSync(path.join(p, 'index.html'), 'utf8').includes('data-composition-id'); } catch { return false; } };
  let dito = null; try { dito = JSON.parse(fs.readFileSync(path.join(edit, 'estado.json'), 'utf8')).projeto; } catch {}
  if (typeof dito === 'string' && dito) {
    const p = path.resolve(pastaVideo, dito), dentro = path.relative(edit, p);
    if (!path.isAbsolute(dentro) && dentro.split(path.sep)[0] !== '..' && tem(p)) return p;
  }
  if (tem(path.join(edit, 'projeto'))) return path.join(edit, 'projeto');
  if (tem(edit)) return edit;
  let achadas = []; try { achadas = fs.readdirSync(edit, { withFileTypes: true }).filter(d => d.isDirectory()).map(d => path.join(edit, d.name)).filter(tem); } catch {}
  return achadas.length === 1 ? achadas[0] : null;
}

// The engine opened the Studio anyway (estado.json has its link): closes the one of this project.
async function fecharStudio({ pastaVideo, cwd, signal, chamar }) {
  let url = null; try { url = JSON.parse(fs.readFileSync(path.join(pastaVideo, 'edit', 'estado.json'), 'utf8')).studioUrl; } catch {}
  if (!url) return;
  const { cmd, args, opcoes } = chamar(['preview', '--stop', '--json']);
  await rodar(cmd, args, { ...opcoes, cwd, signal, timeout: 30_000 });
}

// `aoAndar(0..1)`. Written aside and renamed: a preview that exists is always whole.
export async function fazerPrevia({ pastaVideo, signal, aoAndar = () => {}, chamar = chamarHyperframes }) {
  const cwd = pastaDoProjeto(pastaVideo);
  if (!cwd) throw new Error('Não achei o projeto do vídeo na pasta edit.');
  const tmp = path.join(pastaVideo, 'edit', 'previa.parcial.mp4');
  fs.rmSync(tmp, { force: true });
  try {
    await fecharStudio({ pastaVideo, cwd, signal, chamar });
    // A relative path: only "../" and our own name, so the shell npx sometimes needs never sees a folder of the student.
    const { cmd, args, opcoes } = chamar(['render', '--quality', 'draft', '--fps', '30', '--output', path.relative(cwd, tmp)]);
    const aoLer = texto => { for (const m of texto.matchAll(/@hf-progress [^\n]*"pct":(\d+)/g)) aoAndar(Math.min(1, Number(m[1]) / 100)); };
    // HyperFrames stops a render when any program above it leaves, up to the shell (or the Claude Code) that opened the Oficina. The one that counts is this one.
    const env = { ...(opcoes.env ?? process.env), HYPERFRAMES_RENDER_OWNER_PID: String(process.pid) };
    const r = await rodar(cmd, args, { ...opcoes, env, cwd, signal, timeout: TEMPO_PREVIA, arvore: true, aoLer });
    if (r.status !== 0 || !fs.existsSync(tmp) || !fs.statSync(tmp).size) throw new Error((r.stderr || r.stdout || r.error?.message || 'sem resposta').trim().slice(-300));
    fs.renameSync(tmp, arqPrevia(pastaVideo));
  } finally { try { fs.rmSync(tmp, { force: true }); } catch {} }
}
