// What the server itself does with a video: measure it, take a small picture of it, send it to the page in pieces.
// Async spawns (the server keeps answering while this runs) without a shell (same reason as lib/checagem.mjs:
// cmd.exe misses the PATH under Git Bash). The abort signal kills the child.
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { pipeline } from 'node:stream';
import { ExecutionLimiter } from './execution.mjs';

// Never a shell (but for npx, when it only exists as a command). `limite`: how much of the output is kept.
// `arvore`: stopping it also stops what it started. `aoLer`: each piece of the output, as it comes.
export function rodar(cmd, args, { signal, timeout = 60_000, cwd, env, shell = false, limite = 200_000, arvore = false, aoLer = null } = {}) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(signal.reason || new Error('Parado.'));
    const filho = spawn(cmd, args || [], { windowsHide: true, cwd, env, shell, detached: arvore && process.platform !== 'win32', stdio: ['ignore', 'pipe', 'pipe'] });
    let saida = '', erros = '', estourou = false;
    filho.stdout.on('data', c => { if (saida.length < limite) saida += c; aoLer?.(String(c)); });
    filho.stderr.on('data', c => { erros = (erros + c).slice(-4000); aoLer?.(String(c)); });
    const parar = () => {
      if (!arvore || !filho.pid || filho.exitCode !== null) return void filho.kill('SIGKILL');
      if (process.platform === 'win32') spawn('taskkill', ['/PID', String(filho.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' }).on('error', () => filho.kill('SIGKILL'));
      else try { process.kill(-filho.pid, 'SIGKILL'); } catch { filho.kill('SIGKILL'); }
    };
    const relogio = setTimeout(() => { estourou = true; parar(); }, timeout);
    const aoAbortar = () => { parar(); reject(signal.reason || new Error('Parado.')); };
    signal?.addEventListener('abort', aoAbortar, { once: true });
    const fim = () => { clearTimeout(relogio); signal?.removeEventListener('abort', aoAbortar); };
    filho.on('error', e => { fim(); resolve({ status: null, stdout: saida, stderr: erros, error: e, estourou }); });
    filho.on('close', status => { fim(); resolve({ status, stdout: saida, stderr: erros, error: null, estourou }); });
  });
}

