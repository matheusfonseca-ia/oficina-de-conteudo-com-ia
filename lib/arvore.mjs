// Everything an edit started on this computer, and stopping all of it. The agent opens its commands in groups of their own and leaves some of them in the
// background, so killing it (or its group) is not enough: a render left behind would go on writing in the folder of the video. Each edit carries the id of its
// job in the environment (`MARCA`), which everything it starts inherits. Windows shows nobody's environment: there it goes by who started whom.
import { execFile } from 'node:child_process';

export const MARCA = 'OFC_TRABALHO', FILHO = 'ajudante-filho.mjs';
const WIN = process.platform === 'win32';
const COMANDO = WIN ? ['powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', '[Console]::OutputEncoding=[Text.Encoding]::UTF8; Get-CimInstance Win32_Process | Select-Object ProcessId,ParentProcessId,CommandLine | ConvertTo-Json -Compress']]
  : ['ps', ['axeww', '-o', 'pid=,ppid=,command=']]; // "e": with the environment

export const lerPs = saida => saida.split('\n').flatMap(l => { const m = /^\s*(\d+)\s+(\d+)\s+(.*)$/.exec(l); return m && !m[3].includes('<defunct>') ? [{ pid: Number(m[1]), pai: Number(m[2]), linha: m[3] }] : []; });
export const lerCim = saida => [JSON.parse(saida)].flat().map(p => ({ pid: p.ProcessId, pai: p.ParentProcessId, linha: p.CommandLine ?? '' }));
// → the processes of this computer, without the one that listed them.
const listar = () => new Promise((ok, falha) => {
  const p = execFile(...COMANDO, { maxBuffer: 256 * 1024 * 1024, windowsHide: true, timeout: 60_000 }, (e, saida) => { if (e) return falha(new Error('Não consegui ver os programas abertos neste computador.')); try { ok((WIN ? lerCim : lerPs)(saida).filter(x => x.pid !== p.pid)); } catch (erro) { falha(erro); } });
});

// `outros`: pids that are known to be of it.
export function daEdicao(lista, id, outros = []) {
  const nossos = new Set(outros); for (const p of lista) if (p.linha.includes(`${MARCA}=${id}`) || (p.linha.includes(FILHO) && p.linha.includes(id))) nossos.add(p.pid);
  for (let antes = -1; antes !== nossos.size;) { antes = nossos.size; for (const p of lista) if (nossos.has(p.pai)) nossos.add(p.pid); }
  return lista.filter(p => nossos.has(p.pid));
}

// Only comes back when there is none left. `menos`: the one who is asking.
export async function acabarCom(id, { menos = null } = {}) {
  const vistos = new Map(); // one that lost who started it, and hides its environment, is still the one that was seen before
  for (let volta = 0; ; volta++) {
    const lista = await listar(), orfaos = lista.filter(p => vistos.get(p.pid) === p.linha).map(p => p.pid), vivos = daEdicao(lista, id, orfaos).filter(p => p.pid !== menos);
    if (!vivos.length) return;
    for (const p of vivos) { vistos.set(p.pid, p.linha); try { process.kill(p.pid, 'SIGKILL'); } catch {} }
    await new Promise(r => setTimeout(r, Math.min(50 * (volta + 1), 1000)));
  }
}
