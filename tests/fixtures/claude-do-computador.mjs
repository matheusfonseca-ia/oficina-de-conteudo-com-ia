// Stands in for `claude` on the student's computer: claude-falso.mjs, that writes down when it starts, with whom of the ones before is still alive, and leaves
// two programs running, like the real one does: one in a group of its own, and a loop of a shell. OFC_TEST_DIARIO: the folder with what happened (diario.jsonl). A file called `segura`
// there keeps the edit from ending; `falha` (a sentence) makes the next one fail, once.
import fs from 'node:fs';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
const pasta = process.env.OFC_TEST_DIARIO, diario = path.join(pasta, 'diario.jsonl'), segura = path.join(pasta, 'segura'), falha = path.join(pasta, 'falha');
if (!process.argv.includes('--version')) {
  const vivo = pid => { try { process.kill(pid, 0); return true; } catch { return false; } };
  const antes = fs.existsSync(diario) ? fs.readFileSync(diario, 'utf8').trim().split('\n').map(l => JSON.parse(l)) : [];
  const neto = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { detached: true, stdio: 'ignore' }); neto.unref();
  // A loop of the system's own shell, whose parent is gone before anybody looks: on the Mac its environment does not show.
  const laco = process.platform === 'win32' ? null : Number(spawnSync('/bin/sh', ['-c', 'while :; do /bin/sleep 0.2; done >/dev/null 2>&1 & echo $!'], { encoding: 'utf8' }).stdout);
  let estilo = null; try { estilo = fs.readFileSync('edit/estilo-visual.md', 'utf8'); } catch {}
  fs.appendFileSync(diario, JSON.stringify({ quem: 'claude', pid: process.pid, neto: neto.pid, laco, estilo, ambiente: Object.keys(process.env), cwd: process.cwd(), args: process.argv.slice(2), final: fs.existsSync('edit/final.mp4'), contexto: fs.existsSync('edit/painel-contexto.json'), vivos: antes.flatMap(a => [a.pid, a.neto, a.laco]).filter(vivo) }) + '\n');
  while (fs.existsSync(segura)) await new Promise(r => setTimeout(r, 30));
  if (fs.existsSync(falha)) { const result = fs.readFileSync(falha, 'utf8'); fs.rmSync(falha); neto.kill('SIGKILL'); process.stdout.write(JSON.stringify({ type: 'result', subtype: 'success', is_error: true, result }) + '\n', () => process.exit(1)); await new Promise(() => {}); }
  if (fs.existsSync('edit/escolhas.json')) fs.mkdirSync('edit/projeto', { recursive: true }); if (fs.existsSync('edit/projeto')) fs.writeFileSync('edit/projeto/index.html', '<div data-composition-id="main"></div>'); // what the preview is made of
  process.on('exit', () => neto.kill('SIGKILL'));
}
await import('./claude-falso.mjs');
