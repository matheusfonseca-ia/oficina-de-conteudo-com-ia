// Oficina de Conteúdo — configuration.
// Data lives outside the repo (~/.oficina-de-conteudo) so git pull and the installer never touch it.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { idDoMotor } from './lib/motores.mjs';

export const ROOT = path.dirname(fileURLToPath(import.meta.url));
// O motor de edição vem dentro da Oficina (pasta motor/) e é instalado como skill com este nome.
export const MOTOR = 'oficina-de-conteudo-motor';

function readJSON(p) { try { return JSON.parse(fs.readFileSync(p, 'utf8').replace(/^\uFEFF/, '')); } catch { return {}; } }

// A whole number from 1 on, or null: no limit.
const quantos = v => { const n = typeof v === 'string' ? Number(v) : v; return Number.isInteger(n) && n > 0 ? n : null; };

export function loadConfig(env = process.env) {
  const dados = env.OFC_DATA ? path.resolve(env.OFC_DATA) : path.join(os.homedir(), '.oficina-de-conteudo');
  const local = readJSON(path.join(dados, 'config.json'));
  return {
    porta: Number(env.PORT) || Number(local.porta) || 4540,
    dados,
    claude: { command: env.OFC_CLAUDE_COMMAND || 'claude', prefixArgs: JSON.parse(env.OFC_CLAUDE_PREFIX_ARGS || '[]') },
    modeloEdicao: local.modeloEdicao || null,
    // The video is edited on the student's computer, and the Oficina runs somewhere else (lib/computador.mjs). Anything else: everything here.
    edicaoNoComputador: local.edicao === 'no-computador',
    // How many agents run at once, all rooms together (lib/vez-dos-agentes.mjs). null = no limit.
    agentesJuntos: quantos(env.OFC_AGENTES_JUNTOS || local.agentesJuntos),
    // The click on Publicar publishes, with no second question (src/acoes.js). Only a `true` in this file turns it on.
    publicarSemPerguntar: local.publicarSemPerguntar === true,
    // Which agent drives the rooms: claude (default), codex or opencode. See lib/motores.mjs.
    motor: idDoMotor(env.OFC_MOTOR || local.motor),
    // Command of the chosen agent when it is not Claude Code. null = find the real program on this computer.
    agente: { command: env.OFC_AGENTE_COMMAND || null, prefixArgs: JSON.parse(env.OFC_AGENTE_PREFIX_ARGS || '[]') },
    // Model for the chosen agent when it is not Claude Code. null = the agent's own default.
    modelo: local.modelo || null,
    skillsDir: env.OFC_SKILLS ? path.resolve(env.OFC_SKILLS) : path.join(os.homedir(), '.claude', 'skills'),
    // The Máquina's own folder (earshot, effects, the student's looks). OFC_MAQUINA is for the tests: they must never write in the real one.
    maquinaDir: env.OFC_MAQUINA ? path.resolve(env.OFC_MAQUINA) : path.join(os.homedir(), '.maquina-de-edicao'),
    // Downloads a reference video from its link (optional program).
    ytdlp: { command: env.OFC_YTDLP_COMMAND || 'yt-dlp', prefixArgs: JSON.parse(env.OFC_YTDLP_PREFIX_ARGS || '[]') },
  };
}
