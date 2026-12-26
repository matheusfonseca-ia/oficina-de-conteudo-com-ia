// Everything an edit started on this computer, and stopping all of it. The agent opens its commands in groups of their own and leaves some of them in the
// background, so killing it (or its group) is not enough: a render left behind would go on writing in the folder of the video. Each edit carries the id of its
// job in the environment (`MARCA`), which everything it starts inherits. Windows shows nobody's environment: there it goes by who started whom.
import fs from 'node:fs';
import { execFile } from 'node:child_process';

export const MARCA = 'OFC_TRABALHO', FILHO = 'ajudante-filho.mjs';
const WIN = process.platform === 'win32', MAC = process.platform === 'darwin';
const COMANDO = WIN ? ['powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', '[Console]::OutputEncoding=[Text.Encoding]::UTF8; Get-CimInstance Win32_Process | Select-Object ProcessId,ParentProcessId,CommandLine | ConvertTo-Json -Compress']]
  : ['ps', ['axeww', '-o', 'pid=,ppid=,pgid=,uid=,tty=,command=']]; // "e": with the environment

export const lerPs = saida => saida.split('\n').flatMap(l => { const m = /^\s*(\d+)\s+(\d+)\s+(\d+)\s+(\d+)\s+(\S+)\s+(.*)$/.exec(l); return m && !m[6].includes('<defunct>') ? [{ pid: Number(m[1]), pai: Number(m[2]), grupo: Number(m[3]), dono: Number(m[4]), terminal: /\w/.test(m[5]), linha: m[6] }] : []; });
export const lerCim = saida => [JSON.parse(saida)].flat().map(p => ({ pid: p.ProcessId, pai: p.ParentProcessId, linha: p.CommandLine ?? '' }));
// → the processes of this computer, without the one that listed them.
const listar = () => new Promise((ok, falha) => {
  const p = execFile(...COMANDO, { maxBuffer: 256 * 1024 * 1024, windowsHide: true, timeout: 60_000 }, (e, saida) => { if (e) return falha(new Error('Não consegui ver os programas abertos neste computador.')); try { ok((WIN ? lerCim : lerPs)(saida).filter(x => x.pid !== p.pid)); } catch (erro) { falha(erro); } });
});
// macOS does not show the environment of its own programs (/bin/sh, sleep). Whoever shows it and has no mark is somebody else's, for sure.
const escondido = p => MAC && !/\s(PATH|HOME|USER|SHELL)=/.test(p.linha);
// The loop of a shell whose parent is gone before anybody looked: no mark, no parent, nothing but the folder it is in. Hers never look like that: they have a
// Terminal, a parent, or an environment to be seen.
async function perdidos(lista, pasta) {
  const pids = lista.filter(p => p.pai === 1 && !p.terminal && p.dono === process.getuid?.() && escondido(p)).map(p => p.pid); if (!pasta || !pids.length) return [];
  let real; try { real = fs.realpathSync(pasta); } catch { return []; }
  const saida = await new Promise(ok => execFile('/usr/sbin/lsof', ['-a', '-d', 'cwd', '-p', pids.join(','), '-Fpn'], { maxBuffer: 16 * 1024 * 1024, timeout: 30_000 }, (e, texto) => ok(texto ?? ''))); // it complains about the ones that left meanwhile
  let pid = null; return saida.split('\n').flatMap(l => { if (l[0] === 'p') pid = Number(l.slice(1)); return l[0] === 'n' && (l.slice(1) === real || l.slice(1).startsWith(`${real}/`)) ? [pid] : []; });
}

// `outros`: pids that are known to be of it.
export function daEdicao(lista, id, outros = []) {
  const nossos = new Set(outros), por = new Map(lista.map(p => [p.pid, p])); for (const p of lista) if (p.linha.includes(`${MARCA}=${id}`) || (p.linha.includes(FILHO) && p.linha.includes(id))) nossos.add(p.pid);
  for (let antes = -1; antes !== nossos.size;) {
    antes = nossos.size; const grupos = new Set([...nossos].map(n => por.get(n)?.grupo).filter(g => g > 1)); // each edit has groups of its own (lib/ajudante.mjs opens it apart)
    for (const p of lista) if (nossos.has(p.pai) || grupos.has(p.grupo)) nossos.add(p.pid);
    for (const n of [...nossos]) { const pai = por.get(por.get(n)?.pai); if (pai && pai.pid > 1 && !pai.terminal && escondido(pai)) nossos.add(pai.pid); } // the shell that goes on opening marked ones
  }
  return lista.filter(p => nossos.has(p.pid));
}

// Only comes back when there is none left. `pasta`: the folder of the video. Never whoever is asking, nor who opened it.
export async function acabarCom(id, pasta = null) {
  const eu = [process.pid, process.ppid];
  const vistos = new Map(); // one that lost who started it, and hides its environment, is still the one that was seen before
  for (let volta = 0; ; volta++) {
    const lista = await listar(), orfaos = lista.filter(p => vistos.get(p.pid) === p.linha).map(p => p.pid), vivos = daEdicao(lista, id, [...orfaos, ...await perdidos(lista, pasta)]).filter(p => !eu.includes(p.pid));
    if (!vivos.length) return;
    for (const p of vivos) { vistos.set(p.pid, p.linha); try { process.kill(p.pid, 'SIGKILL'); } catch {} }
    await new Promise(r => setTimeout(r, Math.min(50 * (volta + 1), 1000)));
  }
}
