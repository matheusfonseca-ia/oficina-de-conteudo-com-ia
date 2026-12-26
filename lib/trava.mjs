// One Oficina for each data folder. The port already stops a second one on the same computer, but two containers have a port each: both would send agents to the same video,
// and post twice.
// What holds the folder is a lock of the system on a file (`aberta.db`), and not a number or a date written in it: it is let go the moment the process ends, however it ends,
// so nobody waits for who crashed; one that is only stopped for a while still has it, where a late heartbeat would say that it is gone; and two containers of the same machine
// see it alike, because the file is the same.
import fs from 'node:fs';
import path from 'node:path';

let trava; // kept for as long as the process lives
// `esperar`: how long to insist, in ms. `aoEsperar`: called once, when somebody has it. → whether the folder is ours
export async function travar(dados, { esperar = 0, aoEsperar = async () => {} } = {}) {
  fs.mkdirSync(dados, { recursive: true });
  // Node still calls its SQLite experimental, and says it on the screen.
  const { emitWarning } = process; process.emitWarning = (a, ...r) => { if (!String(a?.message ?? a).startsWith('SQLite')) emitWarning.call(process, a, ...r); };
  let DatabaseSync; try { ({ DatabaseSync } = await import('node:sqlite')); } finally { process.emitWarning = emitWarning; }
  let avisou = false;
  for (const ate = Date.now() + esperar; ; await new Promise(r => setTimeout(r, 250))) {
    const db = new DatabaseSync(path.join(dados, 'aberta.db'));
    try { db.exec('PRAGMA locking_mode=EXCLUSIVE; PRAGMA journal_mode=MEMORY; BEGIN EXCLUSIVE'); trava = db; return true; }
    catch (e) { db.close(); if (e.errcode !== 5) throw e; }
    if (!avisou) { avisou = true; await aoEsperar(); }
    if (Date.now() > ate) return false;
  }
}