const SEM_IMAGEM = 'Esse arquivo não tem imagem de vídeo.';
export async function medirVideo(mp4, { ffprobe = 'ffprobe', signal } = {}) {
  const r = await rodar(ffprobe, ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height,duration:stream_side_data=rotation:format=duration', '-of', 'json', mp4], { signal, timeout: 30_000 });
  if (r.error?.code === 'ENOENT') throw new Error('Falta instalar o FFmpeg (ffprobe).');
  let info = null; try { info = JSON.parse(r.stdout); } catch {}
  const s = info?.streams?.[0];
  if (r.status !== 0 || !s?.width || !s?.height) throw new Error(SEM_IMAGEM);
  // A phone records lying down and writes "turn it 90°": what counts is how it is watched.
  const deitado = (s.side_data_list || []).some(d => Math.abs(Number(d.rotation)) % 180 === 90);
  const [largura, altura] = deitado ? [s.height, s.width] : [s.width, s.height];
  return { largura, altura, duracao: Number(s.duration) || Number(info.format?.duration) || 0, vertical: altura > largura };
}

// One still at 30% of the video (past the hook's first cut), 480 px on the longest side. Written in one go.
export async function tirarMiniatura(mp4, destino, { ffmpeg = 'ffmpeg', signal } = {}) {
  const { duracao } = await medirVideo(mp4, { signal });
  const tmp = `${destino}.tmp-${process.pid}.jpg`;
  try {
    // A seek near the end of a very short clip can land past its last frame: then the first frame does.
    for (const segundo of [Math.min(duracao * 0.3, 20), 0]) {
      const r = await rodar(ffmpeg, ['-y', '-v', 'error', '-ss', segundo.toFixed(2), '-i', mp4, '-frames:v', '1', '-vf', 'scale=480:480:force_original_aspect_ratio=decrease', '-q:v', '4', tmp], { signal });
      if (r.error?.code === 'ENOENT') throw new Error('Falta instalar o FFmpeg.');
      if (r.status === 0 && fs.existsSync(tmp) && fs.statSync(tmp).size > 0) { fs.renameSync(tmp, destino); return destino; }
    }
    throw new Error('Não consegui tirar a imagem do vídeo.');
  } finally { fs.rmSync(tmp, { force: true }); }
}

const quando = arq => { try { return fs.statSync(arq).mtimeMs; } catch { return null; } };
// The pictures of the history: made once, kept next to the video, made again only when the video is newer. Two at a time.
export class Miniaturas {
  constructor({ tirar = tirarMiniatura } = {}) { this.tirar = tirar; this.fazendo = new Map(); this.limite = new ExecutionLimiter(2); this.ctrl = new AbortController(); }
  async de(mp4, nome = 'miniatura.jpg') {
    const destino = path.join(path.dirname(mp4), nome), doVideo = quando(mp4), daImagem = quando(destino);
    if (doVideo === null) return null;
    if (daImagem !== null && daImagem >= doVideo) return destino;
    if (!this.fazendo.has(mp4)) this.fazendo.set(mp4, this.limite.run(() => this.tirar(mp4, destino, { signal: this.ctrl.signal }), this.ctrl.signal).catch(e => { if (!this.ctrl.signal.aborted) console.error('miniatura:', e.message); return null; }).finally(() => this.fazendo.delete(mp4)));
    return this.fazendo.get(mp4);
  }
  parar() { this.ctrl.abort(new Error('A Oficina foi fechada.')); return Promise.allSettled([...this.fazendo.values()]); }
}

// "bytes=0-", "bytes=100-200", "bytes=-500". null = send everything; false = outside the file (416).
export function lerFaixa(cabecalho, tamanho) {
  const m = /^bytes=(\d*)-(\d*)$/.exec(cabecalho || '');
  if (!m || (!m[1] && !m[2])) return null;
  let ini, fim;
  if (!m[1]) { const n = Number(m[2]); if (!n) return false; ini = Math.max(0, tamanho - n); fim = tamanho - 1; }
  else { ini = Number(m[1]); fim = m[2] ? Math.min(Number(m[2]), tamanho - 1) : tamanho - 1; }
  return ini >= tamanho || fim < ini ? false : { ini, fim };
}
// Answers with the video, or the piece the player asked for (without pieces the browser cannot jump, and Safari does not even play).
export function enviarVideo(req, res, arquivo, { tipo = 'video/mp4', cabecalhos = {} } = {}) {
  const tamanho = fs.statSync(arquivo).size, faixa = lerFaixa(req.headers.range, tamanho);
  const base = { 'content-type': tipo, 'accept-ranges': 'bytes', 'cache-control': 'no-cache', 'x-content-type-options': 'nosniff', ...cabecalhos };
  if (faixa === false) { res.writeHead(416, { ...base, 'content-range': `bytes */${tamanho}` }); return res.end(); }
  const { ini, fim } = faixa || { ini: 0, fim: tamanho - 1 };
  const stream = fs.createReadStream(arquivo, tamanho ? { start: ini, end: fim } : {});
  // Closing the player in the middle of a piece is normal, not an error worth a line.
  const fechou = e => ['ERR_STREAM_PREMATURE_CLOSE', 'ECONNRESET', 'EPIPE'].includes(e.code);
  stream.on('error', e => { if (fechou(e)) return; console.error(e.message); if (!res.headersSent) { res.writeHead(500); res.end(); } else res.destroy(); });
  stream.once('open', () => {
    if (res.destroyed) return void stream.destroy(); // the page left before the file opened: writing now would take the server down
    res.writeHead(faixa ? 206 : 200, { ...base, 'content-length': tamanho ? fim - ini + 1 : 0, ...(faixa ? { 'content-range': `bytes ${ini}-${fim}/${tamanho}` } : {}) });
    pipeline(stream, res, err => { if (err && !fechou(err)) console.error(err.message); });
  });
}
