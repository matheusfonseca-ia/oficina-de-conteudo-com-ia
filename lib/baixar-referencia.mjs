// The video of a reference link, downloaded with the student's own yt-dlp (optional program: without it, they send the file).
// The link is data: only http(s), never a shell, always after "--".
import fs from 'node:fs';
import path from 'node:path';
import { rodar, medirVideo } from './video.mjs';
import { abrirPonte } from './ponte-dns.mjs';

export const MAX_SEGUNDOS = 15 * 60;
const TEMPO_MS = 5 * 60_000;
export const SEM_YTDLP = 'Pra usar um link, falta instalar o yt-dlp, o programa que baixa o vídeo (no Mac: brew install yt-dlp; no Windows: winget install yt-dlp). Ou baixe o vídeo você mesmo e envie o arquivo aqui.';
const PEDIU_LOGIN = 'Essa rede não deixou baixar o vídeo sem login. Baixe o vídeo você mesmo e envie o arquivo aqui.';
const NAO_DEU = 'Não consegui baixar esse vídeo. Confira se o link abre no navegador, ou envie o arquivo aqui.';
export const E_PERFIL = 'Esse é o link de um perfil. Abra um vídeo dele com a edição que você gosta e cole o link desse vídeo.';
const SEM_ENDERECO = /could not resolve host|failed to connect to|getaddrinfo|name or service not known/i;
const LONGO = 'Esse vídeo tem mais de 15 minutos. Use um mais curto, ou envie só um trecho dele.';

const PERFIS = [
  [/(^|\.)instagram\.com$/, p => p.length === 1 || (p.length === 2 && ['reels', 'tagged'].includes(p[1]))],
  [/(^|\.)tiktok\.com$/, p => p.length === 1 && p[0].startsWith('@')],
  [/(^|\.)youtube\.com$/, p => (p[0]?.startsWith('@') && p.length <= 2) || ['channel', 'c', 'user'].includes(p[0])],
];
// The link cleaned up, or an error in pt-BR.
export function lerLink(texto) {
  const t = String(texto ?? '').trim();
  if (!t) throw new Error('Cole o link do vídeo.');
  let u; try { u = new URL(/^[a-z]+:\/\//i.test(t) ? t : `https://${t}`); } catch { u = null; }
  if (!u || !['http:', 'https:'].includes(u.protocol) || !u.hostname.includes('.') || t.length > 500 || /\s/.test(t)) throw new Error('Esse link não parece certo. Ele começa com https://');
  const partes = u.pathname.split('/').filter(Boolean);
  if (!partes.length || PERFIS.some(([host, perfil]) => host.test(u.hostname) && perfil(partes))) throw new Error(partes.length ? E_PERFIL : 'Esse link abre a página inicial do site. Cole o link do vídeo.');
  return u.href;
}

export async function conferirReferencia(mp4, { signal } = {}) {
  const m = await medirVideo(mp4, { signal });
  if (m.duracao > MAX_SEGUNDOS) throw new Error(LONGO);
  return m;
}

export async function baixarReferencia({ link, pasta, config, signal }) {
  const { command, prefixArgs } = config.ytdlp || { command: 'yt-dlp', prefixArgs: [] };
  const chamar = (extra = []) => rodar(command, [...prefixArgs, '--ignore-config', ...extra, '--no-playlist', '--no-progress', '--no-warnings', '--socket-timeout', '20', '--max-filesize', '400M',
    '--match-filter', `!is_live & duration<=?${MAX_SEGUNDOS}`, '-f', 'bv*[height<=1920][ext=mp4]+ba[ext=m4a]/bv*[height<=1920]+ba/b[height<=1920]/b', '--merge-output-format', 'mp4',
    '-o', path.join(pasta, 'referencia.%(ext)s'), '--', lerLink(link)], { signal, timeout: TEMPO_MS, cwd: pasta });
  let r = await chamar();
  if (r.status && !r.estourou && SEM_ENDERECO.test(r.stderr)) { // the site exists, yt-dlp could not find its address: once more, with the system finding it
    const ponte = await abrirPonte();
    try { r = await chamar(['--proxy', ponte.url]); } finally { ponte.fechar(); }
  }
  if (r.error?.code === 'ENOENT') throw new Error(SEM_YTDLP);
  if (r.estourou) throw new Error('O vídeo demorou demais pra baixar. Tente de novo, ou envie o arquivo aqui.');
  const arquivo = fs.readdirSync(pasta).find(n => /^referencia\.(mp4|mov|mkv|webm|m4v)$/i.test(n));
  if (r.status === 0 && arquivo) return path.join(pasta, arquivo);
  const saida = `${r.stdout}\n${r.stderr}`;
  console.error('yt-dlp:', saida.trim().slice(-300));
  if (/does not pass filter/i.test(saida)) throw new Error(LONGO);
  if (/log ?in|sign in|cookies|private|rate.?limit|not a bot/i.test(saida)) throw new Error(PEDIU_LOGIN);
  throw new Error(NAO_DEU);
}
