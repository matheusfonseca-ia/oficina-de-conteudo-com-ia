// One edit, or one preview, in a process of its own, between the program (lib/ajudante.mjs) and the agent. The program may be killed at any time, and the agent
// would go on alone, spending the plan and writing in the folder of the video while the next one starts: this one notices, and takes everything down with it.
import { acabarCom } from './arvore.mjs';
import { fazerPrevia } from './previa.mjs';
import { rodarEdicao } from './runner-edicao.mjs';

let acabou = false, pasta = null;
// HyperFrames stops a render when any program above it leaves, up to the shell that opened everything. The one that counts is this one.
process.env.HYPERFRAMES_RENDER_OWNER_PID = String(process.pid);
for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(s, () => {}); // the closing window and the Ctrl+C are for the program
process.on('disconnect', async () => { if (acabou) return; for (;;) try { await acabarCom(process.argv[2], pasta); break; } catch { await new Promise(r => setTimeout(r, 1000)); } process.exit(0); });
process.once('message', async ({ tipo, pastaVideo, ficha, comando, config }) => {
  let r; pasta = pastaVideo;
  try {
    if (tipo === 'previa') await fazerPrevia({ pastaVideo, aoAndar: progresso => process.connected && process.send({ progresso }) });
    r = { ok: true, ...(tipo === 'edicao' && await rodarEdicao({ pastaVideo, ficha, comando, config })) };
  } catch (e) { r = { ok: false, erro: e.message, code: e.code }; }
  if (!process.connected) return; // the one above is taking care of it
  acabou = true; process.send({ fim: r }, () => process.exit(0));
});
