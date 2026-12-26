// Stands in for `hyperframes render`, that stops when any program above it leaves: from who started it up to the shell that opened everything, or only up to the
// one in HYPERFRAMES_RENDER_OWNER_PID (0.10.75). Next to this copy: `comecou` (its pid and the one of a program it opened) appears, and it ends when `solta` does.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync, spawn } from 'node:child_process';
const aqui = import.meta.dirname, a = process.argv; if (a[2] !== 'render') { console.log('9.9.9'); process.exit(0); }
const pais = new Map(execFileSync('ps', ['-axo', 'pid=,ppid='], { encoding: 'utf8' }).trim().split('\n').map(l => l.trim().split(/\s+/).map(Number))), dono = Number(process.env.HYPERFRAMES_RENDER_OWNER_PID) || null, acima = [];
for (let p = pais.get(process.pid); p > 1; p = pais.get(p)) { acima.push(p); if (p === dono) break; } if (dono && !acima.includes(dono)) acima.push(dono);
const navegador = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'ignore' }), vivo = pid => { try { process.kill(pid, 0); return true; } catch { return false; } };
fs.writeFileSync(path.join(aqui, 'comecou'), JSON.stringify([process.pid, navegador.pid]));
const sair = (codigo, frase) => { navegador.kill('SIGKILL'); if (frase) console.error(frase); process.exit(codigo); };
while (!fs.existsSync(path.join(aqui, 'solta'))) { if (!acima.every(vivo)) sair(1, 'A process that started this render (its launcher, or a shell above it) exited, so the render stopped with it.'); await new Promise(r => setTimeout(r, 40)); }
fs.writeFileSync(a[a.indexOf('--output') + 1], 'previa'); sair(0);
