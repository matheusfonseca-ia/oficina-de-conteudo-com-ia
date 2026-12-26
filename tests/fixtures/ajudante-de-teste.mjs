// The real program of the student's computer (ajudante.mjs), that waits less between one try and the next. While there is a file called `cheio` in OFC_TEST_DIARIO,
// this computer has no space left: for anything or, with a name in it, for the files that have it.
import './relogio.mjs';
import fs from 'node:fs';
import path from 'node:path';
import childProcess from 'node:child_process';
import { syncBuiltinESMExports } from 'node:module';
const cheio = path.join(process.env.OFC_TEST_DIARIO ?? '/nao/ha', 'cheio'), escrever = fs.writeFileSync, abrirArquivo = fs.promises.open;
const semEspaco = arq => { if (fs.existsSync(cheio) && String(arq).includes(fs.readFileSync(cheio, 'utf8'))) throw Object.assign(new Error('ENOSPC: no space left on device, write'), { code: 'ENOSPC' }); };
fs.writeFileSync = (...a) => { semEspaco(a[0]); return escrever(...a); }; fs.promises.open = async (arq, modo, ...a) => { if (modo !== 'r') semEspaco(arq); return abrirArquivo(arq, modo, ...a); };
// With a file called `sem-clone`: a disk that makes no clones, with no room for a copy.
const semClone = () => fs.existsSync(path.join(process.env.OFC_TEST_DIARIO ?? '/nao/ha', 'sem-clone')), executar = childProcess.execFile, medir = fs.statfsSync;
childProcess.execFile = (cmd, args, ...a) => (cmd === '/sbin/mount' && semClone() ? a.at(-1)(new Error('x'), '') : executar(cmd, args, ...a)); syncBuiltinESMExports();
fs.statfsSync = (...a) => (semClone() ? { bavail: 0, bsize: 1 } : medir(...a));
const { abrir } = await import('../../lib/ajudante.mjs');
await abrir({ tempos: { primeira: 60, maior: 400, versao: 400, avisar: 500, volta: 60, renovar: 400, gravacoes: 100, espera: 1 } });
