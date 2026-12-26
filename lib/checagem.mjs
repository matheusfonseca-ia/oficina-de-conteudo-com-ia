import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { MOTOR } from '../config.mjs';
import { avisoDoMotor, outroMotor } from './motor-instalado.mjs';

const WIN = process.platform === 'win32';
const rodar = (cmd, args, opcoes = {}) => {
  const r = spawnSync(cmd, args, { timeout: 20000, windowsHide: true, encoding: 'utf8', ...opcoes });
  return { ok: r.status === 0, naoAchou: r.error?.code === 'ENOENT' };
};
// The copy the installer left in npx's cache. Asking npx for it (--no-install) fails on the day a new version comes out:
// it looks the registry up, wants the new one and refuses the one that is there.
function hyperframesBaixado() {
  const cache = process.env.npm_config_cache || (WIN ? path.join(process.env.LocalAppData || path.join(os.homedir(), 'AppData', 'Local'), 'npm-cache') : path.join(os.homedir(), '.npm'));
  let pastas = []; try { pastas = fs.readdirSync(path.join(cache, '_npx')); } catch {}
  const copias = pastas.flatMap(p => {
    const raiz = path.join(cache, '_npx', p, 'node_modules', 'hyperframes');
    try {
      const { version, bin } = JSON.parse(fs.readFileSync(path.join(raiz, 'package.json'), 'utf8')), arquivo = path.join(raiz, typeof bin === 'string' ? bin : bin.hyperframes);
      return fs.existsSync(arquivo) ? [{ version: String(version), arquivo }] : [];
    } catch { return []; }
  });
  return copias.sort((a, b) => b.version.localeCompare(a.version, 'en', { numeric: true }))[0]?.arquivo || null;
}
// Sem shell: o cmd.exe do Windows não enxerga o PATH quando o servidor sobe pelo Git Bash.
export function chamarHyperframes(args) {
  // o shim do npm chama "node" pelo PATH: garante que a pasta do Node que está rodando esteja nele
  const env = { ...process.env }; const chave = Object.keys(env).find(k => k.toLowerCase() === 'path') || 'PATH';
  env[chave] = path.dirname(process.execPath) + path.delimiter + (env[chave] || '');
  const baixado = hyperframesBaixado();
  if (baixado) return { cmd: process.execPath, args: [baixado, ...args], opcoes: { env, timeout: 60000 } };
  const npxCli = path.join(path.dirname(process.execPath), 'node_modules', 'npm', 'bin', 'npx-cli.js');
  // npx can take a while on the first run of the day (it checks its cache): more room than the other tools
  if (fs.existsSync(npxCli)) return { cmd: process.execPath, args: [npxCli, '--no-install', 'hyperframes', ...args], opcoes: { env, timeout: 60000 } };
  return { cmd: 'npx --no-install hyperframes ' + args.join(' '), args: undefined, opcoes: { shell: true, env, timeout: 60000 } }; // `args` are ours, never typed by someone
}
const execPadrao = (cmd, args) => {
  if (cmd !== 'hyperframes') return rodar(cmd, args);
  const c = chamarHyperframes(args); return rodar(c.cmd, c.args, c.opcoes);
};
const instalar = (win, mac) => (WIN ? win : mac);

const CLAUDE_SITE = 'Instale em https://claude.com/claude-code e faça login';
// Sem shell, o Windows só acha o claude.exe do instalador oficial (o claude.cmd do npm não serve).
const AVISO_CLAUDE_WIN = `A Oficina precisa do Claude Code instalado pelo instalador oficial (claude.exe). ${CLAUDE_SITE}.`;

// `agente` ({ nome, command, prefixArgs, comoInstalar }) is the chosen agent when it is not Claude Code: then it is checked in Claude's place.
export function checarFerramentas({ exec = execPadrao, skillsDir, maquinaDir, claude = { command: 'claude', prefixArgs: [] }, agente = null, windows = WIN }) {
  const py = WIN ? 'python' : 'python3';
  const rc = agente ? exec(agente.command, [...(agente.prefixArgs || []), '--version']) : exec(claude.command || 'claude', [...(claude.prefixArgs || []), '--version']);
  const temMotor = fs.existsSync(path.join(skillsDir, MOTOR, 'referencias', 'modo-escritorio.md'));
  const itens = [
    { nome: 'Node', ok: fs.existsSync(process.execPath), comoInstalar: instalar('winget install OpenJS.NodeJS.LTS', 'brew install node') },
    agente ? { nome: agente.nome, ok: rc.ok, comoInstalar: agente.comoInstalar }
      : { nome: 'Claude Code', ok: rc.ok, comoInstalar: CLAUDE_SITE, ...(windows && !rc.ok && rc.naoAchou ? { aviso: AVISO_CLAUDE_WIN } : {}) },
    { nome: 'FFmpeg', ok: exec('ffmpeg', ['-version']).ok, comoInstalar: instalar('winget install ffmpeg', 'brew install ffmpeg') },
    { nome: 'ffprobe', ok: exec('ffprobe', ['-version']).ok, comoInstalar: instalar('winget install ffmpeg', 'brew install ffmpeg') },
    { nome: 'Python', ok: exec(py, ['--version']).ok, comoInstalar: instalar('winget install Python.Python.3.12', 'brew install python') },
    { nome: 'HyperFrames', ok: exec('hyperframes', ['--version']).ok, comoInstalar: 'Rode de novo o instalador da Oficina (instalar.ps1 no Windows, instalar.sh no Mac), que baixa o HyperFrames' },
    { nome: 'earshot', ok: fs.existsSync(path.join(maquinaDir, 'earshot')), comoInstalar: 'Rode de novo o instalador da Máquina de Edição Básico' },
    { nome: 'Máquina de Edição Básico', ok: fs.existsSync(path.join(skillsDir, 'maquina-de-edicao', 'SKILL.md')), comoInstalar: 'Instale a Máquina de Edição com IA Básico (os formatos e os efeitos sonoros vêm dela)' },
    { nome: 'Motor da Oficina', ok: temMotor, ...(temMotor && outroMotor(path.join(skillsDir, MOTOR)) && { antigo: true }), comoInstalar: 'Rode de novo o instalador da Oficina (instalar.ps1 no Windows, instalar.sh no Mac)' },
  ];
  return comOsItens(itens);
}
// The editing is somewhere else (lib/computador.mjs): what only it uses does not stop the room here. The formats stay, because the panel shows them.
export const semAEdicao = c => comOsItens(c.itens.filter(i => !['Python', 'earshot'].includes(i.nome)));
function comOsItens(itens) {
  const falta = itens.find(i => !i.ok);
  const mensagem = !falta ? null : falta.aviso ? falta.aviso : falta.nome.startsWith('Máquina') || falta.nome.startsWith('Motor') ? `${falta.comoInstalar}.`
    : `Falta instalar o ${falta.nome}. ${falta.comoInstalar}.`;
  return { ok: !falta, mensagem, itens, ...(itens.some(i => i.antigo) && { aviso: avisoDoMotor() }) }; // `aviso`: it works, but not as it should. The Oficina goes on; lib/ajudante.mjs does not
}
