// Write a file in one go (temporary file + rename), so a crash never leaves half a file; and read it back safely.
import fs from 'node:fs';

const OCUPADO = new Set(['EPERM', 'EBUSY', 'EACCES']);
const TENTATIVAS = 5;
const ESPERA = new Int32Array(new SharedArrayBuffer(4)); // Atomics.wait: pausa curta e síncrona entre as tentativas

// null = the file does not exist. Any other failure (antivirus holding it, no permission) is tried again and then
// thrown: "could not read" must never look like "empty", or the next write would erase what is there.
export function lerInteiro(arquivo) {
  for (let tentativa = 1; ; tentativa++) {
    try { return fs.readFileSync(arquivo, 'utf8'); }
    catch (e) {
      if (e.code === 'ENOENT') return null;
      if (tentativa >= TENTATIVAS || !OCUPADO.has(e.code)) throw e;
      Atomics.wait(ESPERA, 0, 0, 50);
    }
  }
}

// `modo`: the permission of the file (0o600: only its owner reads it). `jaNoDisco`: only comes back once the disk has it, and not only the system.
export function gravarInteiro(destino, conteudo, modo, jaNoDisco = false) {
  const tmp = destino + '.tmp-' + process.pid;
  fs.writeFileSync(tmp, conteudo, { mode: modo, flush: jaNoDisco });
  try { renomear(tmp, destino); } catch (e) { try { fs.rmSync(tmp, { force: true }); } catch {} throw e; }
}

// No Windows, antivírus e indexador seguram o arquivo ou a pasta por instantes: tenta de novo algumas vezes.
export function renomear(de, para) {
  for (let tentativa = 1; ; tentativa++) {
    try { fs.renameSync(de, para); return; }
    catch (e) {
      if (tentativa >= TENTATIVAS || !OCUPADO.has(e.code)) throw e;
      Atomics.wait(ESPERA, 0, 0, 50);
    }
  }
}
