// Stands in for `claude` in an export, up to the render: the command runs in a shell of its own group, as the tool of the real one does, and it waits for the end.
// OFC_TEST_RENDER: the renderer (render-que-vigia.mjs). Then it is claude-falso.mjs, or an error when the render stopped.
import { spawn } from 'node:child_process';
if (process.argv.includes('--add-dir')) { // only the Edição has it
  const codigo = await new Promise(r => spawn('/bin/sh', ['-c', '"$0" "$1" render --output edit/do-render.mp4; exit $?', process.execPath, process.env.OFC_TEST_RENDER], { detached: true, stdio: 'ignore' }).on('exit', r));
  if (codigo) { process.stdout.write(`${JSON.stringify({ type: 'result', subtype: 'success', is_error: true, result: 'O render parou no meio.' })}\n`); process.exit(1); }
}
await import('./claude-falso.mjs');
